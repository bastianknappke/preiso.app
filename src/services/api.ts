import type { CouponDeal, ProductItem, ScannedReceipt } from '@/types/preiso';

const RAW_API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/$/, '');
const IS_LOCAL_HOST =
  typeof window !== 'undefined' &&
  (window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1');

const API_BASE_URL =
  !IS_LOCAL_HOST &&
  (!RAW_API_URL || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(RAW_API_URL))
    ? 'https://www.preiso.app'
    : RAW_API_URL || 'https://www.preiso.app';

export interface PostalLocationInfo {
  postalCode: string;
  city: string;
  lat: number;
  lng: number;
}

export function isBackendConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

async function reverseGeocodeNominatim(coords: {
  lat: number;
  lng: number;
}): Promise<PostalLocationInfo | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${coords.lat}&lon=${coords.lng}&format=json&addressdetails=1&accept-language=de`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      address?: {
        postcode?: string;
        country_code?: string;
        city?: string;
        town?: string;
        village?: string;
        municipality?: string;
      };
    };
    const plz = (data.address?.postcode ?? '').replace(/\D/g, '').slice(0, 5);
    if (plz.length !== 5 || (data.address?.country_code && data.address.country_code !== 'de')) {
      return null;
    }
    const city =
      data.address?.city ??
      data.address?.town ??
      data.address?.village ??
      data.address?.municipality ??
      `PLZ ${plz}`;
    return { postalCode: plz, city, lat: coords.lat, lng: coords.lng };
  } catch {
    return null;
  }
}

export async function fetchAutoDetectedLocation(coords?: {
  lat: number;
  lng: number;
}): Promise<PostalLocationInfo | null> {
  if (API_BASE_URL) {
    try {
      const url = new URL(`${API_BASE_URL}/api/location/auto`);
      if (coords) {
        url.searchParams.set('lat', String(coords.lat));
        url.searchParams.set('lng', String(coords.lng));
      }
      const res = await fetch(url.toString());
      if (res.ok) {
        const data = (await res.json()) as { location?: PostalLocationInfo | null };
        if (data.location?.postalCode) {
          return data.location;
        }
      }
    } catch {
      // Fall through to direct reverse geocoding when coordinates are present
    }
  }
  if (coords) {
    return reverseGeocodeNominatim(coords);
  }
  return null;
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
}): Promise<{
  receipt?: ScannedReceipt;
  addedProducts?: ProductItem[];
  postalCode?: string;
  city?: string;
  error?: string;
  offline?: boolean;
}> {
  if (!API_BASE_URL) return { offline: true };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(`${API_BASE_URL}/api/receipts/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(params),
    });
    const rawText = await res.text().catch(() => '');
    let data: {
      receipt?: ScannedReceipt;
      addedProducts?: ProductItem[];
      postalCode?: string;
      city?: string;
      error?: string;
    } = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        data = {};
      }
    }
    if (!res.ok) {
      if (res.status === 413) {
        return {
          error:
            'Das Foto ist zu groß für den Upload. Bitte näher herangehen oder ein kleineres Foto wählen.',
        };
      }
      if (res.status >= 500) {
        return {
          error:
            data.error ??
            'Die Kassenbon-KI ist gerade vorübergehend überlastet. Bitte in ein paar Sekunden erneut versuchen.',
        };
      }
      return { error: data.error ?? 'Beleg wurde von der Prüfung abgelehnt.' };
    }
    return {
      receipt: data.receipt,
      addedProducts: data.addedProducts,
      postalCode: data.postalCode,
      city: data.city,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        error:
          'Die Auswertung hat zu lange gedauert (Timeout). Bitte gutes Licht nutzen und erneut scannen.',
      };
    }
    return { offline: true };
  } finally {
    clearTimeout(timeout);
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
