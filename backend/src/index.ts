import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { config, getActiveAiProvider, hasDatabase } from './config.js';
import { getPool } from './db/pool.js';
import { embedTexts, parseReceiptImage, parseShoppingListText } from './services/ai.js';
import {
  ensureFeedSchema,
  importAffiliateFeed,
  importProspektFeed,
  type ProspektOfferInput,
} from './services/feed-importer.js';
import {
  ensureNearbyStoresDiscovered,
  resolveGermanPostalCode,
  type ResolvedPostalLocation,
} from './services/location.js';
import {
  checkPricePlausibilityAgainstMedian,
  hasSuspiciousOrJunkText,
  isReceiptNonProductLine,
  moderateContactMessageWithAi,
  moderatePriceReportWithAi,
} from './services/moderation.js';
import { searchProductsByEmbedding, searchProductsByVector } from './services/vector-search.js';

interface RawProductRow {
  id: string;
  ean: string;
  name: string;
  brand: string;
  category: string;
  package_size: string;
  image_url: string | null;
}

const STORE_PRIVATE_LABEL_BRANDS: Record<string, string[]> = {
  lidl: [
    'lidl',
    'milbona',
    'tastino',
    'maître jean pierre',
    'gräfschaftler',
    'cien',
    'solevita',
    'freeway',
    'bellarom',
    'mister choc',
    'crownfield',
    'combino',
    'freshona',
    'dulano',
    'pikok',
    'w5',
    'parkside',
    'silvercrest',
    'lupilu',
    'crivit',
    'alesto',
    'fin carré',
    'chef select',
    'sondey',
    'ocean sea',
    'italiamo',
    'mcennedy',
    'my best veggie',
  ],
  rewe: ['rewe', 'ja!', 'beste wahl', 'feine welt', 'today', 'wilhelm brandenburg', 'vivess'],
  kaufland: [
    'kaufland',
    'k-classic',
    'k-bio',
    'k-take it veggie',
    'k-free',
    'k-purland',
    'bevola',
    'switch on',
    'kuniboo',
  ],
  edeka: ['edeka', 'gut & günstig', 'gut&günstig', 'elkos', 'herzstücke', 'naturkind'],
  aldi: [
    'aldi',
    'milsani',
    'moser roth',
    'choceur',
    'gut bio',
    'tandil',
    'lacura',
    "rio d'oro",
    'river',
    'goldähren',
    'trader joe',
    'medion',
    'workzone',
    'crane',
    'sun snacks',
    'barissimo',
  ],
  netto: [
    'netto',
    'netto md',
    'netto marken-discount',
    'gutes land',
    'biobio',
    'beste ernte',
    'clarkys',
    'viva vital',
    'kinderland',
    'botanica',
    'dreimaster',
    'backfee',
    'korn mühle',
    'forno buono',
    'mundo',
    'premio',
    'gut & günstig',
  ],
  dm: [
    'dm',
    'dmbio',
    'balea',
    'alverde',
    'denkmit',
    'profissimo',
    'babylove',
    'mivolis',
    'sundance',
    'ebelin',
    'saubär',
    'das gesunde plus',
  ],
  rossmann: [
    'rossmann',
    'isana',
    'enerbio',
    'domol',
    'altapharma',
    'babydream',
    'alterra',
    'sunozon',
    'alouette',
  ],
  mediamarkt: ['mediamarkt', 'ok.', 'koenic', 'peaq', 'isy'],
  saturn: ['saturn', 'ok.', 'koenic', 'peaq', 'isy'],
  obi: ['obi', 'lux', 'lux-tools', 'cmi', 'alpina', 'bosch', 'makita', 'kärcher', 'gardena', 'tesa', 'wd-40', 'pattex'],
  bauhaus: ['bauhaus', 'wisent', 'alpha tools', 'swingcolor', 'proklima', 'probau', 'gardol', 'alpina', 'makita', 'bosch', 'kärcher'],
  hornbach: ['hornbach', 'pattex', 'alpina', 'makita', 'kärcher', 'gardena', 'wd-40', 'tesa'],
  toom: ['toom', 'alpina', 'bosch', 'gardena', 'pattex'],
  amazon: ['amazon', 'amazon basics'],
};

function normalizeTargetStore(targetStore?: string | null): string | null {
  const clean = (targetStore ?? '').trim();
  if (!clean || clean.toLowerCase() === 'alle' || clean.toLowerCase() === 'smart-split') {
    return null;
  }
  return clean;
}

function getStoreBrandKeywords(targetStore?: string | null): string[] {
  const clean = normalizeTargetStore(targetStore);
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const matchedKey = Object.keys(STORE_PRIVATE_LABEL_BRANDS).find(
    (k) => lower === k || lower.includes(k) || k.includes(lower)
  );
  const brands = matchedKey ? STORE_PRIVATE_LABEL_BRANDS[matchedKey] : [lower];
  return Array.from(new Set([lower, ...brands]));
}

function matchesStorePrivateLabel(brand: string, name: string, targetStore?: string | null): boolean {
  const keywords = getStoreBrandKeywords(targetStore);
  if (keywords.length === 0) return false;
  const hay = `${brand} ${name}`.toLowerCase();
  return keywords.some((kw) => hay.includes(kw));
}

function hasOfferAtStore(
  offers: Array<{ storeName?: unknown }>,
  targetStore?: string | null
): boolean {
  const clean = normalizeTargetStore(targetStore);
  if (!clean) return false;
  const targetLower = clean.toLowerCase();
  return offers.some((o) => {
    const s = String(o.storeName ?? '').toLowerCase();
    return s === targetLower || s.includes(targetLower) || targetLower.includes(s);
  });
}

function scoreCandidateForTargetStore<
  T extends { brand: string; name: string; offers: Array<{ storeName?: unknown }> },
>(item: T, targetStore?: string | null): number {
  const clean = normalizeTargetStore(targetStore);
  if (!clean) {
    return item.offers.length > 0 ? 1 : 0;
  }
  let score = 0;
  if (hasOfferAtStore(item.offers, clean)) score += 100;
  if (matchesStorePrivateLabel(item.brand, item.name, clean)) score += 50;
  if (item.offers.length > 0) score += 10;
  return score;
}

