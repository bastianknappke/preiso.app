import { createGunzip } from 'node:zlib';

import type { Pool } from 'pg';

export type PreisoCategory =
  | 'Getränke'
  | 'Lebensmittel'
  | 'Haushalt'
  | 'Drogerie'
  | 'Elektronik'
  | 'Baumarkt';

export interface NormalizedAffiliateItem {
  ean: string;
  name: string;
  brand: string;
  category: PreisoCategory;
  packageSize: string;
  imageUrl: string | null;
  price: number;
  shippingCost: number;
  affiliateUrl: string | null;
  merchantName: string;
  deliveryEtaLabel: string;
}

export interface ProspektOfferInput {
  ean?: string;
  productId?: string;
  name: string;
  brand?: string;
  category?: string;
  packageSize?: string;
  imageUrl?: string;
  chain: string;
  price: number;
  unitPriceLabel?: string;
  source?: 'prospekt' | 'community_bon' | 'community_scan';
  validUntilLabel?: string;
}

const DEFAULT_FEED_TEMPLATES = [
  {
    id: 'feed-awin-obi',
    name: 'OBI (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'OBI',
  },
  {
    id: 'feed-awin-bauhaus',
    name: 'BAUHAUS (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'BAUHAUS',
  },
  {
    id: 'feed-awin-hornbach',
    name: 'HORNBACH (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'HORNBACH',
  },
  {
    id: 'feed-awin-toom',
    name: 'toom Baumarkt (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'toom',
  },
  {
    id: 'feed-awin-mediamarkt',
    name: 'MediaMarkt (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'MediaMarkt',
  },
  {
    id: 'feed-awin-saturn',
    name: 'SATURN (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'SATURN',
  },
  {
    id: 'feed-awin-lidl',
    name: 'Lidl Onlineshop (Awin Produktfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'Lidl',
  },
  {
    id: 'feed-awin-netto',
    name: 'Netto Online (Awin / Adcell Feed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'Netto',
  },
  {
    id: 'feed-awin-dm',
    name: 'dm-drogerie markt (Partnerfeed)',
    feedType: 'affiliate',
    network: 'Awin',
    storeChain: 'dm',
  },
  {
    id: 'feed-awin-rossmann',
    name: 'Rossmann (TradeTracker / Awin Feed)',
    feedType: 'affiliate',
    network: 'TradeTracker',
    storeChain: 'Rossmann',
  },
  {
    id: 'feed-amazon-creators',
    name: 'Amazon Creators / PA-API Feed',
    feedType: 'affiliate',
    network: 'Amazon',
    storeChain: 'Amazon',
  },
  {
    id: 'feed-prospekt-aggregator',
    name: 'Wöchentliche Filial-Prospekte (Bonial / Offerista / Partner-JSON)',
    feedType: 'prospekt',
    network: 'Prospekt-API',
    storeChain: 'Multi-Chain',
  },
];

let schemaReady = false;

export async function ensureFeedSchema(pool: Pool): Promise<void> {
  if (schemaReady) return;
  await pool.query('ALTER TABLE price_offers ADD COLUMN IF NOT EXISTS affiliate_url TEXT');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS feed_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      feed_type TEXT NOT NULL,
      network TEXT NOT NULL,
      store_chain TEXT NOT NULL,
      feed_url TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      last_synced_at TIMESTAMPTZ,
      last_imported_count INTEGER NOT NULL DEFAULT 0
    )
  `);

  for (const tpl of DEFAULT_FEED_TEMPLATES) {
    await pool.query(
      `INSERT INTO feed_sources (id, name, feed_type, network, store_chain, active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [tpl.id, tpl.name, tpl.feedType, tpl.network, tpl.storeChain]
    );
  }
  schemaReady = true;
}

