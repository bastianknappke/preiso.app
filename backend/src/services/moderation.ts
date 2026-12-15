import type { Pool } from 'pg';

import { config, getActiveAiProvider } from '../config.js';

const NON_PRODUCT_RECEIPT_TERMS = [
  'summe',
  'zwischensumme',
  'gesamt',
  'total',
  'zu zahlen',
  'barzahlung',
  'bargeld',
  'rückgeld',
  'rueckgeld',
  'wechselgeld',
  'ec-karte',
  'ec karte',
  'girocard',
  'kartenzahlung',
  'mastercard',
  'visa',
  'apple pay',
  'google pay',
  'kontaktlos',
  'mwst',
  'mehrwertsteuer',
  'ust',
  'steuer',
  'pfand',
  'leergut',
  'rabatt',
  'sofortrabatt',
  'coupon',
  'treuepunkte',
  'payback',
  'beleg',
  'kassenbon',
  'tse',
  'signatur',
  'seriennummer',
  'transaktion',
  'terminal',
  'kassierer',
  'storno',
  'trinkgeld',
  'gutschein',
  'iban',
  'bic',
];

const PROFANITY_OR_SPAM_TERMS = [
  'viagra',
  'casino',
  'crypto',
  'bitcoin',
  'porn',
  'sex',
  'fuck',
  'shit',
  'hurensohn',
  'arschloch',
  'wichser',
  'fotze',
  'nazi',
  'hitler',
  'scam',
  'gratis geld',
  'klick hier',
];

const URL_OR_EMAIL_REGEX =
  /(https?:\/\/|www\.|[a-z0-9-]+\.(de|com|net|org|ru|cn|app|io)\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const IBAN_REGEX = /\bDE\d{2}[\s\d]{12,24}\b/i;
const HTML_TAG_REGEX = /<[^>]+>/;
const REPEATED_CHAR_REGEX = /(.)\1{5,}/;

export function hasSuspiciousOrJunkText(raw: string): string | null {
  const text = raw.trim();
  if (text.length < 2) return 'Text ist zu kurz.';
  if (HTML_TAG_REGEX.test(text)) return 'HTML oder Script-Inhalte sind nicht erlaubt.';
  if (URL_OR_EMAIL_REGEX.test(text)) return 'Links oder E-Mail-Adressen sind hier nicht erlaubt.';
  if (IBAN_REGEX.test(text)) return 'Bitte keine IBAN- oder Bankdaten hochladen.';
  if (REPEATED_CHAR_REGEX.test(text)) return 'Bitte gültigen Text ohne Zeichenspam eingeben.';
  const letters = (text.match(/[a-zäöüß]/gi) ?? []).length;
  if (letters < 2) return 'Text muss mindestens zwei Buchstaben enthalten.';

  const lower = text.toLowerCase();
  if (PROFANITY_OR_SPAM_TERMS.some((term) => lower.includes(term))) {
    return 'Unzulässiger oder beleidigender Inhalt erkannt.';
  }
  return null;
}

export function isReceiptNonProductLine(rawText: string): boolean {
  const clean = rawText.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 140) return true;
  if (hasSuspiciousOrJunkText(rawText) !== null) return true;
  if (/^\d+([.,]\d+)?\s*(eur|€)?$/i.test(clean)) return true;
  return NON_PRODUCT_RECEIPT_TERMS.some(
    (term) => clean === term || clean.startsWith(`${term} `) || clean.endsWith(` ${term}`) || clean.includes(` ${term} `)
  );
}

export async function checkPricePlausibilityAgainstMedian(
  pool: Pool,
  productId: string,
  candidatePrice: number
): Promise<string | null> {
  if (!Number.isFinite(candidatePrice) || candidatePrice < 0.1 || candidatePrice > 2500) {
    return 'Preis muss zwischen 0,10 € und 2.500,00 € liegen.';
  }

  const res = await pool.query(
    `SELECT price::float AS p FROM price_offers WHERE product_id = $1
     UNION ALL
     SELECT price::float AS p FROM chain_offers WHERE product_id = $1`,
    [productId]
  );
  const prices = res.rows
    .map((r) => Number(r.p))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  if (prices.length === 0) return null;

  const median = prices[Math.floor(prices.length / 2)];
  const minAllowed = Math.max(0.1, Number((median * 0.25).toFixed(2)));
  const maxAllowed = Math.min(2500, Number((median * 4.0).toFixed(2)));

  if (candidatePrice < minAllowed || candidatePrice > maxAllowed) {
    return `Preis (${candidatePrice.toFixed(2).replace('.', ',')} €) weicht extrem vom üblichen Marktpreis (~${median.toFixed(2).replace('.', ',')} €) ab und wurde blockiert.`;
  }
  return null;
}

async function runJsonModerationPrompt(prompt: string): Promise<{ allowed: boolean; reason?: string }> {
  const provider = getActiveAiProvider();
  if (!provider) {
    return { allowed: true };
  }

  try {
    let rawText = '';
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
              temperature: 0,
            },
          }),
        }
      );
      if (!res.ok) return { allowed: true };
      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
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
          temperature: 0,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) return { allowed: true };
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = payload.choices?.[0]?.message?.content ?? '{}';
    }

    const parsed = JSON.parse(rawText) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason?.trim() || 'Eingabe wurde von der Qualitätsprüfung abgelehnt.',
      };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function moderatePriceReportWithAi(params: {
  storeName: string;
  productName: string;
  packageSize?: string;
  price: number;
}): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = `Du bist Qualitäts- und Anti-Spam-Filter für eine deutsche Preisvergleichs-App (Supermarkt, Drogerie, Baumarkt, Elektronik).
Prüfe diese Community-Preismeldung streng auf Spam, Beleidigungen, Unsinn oder völlig unrealistische Preise:
- Marktname: ${JSON.stringify(params.storeName)}
- Produkt: ${JSON.stringify(params.productName)} (${JSON.stringify(params.packageSize ?? 'Standard')})
- Gemeldeter Preis in EUR: ${params.price.toFixed(2)}

Lehne ab (allowed: false), wenn:
1. der Marktname offensichtlich kein realer Einzelhändler/Online-Shop ist (z.B. Quatsch, Testtext, Beleidigung, Werbung, Personenname),
2. der Produktname offensichtlich Quatsch/Spam/Beleidigung ist,
3. der Preis für diese Produktart und Packungsgröße grob unplausibel ist (z.B. 0,15 € für einen Akku-Bohrschrauber oder 89,00 € für 1L Milch).

Gib ausschließlich JSON zurück: { "allowed": true | false, "reason": "Kurze freundliche Begründung auf Deutsch falls false" }`;

  return runJsonModerationPrompt(prompt);
}

export async function moderateContactMessageWithAi(params: {
  name: string;
  topic: string;
  message: string;
}): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = `Du prüfst Kontaktformular-Nachrichten für eine deutsche App (Preiso) auf automatisierten Bot-Spam, Werbung, Phishing oder Beleidigungen.
Normale Nutzerfragen, Bug-Meldungen, Preiskorrekturen (Art. 16 DSA) und Partneranfragen müssen erlaubt bleiben.
- Name: ${JSON.stringify(params.name)}
- Anliegen: ${JSON.stringify(params.topic)}
- Nachricht: ${JSON.stringify(params.message)}

Gib ausschließlich JSON zurück: { "allowed": true | false, "reason": "Kurze Begründung auf Deutsch falls false" }`;

  return runJsonModerationPrompt(prompt);
}