function appendPricedWhereClause(
  params: Array<string | number | string[]>,
  whereClauses: string[],
  userLocation?: ResolvedPostalLocation | null,
  radiusKm = 10
) {
  if (userLocation) {
    params.push(userLocation.lng);
    const lngParam = `$${params.length}`;
    params.push(userLocation.lat);
    const latParam = `$${params.length}`;
    params.push(radiusKm * 1000);
    const radiusParam = `$${params.length}`;
    params.push(userLocation.postalCode);
    const plzParam = `$${params.length}`;

    whereClauses.push(`(
      EXISTS (
        SELECT 1 FROM price_offers po
        JOIN stores s ON s.id = po.store_id
        WHERE po.product_id = p.id
          AND (
            s.store_type = 'online'
            OR (s.location IS NOT NULL AND ST_DWithin(s.location, ST_SetSRID(ST_MakePoint(${lngParam}, ${latParam}), 4326)::geography, ${radiusParam}))
            OR (s.location IS NULL AND s.postal_code = ${plzParam})
          )
      )
      OR EXISTS (
        SELECT 1 FROM chain_offers co
        JOIN stores s ON LOWER(s.chain) = LOWER(co.chain)
        WHERE co.product_id = p.id
          AND s.store_type <> 'online'
          AND s.location IS NOT NULL
          AND ST_DWithin(s.location, ST_SetSRID(ST_MakePoint(${lngParam}, ${latParam}), 4326)::geography, ${radiusParam})
      )
    )`);
    return;
  }

  whereClauses.push(
    `(EXISTS (SELECT 1 FROM price_offers po WHERE po.product_id = p.id) OR EXISTS (SELECT 1 FROM chain_offers co WHERE co.product_id = p.id))`
  );
}

async function countMatchingProducts(
  pool: ReturnType<typeof getPool>,
  opts: {
    q: string;
    category: string;
    onlyPriced?: boolean;
    userLocation?: ResolvedPostalLocation | null;
    radiusKm?: number;
  }
): Promise<number> {
  const { q, category, onlyPriced = true, userLocation, radiusKm = 10 } = opts;
  const params: Array<string | number | string[]> = [];
  const whereClauses: string[] = [];

  if (category && category !== 'Alle') {
    params.push(category);
    whereClauses.push(`p.category = $${params.length}`);
  }
  if (q) {
    params.push(q);
    const qParam = `$${params.length}`;
    whereClauses.push(
      `(p.ean = ${qParam} OR p.search_vector @@ websearch_to_tsquery('german', ${qParam}) OR p.name ILIKE '%' || ${qParam} || '%' OR p.brand ILIKE '%' || ${qParam} || '%')`
    );
  }
  if (onlyPriced) {
    appendPricedWhereClause(params, whereClauses, userLocation, radiusKm);
  }
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const res = await pool.query(`SELECT COUNT(*)::int AS total FROM products p ${whereSql}`, params);
  return Number(res.rows[0]?.total ?? 0);
}

async function queryMatchingProducts(
  pool: ReturnType<typeof getPool>,
  opts: {
    q: string;
    category: string;
    limit: number;
    offset?: number;
    targetStore?: string | null;
    onlyPriced?: boolean;
    userLocation?: ResolvedPostalLocation | null;
    radiusKm?: number;
  }
): Promise<RawProductRow[]> {
  const {
    q,
    category,
    limit,
    offset = 0,
    onlyPriced = true,
    userLocation,
    radiusKm = 10,
  } = opts;
  const targetStore = normalizeTargetStore(opts.targetStore);
  const brandPatterns = getStoreBrandKeywords(targetStore).map((kw) => `%${kw}%`);
  const params: Array<string | number | string[]> = [];
  const whereClauses: string[] = [];

  if (category && category !== 'Alle') {
    params.push(category);
    whereClauses.push(`p.category = $${params.length}`);
  }

  let qParam = '';
  if (q) {
    params.push(q);
    qParam = `$${params.length}`;
    whereClauses.push(
      `(p.ean = ${qParam} OR p.search_vector @@ websearch_to_tsquery('german', ${qParam}) OR p.name ILIKE '%' || ${qParam} || '%' OR p.brand ILIKE '%' || ${qParam} || '%')`
    );
  }

  if (onlyPriced) {
    appendPricedWhereClause(params, whereClauses, userLocation, radiusKm);
  }

  let storeOrderSql = '';
  if (targetStore) {
    params.push(targetStore);
    const storeParam = `$${params.length}`;
    params.push(brandPatterns);
    const patternsParam = `$${params.length}`;
    storeOrderSql = `
       (EXISTS (SELECT 1 FROM chain_offers co WHERE co.product_id = p.id AND LOWER(co.chain) = LOWER(${storeParam}))
        OR EXISTS (SELECT 1 FROM price_offers po JOIN stores s ON s.id = po.store_id WHERE po.product_id = p.id AND (LOWER(COALESCE(s.chain, '')) = LOWER(${storeParam}) OR s.name ILIKE '%' || ${storeParam} || '%')))::int DESC,
       (LOWER(p.brand) LIKE ANY(${patternsParam}::text[]) OR LOWER(p.name) LIKE ANY(${patternsParam}::text[]))::int DESC,`;
  }

  params.push(limit);
  const limitParam = `$${params.length}`;
  params.push(offset);
  const offsetParam = `$${params.length}`;
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const orderSql = qParam
    ? `ORDER BY (p.ean = ${qParam})::int DESC,${storeOrderSql}
       (EXISTS (SELECT 1 FROM price_offers po WHERE po.product_id = p.id) OR EXISTS (SELECT 1 FROM chain_offers co WHERE co.product_id = p.id))::int DESC,
       p.popularity_score DESC,
       p.updated_at DESC`
    : `ORDER BY${storeOrderSql}
       (EXISTS (SELECT 1 FROM price_offers po WHERE po.product_id = p.id) OR EXISTS (SELECT 1 FROM chain_offers co WHERE co.product_id = p.id))::int DESC,
       p.popularity_score DESC,
       p.updated_at DESC`;

  const productResult = await pool.query(
    `SELECT p.id, p.ean, p.name, p.brand, p.category, p.package_size, p.image_url
     FROM products p
     ${whereSql}
     ${orderSql}
     LIMIT ${limitParam}
     OFFSET ${offsetParam}`,
    params
  );

  const productRows = [...(productResult.rows as RawProductRow[])];

  if (offset === 0 && q.length >= 2 && productRows.length < Math.min(8, limit) && getActiveAiProvider()) {
    const existingIds = new Set(productRows.map((r) => r.id));
    const vectorHits = await searchProductsByVector(pool, q, Math.min(16, limit * 2), 0.58);
    const candidateHits = vectorHits.filter(
      (hit) => !(category && category !== 'Alle' && hit.category !== category) && !existingIds.has(hit.id)
    );
    if (candidateHits.length > 0) {
      let allowedIds = new Set(candidateHits.map((h) => h.id));
      if (onlyPriced) {
        const vParams: Array<string | number | string[]> = [candidateHits.map((h) => h.id)];
        const vWhere = [`p.id = ANY($1::text[])`];
        appendPricedWhereClause(vParams, vWhere, userLocation, radiusKm);
        const pricedVectorRes = await pool.query(
          `SELECT p.id FROM products p WHERE ${vWhere.join(' AND ')}`,
          vParams
        );
        allowedIds = new Set(pricedVectorRes.rows.map((r) => String(r.id)));
      }
      for (const hit of candidateHits) {
        if (!allowedIds.has(hit.id)) continue;
        existingIds.add(hit.id);
        productRows.push({
          id: hit.id,
          ean: hit.ean,
          name: hit.name,
          brand: hit.brand,
          category: hit.category,
          package_size: hit.packageSize,
          image_url: hit.imageUrl ?? null,
        });
      }
    }
  }

  return productRows.slice(0, limit);
}

