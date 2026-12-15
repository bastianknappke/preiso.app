import readline from 'node:readline';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { createGunzip } from 'node:zlib';

import { hasDatabase } from '../config.js';
import { getPool } from '../db/pool.js';

const OFF_FOOD_CSV_GZ_URL = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';
const OFF_PRODUCTS_CSV_GZ_URL =
  'https://static.openproductsfacts.org/data/en.openproductsfacts.org.products.csv.gz';
const OFF_BEAUTY_CSV_GZ_URL =
  'https://static.openbeautyfacts.org/data/en.openbeautyfacts.org.products.csv.gz';

type BulkSourceKind = 'food' | 'products' | 'beauty';

function inferCategory(tags: string, sourceKind: BulkSourceKind): string {
  const joined = tags.toLowerCase();
  if (sourceKind === 'beauty') {
    return 'Drogerie';
  }
  if (
    joined.includes('paint') ||
    joined.includes('farbe') ||
    joined.includes('tool') ||
    joined.includes('werkzeug') ||
    joined.includes('drill') ||
    joined.includes('bohr') ||
    joined.includes('garden') ||
    joined.includes('garten') ||
    joined.includes('hardware') ||
    joined.includes('diy') ||
    joined.includes('baumarkt') ||
    joined.includes('glue') ||
    joined.includes('kleb') ||
    joined.includes('tape')
  ) {
    return 'Baumarkt';
  }
  if (
    joined.includes('electron') ||
    joined.includes('computer') ||
    joined.includes('phone') ||
    joined.includes('audio') ||
    joined.includes('headphone') ||
    joined.includes('charger') ||
    joined.includes('cable') ||
    joined.includes('battery') ||
    joined.includes('batteries') ||
    joined.includes('lamp') ||
    joined.includes('led') ||
    joined.includes('tv') ||
    joined.includes('camera') ||
    joined.includes('usb') ||
    joined.includes('appliance')
  ) {
    return 'Elektronik';
  }
  if (
    joined.includes('beverage') ||
    joined.includes('drink') ||
    joined.includes('water') ||
    joined.includes('soda') ||
    joined.includes('beer') ||
    joined.includes('juice') ||
    joined.includes('wine') ||
    joined.includes('coffee') ||
    joined.includes('tea')
  ) {
    return 'Getränke';
  }
  if (joined.includes('clean') || joined.includes('detergent') || joined.includes('household')) {
    return 'Haushalt';
  }
  if (joined.includes('cosmetic') || joined.includes('hygiene') || joined.includes('shampoo')) {
    return 'Drogerie';
  }
  return sourceKind === 'products' ? 'Haushalt' : 'Lebensmittel';
}

interface BulkProductRow {
  id: string;
  ean: string;
  name: string;
  brand: string;
  category: string;
  packageSize: string;
  imageUrl: string | null;
  popularityScore: number;
}

async function flushBatch(batchMap: Map<string, BulkProductRow>, sourceLabel: string) {
  if (batchMap.size === 0) return 0;
  const batch = Array.from(batchMap.values());
  batchMap.clear();

  const pool = getPool();
  await pool.query(
    `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source, popularity_score)
     SELECT
       u.id,
       u.ean,
       u.name,
       u.brand,
       u.category,
       u.package_size,
       u.image_url,
       u.source,
       u.popularity_score
     FROM UNNEST(
       $1::text[],
       $2::text[],
       $3::text[],
       $4::text[],
       $5::text[],
       $6::text[],
       $7::text[],
       $8::text[],
       $9::integer[]
     ) AS u(id, ean, name, brand, category, package_size, image_url, source, popularity_score)
     ON CONFLICT (ean) DO UPDATE SET
       name = EXCLUDED.name,
       brand = EXCLUDED.brand,
       category = EXCLUDED.category,
       package_size = EXCLUDED.package_size,
       image_url = COALESCE(EXCLUDED.image_url, products.image_url),
       popularity_score = GREATEST(products.popularity_score, EXCLUDED.popularity_score),
       updated_at = NOW()`,
    [
      batch.map((p) => p.id),
      batch.map((p) => p.ean),
      batch.map((p) => p.name),
      batch.map((p) => p.brand),
      batch.map((p) => p.category),
      batch.map((p) => p.packageSize),
      batch.map((p) => p.imageUrl),
      batch.map(() => sourceLabel),
      batch.map((p) => p.popularityScore),
    ]
  );

  return batch.length;
}