export function inferFeedCategory(rawCategory: string, name: string): PreisoCategory {
  const text = `${rawCategory} ${name}`.toLowerCase();
  if (
    text.includes('baumarkt') ||
    text.includes('werkzeug') ||
    text.includes('wandfarbe') ||
    text.includes('farbe') ||
    text.includes('bohr') ||
    text.includes('garten') ||
    text.includes('schraube') ||
    text.includes('dübel') ||
    text.includes('heimwerker') ||
    text.includes('diy') ||
    text.includes('hardware') ||
    text.includes('hochdruckreiniger')
  ) {
    return 'Baumarkt';
  }
  if (
    text.includes('elektronik') ||
    text.includes('computer') ||
    text.includes('laptop') ||
    text.includes('smartphone') ||
    text.includes('kopfhörer') ||
    text.includes('airpods') ||
    text.includes('ssd') ||
    text.includes('tv') ||
    text.includes('audio') ||
    text.includes('ladegerät')
  ) {
    return 'Elektronik';
  }
  if (
    text.includes('drogerie') ||
    text.includes('kosmetik') ||
    text.includes('shampoo') ||
    text.includes('duschgel') ||
    text.includes('creme') ||
    text.includes('zahn') ||
    text.includes('pflege') ||
    text.includes('windel')
  ) {
    return 'Drogerie';
  }
  if (
    text.includes('getränk') ||
    text.includes('cola') ||
    text.includes('spezi') ||
    text.includes('bier') ||
    text.includes('wasser') ||
    text.includes('saft') ||
    text.includes('kaffee') ||
    text.includes('tee') ||
    text.includes('milch') ||
    text.includes('drink')
  ) {
    return 'Getränke';
  }
  if (
    text.includes('haushalt') ||
    text.includes('reinig') ||
    text.includes('waschmittel') ||
    text.includes('spül') ||
    text.includes('küchen')
  ) {
    return 'Haushalt';
  }
  return 'Lebensmittel';
}

function parseEuroNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses Awin / TradeTracker / Adcell CSV or TSV product feeds into key-value rows.
 */
export function parseDelimitedFeed(rawText: string): Array<Record<string, string>> {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const counts = {
    ';': (headerLine.match(/;/g) ?? []).length,
    '\t': (headerLine.match(/\t/g) ?? []).length,
    ',': (headerLine.match(/,/g) ?? []).length,
  };
  const delimiter =
    counts[';'] >= counts['\t'] && counts[';'] >= counts[',']
      ? ';'
      : counts['\t'] >= counts[',']
        ? '\t'
        : ',';

  const headers = parseCsvLine(headerLine, delimiter).map((h) => h.toLowerCase().trim());
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i += 1) {
    const values = parseCsvLine(lines[i], delimiter);
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j += 1) {
      if (headers[j]) {
        obj[headers[j]] = values[j] ?? '';
      }
    }
    rows.push(obj);
  }
  return rows;
}

function pickField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const direct = row[key];
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    if (typeof direct === 'number' && Number.isFinite(direct)) return String(direct);
    const lowerKey = key.toLowerCase();
    const matchedKey = Object.keys(row).find((k) => k.toLowerCase() === lowerKey);
    if (matchedKey) {
      const val = row[matchedKey];
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    }
  }
  return '';
}

function normalizeAffiliateRow(
  row: Record<string, unknown>,
  fallbackStoreChain: string
): NormalizedAffiliateItem | null {
  const name = pickField(row, ['product_name', 'title', 'name', 'produktname', 'bezeichnung']);
  const price = parseEuroNumber(
    pickField(row, ['search_price', 'price', 'display_price', 'preis', 'store_price'])
  );
  if (!name || price === null) return null;

  const merchantName =
    pickField(row, ['merchant_name', 'store_chain', 'merchant', 'shop', 'händler']) ||
    fallbackStoreChain ||
    'Partner-Shop';

  const rawEan = pickField(row, ['ean', 'gtin', 'barcode', 'isbn']).replace(/\D/g, '');
  const merchantProductId = pickField(row, [
    'merchant_product_id',
    'aw_product_id',
    'sku',
    'id',
    'product_id',
  ]).replace(/[^a-zA-Z0-9_-]/g, '');

  const ean =
    rawEan.length >= 8 && rawEan.length <= 14
      ? rawEan
      : merchantProductId
        ? `${merchantName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${merchantProductId}`.slice(0, 32)
        : '';
  if (!ean) return null;

  const brand =
    pickField(row, ['brand_name', 'brand', 'marke', 'manufacturer']) || 'Markenprodukt';
  const rawCategory = pickField(row, [
    'merchant_category',
    'category_name',
    'category',
    'categories',
    'kategorie',
  ]);
  const packageSize =
    pickField(row, ['package_size', 'size', 'inhalt', 'menge', 'unit']) || 'Standardpackung';
  const imageUrl =
    pickField(row, ['merchant_image_url', 'aw_image_url', 'image_url', 'imageurl', 'bild']) ||
    null;
  const affiliateUrl =
    pickField(row, [
      'aw_deep_link',
      'merchant_deep_link',
      'producturl',
      'affiliate_url',
      'deep_link',
      'url',
      'link',
    ]) || null;
  const shippingCost =
    parseEuroNumber(
      pickField(row, ['delivery_cost', 'shipping_cost', 'shippingcosts', 'versandkosten'])
    ) ?? 0;
  const deliveryEtaLabel =
    pickField(row, ['delivery_time', 'delivery_eta', 'lieferzeit']) || '1–3 Werktage';

  return {
    ean,
    name: name.slice(0, 220),
    brand: brand.slice(0, 100),
    category: inferFeedCategory(rawCategory, name),
    packageSize: packageSize.slice(0, 80),
    imageUrl,
    price,
    shippingCost,
    affiliateUrl,
    merchantName: merchantName.slice(0, 60),
    deliveryEtaLabel: deliveryEtaLabel.slice(0, 60),
  };
}