async function enrichProductsWithOffers(
  pool: ReturnType<typeof getPool>,
  productRows: RawProductRow[],
  userLocation: ResolvedPostalLocation | null,
  radiusKm: number
) {
  if (productRows.length === 0) return [];

  const productIds = productRows.map((r) => r.id);
  const offersResult = userLocation
    ? await pool.query(
        `SELECT po.id, po.product_id, po.price, po.shipping_cost, po.unit_price_label,
                po.source, po.delivery_eta_label, po.in_stock, po.observed_at, po.affiliate_url,
                s.name AS store_name, s.chain, s.store_type, s.postal_code, s.city, s.address,
                CASE
                  WHEN s.store_type = 'online' THEN NULL
                  WHEN s.location IS NOT NULL THEN ROUND((ST_Distance(s.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) / 1000.0)::numeric, 1)::float
                  ELSE 0.8
                END AS distance_km
         FROM price_offers po
         JOIN stores s ON s.id = po.store_id
         WHERE po.product_id = ANY($1::text[])
           AND (
             s.store_type = 'online'
             OR (s.location IS NOT NULL AND ST_DWithin(s.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4))
             OR (s.location IS NULL AND s.postal_code = $5)
           )
         ORDER BY (po.price + po.shipping_cost) ASC`,
        [productIds, userLocation.lng, userLocation.lat, radiusKm * 1000, userLocation.postalCode]
      )
    : await pool.query(
        `SELECT po.id, po.product_id, po.price, po.shipping_cost, po.unit_price_label,
                po.source, po.delivery_eta_label, po.in_stock, po.observed_at, po.affiliate_url,
                s.name AS store_name, s.chain, s.store_type, s.postal_code, s.city, s.address,
                CASE WHEN s.store_type = 'online' THEN NULL ELSE 1.5 END AS distance_km
         FROM price_offers po
         JOIN stores s ON s.id = po.store_id
         WHERE po.product_id = ANY($1::text[])
         ORDER BY (po.price + po.shipping_cost) ASC`,
        [productIds]
      );

  const offersByProduct = new Map<string, Array<Record<string, unknown>>>();
  const seenChainPerProduct = new Set<string>();

  for (const row of offersResult.rows) {
    const pid = row.product_id as string;
    const chainKey = `${pid}::${String(row.chain || row.store_name).toLowerCase()}`;
    if (seenChainPerProduct.has(chainKey)) {
      continue;
    }
    seenChainPerProduct.add(chainKey);
    const list = offersByProduct.get(pid) ?? [];
    const distKm = row.distance_km === null ? null : Number(row.distance_km);
    list.push({
      id: row.id,
      storeName: row.chain || row.store_name,
      branchLabel:
        row.store_type === 'online'
          ? `Online · ${row.delivery_eta_label ?? 'Versand'}`
          : `${row.city ?? 'Vor Ort'} · PLZ ${row.postal_code ?? ''} · ${distKm !== null ? `${distKm.toFixed(1).replace('.', ',')} km` : ''}`,
      storeType: row.store_type,
      distanceKm: distKm,
      price: Number(row.price),
      shippingCost: Number(row.shipping_cost),
      unitPriceLabel: row.unit_price_label || '',
      source: row.source,
      freshnessLabel: 'Neon Live-Preis',
      deliveryEtaLabel: row.delivery_eta_label ?? undefined,
      affiliateUrl: (row.affiliate_url as string | null | undefined) ?? undefined,
      inStock: Boolean(row.in_stock),
    });
    offersByProduct.set(pid, list);
  }

  if (userLocation) {
    const chainOffersResult = await pool.query(
      `WITH nearest_chain_stores AS (
         SELECT DISTINCT ON (s.chain)
           s.id, s.name, s.chain, s.store_type, s.postal_code, s.city, s.address,
           ROUND((ST_Distance(s.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) / 1000.0)::numeric, 1)::float AS distance_km
         FROM stores s
         WHERE s.store_type <> 'online'
           AND s.location IS NOT NULL
           AND ST_DWithin(s.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4)
         ORDER BY s.chain, ST_Distance(s.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) ASC
       )
       SELECT co.id, co.product_id, co.price, co.unit_price_label, co.source, co.valid_until_label,
              ncs.name AS store_name, ncs.chain, ncs.store_type, ncs.postal_code, ncs.city, ncs.address, ncs.distance_km
       FROM chain_offers co
       JOIN nearest_chain_stores ncs ON LOWER(ncs.chain) = LOWER(co.chain)
       WHERE co.product_id = ANY($1::text[])
       ORDER BY co.price ASC`,
      [productIds, userLocation.lng, userLocation.lat, radiusKm * 1000]
    );

    for (const row of chainOffersResult.rows) {
      const pid = row.product_id as string;
      const chainName = String(row.chain || row.store_name);
      const chainKey = `${pid}::${chainName.toLowerCase()}`;
      if (seenChainPerProduct.has(chainKey)) {
        continue;
      }
      seenChainPerProduct.add(chainKey);

      const distKm = Number(row.distance_km);
      const list = offersByProduct.get(pid) ?? [];
      list.push({
        id: `${row.id}-${row.postal_code ?? 'loc'}`,
        storeName: chainName,
        branchLabel: `${row.city ?? 'Vor Ort'} (${row.postal_code ?? ''}) · ${distKm.toFixed(1).replace('.', ',')} km`,
        storeType: row.store_type,
        distanceKm: distKm,
        price: Number(row.price),
        shippingCost: 0,
        unitPriceLabel: row.unit_price_label || '',
        source: row.source,
        freshnessLabel: 'Ketten-Prospektpreis (Filiale vor Ort)',
        validUntilLabel: row.valid_until_label ?? undefined,
        inStock: true,
      });
      offersByProduct.set(pid, list);
    }
  }

  for (const [, list] of offersByProduct) {
    list.sort(
      (a, b) =>
        Number(a.price) + Number(a.shippingCost) - (Number(b.price) + Number(b.shippingCost))
    );
  }

  return productRows.map((row) => ({
    id: row.id,
    ean: row.ean,
    name: row.name,
    brand: row.brand,
    category: row.category,
    packageSize: row.package_size,
    imageUrl: row.image_url ?? undefined,
    offers: offersByProduct.get(row.id) ?? [],
  }));
}

const app = new Hono();

app.use('*', cors());

app.onError((err, c) => {
  console.error('[preiso-backend] Unhandled route error:', err);
  return c.json(
    { error: 'Serverfehler bei der Verarbeitung. Bitte kurz warten und erneut versuchen.' },
    500
  );
});

