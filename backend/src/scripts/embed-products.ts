import { getActiveAiProvider, hasDatabase } from '../config.js';
import { getPool } from '../db/pool.js';
import { embedTexts } from '../services/ai.js';
import { formatVectorLiteral } from '../services/vector-search.js';

async function main() {
  if (!hasDatabase()) {
    console.error('DATABASE_URL fehlt.');
    process.exit(1);
  }
  if (!getActiveAiProvider()) {
    console.error('Kein KI-Key (GEMINI_API_KEY oder OPENAI_API_KEY) konfiguriert.');
    process.exit(1);
  }

  const pool = getPool();
  const batchSize = 50;
  let totalEmbedded = 0;

  while (true) {
    const res = await pool.query(
      `SELECT id, brand, name, package_size, category
       FROM products
       WHERE embedding IS NULL
       ORDER BY updated_at DESC
       LIMIT $1`,
      [batchSize]
    );

    if (res.rows.length === 0) {
      break;
    }

    const texts = res.rows.map(
      (r) => `${r.brand as string} ${r.name as string} ${r.package_size as string} ${r.category as string}`
    );
    const vectors = await embedTexts(texts);

    const ids: string[] = [];
    const vecStrings: string[] = [];

    for (let i = 0; i < res.rows.length; i++) {
      const vec = vectors[i];
      if (!vec) continue;
      ids.push(res.rows[i].id as string);
      vecStrings.push(formatVectorLiteral(vec));
    }

    if (ids.length === 0) {
      console.warn('Embedding-API lieferte keine Vektoren – breche ab.');
      break;
    }

    await pool.query(
      `UPDATE products p
       SET embedding = u.vec::vector
       FROM UNNEST($1::text[], $2::text[]) AS u(id, vec)
       WHERE p.id = u.id`,
      [ids, vecStrings]
    );

    totalEmbedded += ids.length;
    console.log(`${totalEmbedded} Produkte in Neon pgvector indexiert...`);
    await new Promise((r) => setTimeout(r, 32000));
  }

  console.log(`Fertig! ${totalEmbedded} Produkte mit pgvector-Embeddings versehen.`);
  await pool.end();
}

main().catch((err) => {
  console.error('Embedding-Backfill fehlgeschlagen:', err);
  process.exit(1);
});
