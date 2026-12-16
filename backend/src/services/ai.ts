import { config, getActiveAiProvider } from '../config.js';

export interface ParsedReceiptLine {
  rawText: string;
  quantity: number;
  unitPrice: number;
  paidPrice: number;
}

export interface ParsedReceiptPayload {
  isValidReceipt: boolean;
  rejectionReason?: string;
  containsSensitivePersonalData?: boolean;
  storeName: string;
  postalCode?: string;
  dateLabel?: string;
  totalPaid: number;
  items: ParsedReceiptLine[];
}

const GEMINI_OCR_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
] as const;

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function parseJsonSafe<T>(rawText: string): T | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

/**
 * Calls Gemini generateContent across fast flash-lite fallbacks so temporary
 * 503/429/timeout errors on one model never break live OCR or parsing.
 */
export async function generateGeminiJsonWithFallback(
  parts: GeminiPart[],
  options: { temperature?: number; timeoutMs?: number; maxOutputTokens?: number } = {}
): Promise<{ rawText: string; model: string }> {
  const apiKey = config.geminiApiKey;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY ist nicht konfiguriert.');
  }

  const temperature = options.temperature ?? 0.1;
  const timeoutMs = options.timeoutMs ?? 9000;
  let lastStatus = 0;
  let lastError: unknown;

  for (const model of GEMINI_OCR_MODELS) {
    try {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        temperature,
      };
      if (options.maxOutputTokens) {
        generationConfig.maxOutputTokens = options.maxOutputTokens;
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig,
          }),
        }
      );

      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (rawText.trim()) {
        return { rawText, model };
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (lastStatus) {
    throw new Error(`Gemini OCR Fehler: HTTP ${lastStatus}`);
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini API nicht erreichbar.');
}

export async function embedText(text: string): Promise<number[] | null> {
  const results = await embedTexts([text]);
  return results[0] ?? null;
}

export async function embedTexts(texts: string[]): Promise<Array<number[] | null>> {
  const provider = getActiveAiProvider();
  const cleanTexts = texts.map((t) => t.trim());
  if (!provider || cleanTexts.length === 0) {
    return cleanTexts.map(() => null);
  }

  if (provider === 'gemini') {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents?key=${encodeURIComponent(config.geminiApiKey)}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: cleanTexts.map((t) => ({
              model: 'models/gemini-embedding-001',
              content: { parts: [{ text: t || 'Produkt' }] },
              outputDimensionality: 768,
            })),
          }),
        }
      );
      if (!res.ok) {
        return cleanTexts.map(() => null);
      }
      const data = (await res.json()) as {
        embeddings?: Array<{ values?: number[] }>;
      };
      return cleanTexts.map((_, idx) => data.embeddings?.[idx]?.values ?? null);
    } catch {
      return cleanTexts.map(() => null);
    }
  }

  try {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        dimensions: 768,
        input: cleanTexts.map((t) => t || 'Produkt'),
      }),
    });
    if (!res.ok) return cleanTexts.map(() => null);
    const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
    return cleanTexts.map((_, idx) => data.data?.[idx]?.embedding ?? null);
  } catch {
    return cleanTexts.map(() => null);
  }
}