app.get('/', async (c) => {
  try {
    const htmlPath = path.resolve(process.cwd(), 'public', 'landing.html');
    if (fs.existsSync(htmlPath)) {
      return c.html(fs.readFileSync(htmlPath, 'utf8'));
    }
  } catch {
    // Fall back to static CDN asset when serverless bundle omits public/
  }
  const host = c.req.header('x-forwarded-host') || c.req.header('host');
  if (host) {
    const proto = c.req.header('x-forwarded-proto') || 'https';
    try {
      const res = await fetch(`${proto}://${host}/landing`);
      if (res.ok) {
        return c.html(await res.text());
      }
    } catch {
      // Fall through to redirect
    }
  }
  return c.redirect('/landing', 302);
});

app.get('/health', async (c) => {
  let dbConnected = false;
  let productsCount = 0;
  let embeddedProductsCount = 0;

  if (hasDatabase()) {
    try {
      const pool = getPool();
      const counts = await pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(embedding)::int AS embedded
         FROM products`
      );
      dbConnected = true;
      productsCount = Number(counts.rows[0]?.total ?? 0);
      embeddedProductsCount = Number(counts.rows[0]?.embedded ?? 0);
    } catch {
      dbConnected = false;
    }
  }

  return c.json({
    ok: true,
    service: 'preiso-backend',
    neonConfigured: hasDatabase(),
    neonConnected: dbConnected,
    pgvectorEnabled: dbConnected,
    productsCount,
    embeddedProductsCount,
    aiProvider: getActiveAiProvider(),
  });
});

app.get('/api/location', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const plz = (c.req.query('plz') ?? '').trim();
  const pool = getPool();
  const location = await resolveGermanPostalCode(pool, plz);
  return c.json({ location });
});

app.get('/api/location/auto', async (c) => {
  if (!hasDatabase()) {
    return c.json({ location: null });
  }
  const pool = getPool();

  const headerCountry = (c.req.header('x-vercel-ip-country') ?? '').toUpperCase().trim();
  const headerPlz = (c.req.header('x-vercel-ip-postal-code') ?? '').replace(/\D/g, '').slice(0, 5);
  const queryLat = Number(c.req.query('lat'));
  const queryLng = Number(c.req.query('lng'));
  const headerLat = Number(c.req.header('x-vercel-ip-latitude'));
  const headerLng = Number(c.req.header('x-vercel-ip-longitude'));

  const lat = Number.isFinite(queryLat) && queryLat !== 0 ? queryLat : headerLat;
  const lng = Number.isFinite(queryLng) && queryLng !== 0 ? queryLng : headerLng;

  // 1. Direct GPS or reverse lookup when coordinates are provided
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= 47 && lat <= 55.5 && lng >= 5.5 && lng <= 15.5) {
    const nearest = await pool.query(
      `SELECT postal_code, city, lat, lng,
              ST_Distance(location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography) AS dist_m
       FROM postal_codes
       WHERE location IS NOT NULL
       ORDER BY location <-> ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography
       LIMIT 1`,
      [lat, lng]
    );
    if (nearest.rows[0] && Number(nearest.rows[0].dist_m) <= 18_000) {
      return c.json({
        location: {
          postalCode: String(nearest.rows[0].postal_code),
          city: String(nearest.rows[0].city),
          lat: Number(nearest.rows[0].lat),
          lng: Number(nearest.rows[0].lng),
        },
        source: 'coordinates_cache',
      });
    }

    try {
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`,
        {
          signal: AbortSignal.timeout(3000),
          headers: { 'User-Agent': 'PreisoApp/1.0 (https://preiso.app)' },
        }
      );
      if (nomRes.ok) {
        const nom = (await nomRes.json()) as {
          address?: { postcode?: string; country_code?: string };
        };
        const rawPlz = (nom.address?.postcode ?? '').replace(/\D/g, '').slice(0, 5);
        if (rawPlz.length === 5 && (!nom.address?.country_code || nom.address.country_code === 'de')) {
          const resolved = await resolveGermanPostalCode(pool, rawPlz);
          if (resolved) {
            return c.json({ location: resolved, source: 'nominatim_reverse' });
          }
        }
      }
    } catch {
      // Fall through to header/IP lookup
    }
  }

  // 2. Vercel IP postal code header (Germany)
  if (headerPlz.length === 5 && (!headerCountry || headerCountry === 'DE')) {
    const resolved = await resolveGermanPostalCode(pool, headerPlz);
    if (resolved) {
      return c.json({ location: resolved, source: 'vercel_ip_plz' });
    }
  }

  return c.json({ location: null, source: 'unavailable' });
});

app.get('/api/coupons', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const chain = (c.req.query('chain') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const pool = getPool();

  const clauses = ['active = TRUE'];
  const params: string[] = [];
  if (chain) {
    params.push(chain);
    clauses.push(`LOWER(store_chain) = LOWER($${params.length})`);
  }
  if (category && category !== 'Alle') {
    params.push(category);
    clauses.push(`(category = 'Alle' OR category = $${params.length})`);
  }

  const res = await pool.query(
    `SELECT id, store_chain, title, discount_type, discount_value, min_spend,
            category, activation_type, code_or_hint, valid_until_label, conditions_text, source_label
     FROM coupons
     WHERE ${clauses.join(' AND ')}
     ORDER BY (discount_type <> 'info')::int DESC, discount_value DESC, created_at DESC`,
    params
  );

  return c.json({
    coupons: res.rows.map((r) => ({
      id: r.id,
      storeChain: r.store_chain,
      title: r.title,
      discountType: r.discount_type,
      discountValue: Number(r.discount_value),
      minSpend: Number(r.min_spend),
      category: r.category,
      activationType: r.activation_type,
      codeOrHint: r.code_or_hint,
      validUntilLabel: r.valid_until_label,
      conditionsText: r.conditions_text,
      sourceLabel: r.source_label,
    })),
  });
});

app.get('/api/products', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }

  const q = (c.req.query('q') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const plz = (c.req.query('plz') ?? '10115').trim();
  const targetStore = normalizeTargetStore(c.req.query('store'));
  const includeUnpriced = c.req.query('includeUnpriced') === '1';
  const onlyPriced = !includeUnpriced;
  const radiusKm = Math.min(50, Math.max(1, Number(c.req.query('radiusKm') ?? 10)));
  const limit = Math.min(60, Math.max(1, Number(c.req.query('limit') ?? 30)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));
  const pool = getPool();
  const userLocation = await resolveGermanPostalCode(pool, plz);
  if (userLocation) {
    await ensureNearbyStoresDiscovered(pool, userLocation);
  }

  const [productRows, totalCount] = await Promise.all([
    queryMatchingProducts(pool, {
      q,
      category,
      limit,
      offset,
      targetStore,
      onlyPriced,
      userLocation,
      radiusKm,
    }),
    countMatchingProducts(pool, {
      q,
      category,
      onlyPriced,
      userLocation,
      radiusKm,
    }),
  ]);
  if (productRows.length === 0) {
    return c.json({ products: [], totalCount, hasMore: false, location: userLocation });
  }

  const enriched = await enrichProductsWithOffers(pool, productRows, userLocation, radiusKm);
  const products = onlyPriced ? enriched.filter((p) => p.offers.length > 0) : enriched;
  if (targetStore) {
    products.sort(
      (a, b) => scoreCandidateForTargetStore(b, targetStore) - scoreCandidateForTargetStore(a, targetStore)
    );
  }
  return c.json({
    products,
    totalCount,
    hasMore: offset + productRows.length < totalCount,
    location: userLocation,
  });
});