async function fetchFeedPayload(feedUrl: string): Promise<string> {
  const res = await fetch(feedUrl, {
    headers: { 'User-Agent': 'PreisoFeedSync/1.0 (https://preiso.de)' },
  });
  if (!res.ok) {
    throw new Error(`Feed-Download fehlgeschlagen (HTTP ${res.status})`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (feedUrl.endsWith('.gz') || contentType.includes('gzip')) {
    const buf = Buffer.from(await res.arrayBuffer());
    return await new Promise<string>((resolve, reject) => {
      const gunzip = createGunzip();
      const chunks: Buffer[] = [];
      gunzip.on('data', (c: Buffer) => chunks.push(c));
      gunzip.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      gunzip.on('error', reject);
      gunzip.end(buf);
    });
  }
  return await res.text();
}

export async function importAffiliateFeed(
  pool: Pool,
  opts: {
    storeChain?: string;
    feedUrl?: string;
    csvText?: string;
    jsonItems?: Array<Record<string, unknown>>;
    feedId?: string;
  }
): Promise<{ importedProducts: number; importedOffers: number }> {
  await ensureFeedSchema(pool);
  const fallbackStore = (opts.storeChain ?? 'Partner-Shop').trim();

  let rawRows: Array<Record<string, unknown>> = [];
  if (Array.isArray(opts.jsonItems)) {
    rawRows = opts.jsonItems;
  } else {
    let text = opts.csvText ?? '';
    if (!text && opts.feedUrl) {
      text = await fetchFeedPayload(opts.feedUrl);
    }
    const trimmed = text.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as
        | Array<Record<string, unknown>>
        | { items?: Array<Record<string, unknown>>; products?: Array<Record<string, unknown>> };
      rawRows = Array.isArray(parsed) ? parsed : parsed.items ?? parsed.products ?? [];
    } else if (trimmed.length > 0) {
      rawRows = parseDelimitedFeed(trimmed);
    }
  }

  const normalized = rawRows
    .map((r) => normalizeAffiliateRow(r, fallbackStore))
    .filter((x): x is NormalizedAffiliateItem => Boolean(x));

  if (normalized.length === 0) {
    return { importedProducts: 0, importedOffers: 0 };
  }

  let importedProducts = 0;
  let importedOffers = 0;

  // Ensure store rows per merchant
  const merchantSlugMap = new Map<string, string>();
  for (const item of normalized) {
    if (!merchantSlugMap.has(item.merchantName)) {
      const slug = item.merchantName.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const storeId = `store-feed-${slug}-online`;
      merchantSlugMap.set(item.merchantName, storeId);
      await pool.query(
        `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address)
         VALUES ($1, $2, $3, 'online', NULL, 'Online', 'Offizieller Partner-Feed')
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, chain = EXCLUDED.chain`,
        [storeId, `${item.merchantName} Online`, item.merchantName]
      );
    }
  }

  for (const item of normalized) {
    const numericEan = /^\d+$/.test(item.ean);
    const prodId = numericEan ? `feed-${item.ean}` : `feed-${item.ean}`;
    const existing = await pool.query('SELECT id FROM products WHERE ean = $1 LIMIT 1', [item.ean]);
    const finalProductId = (existing.rows[0]?.id as string | undefined) ?? prodId;

    await pool.query(
      `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source, popularity_score)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'affiliate_feed', 900)
       ON CONFLICT (ean) DO UPDATE SET
         image_url = COALESCE(products.image_url, EXCLUDED.image_url),
         popularity_score = GREATEST(products.popularity_score, 900),
         updated_at = NOW()`,
      [
        finalProductId,
        item.ean,
        item.name,
        item.brand,
        item.category,
        item.packageSize,
        item.imageUrl,
      ]
    );
    importedProducts += 1;

    const storeId = merchantSlugMap.get(item.merchantName)!;
    const offerId = `feed-${storeId}-${finalProductId}`.slice(0, 120);
    await pool.query(
      `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source, delivery_eta_label, in_stock, affiliate_url)
       VALUES ($1, $2, $3, $4, $5, '', 'online_feed', $6, TRUE, $7)
       ON CONFLICT (id) DO UPDATE SET
         price = EXCLUDED.price,
         shipping_cost = EXCLUDED.shipping_cost,
         delivery_eta_label = EXCLUDED.delivery_eta_label,
         affiliate_url = EXCLUDED.affiliate_url,
         observed_at = NOW()`,
      [
        offerId,
        finalProductId,
        storeId,
        item.price,
        item.shippingCost,
        item.deliveryEtaLabel,
        item.affiliateUrl,
      ]
    );
    importedOffers += 1;
  }

  if (opts.feedId) {
    await pool.query(
      `UPDATE feed_sources
       SET last_synced_at = NOW(), last_imported_count = $2
       WHERE id = $1`,
      [opts.feedId, importedOffers]
    );
  }

  return { importedProducts, importedOffers };
}

export async function importProspektFeed(
  pool: Pool,
  opts: { items: ProspektOfferInput[]; feedId?: string }
): Promise<{ importedProducts: number; importedOffers: number }> {
  await ensureFeedSchema(pool);
  let importedProducts = 0;
  let importedOffers = 0;

  for (const item of opts.items) {
    if (!item.name || !item.chain || !Number.isFinite(item.price) || item.price <= 0) {
      continue;
    }
    const cleanEan = (item.ean ?? '').replace(/\D/g, '');
    let productId = item.productId;

    if (cleanEan.length >= 8) {
      const existing = await pool.query('SELECT id FROM products WHERE ean = $1 LIMIT 1', [
        cleanEan,
      ]);
      productId = (existing.rows[0]?.id as string | undefined) ?? `prospekt-${cleanEan}`;
      if (!existing.rows[0]) {
        await pool.query(
          `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source, popularity_score)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'prospekt_feed', 920)
           ON CONFLICT (ean) DO NOTHING`,
          [
            productId,
            cleanEan,
            item.name.slice(0, 220),
            (item.brand ?? 'Markenprodukt').slice(0, 100),
            item.category ?? inferFeedCategory('', item.name),
            (item.packageSize ?? 'Standardpackung').slice(0, 80),
            item.imageUrl ?? null,
          ]
        );
        importedProducts += 1;
      }
    } else if (!productId) {
      const fallbackByName = await pool.query(
        'SELECT id FROM products WHERE name ILIKE $1 LIMIT 1',
        [`%${item.name.trim()}%`]
      );
      if (fallbackByName.rows[0]) {
        productId = fallbackByName.rows[0].id as string;
      }
    }

    if (!productId) continue;

    const chainSlug = item.chain.toLowerCase().replace(/[^a-z0-9]/g, '-');
    const offerId = `chain-${productId}-${chainSlug}`.slice(0, 120);
    await pool.query(
      `INSERT INTO chain_offers (id, product_id, chain, price, unit_price_label, source, valid_until_label)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET
         price = EXCLUDED.price,
         unit_price_label = EXCLUDED.unit_price_label,
         valid_until_label = EXCLUDED.valid_until_label`,
      [
        offerId,
        productId,
        item.chain.trim(),
        Number(item.price.toFixed(2)),
        item.unitPriceLabel ?? '',
        item.source ?? 'prospekt',
        item.validUntilLabel ?? 'Aktuelle Woche',
      ]
    );
    importedOffers += 1;
  }

  if (opts.feedId) {
    await pool.query(
      `UPDATE feed_sources
       SET last_synced_at = NOW(), last_imported_count = $2
       WHERE id = $1`,
      [opts.feedId, importedOffers]
    );
  }

  return { importedProducts, importedOffers };
}
