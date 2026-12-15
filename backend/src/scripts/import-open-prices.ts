import readline from 'node:readline';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { createGunzip } from 'node:zlib';

import { hasDatabase } from '../config.js';
import { getPool } from '../db/pool.js';

const LOCATIONS_DUMP_URL = 'https://prices.openfoodfacts.org/data/locations.jsonl.gz';
const PRODUCTS_DUMP_URL = 'https://prices.openfoodfacts.org/data/products.jsonl.gz';
const PRICES_DUMP_URL = 'https://prices.openfoodfacts.org/data/prices.jsonl.gz';

interface DumpLocation {
  id: number;
  osm_name?: string | null;
  osm_brand?: string | null;
  osm_address_city?: string | null;
  osm_address_postcode?: string | null;
  osm_address_country_code?: string | null;
  osm_lat?: number | null;
  osm_lon?: number | null;
}

interface DumpProduct {
  id: number;
  code?: string | null;
  product_name?: string | null;
  brands?: string | null;
  quantity?: string | null;
  image_url?: string | null;
  categories_tags?: string[] | null;
}

interface DumpPriceLine {
  id: number;
  location_id?: number | null;
  product?: number | null;
  product_code?: string | null;
  product_name?: string | null;
  price?: number | string | null;
  currency?: string | null;
  date?: string | null;
  type?: string | null;
  proof?: number | { type?: string | null } | null;
}

const KNOWN_CHAINS: Array<{ match: string[]; chain: string; storeType: string }> = [
  { match: ['lidl'], chain: 'Lidl', storeType: 'discount' },
  { match: ['aldi'], chain: 'ALDI', storeType: 'discount' },
  { match: ['netto'], chain: 'Netto', storeType: 'discount' },
  { match: ['penny'], chain: 'Penny', storeType: 'discount' },
  { match: ['norma'], chain: 'Norma', storeType: 'discount' },
  { match: ['rewe'], chain: 'REWE', storeType: 'supermarket' },
  { match: ['edeka', 'e-center', 'marktkauf'], chain: 'EDEKA', storeType: 'supermarket' },
  { match: ['kaufland'], chain: 'Kaufland', storeType: 'supermarket' },
  { match: ['tegut'], chain: 'tegut', storeType: 'supermarket' },
  { match: ['dm ', 'dm-drogerie', 'dm drogerie', 'dm-markt'], chain: 'dm', storeType: 'drugstore' },
  { match: ['rossmann'], chain: 'Rossmann', storeType: 'drugstore' },
  { match: ['müller', 'mueller'], chain: 'Müller', storeType: 'drugstore' },
  { match: ['obi'], chain: 'OBI', storeType: 'hardware' },
  { match: ['bauhaus'], chain: 'BAUHAUS', storeType: 'hardware' },
  { match: ['hornbach'], chain: 'HORNBACH', storeType: 'hardware' },
  { match: ['toom'], chain: 'toom', storeType: 'hardware' },
];

function classifyStore(
  rawName: string,
  rawBrand?: string | null
): { chain: string; storeType: string } | null {
  const hay = ` ${rawName.toLowerCase()} ${(rawBrand ?? '').toLowerCase()} `;
  for (const spec of KNOWN_CHAINS) {
    if (
      spec.match.some(
        (kw) => hay.includes(kw) || rawName.toLowerCase().startsWith(kw.trim())
      )
    ) {
      return { chain: spec.chain, storeType: spec.storeType };
    }
  }
  return null;
}

function inferCategoryFromTags(tags?: string[] | null, name = ''): string {
  const joined = `${(tags ?? []).join(' ')} ${name}`.toLowerCase();
  if (
    joined.includes('beverage') ||
    joined.includes('drink') ||
    joined.includes('beer') ||
    joined.includes('water') ||
    joined.includes('juice') ||
    joined.includes('soda') ||
    joined.includes('coffee')
  ) {
    return 'Getränke';
  }
  if (joined.includes('cosmetic') || joined.includes('shampoo') || joined.includes('hygiene')) {
    return 'Drogerie';
  }
  if (joined.includes('clean') || joined.includes('detergent') || joined.includes('household')) {
    return 'Haushalt';
  }
  return 'Lebensmittel';
}