export async function parseReceiptImage(
  imageBase64: string,
  mimeType = 'image/jpeg'
): Promise<ParsedReceiptPayload> {
  const provider = getActiveAiProvider();
  if (!provider) {
    throw new Error('Kein KI-API-Key (GEMINI_API_KEY oder OPENAI_API_KEY) konfiguriert.');
  }

  const instruction = `Du liest deutsche Einzelhandels-Kassenbons (Supermarkt, Discounter, Drogerie, Baumarkt, Elektronik) präzise aus – sowohl fotografierte Papierbons als auch digitale eBons / Screenshots aus Händler-Apps (z.B. Lidl Plus, REWE eBon, EDEKA App, Kaufland Card, Aldi, dm eBon).

SICHERHEITS- & QUALITÄTSREGELN:
1. Setze "isValidReceipt": false mit kurzer deutscher "rejectionReason" NUR, wenn das Bild offensichtlich KEIN Kassenbon und KEIN digitaler Händler-eBon ist (z.B. Selfie, Landschaft, Chat-Screenshot, Banking-Überweisung, Spiel, Produktfoto ohne Bon oder komplett unleserlich).
   SEHR WICHTIG: Lange Hochformat-Screenshots aus Markt-Apps (insbesondere Lidl Plus eBon mit „LIDL“-Logo, Artikelliste, „zu zahlen“, „Kreditkarte“/TSE-Block und unten „Eingelöste Coupons“ / „Erhaltene Punkte“) sind ECHTE Kassenbons! Lehne sie NIEMALS als „App-Screenshot“, „Simulator“ oder „Werbe-Screenshot“ ab, sondern lies alle erkennbaren Artikelzeilen aus.
2. Setze "containsSensitivePersonalData": true nur bei sichtbar abgebildeter voller Bankkarte/IBAN/Ausweis/unmaskierter 16-stelliger Kartennummer (normale Kassen-Metadaten wie TSE-Daten, „Kreditkarte“ oder „XXXX 08“ am Bon-Ende sind völlig harmlos).
3. Erfinde NIEMALS Artikel. Ignoriere Pfand/Leergut („Pfand 0,25 M“), Zwischensummen, „zu zahlen“, „Kreditkarte“, „MWST/Steuer“, Bonus-Punkte, Coupon-Listen am Ende und technische TSE-Daten.
4. MENGEN, STÜCKPREISE & RABATTE (SEHR WICHTIG!):
   - Wenn eine Menge angegeben ist (z.B. „Burrata   1,89 x 2   3,78 A“, „Mozz.gerieb.  1,79 x 4   7,16 A“, „CocaCola Zero  1,69 x 18   30,42 B“):
     Setze "quantity": 2 (bzw. 4 oder 18), "unitPrice": 1.89 (bzw. 1.79 / 1.69) und "paidPrice": 3.78 (bzw. 7.16 / 30.42). Entferne „1,89 x 2“ aus "rawText".
   - Wenn direkt unter einem Artikel eine negative Rabattzeile steht (z.B. „Preisvorteil -1,00“, „Lidl Plus Rabatt -0,50“, „Aktionsrabatt -0,30“, „Preisvorteil -10,02“):
     Ziehe diesen Rabatt DIREKT vom "paidPrice" des darüberstehenden Artikels ab und berechne "unitPrice" = neuer paidPrice / quantity! Beispiel: „CocaCola Zero 1,69 x 18 = 30,42“ minus „Preisvorteil -10,02“ ergibt paidPrice: 20.40, quantity: 18, unitPrice: 1.13.
   - Ohne Rabatt und ohne Mehrfachmenge gilt quantity: 1 und unitPrice == paidPrice.

Gib ausschließlich valides JSON zurück:
{
  "isValidReceipt": true,
  "rejectionReason": null,
  "containsSensitivePersonalData": false,
  "storeName": "Lidl",
  "postalCode": "97453",
  "dateLabel": "15.12.2026 17:36",
  "totalPaid": 76.59,
  "items": [
    { "rawText": "Burrata", "quantity": 2, "unitPrice": 1.89, "paidPrice": 3.78 }
  ]
}
paidPrice ist immer der tatsächlich bezahlte Zeilen-Gesamtpreis (nach direktem Artikelrabatt) als Zahl zwischen 0.05 und 2500.00.`;

  let rawJsonText = '';

  if (provider === 'gemini') {
    const result = await generateGeminiJsonWithFallback(
      [{ text: instruction }, { inlineData: { mimeType, data: imageBase64 } }],
      { temperature: 0.05, timeoutMs: 22000, maxOutputTokens: 4096 }
    );
    rawJsonText = result.rawText;
  } else {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.1,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instruction },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${imageBase64}` },
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI OCR Fehler: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawJsonText = payload.choices?.[0]?.message?.content ?? '{}';
  }

  const parsed = parseJsonSafe<Partial<ParsedReceiptPayload>>(rawJsonText) ?? {};
  const items: ParsedReceiptLine[] = Array.isArray(parsed.items)
    ? parsed.items
        .filter((item) => {
          const price = Number(item?.paidPrice);
          return (
            item &&
            typeof item.rawText === 'string' &&
            item.rawText.trim().length >= 3 &&
            Number.isFinite(price) &&
            price >= 0.05 &&
            price <= 2500
          );
        })
        .slice(0, 80)
        .map((item) => {
          const paidPrice = Number(Number(item.paidPrice).toFixed(2));
          let quantity = Math.min(99, Math.max(1, Math.round(Number(item.quantity ?? 1) || 1)));
          const rawUnit = Number((item as { unitPrice?: number }).unitPrice);
          if (
            quantity === 1 &&
            Number.isFinite(rawUnit) &&
            rawUnit >= 0.05 &&
            rawUnit < paidPrice - 0.05
          ) {
            const inferred = Math.round(paidPrice / rawUnit);
            if (inferred >= 2 && inferred <= 99 && Math.abs(inferred * rawUnit - paidPrice) <= 0.15) {
              quantity = inferred;
            }
          }
          const unitPrice = Number((paidPrice / quantity).toFixed(2));
          return {
            rawText: String(item.rawText).trim().slice(0, 140),
            quantity,
            unitPrice,
            paidPrice,
          };
        })
    : [];

  return {
    isValidReceipt: parsed.isValidReceipt !== false && items.length > 0,
    rejectionReason: parsed.rejectionReason?.trim() || undefined,
    containsSensitivePersonalData: Boolean(parsed.containsSensitivePersonalData),
    storeName: parsed.storeName?.trim().slice(0, 80) || 'Supermarkt',
    postalCode: parsed.postalCode?.trim() || undefined,
    dateLabel: parsed.dateLabel?.trim().slice(0, 40) || undefined,
    totalPaid: Number(Number(parsed.totalPaid ?? 0).toFixed(2)),
    items,
  };
}

export interface ParsedShoppingListItem {
  query: string;
  quantity: number;
  categoryHint: string;
}

function deterministicListParse(rawText: string): ParsedShoppingListItem[] {
  return rawText
    .split(/[\n,;]+|\s+und\s+/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
    .slice(0, 20)
    .map((part) => {
      const qtyMatch = part.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
      const quantity = qtyMatch ? Math.min(99, Math.max(1, Number(qtyMatch[1]))) : 1;
      const query = (qtyMatch ? qtyMatch[2] : part).trim();
      return { query, quantity, categoryHint: 'Lebensmittel' };
    });
}

export async function parseShoppingListText(rawText: string): Promise<ParsedShoppingListItem[]> {
  const clean = rawText.trim();
  if (!clean) return [];

  const provider = getActiveAiProvider();
  if (!provider) {
    return deterministicListParse(clean);
  }

  const prompt = `Du zerlegst deutsche Einkaufszettel-Eingaben in einzelne Suchbegriffe für eine Supermarkt-, Elektronik- und Baumarkt-Produktdatenbank.
Eingabe: "${clean}"
Gib ausschließlich valides JSON zurück:
{
  "items": [
    { "query": "kurzer Produkttitel z.B. Coca-Cola Kiste oder Alpinaweiß Wandfarbe oder AirPods", "quantity": 1, "categoryHint": "Getränke|Lebensmittel|Haushalt|Drogerie|Elektronik|Baumarkt" }
  ]
}
Regeln: Maximal 20 Einträge, Mengen als Zahl (z.B. "2x Milch" -> quantity: 2, query: "Milch"), Füllwörter entfernen.`;

  try {
    let rawJsonText = '';
    if (provider === 'gemini') {
      const result = await generateGeminiJsonWithFallback([{ text: prompt }], {
        temperature: 0.1,
        timeoutMs: 8000,
      });
      rawJsonText = result.rawText;
    } else {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          temperature: 0.1,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) return deterministicListParse(clean);
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawJsonText = payload.choices?.[0]?.message?.content ?? '{}';
    }

    const parsed = parseJsonSafe<{ items?: Array<Partial<ParsedShoppingListItem>> }>(rawJsonText) ?? {};
    const items = Array.isArray(parsed.items)
      ? parsed.items
          .filter((i) => i && typeof i.query === 'string' && i.query.trim().length > 0)
          .slice(0, 20)
          .map((i) => ({
            query: String(i.query).trim(),
            quantity: Math.min(99, Math.max(1, Number(i.quantity ?? 1) || 1)),
            categoryHint: String(i.categoryHint ?? 'Lebensmittel').trim(),
          }))
      : [];

    return items.length > 0 ? items : deterministicListParse(clean);
  } catch {
    return deterministicListParse(clean);
  }
}
