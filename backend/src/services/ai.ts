import { config, getActiveAiProvider } from '../config.js';

export interface ParsedReceiptLine {
  rawText: string;
  quantity: number;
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
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents?key=${encodeURIComponent(config.geminiApiKey)}`,
      {
        method: 'POST',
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
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 62000));
        const retry = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents?key=${encodeURIComponent(config.geminiApiKey)}`,
          {
            method: 'POST',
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
        if (retry.ok) {
          const retryData = (await retry.json()) as {
            embeddings?: Array<{ values?: number[] }>;
          };
          return cleanTexts.map((_, idx) => retryData.embeddings?.[idx]?.values ?? null);
        }
      }
      return cleanTexts.map(() => null);
    }
    const data = (await res.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };
    return cleanTexts.map((_, idx) => data.embeddings?.[idx]?.values ?? null);
  }

  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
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
}

export async function parseReceiptImage(
  imageBase64: string,
  mimeType = 'image/jpeg'
): Promise<ParsedReceiptPayload> {
  const provider = getActiveAiProvider();
  if (!provider) {
    throw new Error('Kein KI-API-Key (GEMINI_API_KEY oder OPENAI_API_KEY) konfiguriert.');
  }

  const instruction = `Du prüfst und liest deutsche Einzelhandels-Kassenbons (Supermarkt, Drogerie, Baumarkt, Elektronik) aus.
SICHERHEITS- UND QUALITÄTSREGELN (SEHR WICHTIG):
1. Setze "isValidReceipt": false und gib eine kurze deutsche "rejectionReason" zurück, wenn das Bild KEIN echter, lesbarer Kassenbon ist (z.B. Selfie, Landschaft, Meme, Screenshot einer App, handschriftlicher Zettel, Banküberweisung, komplett unscharf oder unzulässige Inhalte).
2. Setze "containsSensitivePersonalData": true, wenn prominent eine Bankkarte, Kreditkartennummer, Ausweis, IBAN oder ein privater vollständiger Name/Adresse abgebildet ist.
3. Erfinde NIEMALS Artikel. Ignoriere Summen, MwSt., Pfand/Leergut, Rabattzeilen, Payback, Zahlungsarten (EC/Bar) und Kassen-Metadaten als Artikel.

Gib ausschließlich valides JSON mit folgender Struktur zurück:
{
  "isValidReceipt": true,
  "rejectionReason": null,
  "containsSensitivePersonalData": false,
  "storeName": "Name des Marktes z.B. REWE, EDEKA, Lidl, Aldi, Kaufland, dm, OBI",
  "postalCode": "5-stellige PLZ falls sichtbar oder null",
  "dateLabel": "Datum/Uhrzeit als String falls sichtbar",
  "totalPaid": 12.34,
  "items": [
    { "rawText": "Exakter Artikeltext vom Bon", "quantity": 1, "paidPrice": 1.99 }
  ]
}
paidPrice ist der Gesamtpreis der Artikelzeile als Zahl zwischen 0.10 und 2500.00.`;

  let rawJsonText = '';

  if (provider === 'gemini') {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: instruction },
                { inlineData: { mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Gemini OCR Fehler: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawJsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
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

  const parsed = JSON.parse(rawJsonText) as Partial<ParsedReceiptPayload>;
  const items = Array.isArray(parsed.items)
    ? parsed.items
        .filter((item) => {
          const price = Number(item?.paidPrice);
          return (
            item &&
            typeof item.rawText === 'string' &&
            item.rawText.trim().length >= 3 &&
            Number.isFinite(price) &&
            price >= 0.1 &&
            price <= 2500
          );
        })
        .slice(0, 80)
        .map((item) => ({
          rawText: String(item.rawText).trim().slice(0, 140),
          quantity: Math.min(50, Math.max(1, Math.round(Number(item.quantity ?? 1)))),
          paidPrice: Number(Number(item.paidPrice).toFixed(2)),
        }))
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
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.1,
            },
          }),
        }
      );
      if (!res.ok) return deterministicListParse(clean);
      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawJsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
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

    const parsed = JSON.parse(rawJsonText) as { items?: Array<Partial<ParsedShoppingListItem>> };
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