async function main() {
  if (!hasDatabase()) {
    console.error('DATABASE_URL fehlt in backend/.env.');
    process.exit(1);
  }

  const sourceArg = process.argv.find((arg) => arg.startsWith('--source='));
  const rawSource = sourceArg?.split('=')[1];
  const storeArg = process.argv.find((arg) => arg.startsWith('--store='));
  const storeFilter = storeArg?.split('=')[1]?.trim().toLowerCase() || '';
  const sourceKind: BulkSourceKind =
    rawSource === 'products' ? 'products' : rawSource === 'beauty' ? 'beauty' : 'food';
  const csvUrl =
    sourceKind === 'products'
      ? OFF_PRODUCTS_CSV_GZ_URL
      : sourceKind === 'beauty'
        ? OFF_BEAUTY_CSV_GZ_URL
        : OFF_FOOD_CSV_GZ_URL;
  const sourceLabel =
    sourceKind === 'products'
      ? 'openproductsfacts-bulk'
      : sourceKind === 'beauty'
        ? 'openbeautyfacts-bulk'
        : 'openfoodfacts-bulk';
  const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
  const targetLimit = Math.max(100, Number(limitArg?.split('=')[1] ?? 30000));
  const minScansArg = process.argv.find((arg) => arg.startsWith('--min-scans='));
  const minScans = Math.max(0, Number(minScansArg?.split('=')[1] ?? 0));

  const titleLabel =
    sourceKind === 'products' ? 'Products' : sourceKind === 'beauty' ? 'Beauty' : 'Food';
  console.log(
    `Starte Open-${titleLabel}-Facts Deutschland-Bulk-Stream (Ziel: ${targetLimit} Produkte, minScans=${minScans})...`
  );

  const controller = new AbortController();
  const response = await fetch(csvUrl, {
    headers: { 'User-Agent': 'PreisoBulkImporter/1.0 (https://preiso.de)' },
    signal: controller.signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`Download fehlgeschlagen: HTTP ${response.status}`);
  }

  const nodeStream = Readable.fromWeb(response.body as unknown as NodeWebReadableStream);
  const gunzip = createGunzip();
  nodeStream.on('error', (err) => {
    if (err instanceof Error && err.name === 'AbortError') return;
  });
  gunzip.on('error', () => {});
  nodeStream.pipe(gunzip);

  const rl = readline.createInterface({
    input: gunzip,
    crlfDelay: Infinity,
  });

  let idxCode = -1;
  let idxName = -1;
  let idxBrands = -1;
  let idxQuantity = -1;
  let idxCategories = -1;
  let idxCountries = -1;
  let idxImage = -1;
  let idxScans = -1;
  let idxStores = -1;

  let linesRead = 0;
  let importedTotal = 0;
  const batchMap = new Map<string, BulkProductRow>();

  try {
    for await (const line of rl) {
      if (linesRead === 0) {
        const headers = line.split('\t');
        idxCode = headers.indexOf('code');
        idxName = headers.indexOf('product_name');
        idxBrands = headers.indexOf('brands');
        idxQuantity = headers.indexOf('quantity');
        idxCategories = headers.indexOf('categories_tags');
        idxCountries = headers.indexOf('countries_tags');
        idxImage = headers.indexOf('image_small_url');
        idxScans = headers.indexOf('unique_scans_n');
        idxStores = headers.indexOf('stores');

        if (idxCode < 0 || idxName < 0 || idxCountries < 0) {
          throw new Error('Erwartete CSV-Spalten nicht gefunden.');
        }
        linesRead += 1;
        continue;
      }

      linesRead += 1;
      const cols = line.split('\t');
      const countries = cols[idxCountries] ?? '';
      if (sourceKind === 'food' && !countries.includes('en:germany')) {
        continue;
      }
      if (
        (sourceKind === 'products' || sourceKind === 'beauty') &&
        countries.length > 0 &&
        !countries.includes('en:germany') &&
        !countries.includes('en:world')
      ) {
        // Prefer German, European, or French/global products when country tag isn't Germany-only
        if (!countries.includes('en:europe') && !countries.includes('en:france')) {
          continue;
        }
      }

      const rawCode = (cols[idxCode] ?? '').replace(/\D/g, '');
      const name = (cols[idxName] ?? '').trim();
      if (rawCode.length < 8 || rawCode.length > 14 || !name) {
        continue;
      }

      if (storeFilter) {
        const storesVal = (idxStores >= 0 ? cols[idxStores] ?? '' : '').toLowerCase();
        const brandsVal = (cols[idxBrands] ?? '').toLowerCase();
        const lidlKeywords = [
          'lidl',
          'milbona',
          'solevita',
          'freeway',
          'bellarom',
          'mister choc',
          'combino',
          'freshona',
          'dulano',
          'pikok',
          'crownfield',
          'golden sun',
          'tastino',
          'alesto',
          'fin carré',
          'chef select',
          'sondey',
          'italiamo',
          'mcennedy',
          'my best veggie',
          'cien',
          'w5',
          'maître jean pierre',
          'gräfschaftler',
        ];
        const matched =
          storeFilter === 'lidl'
            ? storesVal.includes('lidl') ||
              lidlKeywords.some((kw) => brandsVal.includes(kw) || name.toLowerCase().includes(kw))
            : storesVal.includes(storeFilter) || brandsVal.includes(storeFilter);
        if (!matched) {
          continue;
        }
      }

      const scans = idxScans >= 0 ? Math.max(0, parseInt(cols[idxScans] ?? '0', 10) || 0) : 0;
      if (scans < minScans) {
        continue;
      }

      const brand = (cols[idxBrands] ?? '').split(',')[0]?.trim() || 'Unbekannt';
      const packageSize = (cols[idxQuantity] ?? '').trim() || 'Standardpackung';
      const category = inferCategory(cols[idxCategories] ?? '', sourceKind);
      const imageUrl = (cols[idxImage] ?? '').trim() || null;

      const idPrefix =
        sourceKind === 'products' ? 'opf' : sourceKind === 'beauty' ? 'obf' : 'off';
      batchMap.set(rawCode, {
        id: `${idPrefix}-${rawCode}`,
        ean: rawCode,
        name: name.slice(0, 220),
        brand: brand.slice(0, 100),
        category,
        packageSize: packageSize.slice(0, 80),
        imageUrl,
        popularityScore: scans,
      });

      if (batchMap.size >= 1000 || importedTotal + batchMap.size >= targetLimit) {
        const flushed = await flushBatch(batchMap, sourceLabel);
        importedTotal += flushed;
        console.log(
          `${importedTotal} / ${targetLimit} deutsche Produkte importiert (gescannte CSV-Zeilen: ${linesRead})...`
        );

        if (importedTotal >= targetLimit) {
          controller.abort();
          rl.close();
          gunzip.destroy();
          break;
        }
      }
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (!isAbort) {
      throw err;
    }
  }

  if (batchMap.size > 0 && importedTotal < targetLimit) {
    importedTotal += await flushBatch(batchMap, sourceLabel);
  }

  console.log(`Bulk-Import abgeschlossen: ${importedTotal} deutsche Produkte in Neon gespeichert.`);
  await getPool().end();
}

main().catch((err) => {
  console.error('Bulk-Importer fehlgeschlagen:', err);
  process.exit(1);
});
