import type { Pool } from 'pg';

import { getActiveAiProvider } from '../config.js';
import { embedText } from './ai.js';

export function formatVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

export interface VectorProductMatch {
  id: string;
  ean: string;
  name: string;
  brand: string;
  category: string;
  packageSize: string;
  imageUrl?: string;
  similarity: number;
}

export async function searchProductsByEmbedding(
  pool: Pool,
  vector: number[] | null | undefined,
  limit = 10,
  minSimilarity = 0.55
): Promise<VectorProductMatch[]> {
  if (!vector || vector.length === 0) {
    return [];
  }

  const vecLiteral = formatVectorLiteral(vector);
  const res = await pool.query(
    `SELECT id, ean, name, brand, category, package_size, image_url,
            1 - (embedding <=> $1::vector) AS similarity
     FROM products
     WHERE embedding IS NOT NULL
       AND 1 - (embedding <=> $1::vector) >= $2
     ORDER BY embedding <=> $1::vector ASC
     LIMIT $3`,
    [vecLiteral, minSimilarity, limit]
  );

  return res.rows.map((row) => ({
    id: row.id as string,
    ean: row.ean as string,
    name: row.name as string,
    brand: row.brand as string,
    category: row.category as string,
    packageSize: row.package_size as string,
    imageUrl: (row.image_url as string | null) ?? undefined,
    similarity: Number(row.similarity),
  }));
}

export async function searchProductsByVector(
  pool: Pool,
  queryText: string,
  limit = 10,
  minSimilarity = 0.55
): Promise<VectorProductMatch[]> {
  if (!getActiveAiProvider()) {
    return [];
  }

  const vector = await embedText(queryText);
  return searchProductsByEmbedding(pool, vector, limit, minSimilarity);
}
