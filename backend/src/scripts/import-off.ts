import { getActiveAiProvider, hasDatabase } from '../config.js';
import { getPool } from '../db/pool.js';
import { embedTexts } from '../services/ai.js';
import { formatVectorLiteral } from '../services/vector-search.js';

interface OffSearchProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
  categories_tags?: string[];
}

interface OffSearchResponse {
  count?: number;
  products?: OffSearchProduct[];
}

function inferCategory(tags?: string[]): string {
  const joined = (tags ?? []).join(' ').toLowerCase();
  if (
    joined.includes('beverage') ||
    joined.includes('drink') ||
    joined.includes('water') ||
    joined.includes('soda') ||
    joined.includes('beer') ||
    joined.includes('juice')
  ) {
    return 'Getränke';
  }
  if (joined.includes('clean') || joined.includes('detergent') || joined.includes('household')) {
    return 'Haushalt';
  }
  if (joined.includes('cosmetic') || joined.includes('hygiene') || joined.includes('shampoo')) {
    return 'Drogerie';
  }
  return 'Lebensmittel';
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (!hasDatabase()) {
    console.error('Fehler: DATABASE_URL in backend/.env fehlt.');
    process.exit(1);
  }

  const pagesArg = process.argv.find((arg) => arg.startsWith('--pages='));
  const totalPages = Math.max(1, Number(pagesArg?.split('=')[1] ?? 10));
  const aiProvider = getActiveAiProvider();

  console.log(
    `Starte Open Food Facts Deutschland-Import (${totalPages} Seiten à 100 Produkte; Neon pgvector-Embeddings: ${aiProvider ?? 'AUS'})...`
  );

  const pool = getPool();
  let importedCount = 0;

  for (let page = 1; page <= totalPages; page++) {
    const url = new URL('https://world.openfoodfacts.org/api/v2/search');
    url.searchParams.set('countries_tags', 'en:germany');
    url.searchParams.set('sort_by', 'unique_scans_n');
    url.searchParams.set('page_size', '100');
    url.searchParams.set('page', String(page));
    url.searchParams.set(
      'fields',
      'code,product_name,product_name_de,brands,quantity,image_front_small_url,categories_tags'
    );

    let payload: OffSearchResponse | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'PreisoImporter/1.0 (https://preiso.de)',
        },
      });

      if (response.ok) {
        payload = (await response.json()) as OffSearchResponse;
        break;
      }

      console.warn(`Seite ${page} Versuch ${attempt}/3 (HTTP ${response.status}) – warte 3s...`);
      await sleep(3000 * attempt);
    }

    if (!payload) {
      console.warn(`Seite ${page} endgültig übersprungen.`);
      continue;
    }

    const rows = payload.products ?? [];
    if (rows.length === 0) break;

    const deduped = new Map<
      string,
      {
        id: string;
        ean: string;
        name: string;
        brand: string;
        category: string;
        packageSize: string;
        imageUrl: string | null;
      }
    >();

    for (const item of rows) {
      const ean = (item.code ?? '').replace(/\D/g, '');
      const name = item.product_name_de?.trim() || item.product_name?.trim();
      if (ean.length < 8 || !name) continue;

      deduped.set(ean, {
        id: `off-${ean}`,
        ean,
        name,
        brand: item.brands?.split(',')[0]?.trim() || 'Unbekannt',
        category: inferCategory(item.categories_tags),
        packageSize: item.quantity?.trim() || 'Standardpackung',
        imageUrl: item.image_front_small_url ?? null,
      });
    }

    const batch = Array.from(deduped.values());
    if (batch.length > 0) {
      const embeddings = aiProvider
        ? await embedTexts(batch.map((p) => `${p.brand} ${p.name} ${p.packageSize} ${p.category}`))
        : batch.map(() => null);

      await pool.query(
        `INSERT INTO products (id, ean, name, brand, category, package_size, image_url, source, embedding)
         SELECT
           u.id,
           u.ean,
           u.name,
           u.brand,
           u.category,
           u.package_size,
           u.image_url,
           u.source,
           u.embedding_text::vector
         FROM UNNEST(
           $1::text[],
           $2::text[],
           $3::text[],
           $4::text[],
           $5::text[],
           $6::text[],
           $7::text[],
           $8::text[],
           $9::text[]
         ) AS u(id, ean, name, brand, category, package_size, image_url, source, embedding_text)
         ON CONFLICT (ean) DO UPDATE SET
           name = EXCLUDED.name,
           brand = EXCLUDED.brand,
           category = EXCLUDED.category,
           package_size = EXCLUDED.package_size,
           image_url = COALESCE(EXCLUDED.image_url, products.image_url),
           embedding = COALESCE(EXCLUDED.embedding, products.embedding),
           updated_at = NOW()`,
        [
          batch.map((p) => p.id),
          batch.map((p) => p.ean),
          batch.map((p) => p.name),
          batch.map((p) => p.brand),
          batch.map((p) => p.category),
          batch.map((p) => p.packageSize),
          batch.map((p) => p.imageUrl),
          batch.map(() => 'openfoodfacts'),
          embeddings.map((vec) => (vec ? formatVectorLiteral(vec) : null)),
        ]
      );

      importedCount += batch.length;
    }

    console.log(`Seite ${page}/${totalPages} verarbeitet (${importedCount} Produkte in Neon).`);
    await sleep(1500);
  }

  console.log(`Import fertig! Insgesamt ${importedCount} deutsche Produkte in Neon gespeichert.`);
  await pool.end();
}

main().catch((err) => {
  console.error('Importer-Fehler:', err);
  process.exit(1);
});