app.post('/api/shopping-list/resolve', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }

  const body = (await c.req.json()) as {
    text: string;
    plz?: string;
    radiusKm?: number;
    targetStore?: string;
  };
  const rawText = (body.text ?? '').trim();
  if (!rawText) {
    return c.json({ error: 'Text fehlt.' }, 400);
  }

  const pool = getPool();
  const targetStore = normalizeTargetStore(body.targetStore);
  const radiusKm = Math.min(50, Math.max(1, Number(body.radiusKm ?? 10)));
  const userLocation = await resolveGermanPostalCode(pool, body.plz ?? '10115');
  if (userLocation) {
    await ensureNearbyStoresDiscovered(pool, userLocation);
  }

  const parsedItems = await parseShoppingListText(rawText);
  const resolvedItems = await Promise.all(
    parsedItems.map(async (item) => {
      const rows = await queryMatchingProducts(pool, {
        q: item.query,
        category: 'Alle',
        limit: 8,
        targetStore,
        onlyPriced: true,
        userLocation,
        radiusKm,
      });
      const enriched = await enrichProductsWithOffers(pool, rows, userLocation, radiusKm);
      const candidates = enriched.filter((p) => p.offers.length > 0);
      candidates.sort(
        (a, b) => scoreCandidateForTargetStore(b, targetStore) - scoreCandidateForTargetStore(a, targetStore)
      );
      return {
        rawQuery: item.query,
        quantity: item.quantity,
        categoryHint: item.categoryHint,
        bestMatch: candidates[0] ?? null,
        alternatives: candidates.slice(1, 5),
      };
    })
  );

  return c.json({ resolvedItems, location: userLocation });
});

app.post('/api/shopping-list/rematch', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }

  const body = (await c.req.json()) as {
    targetStore?: string;
    plz?: string;
    radiusKm?: number;
    items: Array<{ productId: string; query: string }>;
  };

  const pool = getPool();
  const targetStore = normalizeTargetStore(body.targetStore);
  const radiusKm = Math.min(50, Math.max(1, Number(body.radiusKm ?? 10)));
  const userLocation = await resolveGermanPostalCode(pool, body.plz ?? '10115');
  if (userLocation) {
    await ensureNearbyStoresDiscovered(pool, userLocation);
  }

  const rematched = await Promise.all(
    (body.items ?? []).map(async (item) => {
      const rows = await queryMatchingProducts(pool, {
        q: item.query,
        category: 'Alle',
        limit: 8,
        targetStore,
        onlyPriced: true,
        userLocation,
        radiusKm,
      });
      const enriched = await enrichProductsWithOffers(pool, rows, userLocation, radiusKm);
      const candidates = enriched.filter((p) => p.offers.length > 0);
      candidates.sort(
        (a, b) => scoreCandidateForTargetStore(b, targetStore) - scoreCandidateForTargetStore(a, targetStore)
      );
      return {
        currentProductId: item.productId,
        query: item.query,
        bestMatch: candidates[0] ?? null,
        alternatives: candidates.slice(1, 5),
      };
    })
  );

  return c.json({ rematched, location: userLocation });
});

app.post('/api/prices/report', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }

  const body = (await c.req.json()) as {
    productId: string;
    storeName: string;
    postalCode?: string;
    price: number;
    product?: {
      ean: string;
      name: string;
      brand?: string;
      category?: string;
      packageSize?: string;
      imageUrl?: string;
    };
  };

  if (
    !body.productId ||
    !body.storeName ||
    body.storeName.trim().length < 2 ||
    body.storeName.trim().length > 80 ||
    !Number.isFinite(body.price) ||
    body.price < 0.1 ||
    body.price > 2500
  ) {
    return c.json(
      { error: 'Ungültige Preismeldung (Marktname und Preis zwischen 0,10 € und 2.500 € erforderlich).' },
      400
    );
  }

  const cleanStoreName = body.storeName.trim();
  const storeTextIssue = hasSuspiciousOrJunkText(cleanStoreName);
  if (storeTextIssue) {
    return c.json({ error: `Ungültiger Marktname: ${storeTextIssue}` }, 422);
  }

  if (body.product?.name) {
    const prodTextIssue = hasSuspiciousOrJunkText(body.product.name);
    if (prodTextIssue) {
      return c.json({ error: `Ungültiger Produktname: ${prodTextIssue}` }, 422);
    }
  }

  const pool = getPool();
  let resolvedProductId = body.productId;
  let resolvedProductName = body.product?.name?.trim() || 'Produkt';
  let resolvedPackageSize = body.product?.packageSize?.trim();

  if (body.product?.ean && body.product?.name) {
    const existingByEan = await pool.query(
      'SELECT id, name, package_size FROM products WHERE ean = $1 LIMIT 1',
      [body.product.ean]
    );
    if (existingByEan.rows[0]) {
      resolvedProductId = existingByEan.rows[0].id as string;
      resolvedProductName = String(existingByEan.rows[0].name);
      resolvedPackageSize = String(existingByEan.rows[0].package_size ?? '');
    }
  } else {
    const existingById = await pool.query(
      'SELECT id, name, package_size FROM products WHERE id = $1 LIMIT 1',
      [resolvedProductId]
    );
    if (existingById.rows[0]) {
      resolvedProductName = String(existingById.rows[0].name);
      resolvedPackageSize = String(existingById.rows[0].package_size ?? '');
    }
  }

  const normalizedPrice = Number(body.price.toFixed(2));
  const medianIssue = await checkPricePlausibilityAgainstMedian(
    pool,
    resolvedProductId,
    normalizedPrice
  );
  if (medianIssue) {
    return c.json({ error: medianIssue }, 422);
  }

  const aiModeration = await moderatePriceReportWithAi({
    storeName: cleanStoreName,
    productName: resolvedProductName,
    packageSize: resolvedPackageSize,
    price: normalizedPrice,
  });
  if (!aiModeration.allowed) {
    return c.json(
      { error: aiModeration.reason ?? 'Preismeldung wurde von der Qualitätsprüfung abgelehnt.' },
      422
    );
  }

  if (body.product?.ean && body.product?.name) {
    const existingByEan = await pool.query('SELECT id FROM products WHERE ean = $1 LIMIT 1', [
      body.product.ean,
    ]);
    if (!existingByEan.rows[0]) {
      await pool.query(
        `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'community')
         ON CONFLICT (id) DO NOTHING`,
        [
          resolvedProductId,
          body.product.ean,
          body.product.name.trim().slice(0, 180),
          body.product.brand?.trim().slice(0, 80) ?? 'Unbekannt',
          body.product.category ?? 'Lebensmittel',
          body.product.packageSize?.trim().slice(0, 60) ?? 'Standardpackung',
          body.product.imageUrl ?? null,
        ]
      );
    }
  }

  const storeId = `store-${body.storeName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${body.postalCode ?? 'de'}`;
  const storeType =
    body.storeName.toLowerCase().includes('lidl') ||
    body.storeName.toLowerCase().includes('aldi') ||
    body.storeName.toLowerCase().includes('netto')
      ? 'discount'
      : body.storeName.toLowerCase().includes('dm') ||
          body.storeName.toLowerCase().includes('rossmann')
        ? 'drugstore'
        : body.storeName.toLowerCase().includes('mediamarkt') ||
            body.storeName.toLowerCase().includes('saturn') ||
            body.storeName.toLowerCase().includes('cyberport') ||
            body.storeName.toLowerCase().includes('expert')
          ? 'electronics'
          : body.storeName.toLowerCase().includes('obi') ||
              body.storeName.toLowerCase().includes('bauhaus') ||
              body.storeName.toLowerCase().includes('hornbach') ||
              body.storeName.toLowerCase().includes('toom') ||
              body.storeName.toLowerCase().includes('hagebau')
            ? 'hardware'
            : 'supermarket';

  const resolvedLoc = await resolveGermanPostalCode(pool, body.postalCode ?? '10115');
  const effectivePlz = resolvedLoc?.postalCode ?? body.postalCode ?? '10115';
  const effectiveCity = resolvedLoc?.city ?? 'Vor Ort';

  await pool.query(
    `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address, location)
     VALUES (
       $1, $2, $3, $4, $5, $6, 'Community-Filiale',
       CASE WHEN $7::double precision IS NOT NULL AND $8::double precision IS NOT NULL
            THEN ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography
            ELSE NULL END
     )
     ON CONFLICT (id) DO UPDATE SET
       city = EXCLUDED.city,
       location = COALESCE(EXCLUDED.location, stores.location)`,
    [
      storeId,
      body.storeName,
      body.storeName,
      storeType,
      effectivePlz,
      effectiveCity,
      resolvedLoc?.lng ?? null,
      resolvedLoc?.lat ?? null,
    ]
  );

  const offerId = `offer-${Date.now()}`;
  await pool.query(
    `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source)
     VALUES ($1, $2, $3, $4, 0, 'Community-Meldung', 'community_scan')`,
    [offerId, resolvedProductId, storeId, Number(body.price.toFixed(2))]
  );

  return c.json({ ok: true, offerId });
});

