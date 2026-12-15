import type { ProductCategory, ProductItem } from '@/types/preiso';

interface OpenFoodFactsProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
  categories_tags?: string[];
}

interface OpenFoodFactsResponse {
  status: number;
  product?: OpenFoodFactsProduct;
}

interface OpenFoodFactsSearchResponse {
  products?: OpenFoodFactsProduct[];
}

function inferCategory(tags?: string[]): ProductCategory {
  const joined = (tags ?? []).join(' ').toLowerCase();
  if (
    joined.includes('electron') ||
    joined.includes('computer') ||
    joined.includes('phone') ||
    joined.includes('audio') ||
    joined.includes('headphone') ||
    joined.includes('charger') ||
    joined.includes('cable') ||
    joined.includes('battery') ||
    joined.includes('lamp') ||
    joined.includes('led') ||
    joined.includes('tv') ||
    joined.includes('camera')
  ) {
    return 'Elektronik';
  }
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

function mapOffProduct(ean: string, product: OpenFoodFactsProduct): ProductItem | null {
  const cleanEan = ean.replace(/\D/g, '');
  const name =
    product.product_name_de?.trim() ||
    product.product_name?.trim();
  if (cleanEan.length < 8 || !name) {
    return null;
  }
  const brand = product.brands?.split(',')[0]?.trim() || 'Unbekannte Marke';

  return {
    id: `off-${cleanEan}`,
    ean: cleanEan,
    name,
    brand,
    category: inferCategory(product.categories_tags),
    packageSize: product.quantity?.trim() || 'Standardpackung',
    imageUrl: product.image_front_small_url,
    offers: [],
  };
}

/**
 * Looks up an EAN/GTIN barcode against Open Food Facts and falls back to
 * Open Products Facts (for electronics, household, and general non-food items).
 */
export async function lookupOpenFoodFactsByEan(ean: string): Promise<ProductItem | null> {
  const sanitized = ean.replace(/\D/g, '');
  if (sanitized.length < 8) {
    return null;
  }

  const hosts = [
    'https://de.openfoodfacts.org',
    'https://world.openbeautyfacts.org',
    'https://world.openproductsfacts.org',
  ];

  for (const host of hosts) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(
        `${host}/api/v2/product/${sanitized}.json?fields=code,product_name,product_name_de,brands,quantity,image_front_small_url,categories_tags`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as OpenFoodFactsResponse;
      if (payload.status !== 1 || !payload.product) {
        continue;
      }

      const mapped = mapOffProduct(sanitized, payload.product);
      if (mapped) {
        return mapped;
      }
    } catch {
      // Try next open database
    }
  }

  return null;
}

/**
 * Searches German supermarket & drugstore products live on Open Food Facts + Open Beauty Facts.
 */
export async function searchOpenFoodFactsGermany(
  query: string,
  limit = 16
): Promise<ProductItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }

  const hosts = [
    'https://de.openfoodfacts.org',
    'https://world.openbeautyfacts.org',
  ];

  const results = await Promise.allSettled(
    hosts.map(async (host) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const url = new URL(`${host}/cgi/search.pl`);
        url.searchParams.set('search_terms', trimmed);
        url.searchParams.set('search_simple', '1');
        url.searchParams.set('action', 'process');
        url.searchParams.set('json', '1');
        url.searchParams.set('page_size', String(Math.ceil(limit / 2)));
        url.searchParams.set('countries_tags_en', 'germany');
        url.searchParams.set(
          'fields',
          'code,product_name,product_name_de,brands,quantity,image_front_small_url,categories_tags'
        );

        const response = await fetch(url.toString(), { signal: controller.signal });
        if (!response.ok) return [];
        const payload = (await response.json()) as OpenFoodFactsSearchResponse;
        const mapped: ProductItem[] = [];
        for (const row of payload.products ?? []) {
          const item = mapOffProduct(row.code ?? '', row);
          if (item) mapped.push(item);
        }
        return mapped;
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  const seenEans = new Set<string>();
  const combined: ProductItem[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const item of r.value) {
      if (!seenEans.has(item.ean)) {
        seenEans.add(item.ean);
        combined.push(item);
      }
    }
  }
  return combined.slice(0, limit);
}
