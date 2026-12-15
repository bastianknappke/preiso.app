import type { Pool } from 'pg';

export interface ResolvedPostalLocation {
  postalCode: string;
  city: string;
  lat: number;
  lng: number;
}

const CHAIN_SEARCH_SPECS: Array<{
  query: string;
  chain: string;
  storeType: 'supermarket' | 'discount' | 'drugstore' | 'electronics' | 'hardware';
}> = [
  { query: 'Lidl', chain: 'Lidl', storeType: 'discount' },
  { query: 'Aldi Süd', chain: 'ALDI', storeType: 'discount' },
  { query: 'Aldi Nord', chain: 'ALDI', storeType: 'discount' },
  { query: 'Netto', chain: 'Netto', storeType: 'discount' },
  { query: 'REWE', chain: 'REWE', storeType: 'supermarket' },
  { query: 'EDEKA', chain: 'EDEKA', storeType: 'supermarket' },
  { query: 'Kaufland', chain: 'Kaufland', storeType: 'supermarket' },
  { query: 'dm', chain: 'dm', storeType: 'drugstore' },
  { query: 'MediaMarkt', chain: 'MediaMarkt', storeType: 'electronics' },
  { query: 'SATURN', chain: 'SATURN', storeType: 'electronics' },
  { query: 'OBI Baumarkt', chain: 'OBI', storeType: 'hardware' },
  { query: 'BAUHAUS', chain: 'BAUHAUS', storeType: 'hardware' },
  { query: 'HORNBACH', chain: 'HORNBACH', storeType: 'hardware' },
  { query: 'toom Baumarkt', chain: 'toom', storeType: 'hardware' },
];

const ALLOWED_OSM_SHOP_VALUES = new Set([
  'supermarket',
  'discount',
  'convenience',
  'chemist',
  'electronics',
  'department_store',
  'variety_store',
  'doityourself',
  'hardware',
  'garden_centre',
  'paint',
]);

/**
 * Resolves a 5-digit German postal code via Neon cache, falling back to
 * openplzapi.org + OpenStreetMap Nominatim, and persists it in Neon PostGIS.
 */