app.post('/api/receipts/scan', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }

  let body: {
    imageBase64?: string;
    mimeType?: string;
    storeNameHint?: string;
    postalCode?: string;
  };
  try {
    body = (await c.req.json()) as typeof body;
  } catch {
    return c.json({ error: 'Ungültige Anfrage (Bilddaten fehlen).' }, 400);
  }

  const rawBase64 = (body.imageBase64 ?? '').trim();
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/i.exec(rawBase64);
  const cleanBase64 = (dataUrlMatch ? dataUrlMatch[2] : rawBase64).replace(/\s+/g, '');
  const detectedMime = (body.mimeType ?? dataUrlMatch?.[1] ?? 'image/jpeg').toLowerCase().trim();
  const mimeType = detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime;

  const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
  if (!cleanBase64 || cleanBase64.length > 10_000_000) {
    return c.json({ error: 'Bild fehlt oder ist zu groß (maximal ca. 7 MB erlaubt).' }, 400);
  }
  if (!allowedMimes.has(mimeType)) {
    return c.json({ error: 'Nur Bildformate (JPEG, PNG, WEBP, HEIC) werden unterstützt.' }, 400);
  }

  let parsed: Awaited<ReturnType<typeof parseReceiptImage>>;
  try {
    parsed = await parseReceiptImage(cleanBase64, mimeType);
  } catch (err) {
    console.error('[receipts/scan] KI-Fehler:', err);
    return c.json(
      {
        error:
          'Die Kassenbon-KI ist gerade stark ausgelastet oder konnte das Bild nicht verarbeiten. Bitte kurz warten und erneut versuchen.',
      },
      502
    );
  }
  if (parsed.containsSensitivePersonalData) {
    return c.json(
      {
        error:
          'Bitte keine Fotos mit Bankkarten, IBANs, Ausweisen oder sensiblen Personendaten hochladen.',
      },
      422
    );
  }
  if (!parsed.isValidReceipt || parsed.items.length === 0) {
    return c.json(
      {
        error:
          parsed.rejectionReason ??
          'Es konnte kein gültiger, lesbarer Kassenbon erkannt werden. Bitte nur echte Kassenbons fotografieren.',
      },
      422
    );
  }

  const cleanItems = parsed.items.filter(
    (line) =>
      !isReceiptNonProductLine(line.rawText) &&
      Number.isFinite(line.paidPrice) &&
      line.paidPrice > 0
  );
  if (cleanItems.length === 0) {
    return c.json(
      {
        error:
          'Auf dem Beleg wurden keine verwertbaren Produktzeilen erkannt (Summen, Pfand und Zahlungszeilen werden ausgefiltert).',
      },
      422
    );
  }

  const pool = getPool();

  const rawStoreName = parsed.storeName || body.storeNameHint || 'Supermarkt';
  const storeName = hasSuspiciousOrJunkText(rawStoreName) === null ? rawStoreName : 'Supermarkt';
  const rawPostalCode = parsed.postalCode || body.postalCode || '10115';
  const resolvedReceiptLoc = await resolveGermanPostalCode(pool, rawPostalCode);
  const postalCode = resolvedReceiptLoc?.postalCode ?? rawPostalCode;
  const storeCity = resolvedReceiptLoc?.city ?? 'Vor Ort';
  const storeId = `store-${storeName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${postalCode}`;

  await pool.query(
    `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address, location)
     VALUES (
       $1, $2, $3, 'supermarket', $4, $5, 'Kassenbon-Filiale',
       CASE WHEN $6::double precision IS NOT NULL AND $7::double precision IS NOT NULL
            THEN ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography
            ELSE NULL END
     )
     ON CONFLICT (id) DO UPDATE SET
       city = EXCLUDED.city,
       location = COALESCE(EXCLUDED.location, stores.location)`,
    [
      storeId,
      storeName,
      storeName,
      postalCode,
      storeCity,
      resolvedReceiptLoc?.lng ?? null,
      resolvedReceiptLoc?.lat ?? null,
    ]
  );

  const receiptId = `bon-${Date.now()}`;
  const matchedLines: Array<{
    id: string;
    rawReceiptText: string;
    matchedProductId?: string;
    matchedName: string;
    quantity: number;
    unitPrice: number;
    paidPrice: number;
    bestKnownPrice?: number;
    bestKnownStore?: string;
  }> = [];

  let potentialSavings = 0;
  let storedOfferCount = 0;
  const pendingOffers: Array<{
    id: string;
    productId: string;
    unitPrice: number;
  }> = [];
  const pendingReceiptItems: Array<{
    id: string;
    rawText: string;
    matchedProductId: string | null;
    paidPrice: number;
    quantity: number;
    confidence: number;
  }> = [];

  const lineEmbeddings = getActiveAiProvider()
    ? await embedTexts(cleanItems.map((line) => line.rawText))
    : [];

  // Process receipt lines in bounded parallel chunks so 25+ item receipts finish fast within Vercel limits
  const resolveSingleLine = async (idx: number) => {
    const line = cleanItems[idx];
    const quantity = Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 1;
    let matchedProductId: string | undefined;
    let matchedName = line.rawText;
    let confidence = 0;

    // 1. Semantic match via Neon pgvector (batch embedded once above)
    const vec = lineEmbeddings[idx];
    if (vec) {
      const vecHits = await searchProductsByEmbedding(pool, vec, 1, 0.8);
      if (vecHits[0]) {
        matchedProductId = vecHits[0].id;
        matchedName = vecHits[0].name;
        confidence = vecHits[0].similarity;
      }
    }

    // 2. Fast fallback match via Postgres trigram / keyword search
    if (!matchedProductId) {
      const trgm = await pool.query(
        `SELECT id, name, similarity(name, $1) AS sim
         FROM products
         WHERE name % $1
         ORDER BY sim DESC
         LIMIT 1`,
        [line.rawText]
      );
      if (trgm.rows[0] && Number(trgm.rows[0].sim) > 0.4) {
        matchedProductId = trgm.rows[0].id as string;
        matchedName = trgm.rows[0].name as string;
        confidence = Number(trgm.rows[0].sim);
      }
    }

    // 3. Kassenbon-KI Batch-Wachstum: Unbekannte Zeilen nur als neues Produkt anlegen,
    // wenn der Artikelname sauber und plausibel ist
    if (
      !matchedProductId &&
      !isReceiptNonProductLine(line.rawText) &&
      hasSuspiciousOrJunkText(line.rawText) === null
    ) {
      const slugEan = `bon-${line.rawText
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 24)}-${Date.now().toString().slice(-4)}`;
      const createdId = `bonprod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await pool.query(
        `INSERT INTO products (id, ean, name, brand, category, package_size, source, popularity_score)
         VALUES ($1, $2, $3, $4, 'Lebensmittel', 'Standardpackung', 'receipt_scan', 650)
         ON CONFLICT (ean) DO NOTHING`,
        [createdId, slugEan, line.rawText.trim().slice(0, 180), storeName.slice(0, 80)]
      );
      const inserted = await pool.query('SELECT id FROM products WHERE ean = $1 LIMIT 1', [slugEan]);
      if (inserted.rows[0]) {
        matchedProductId = inserted.rows[0].id as string;
      }
    }

    const unitPrice = Number((line.paidPrice / quantity).toFixed(2));
    let bestKnownPrice: number | undefined;
    let bestKnownStore: string | undefined;
    let lineSavings = 0;
    let offerToQueue: { id: string; productId: string; unitPrice: number } | null = null;

    if (matchedProductId) {
      const priceIssue = await checkPricePlausibilityAgainstMedian(pool, matchedProductId, unitPrice);
      if (!priceIssue) {
        const bestRes = await pool.query(
          `SELECT (po.price + po.shipping_cost) AS total, s.chain
           FROM price_offers po
           JOIN stores s ON s.id = po.store_id
           WHERE po.product_id = $1
             AND LOWER(s.chain) <> LOWER($2)
             AND (po.price + po.shipping_cost) >= 0.09
           ORDER BY total ASC
           LIMIT 1`,
          [matchedProductId, storeName]
        );
        if (bestRes.rows[0]) {
          const candidateUnit = Number(bestRes.rows[0].total);
          if (candidateUnit < unitPrice - 0.02) {
            bestKnownPrice = Number(candidateUnit.toFixed(2));
            bestKnownStore = String(bestRes.rows[0].chain);
            lineSavings = Number(((unitPrice - bestKnownPrice) * quantity).toFixed(2));
          }
        }

        offerToQueue = {
          id: `offer-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          productId: matchedProductId,
          unitPrice,
        };
      }
    }

    const lineId = `line-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    return {
      matchedLine: {
        id: lineId,
        rawReceiptText: line.rawText,
        matchedProductId,
        matchedName,
        quantity,
        unitPrice,
        paidPrice: line.paidPrice,
        bestKnownPrice,
        bestKnownStore,
      },
      pendingItem: {
        id: lineId,
        rawText: line.rawText,
        matchedProductId: matchedProductId ?? null,
        paidPrice: line.paidPrice,
        quantity,
        confidence,
      },
      offerToQueue,
      lineSavings,
    };
  };

  const chunkSize = 8;
  for (let start = 0; start < cleanItems.length; start += chunkSize) {
    const chunkIndices = Array.from(
      { length: Math.min(chunkSize, cleanItems.length - start) },
      (_, k) => start + k
    );
    const resolvedChunk = await Promise.all(chunkIndices.map((idx) => resolveSingleLine(idx)));
    for (const entry of resolvedChunk) {
      matchedLines.push(entry.matchedLine);
      pendingReceiptItems.push(entry.pendingItem);
      potentialSavings += entry.lineSavings;
      if (entry.offerToQueue) {
        pendingOffers.push(entry.offerToQueue);
        storedOfferCount += 1;
      }
    }
  }

  if (matchedLines.length === 0 || storedOfferCount === 0) {
    return c.json(
      {
        error:
          'Keine plausiblen Artikelpreise vom Beleg übernommen. Bitte nur deutliche Kassenbons ohne Ausreißer hochladen.',
      },
      422
    );
  }

  const finalTotalPaid =
    Number.isFinite(parsed.totalPaid) && parsed.totalPaid > 0
      ? Number(parsed.totalPaid.toFixed(2))
      : Number(matchedLines.reduce((sum, item) => sum + item.paidPrice, 0).toFixed(2));

  // Insert parent receipt BEFORE child receipt_items to satisfy foreign key constraint
  await pool.query(
    `INSERT INTO receipts (id, store_id, store_name, postal_code, total_paid, potential_savings, raw_ai_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      receiptId,
      storeId,
      storeName,
      postalCode,
      finalTotalPaid,
      Number(potentialSavings.toFixed(2)),
      JSON.stringify({
        storeName,
        postalCode,
        totalPaid: finalTotalPaid,
        itemCount: matchedLines.length,
      }),
    ]
  );

  const offerProductIds = Array.from(new Set(pendingOffers.map((o) => o.productId)));

  await Promise.all([
    ...pendingOffers.map(async (offer) => {
      await pool.query(
        `DELETE FROM price_offers
         WHERE product_id = $1 AND store_id = $2 AND source = 'community_bon'`,
        [offer.productId, storeId]
      );
      await pool.query(
        `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source)
         VALUES ($1, $2, $3, $4, 0, 'Kassenbon-KI', 'community_bon')`,
        [offer.id, offer.productId, storeId, offer.unitPrice]
      );
    }),
    ...pendingReceiptItems.map((item) =>
      pool.query(
        `INSERT INTO receipt_items (id, receipt_id, raw_receipt_text, matched_product_id, paid_price, quantity, confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          item.id,
          receiptId,
          item.rawText,
          item.matchedProductId,
          item.paidPrice,
          item.quantity,
          item.confidence,
        ]
      )
    ),
    offerProductIds.length > 0
      ? pool.query(
          `UPDATE products
           SET popularity_score = GREATEST(COALESCE(popularity_score, 0), 998),
               updated_at = NOW()
           WHERE id = ANY($1::text[])`,
          [offerProductIds]
        )
      : Promise.resolve(),
  ]);

  let addedProducts: Array<Record<string, unknown>> = [];
  if (offerProductIds.length > 0) {
    const rowsRes = await pool.query(
      `SELECT id, ean, name, brand, category, package_size, image_url
       FROM products
       WHERE id = ANY($1::text[])`,
      [offerProductIds]
    );
    addedProducts = await enrichProductsWithOffers(
      pool,
      rowsRes.rows as RawProductRow[],
      resolvedReceiptLoc ?? null,
      10
    );
  }

  return c.json({
    receipt: {
      id: receiptId,
      storeName,
      branchLabel: `PLZ ${postalCode} · KI-Kassenbon`,
      dateLabel: parsed.dateLabel ?? 'Gerade eben gescannt',
      totalPaid: finalTotalPaid,
      potentialSavings: Number(potentialSavings.toFixed(2)),
      items: matchedLines,
    },
    addedProducts,
    postalCode,
    city: storeCity,
  });
});

app.get('/api/feeds/status', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const pool = getPool();
  await ensureFeedSchema(pool);
  const [feedsRes, countsRes, sizeRes] = await Promise.all([
    pool.query(
      `SELECT id, name, feed_type, network, store_chain, feed_url, active, last_synced_at, last_imported_count
       FROM feed_sources
       ORDER BY feed_type ASC, store_chain ASC`
    ),
    pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM products) AS products_count,
         (SELECT COUNT(DISTINCT product_id)::int FROM (SELECT product_id FROM price_offers UNION SELECT product_id FROM chain_offers) t) AS priced_products_count,
         (SELECT COUNT(*)::int FROM stores) AS stores_count`
    ),
    pool.query(`SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size`),
  ]);

  return c.json({
    feeds: feedsRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      feedType: r.feed_type,
      network: r.network,
      storeChain: r.store_chain,
      configured: Boolean(r.feed_url),
      active: Boolean(r.active),
      lastSyncedAt: r.last_synced_at,
      lastImportedCount: Number(r.last_imported_count ?? 0),
    })),
    stats: {
      productsCount: Number(countsRes.rows[0]?.products_count ?? 0),
      pricedProductsCount: Number(countsRes.rows[0]?.priced_products_count ?? 0),
      storesCount: Number(countsRes.rows[0]?.stores_count ?? 0),
      dbSize: String(sizeRes.rows[0]?.db_size ?? ''),
    },
  });
});