async function streamJsonlGz<T>(
  url: string,
  onRow: (row: T) => Promise<void> | void
): Promise<void> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'PreisoOpenPricesBulk/1.0 (https://preiso.de)' },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Download fehlgeschlagen (${url}): HTTP ${res.status}`);
  }
  const rs = Readable.fromWeb(res.body as unknown as NodeWebReadableStream);
  const gz = createGunzip();
  rs.pipe(gz);
  const rl = readline.createInterface({ input: gz, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      await onRow(JSON.parse(trimmed) as T);
    } catch {
      // Skip malformed line
    }
  }
}

interface BatchPriceRow {
  ean: string;
  productId: string;
  name: string;
  brand: string;
  category: string;
  packageSize: string;
  imageUrl: string | null;
  offerId: string;
  storeId: string;
  chain: string;
  price: number;
  source: string;
  observedAt: string | null;
}

async function flushPriceRows(rows: BatchPriceRow[]): Promise<{ products: number; offers: number }> {
  if (rows.length === 0) return { products: 0, offers: 0 };
  const pool = getPool();

  const byEan = new Map<string, BatchPriceRow>();
  for (const r of rows) {
    if (r.name.length >= 2) {
      byEan.set(r.ean, r);
    }
  }
  const prodList = Array.from(byEan.values());

  if (prodList.length > 0) {
    await pool.query(
      `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source, popularity_score)
       SELECT u.id, u.ean, u.name, u.brand, u.category, u.package_size, u.image_url, 'openprices', 650
       FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]
       ) AS u(id, ean, name, brand, category, package_size, image_url)
       ON CONFLICT (ean) DO UPDATE SET
         popularity_score = GREATEST(products.popularity_score, 650),
         image_url = COALESCE(products.image_url, EXCLUDED.image_url)`,
      [
        prodList.map((p) => p.productId),
        prodList.map((p) => p.ean),
        prodList.map((p) => p.name),
        prodList.map((p) => p.brand),
        prodList.map((p) => p.category),
        prodList.map((p) => p.packageSize),
        prodList.map((p) => p.imageUrl),
      ]
    );
  }

  const allEans = Array.from(new Set(rows.map((r) => r.ean)));
  const resolved = await pool.query('SELECT id, ean FROM products WHERE ean = ANY($1::text[])', [
    allEans,
  ]);
  const eanToId = new Map(resolved.rows.map((r) => [r.ean as string, r.id as string]));

  const offerMap = new Map<string, BatchPriceRow & { canonicalProductId: string }>();
  const chainMap = new Map<
    string,
    BatchPriceRow & { canonicalProductId: string; chainOfferId: string }
  >();

  for (const r of rows) {
    const pid = eanToId.get(r.ean);
    if (!pid) continue;
    const item = { ...r, canonicalProductId: pid };
    offerMap.set(r.offerId, item);
    const chId = `chain-${pid}-${r.chain.toLowerCase().replace(/[^a-z0-9]/g, '-')}`.slice(0, 120);
    chainMap.set(chId, { ...item, chainOfferId: chId });
  }

  const offers = Array.from(offerMap.values());
  if (offers.length > 0) {
    await pool.query(
      `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source, observed_at)
       SELECT u.id, u.product_id, u.store_id, u.price, 0, 'Open Prices', u.source, COALESCE(u.observed_at::timestamptz, NOW())
       FROM UNNEST($1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[], $6::text[])
         AS u(id, product_id, store_id, price, source, observed_at)
       ON CONFLICT (id) DO UPDATE SET price = EXCLUDED.price`,
      [
        offers.map((o) => o.offerId),
        offers.map((o) => o.canonicalProductId),
        offers.map((o) => o.storeId),
        offers.map((o) => o.price),
        offers.map((o) => o.source),
        offers.map((o) => o.observedAt),
      ]
    );
  }

  const chains = Array.from(chainMap.values());
  if (chains.length > 0) {
    await pool.query(
      `INSERT INTO chain_offers (id, product_id, chain, price, unit_price_label, source, valid_until_label)
       SELECT u.id, u.product_id, u.chain, u.price, 'Open Prices (DE)', u.source,
              CASE WHEN u.observed_at IS NOT NULL THEN 'Kassenbon ' || LEFT(u.observed_at, 10) ELSE 'Kassenbon DE' END
       FROM UNNEST($1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[], $6::text[])
         AS u(id, product_id, chain, price, source, observed_at)
       ON CONFLICT (id) DO UPDATE SET
         price = EXCLUDED.price,
         valid_until_label = EXCLUDED.valid_until_label`,
      [
        chains.map((c) => c.chainOfferId),
        chains.map((c) => c.canonicalProductId),
        chains.map((c) => c.chain),
        chains.map((c) => c.price),
        chains.map((c) => c.source),
        chains.map((c) => c.observedAt),
      ]
    );
  }

  return { products: prodList.length, offers: offers.length };
}

async function main() {
  if (!hasDatabase()) {
    console.error('DATABASE_URL fehlt in backend/.env.');
    process.exit(1);
  }

  const pool = getPool();
  const germanLocations = new Map<
    number,
    { loc: DumpLocation; chain: string; storeType: string }
  >();

  console.log('1/3 Lade Open-Prices locations.jsonl.gz für Deutschland...');
  await streamJsonlGz<DumpLocation>(LOCATIONS_DUMP_URL, (loc) => {
    if ((loc.osm_address_country_code ?? '').toUpperCase() !== 'DE') return;
    const spec = classifyStore(loc.osm_name ?? '', loc.osm_brand);
    if (!spec) return;
    germanLocations.set(loc.id, { loc, chain: spec.chain, storeType: spec.storeType });
  });

  console.log(`Gefunden: ${germanLocations.size} deutsche Ketten-Filialen in Open Prices.`);

  const storeEntries = Array.from(germanLocations.values());
  for (let i = 0; i < storeEntries.length; i += 200) {
    const chunk = storeEntries.slice(i, i + 200);
    await pool.query(
      `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address, location)
       SELECT u.id, u.name, u.chain, u.store_type, u.postal_code, u.city, u.address,
              CASE WHEN u.lon IS NOT NULL AND u.lat IS NOT NULL
                   THEN ST_SetSRID(ST_MakePoint(u.lon, u.lat), 4326)::geography
                   ELSE NULL END
       FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::double precision[], $9::double precision[]
       ) AS u(id, name, chain, store_type, postal_code, city, address, lon, lat)
       ON CONFLICT (id) DO UPDATE SET
         chain = EXCLUDED.chain,
         postal_code = COALESCE(EXCLUDED.postal_code, stores.postal_code),
         city = COALESCE(EXCLUDED.city, stores.city)`,
      [
        chunk.map((c) => `op-loc-${c.loc.id}`),
        chunk.map((c) => c.loc.osm_name || c.chain),
        chunk.map((c) => c.chain),
        chunk.map((c) => c.storeType),
        chunk.map((c) => c.loc.osm_address_postcode ?? null),
        chunk.map((c) => c.loc.osm_address_city ?? 'Deutschland'),
        chunk.map((c) =>
          c.loc.osm_address_city
            ? `${c.loc.osm_name || c.chain} ${c.loc.osm_address_city}`
            : c.loc.osm_name || c.chain
        ),
        chunk.map((c) => (Number.isFinite(c.loc.osm_lon) ? Number(c.loc.osm_lon) : null)),
        chunk.map((c) => (Number.isFinite(c.loc.osm_lat) ? Number(c.loc.osm_lat) : null)),
      ]
    );
  }

  console.log('2/3 Lade Open-Prices products.jsonl.gz Metadaten...');
  const productMetaById = new Map<number, DumpProduct>();
  const productMetaByCode = new Map<string, DumpProduct>();
  await streamJsonlGz<DumpProduct>(PRODUCTS_DUMP_URL, (prod) => {
    if (prod.id) productMetaById.set(prod.id, prod);
    const cleanCode = (prod.code ?? '').replace(/\D/g, '');
    if (cleanCode.length >= 8) productMetaByCode.set(cleanCode, prod);
  });
  console.log(`Geladen: ${productMetaById.size} Produkt-Metadaten.`);

  console.log('3/3 Streame Open-Prices prices.jsonl.gz für alle deutschen Ketten-Filialen...');
  let buffer: BatchPriceRow[] = [];
  let totalOffers = 0;
  let scannedPrices = 0;

  await streamJsonlGz<DumpPriceLine>(PRICES_DUMP_URL, async (item) => {
    scannedPrices += 1;
    if (!item.location_id) return;
    const match = germanLocations.get(item.location_id);
    if (!match) return;
    const numPrice = Number(item.price);
    if (
      item.currency !== 'EUR' ||
      !Number.isFinite(numPrice) ||
      numPrice <= 0 ||
      numPrice > 2000
    ) {
      return;
    }
    const cleanEan = (item.product_code ?? '').replace(/\D/g, '');
    if (cleanEan.length < 8 || cleanEan.length > 14) return;

    const meta =
      (typeof item.product === 'number' ? productMetaById.get(item.product) : undefined) ??
      productMetaByCode.get(cleanEan);
    const rawName = (meta?.product_name || item.product_name || '').trim();
    const brand = (meta?.brands ?? match.chain).split(',')[0]?.trim() || match.chain;
    const pkgSize = (meta?.quantity ?? '').trim() || 'Standardpackung';
    const cat = inferCategoryFromTags(meta?.categories_tags, rawName);
    const offerSource = item.type === 'RECEIPT' ? 'community_bon' : 'community_scan';

    buffer.push({
      ean: cleanEan,
      productId: `op-${cleanEan}`,
      name: rawName.slice(0, 220),
      brand: brand.slice(0, 100),
      category: cat,
      packageSize: pkgSize.slice(0, 80),
      imageUrl: meta?.image_url ?? null,
      offerId: `op-price-${item.id}`,
      storeId: `op-loc-${item.location_id}`,
      chain: match.chain,
      price: Number(numPrice.toFixed(2)),
      source: offerSource,
      observedAt: item.date ?? null,
    });

    if (buffer.length >= 1000) {
      const toFlush = buffer;
      buffer = [];
      const res = await flushPriceRows(toFlush);
      totalOffers += res.offers;
      console.log(`Gestreamte Preise: ${scannedPrices} · Importierte DE-Preise: ${totalOffers}...`);
    }
  });

  if (buffer.length > 0) {
    const res = await flushPriceRows(buffer);
    totalOffers += res.offers;
  }

  const stats = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM products) AS products_count,
       (SELECT COUNT(DISTINCT product_id)::int FROM (SELECT product_id FROM price_offers UNION SELECT product_id FROM chain_offers) t) AS priced_products_count,
       (SELECT COUNT(*)::int FROM price_offers) AS price_offers_count,
       (SELECT COUNT(*)::int FROM chain_offers) AS chain_offers_count`
  );
  console.log(
    'Open Prices DE Dump abgeschlossen:',
    JSON.stringify({ totalOffers, ...stats.rows[0] }, null, 2)
  );
  await pool.end();
}

main().catch((err) => {
  console.error('Open Prices Import fehlgeschlagen:', err);
  process.exit(1);
});