export async function resolveGermanPostalCode(
  pool: Pool,
  rawPostalCode: string
): Promise<ResolvedPostalLocation | null> {
  const plz = rawPostalCode.replace(/\D/g, '').slice(0, 5);
  if (plz.length !== 5) {
    return null;
  }

  const cached = await pool.query(
    'SELECT postal_code, city, lat, lng FROM postal_codes WHERE postal_code = $1 LIMIT 1',
    [plz]
  );
  if (cached.rows[0]) {
    return {
      postalCode: cached.rows[0].postal_code as string,
      city: cached.rows[0].city as string,
      lat: Number(cached.rows[0].lat),
      lng: Number(cached.rows[0].lng),
    };
  }

  let city = `PLZ ${plz}`;
  let lat: number | null = null;
  let lng: number | null = null;

  try {
    const plzRes = await fetch(`https://openplzapi.org/de/Localities?postalCode=${plz}`);
    if (plzRes.ok) {
      const localities = (await plzRes.json()) as Array<{
        name?: string;
        municipality?: { name?: string };
      }>;
      if (localities[0]?.name) {
        city = localities[0].name.trim();
      }
    }
  } catch {
    // Continue with Nominatim fallback
  }

  try {
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?postalcode=${plz}&country=Germany&format=json&limit=1`,
      {
        headers: { 'User-Agent': 'PreisoApp/1.0 (https://preiso.app)' },
      }
    );
    if (nomRes.ok) {
      const places = (await nomRes.json()) as Array<{
        lat?: string;
        lon?: string;
        display_name?: string;
      }>;
      if (places[0]?.lat && places[0]?.lon) {
        lat = Number(places[0].lat);
        lng = Number(places[0].lon);
        if (city === `PLZ ${plz}` && places[0].display_name) {
          city = places[0].display_name.split(',')[0]?.trim() || city;
        }
      }
    }
  } catch {
    // Handled below
  }

  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  await pool.query(
    `INSERT INTO postal_codes (postal_code, city, lat, lng, location)
     VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography)
     ON CONFLICT (postal_code) DO UPDATE SET
       city = EXCLUDED.city,
       lat = EXCLUDED.lat,
       lng = EXCLUDED.lng,
       location = EXCLUDED.location`,
    [plz, city, lat, lng]
  );

  return { postalCode: plz, city, lat, lng };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    postcode?: string;
    city?: string;
    street?: string;
    housenumber?: string;
    countrycode?: string;
  };
}

/**
 * Discovers real nearby supermarkets, discounters, drugstores, and electronics
 * stores around a resolved German PLZ using OpenStreetMap Photon and caches them in Neon PostGIS.
 */
export async function ensureNearbyStoresDiscovered(
  pool: Pool,
  loc: ResolvedPostalLocation
): Promise<void> {
  const alreadyDiscovered = await pool.query(
    'SELECT 1 FROM store_discovery_cache WHERE postal_code = $1 LIMIT 1',
    [loc.postalCode]
  );
  if (alreadyDiscovered.rows[0]) {
    return;
  }

  // Also skip if we already have >= 10 distinct chains within 15 km
  const existingNearby = await pool.query(
    `SELECT COUNT(DISTINCT chain)::int AS cnt
     FROM stores
     WHERE location IS NOT NULL
       AND ST_DWithin(location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 15000)`,
    [loc.lng, loc.lat]
  );
  if (Number(existingNearby.rows[0]?.cnt ?? 0) >= 10) {
    await pool.query(
      'INSERT INTO store_discovery_cache (postal_code) VALUES ($1) ON CONFLICT DO NOTHING',
      [loc.postalCode]
    );
    return;
  }

  const results = await Promise.allSettled(
    CHAIN_SEARCH_SPECS.map(async (spec) => {
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', spec.query);
      url.searchParams.set('lat', String(loc.lat));
      url.searchParams.set('lon', String(loc.lng));
      url.searchParams.set('limit', '5');

      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': 'PreisoApp/1.0 (https://preiso.app)' },
      });
      if (!res.ok) return [] as Array<{ spec: typeof spec; feature: PhotonFeature }>;
      const data = (await res.json()) as { features?: PhotonFeature[] };
      return (data.features ?? []).map((feature) => ({ spec, feature }));
    })
  );

  for (const settled of results) {
    if (settled.status !== 'fulfilled') continue;
    for (const { spec, feature } of settled.value) {
      const coords = feature.geometry?.coordinates;
      const props = feature.properties;
      if (!coords || coords.length < 2 || !props) continue;
      if (props.countrycode && props.countrycode.toUpperCase() !== 'DE') continue;
      if (props.osm_value && !ALLOWED_OSM_SHOP_VALUES.has(props.osm_value.toLowerCase())) continue;

      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const storeId = props.osm_id
        ? `osm-${spec.chain.toLowerCase()}-${props.osm_id}`
        : `osm-${spec.chain.toLowerCase()}-${lat.toFixed(4)}-${lng.toFixed(4)}`;
      const name = props.name?.trim() || spec.chain;
      const postcode = props.postcode?.trim() || loc.postalCode;
      const city = props.city?.trim() || loc.city;
      const address = [props.street, props.housenumber].filter(Boolean).join(' ') || city;

      await pool.query(
        `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address, location)
         VALUES ($1, $2, $3, $4, $5, $6, $7, ST_SetSRID(ST_MakePoint($8, $9), 4326)::geography)
         ON CONFLICT (id) DO NOTHING`,
        [storeId, name, spec.chain, spec.storeType, postcode, city, address, lng, lat]
      );
    }
  }

  await pool.query(
    'INSERT INTO store_discovery_cache (postal_code) VALUES ($1) ON CONFLICT DO NOTHING',
    [loc.postalCode]
  );
}