function hasValidAdminSecret(c: { req: { header: (name: string) => string | undefined } }): boolean {
  const expected = process.env.ADMIN_API_SECRET?.trim();
  if (!expected) return false;
  const authHeader = c.req.header('authorization') ?? '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = c.req.header('x-admin-secret')?.trim() ?? '';
  return bearer === expected || headerSecret === expected;
}

app.post('/api/feeds/import-affiliate', async (c) => {
  if (!hasValidAdminSecret(c)) {
    return c.json({ error: 'Nicht autorisiert.' }, 403);
  }
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const body = (await c.req.json()) as {
    storeChain?: string;
    feedUrl?: string;
    csvText?: string;
    jsonItems?: Array<Record<string, unknown>>;
    feedId?: string;
  };
  if (!body.feedUrl && !body.csvText && !Array.isArray(body.jsonItems)) {
    return c.json({ error: 'Bitte feedUrl, csvText oder jsonItems angeben.' }, 400);
  }
  const pool = getPool();
  const result = await importAffiliateFeed(pool, body);
  return c.json({ ok: true, ...result });
});

app.post('/api/feeds/import-prospekt', async (c) => {
  if (!hasValidAdminSecret(c)) {
    return c.json({ error: 'Nicht autorisiert.' }, 403);
  }
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const body = (await c.req.json()) as { items?: ProspektOfferInput[]; feedId?: string };
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: 'Bitte items[] übergeben.' }, 400);
  }
  const pool = getPool();
  const result = await importProspektFeed(pool, { items: body.items, feedId: body.feedId });
  return c.json({ ok: true, ...result });
});

