import type { CouponDeal, ProductItem, ScannedReceipt } from '@/types/preiso';

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/$/, '');

export interface PostalLocationInfo {
  postalCode: string;
  city: string;
  lat: number;
  lng: number;
}

export function isBackendConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

export async function fetchBackendProductsWithLocation(params: {
  query?: string;
  category?: string;
  postalCode?: string;
  radiusKm?: number;
  store?: string;
  limit?: number;
  offset?: number;
  includeUnpriced?: boolean;
}): Promise<{
  products: ProductItem[];
  totalCount: number;
  hasMore: boolean;
  location: PostalLocationInfo | null;
} | null> {
  if (!API_BASE_URL) return null;

  try {
    const url = new URL(`${API_BASE_URL}/api/products`);
    if (params.query) url.searchParams.set('q', params.query);
    if (params.category && params.category !== 'Alle') {
      url.searchParams.set('category', params.category);
    }
    if (params.postalCode) url.searchParams.set('plz', params.postalCode);
    if (params.radiusKm) url.searchParams.set('radiusKm', String(params.radiusKm));
    if (params.store && params.store !== 'Alle') {
      url.searchParams.set('store', params.store);
    }
    if (params.limit !== undefined) url.searchParams.set('limit', String(params.limit));
    if (params.offset !== undefined) url.searchParams.set('offset', String(params.offset));
    if (params.includeUnpriced) url.searchParams.set('includeUnpriced', '1');

    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const data = (await res.json()) as {
      products?: ProductItem[];
      totalCount?: number;
      hasMore?: boolean;
      location?: PostalLocationInfo | null;
    };
    const products = data.products ?? [];
    return {
      products,
      totalCount: data.totalCount ?? products.length,
      hasMore: Boolean(data.hasMore),
      location: data.location ?? null,
    };
  } catch {
    return null;
  }
}

export async function fetchBackendProducts(params: {
  query?: string;
  category?: string;
  postalCode?: string;
  radiusKm?: number;
  store?: string;
  includeUnpriced?: boolean;
}): Promise<ProductItem[] | null> {
  const res = await fetchBackendProductsWithLocation(params);
  return res ? res.products : null;
}

export async function fetchBackendCoupons(): Promise<CouponDeal[] | null> {
  if (!API_BASE_URL) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/coupons`);
    if (!res.ok) return null;
    const data = (await res.json()) as { coupons?: CouponDeal[] };
    return data.coupons ?? null;
  } catch {
    return null;
  }
}

export async function submitBackendPriceReport(params: {
  productId: string;
  storeName: string;
  postalCode: string;
  price: number;
  product?: {
    ean: string;
    name: string;
    brand?: string;
    category?: string;
    packageSize?: string;
    imageUrl?: string;
  };
}): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  if (!API_BASE_URL) return { ok: false, offline: true };
  try {
    const res = await fetch(`${API_BASE_URL}/api/prices/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: payload.error ?? 'Preismeldung abgelehnt.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function scanReceiptWithBackend(params: {
  imageBase64: string;
  mimeType?: string;
  storeNameHint?: string;
  postalCode?: string;
}): Promise<{ receipt?: ScannedReceipt; error?: string; offline?: boolean }> {
  if (!API_BASE_URL) return { offline: true };
  try {
    const res = await fetch(`${API_BASE_URL}/api/receipts/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      receipt?: ScannedReceipt;
      error?: string;
    };
    if (!res.ok) {
      return { error: data.error ?? 'Beleg wurde von der Prüfung abgelehnt.' };
    }
    return { receipt: data.receipt };
  } catch {
    return { offline: true };
  }
}

export interface SmartResolvedListItem {
  rawQuery: string;
  quantity: number;
  categoryHint: string;
  bestMatch: ProductItem | null;
  alternatives: ProductItem[];
}

export async function resolveSmartShoppingList(params: {
  text: string;
  postalCode?: string;
  radiusKm?: number;
  targetStore?: string;
}): Promise<SmartResolvedListItem[] | null> {
  if (!API_BASE_URL) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/shopping-list/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: params.text,
        plz: params.postalCode,
        radiusKm: params.radiusKm,
        targetStore: params.targetStore && params.targetStore !== 'Alle' ? params.targetStore : undefined,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { resolvedItems?: SmartResolvedListItem[] };
    return data.resolvedItems ?? null;
  } catch {
    return null;
  }
}

export interface RematchedListItem {
  currentProductId: string;
  query: string;
  bestMatch: ProductItem | null;
  alternatives: ProductItem[];
}

export async function rematchSmartShoppingList(params: {
  targetStore?: string;
  postalCode?: string;
  radiusKm?: number;
  items: Array<{ productId: string; query: string }>;
}): Promise<RematchedListItem[] | null> {
  if (!API_BASE_URL || params.items.length === 0) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/shopping-list/rematch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetStore: params.targetStore && params.targetStore !== 'Alle' ? params.targetStore : undefined,
        plz: params.postalCode,
        radiusKm: params.radiusKm,
        items: params.items,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { rematched?: RematchedListItem[] };
    return data.rematched ?? null;
  } catch {
    return null;
  }
}