app.post('/api/contact', async (c) => {
  if (!hasDatabase()) {
    return c.json({ error: 'DATABASE_URL ist nicht konfiguriert.' }, 503);
  }
  const body = (await c.req.json()) as {
    name?: string;
    email?: string;
    topic?: string;
    message?: string;
  };
  const name = (body.name ?? '').trim().slice(0, 120);
  const email = (body.email ?? '').trim().slice(0, 160);
  const topic = (body.topic ?? 'feedback').trim().slice(0, 60);
  const message = (body.message ?? '').trim().slice(0, 4000);
  if (!name || !email.includes('@') || message.length < 3) {
    return c.json({ error: 'Bitte gültige Kontaktangaben senden.' }, 400);
  }
  const nameIssue = hasSuspiciousOrJunkText(name);
  if (nameIssue) {
    return c.json({ error: `Ungültiger Name: ${nameIssue}` }, 422);
  }
  const msgIssue = hasSuspiciousOrJunkText(message);
  if (msgIssue) {
    return c.json({ error: `Nachricht abgelehnt: ${msgIssue}` }, 422);
  }
  const aiCheck = await moderateContactMessageWithAi({ name, topic, message });
  if (!aiCheck.allowed) {
    return c.json(
      { error: aiCheck.reason ?? 'Nachricht wurde als Spam eingestuft.' },
      422
    );
  }

  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    `INSERT INTO contact_messages (id, name, email, topic, message)
     VALUES ($1, $2, $3, $4, $5)`,
    [`msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, email, topic, message]
  );

  return c.json({ ok: true });
});

if (!process.env.VERCEL) {
  serve({ fetch: app.fetch, port: config.port }, (info) => {
    console.log(`Preiso Backend läuft auf http://localhost:${info.port}`);
  });
}

export { app };
export default app;
