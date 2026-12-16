import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  INITIAL_ALERTS,
  INITIAL_BASKET,
  INITIAL_COUPONS,
  INITIAL_PRODUCTS,
  INITIAL_RECEIPTS,
} from '@/data/catalog';
import {
  fetchAutoDetectedLocation,
  fetchBackendCoupons,
  fetchBackendProducts,
  fetchBackendProductsWithLocation,
  rematchSmartShoppingList,
  resolveSmartShoppingList,
  scanReceiptWithBackend,
  submitBackendPriceReport,
} from '@/services/api';
import {
  analyzeTargetStoreBasket,
  calculateCouponSavings,
  getBestOffer,
  getOfferForStore,
  optimizeBasket,
  type BasketOptimizationResult,
  type CouponSavingsResult,
  type TargetStoreTripSummary,
} from '@/services/basket-optimizer';
import { lookupOpenFoodFactsByEan } from '@/services/open-food-facts';
import type { ProBillingCycle } from '@/services/pro';
import type {
  BasketEntry,
  CouponDeal,
  CustomListItem,
  PriceAlert,
  PriceOffer,
  ProductItem,
  ReceiptLineItem,
  ScannedReceipt,
} from '@/types/preiso';

interface PreisoContextValue {
  postalCode: string;
  setPostalCode: (postalCode: string) => void;
  cityName: string;
  loadingLocation: boolean;
  radiusKm: number;
  setRadiusKm: (radius: number) => void;
  targetStore: string;
  setTargetStore: (store: string) => void;
  rematchingStore: boolean;
  products: ProductItem[];
  catalogTotalCount: number;
  loadingMoreProducts: boolean;
  getCategoryCatalogInfo: (category: string) => { totalCount: number; hasMore: boolean };
  ensureCategoryCatalogLoaded: (category: string) => Promise<void>;
  loadMoreCatalogProducts: (category: string) => Promise<void>;
  basket: BasketEntry[];
  customListItems: CustomListItem[];
  receipts: ScannedReceipt[];
  alerts: PriceAlert[];
  coupons: CouponDeal[];
  enabledCouponIds: string[];
  couponSavings: CouponSavingsResult;
  basketOptimization: BasketOptimizationResult;
  targetStoreTrip: TargetStoreTripSummary | null;
  totalBasketItemsCount: number;
  toggleCoupon: (couponId: string) => void;
  addToBasket: (productId: string, delta?: number) => void;
  setBasketQuantity: (productId: string, quantity: number) => void;
  toggleBasketChecked: (productId: string) => void;
  swapBasketProduct: (oldProductId: string, newProduct: ProductItem) => void;
  addSmartShoppingInput: (rawText: string) => Promise<{ matchedCount: number; customCount: number }>;
  toggleCustomListChecked: (id: string) => void;
  setCustomListQuantity: (id: string, quantity: number) => void;
  clearCheckedItems: () => void;
  findOrFetchProductByEan: (ean: string) => Promise<ProductItem | null>;
  searchLiveCatalog: (query: string, category?: string) => Promise<ProductItem[]>;
  reportCommunityPrice: (params: {
    productId: string;
    storeName: string;
    price: number;
    distanceKm?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  ingestReceiptPhoto: (params: {
    storeName: string;
    branchLabel: string;
    imageUri?: string;
    imageBase64?: string;
    mimeType?: string;
    detectedItems?: Array<{ productId: string; paidPrice: number }>;
  }) => Promise<ScannedReceipt>;
  toggleAlert: (alertId: string) => void;
  upsertAlert: (productId: string, targetPrice: number, channel: PriceAlert['channel']) => void;
  isPro: boolean;
  proBillingCycle: ProBillingCycle;
  activateProPreview: (cycle?: ProBillingCycle) => void;
  deactivatePro: () => void;
  resetLocalAppData: () => void;
}

const PreisoContext = createContext<PreisoContextValue | null>(null);

const LOCATION_STORAGE_KEY = 'preiso_location_v1';
const PRO_STORAGE_KEY = 'preiso_pro_v1';

export function PreisoProvider({ children }: { children: React.ReactNode }) {
  const [postalCode, setPostalCodeState] = useState('10115');
  const [cityName, setCityName] = useState('Berlin');
  const hasManualLocationRef = useRef(false);
  const setPostalCode = useCallback((nextPlz: string, isManual = true) => {
    const clean = nextPlz.replace(/\D/g, '').slice(0, 5);
    if (isManual && clean.length === 5) {
      hasManualLocationRef.current = true;
      void AsyncStorage.setItem(
        LOCATION_STORAGE_KEY,
        JSON.stringify({ postalCode: clean, manual: true })
      ).catch(() => {});
    }
    setPostalCodeState(nextPlz);
  }, []);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [radiusKm, setRadiusKm] = useState(10);
  const [isPro, setIsPro] = useState(false);
  const [proBillingCycle, setProBillingCycle] = useState<ProBillingCycle>('yearly');
  const [targetStore, setTargetStoreState] = useState<string>('Alle');
  const [rematchingStore, setRematchingStore] = useState(false);
  const [products, setProducts] = useState<ProductItem[]>(INITIAL_PRODUCTS);
  const [categoryMeta, setCategoryMeta] = useState<
    Record<string, { offset: number; totalCount: number; hasMore: boolean }>
  >({});
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const inFlightCategoryLoadsRef = useRef<Set<string>>(new Set());
  const [basket, setBasket] = useState<BasketEntry[]>(INITIAL_BASKET);
  const [customListItems, setCustomListItems] = useState<CustomListItem[]>([]);
  const [receipts, setReceipts] = useState<ScannedReceipt[]>(INITIAL_RECEIPTS);
  const [alerts, setAlerts] = useState<PriceAlert[]>(INITIAL_ALERTS);
  const [coupons, setCoupons] = useState<CouponDeal[]>(INITIAL_COUPONS);
  const [enabledCouponIds, setEnabledCouponIds] = useState<string[]>([
    'coupon-lidl-plus-advent',
    'coupon-amazon-sparabo',
  ]);

  const basketOptimization = useMemo(
    () => optimizeBasket(basket, products, radiusKm),
    [basket, products, radiusKm]
  );

  const couponSavings = useMemo(
    () => calculateCouponSavings(basketOptimization, coupons, enabledCouponIds),
    [basketOptimization, coupons, enabledCouponIds]
  );

  const targetStoreTrip = useMemo(
    () =>
      analyzeTargetStoreBasket(
        basket,
        products,
        radiusKm,
        targetStore,
        coupons,
        enabledCouponIds
      ),
    [basket, products, radiusKm, targetStore, coupons, enabledCouponIds]
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const storedRaw = await AsyncStorage.getItem(LOCATION_STORAGE_KEY);
        if (storedRaw) {
          const parsed = JSON.parse(storedRaw) as {
            postalCode?: string;
            cityName?: string;
            manual?: boolean;
          };
          if (parsed.postalCode && /^\d{5}$/.test(parsed.postalCode)) {
            if (!cancelled) {
              hasManualLocationRef.current = Boolean(parsed.manual);
              setPostalCodeState(parsed.postalCode);
              if (parsed.cityName) setCityName(parsed.cityName);
            }
            if (parsed.manual) return;
          }
        }
      } catch {
        // Ignore storage read failure
      }

      // Auto-detect current location on launch (Native GPS when granted, Web GPS if already granted, otherwise backend IP/Geo fallback)
      let coords: { lat: number; lng: number } | undefined;
      if (Platform.OS === 'web') {
        try {
          if (
            typeof navigator !== 'undefined' &&
            navigator.geolocation &&
            navigator.permissions?.query
          ) {
            const perm = await navigator.permissions.query({
              name: 'geolocation' as PermissionName,
            });
            if (perm.state === 'granted') {
              coords = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(
                  (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                  reject,
                  { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
                );
              });
            }
          }
        } catch {
          // Fall back to server IP geo detection
        }
      } else {
        try {
          let perm = await Location.getForegroundPermissionsAsync();
          if (perm.status === 'undetermined') {
            perm = await Location.requestForegroundPermissionsAsync();
          }
          if (perm.status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          }
        } catch {
          // Fall back to server IP geo detection
        }
      }

      const detected = await fetchAutoDetectedLocation(coords);
      if (!cancelled && detected && !hasManualLocationRef.current) {
        setPostalCodeState(detected.postalCode);
        setCityName(detected.city);
        void AsyncStorage.setItem(
          LOCATION_STORAGE_KEY,
          JSON.stringify({ postalCode: detected.postalCode, cityName: detected.city, manual: false })
        ).catch(() => {});
      }
    })();

    void (async () => {
      try {
        const proRaw = await AsyncStorage.getItem(PRO_STORAGE_KEY);
        if (proRaw) {
          const parsedPro = JSON.parse(proRaw) as {
            isPro?: boolean;
            cycle?: ProBillingCycle;
          };
          if (!cancelled && typeof parsedPro.isPro === 'boolean') {
            setIsPro(parsedPro.isPro);
          }
          if (!cancelled && (parsedPro.cycle === 'monthly' || parsedPro.cycle === 'yearly')) {
            setProBillingCycle(parsedPro.cycle);
          }
        }
      } catch {
        // Ignore storage read failure
      }
    })();

    void (async () => {
      const remoteCoupons = await fetchBackendCoupons();
      if (remoteCoupons && remoteCoupons.length > 0) {
        setCoupons(remoteCoupons);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const toggleCoupon = (couponId: string) => {
    setEnabledCouponIds((prev) =>
      prev.includes(couponId) ? prev.filter((id) => id !== couponId) : [...prev, couponId]
    );
  };

  const totalBasketItemsCount = useMemo(
    () =>
      basket.reduce((sum, item) => sum + (item.checked ? 0 : item.quantity), 0) +
      customListItems.reduce((sum, item) => sum + (item.checked ? 0 : item.quantity), 0),
    [basket, customListItems]
  );

  const mergeProducts = useCallback(
    (incoming: ProductItem[], options?: { replaceOffers?: boolean }) => {
      if (incoming.length === 0) return 0;
      let addedCount = 0;
      setProducts((prev) => {
        const incomingByEan = new Map(incoming.map((item) => [item.ean, item]));
        const next = prev.map((existing) => {
          const match = incomingByEan.get(existing.ean);
          if (!match || !options?.replaceOffers) {
            return existing;
          }
          return {
            ...existing,
            id: match.id,
            imageUrl: match.imageUrl ?? existing.imageUrl,
            offers: match.offers,
          };
        });

        const existingByEan = new Set(prev.map((p) => p.ean));
        for (const item of incoming) {
          if (!existingByEan.has(item.ean)) {
            existingByEan.add(item.ean);
            next.push(item);
            addedCount += 1;
          }
        }
        return next;
      });
      return addedCount;
    },
    []
  );

  useEffect(() => {
    const cleanPlz = postalCode.replace(/\D/g, '');
    if (cleanPlz.length !== 5) {
      return;
    }

    let cancelled = false;
    setLoadingLocation(true);

    void (async () => {
      const isBerlinArea = /^(10|12|13|14)\d{3}$/.test(cleanPlz);
      const res = await fetchBackendProductsWithLocation({
        query: '',
        postalCode: cleanPlz,
        radiusKm,
        limit: 40,
        offset: 0,
      });

      if (cancelled) return;

      if (res) {
        if (res.location?.city) {
          setCityName(res.location.city);
          if (hasManualLocationRef.current) {
            void AsyncStorage.setItem(
              LOCATION_STORAGE_KEY,
              JSON.stringify({ postalCode: cleanPlz, cityName: res.location.city, manual: true })
            ).catch(() => {});
          }
        }
        setCategoryMeta({
          Alle: {
            offset: res.products.length,
            totalCount: res.totalCount,
            hasMore: res.hasMore,
          },
        });
        const incomingByEan = new Map(res.products.map((p) => [p.ean, p]));
        setProducts((prev) => {
          const updated = prev.map((existing) => {
            const match = incomingByEan.get(existing.ean);
            if (match) {
              return {
                ...existing,
                id: match.id,
                imageUrl: match.imageUrl ?? existing.imageUrl,
                offers: match.offers,
              };
            }
            // Strip Berlin-seeded local offers when moving to another PLZ
            return isBerlinArea
              ? existing
              : {
                  ...existing,
                  offers: existing.offers.filter((o) => o.storeType === 'online'),
                };
          });

          const existingEans = new Set(updated.map((p) => p.ean));
          for (const item of res.products) {
            if (!existingEans.has(item.ean)) {
              existingEans.add(item.ean);
              updated.push(item);
            }
          }
          return updated.filter((p) => p.offers.length > 0);
        });
      } else {
        try {
          const plzRes = await fetch(`https://openplzapi.org/de/Localities?postalCode=${cleanPlz}`);
          if (plzRes.ok) {
            const data = (await plzRes.json()) as Array<{ name?: string }>;
            if (!cancelled && data[0]?.name) {
              setCityName(data[0].name);
            }
          }
        } catch {
          // Ignore offline lookup failure
        }

        if (!cancelled) {
          setProducts((prev) =>
            prev.map((p) => ({
              ...p,
              offers: isBerlinArea
                ? p.offers
                : p.offers.filter((o) => o.storeType === 'online'),
            }))
          );
        }
      }

      if (!cancelled) {
        setLoadingLocation(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [postalCode, radiusKm]);

  const addToBasket = (productId: string, delta = 1) => {
    setBasket((prev) => {
      const existing = prev.find((entry) => entry.productId === productId);
      if (!existing) {
        return delta > 0 ? [...prev, { productId, quantity: delta }] : prev;
      }
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((entry) => entry.productId !== productId);
      }
      return prev.map((entry) =>
        entry.productId === productId ? { ...entry, quantity: nextQty } : entry
      );
    });
  };

  const setBasketQuantity = (productId: string, quantity: number) => {
    setBasket((prev) => {
      if (quantity <= 0) {
        return prev.filter((entry) => entry.productId !== productId);
      }
      const exists = prev.some((entry) => entry.productId === productId);
      if (!exists) {
        return [...prev, { productId, quantity, checked: false }];
      }
      return prev.map((entry) =>
        entry.productId === productId ? { ...entry, quantity } : entry
      );
    });
  };

  const toggleBasketChecked = (productId: string) => {
    setBasket((prev) =>
      prev.map((entry) =>
        entry.productId === productId ? { ...entry, checked: !entry.checked } : entry
      )
    );
  };

  const swapBasketProduct = (oldProductId: string, newProduct: ProductItem) => {
    mergeProducts([newProduct], { replaceOffers: true });
    setBasket((prev) =>
      prev.map((entry) => {
        if (entry.productId !== oldProductId) return entry;
        const oldProduct = products.find((p) => p.id === oldProductId);
        const nextAlts = [
          ...(oldProduct ? [oldProduct] : []),
          ...(entry.alternatives ?? []).filter((a) => a.id !== newProduct.id),
        ];
        return {
          ...entry,
          productId: newProduct.id,
          alternatives: nextAlts.slice(0, 3),
        };
      })
    );
  };

  const toggleCustomListChecked = (id: string) => {
    setCustomListItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
    );
  };

  const setCustomListQuantity = (id: string, quantity: number) => {
    setCustomListItems((prev) =>
      quantity <= 0
        ? prev.filter((item) => item.id !== id)
        : prev.map((item) => (item.id === id ? { ...item, quantity } : item))
    );
  };

  const clearCheckedItems = () => {
    setBasket((prev) => prev.filter((entry) => !entry.checked));
    setCustomListItems((prev) => prev.filter((item) => !item.checked));
  };

  const setTargetStore = useCallback(
    (nextStore: string) => {
      setTargetStoreState(nextStore);
      const productById = new Map(products.map((p) => [p.id, p]));
      const itemsToRematch = basket
        .filter((entry) => !entry.checked)
        .map((entry) => {
          const prod = productById.get(entry.productId);
          const query = entry.sourceQuery ?? prod?.name ?? '';
          return query ? { productId: entry.productId, query } : null;
        })
        .filter((x): x is { productId: string; query: string } => Boolean(x));

      if (itemsToRematch.length === 0) return;

      void (async () => {
        setRematchingStore(true);
        const rematched = await rematchSmartShoppingList({
          targetStore: nextStore,
          postalCode,
          radiusKm,
          items: itemsToRematch,
        });
        setRematchingStore(false);
        if (!rematched || rematched.length === 0) return;

        const toMerge: ProductItem[] = [];
        for (const row of rematched) {
          if (row.bestMatch) {
            toMerge.push(row.bestMatch, ...row.alternatives);
          }
        }
        if (toMerge.length > 0) {
          mergeProducts(toMerge, { replaceOffers: true });
        }

        const rematchByOldId = new Map(rematched.map((r) => [r.currentProductId, r]));
        setBasket((prev) => {
          const updated: BasketEntry[] = [];
          const mergedQty = new Map<string, number>();

          for (const entry of prev) {
            const rm = rematchByOldId.get(entry.productId);
            const currentProd = productById.get(entry.productId);
            if (!rm || !rm.bestMatch || !currentProd) {
              updated.push(entry);
              continue;
            }

            const alreadyHasTargetOffer =
              nextStore !== 'Alle' && Boolean(getOfferForStore(currentProd, nextStore, radiusKm));
            const newHasTargetOffer =
              nextStore !== 'Alle' && Boolean(getOfferForStore(rm.bestMatch, nextStore, radiusKm));
            const targetKeywords = nextStore.toLowerCase();
            const isAlreadyStoreBrand =
              nextStore !== 'Alle' &&
              `${currentProd.brand} ${currentProd.name}`.toLowerCase().includes(targetKeywords);

            const shouldSwap =
              rm.bestMatch.id !== currentProd.id &&
              (nextStore === 'Alle'
                ? currentProd.offers.length === 0 && rm.bestMatch.offers.length > 0
                : !alreadyHasTargetOffer &&
                  !isAlreadyStoreBrand &&
                  (newHasTargetOffer || rm.bestMatch.id !== currentProd.id));

            const chosen = shouldSwap ? rm.bestMatch : currentProd;
            const nextAlts = shouldSwap
              ? [currentProd, ...rm.alternatives.filter((a) => a.id !== chosen.id && a.id !== currentProd.id)].slice(0, 3)
              : rm.alternatives.filter((a) => a.id !== chosen.id).slice(0, 3);

            const existingIdx = mergedQty.get(chosen.id);
            if (existingIdx !== undefined) {
              updated[existingIdx] = {
                ...updated[existingIdx],
                quantity: updated[existingIdx].quantity + entry.quantity,
              };
            } else {
              mergedQty.set(chosen.id, updated.length);
              updated.push({
                ...entry,
                productId: chosen.id,
                alternatives: nextAlts.length > 0 ? nextAlts : entry.alternatives,
              });
            }
          }
          return updated;
        });
      })();
    },
    [basket, mergeProducts, postalCode, products, radiusKm]
  );

  const addSmartShoppingInput = async (
    rawText: string
  ): Promise<{ matchedCount: number; customCount: number }> => {
    const clean = rawText.trim();
    if (!clean) return { matchedCount: 0, customCount: 0 };

    const resolved = await resolveSmartShoppingList({
      text: clean,
      postalCode,
      radiusKm,
      targetStore,
    });

    if (resolved && resolved.length > 0) {
      const toMerge: ProductItem[] = [];
      let matchedCount = 0;
      let customCount = 0;

      for (const item of resolved) {
        if (item.bestMatch) {
          toMerge.push(item.bestMatch, ...item.alternatives);
        }
      }
      if (toMerge.length > 0) {
        mergeProducts(toMerge, { replaceOffers: true });
      }

      for (const item of resolved) {
        if (item.bestMatch) {
          const match = item.bestMatch;
          matchedCount += 1;
          setBasket((prev) => {
            const existing = prev.find((e) => e.productId === match.id);
            if (existing) {
              return prev.map((e) =>
                e.productId === match.id
                  ? {
                      ...e,
                      quantity: e.quantity + item.quantity,
                      checked: false,
                      sourceQuery: e.sourceQuery ?? item.rawQuery,
                      alternatives:
                        item.alternatives.length > 0 ? item.alternatives : e.alternatives,
                    }
                  : e
              );
            }
            return [
              {
                productId: match.id,
                quantity: item.quantity,
                checked: false,
                sourceQuery: item.rawQuery,
                alternatives: item.alternatives,
              },
              ...prev,
            ];
          });
        } else {
          customCount += 1;
          setCustomListItems((prev) => [
            {
              id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: item.rawQuery,
              quantity: item.quantity,
              category: item.categoryHint || 'Sonstiges',
              checked: false,
            },
            ...prev,
          ]);
        }
      }

      return { matchedCount, customCount };
    }

    // Offline fallback: simple split + local product match
    const parts = clean
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    let matchedCount = 0;
    let customCount = 0;

    for (const part of parts) {
      const qtyMatch = part.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
      const quantity = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;
      const query = (qtyMatch ? qtyMatch[2] : part).trim();
      const local = products.find(
        (p) =>
          p.offers.length > 0 &&
          (p.name.toLowerCase().includes(query.toLowerCase()) ||
            p.brand.toLowerCase().includes(query.toLowerCase()))
      );
      if (local) {
        addToBasket(local.id, quantity);
        matchedCount += 1;
      } else {
        setCustomListItems((prev) => [
          {
            id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: query,
            quantity,
            category: 'Sonstiges',
            checked: false,
          },
          ...prev,
        ]);
        customCount += 1;
      }
    }
    return { matchedCount, customCount };
  };

  const catalogTotalCount = categoryMeta['Alle']?.totalCount ?? products.length;

  const getCategoryCatalogInfo = useCallback(
    (category: string) => {
      const meta = categoryMeta[category];
      if (meta) {
        return { totalCount: meta.totalCount, hasMore: meta.hasMore };
      }
      const localCount =
        category === 'Alle'
          ? products.length
          : products.filter((p) => p.category === category).length;
      return {
        totalCount: category === 'Alle' ? catalogTotalCount : localCount,
        hasMore: Boolean(categoryMeta['Alle']?.totalCount),
      };
    },
    [catalogTotalCount, categoryMeta, products]
  );

  const loadMoreCatalogProducts = useCallback(
    async (category: string) => {
      if (inFlightCategoryLoadsRef.current.has(category)) return;
      const meta = categoryMeta[category];
      const nextOffset = meta?.offset ?? 0;
      if (meta && !meta.hasMore) return;

      inFlightCategoryLoadsRef.current.add(category);
      setLoadingMoreProducts(true);
      try {
        const res = await fetchBackendProductsWithLocation({
          query: '',
          category,
          postalCode,
          radiusKm,
          limit: 30,
          offset: nextOffset,
        });
        if (!res) return;

        mergeProducts(res.products, { replaceOffers: true });
        setCategoryMeta((prev) => ({
          ...prev,
          [category]: {
            offset: nextOffset + res.products.length,
            totalCount: res.totalCount,
            hasMore: res.hasMore,
          },
        }));
      } finally {
        inFlightCategoryLoadsRef.current.delete(category);
        setLoadingMoreProducts(inFlightCategoryLoadsRef.current.size > 0);
      }
    },
    [categoryMeta, mergeProducts, postalCode, radiusKm]
  );

  const ensureCategoryCatalogLoaded = useCallback(
    async (category: string) => {
      if (categoryMeta[category]) return;
      await loadMoreCatalogProducts(category);
    },
    [categoryMeta, loadMoreCatalogProducts]
  );

  const findOrFetchProductByEan = async (rawEan: string): Promise<ProductItem | null> => {
    const cleanEan = rawEan.replace(/\D/g, '');
    const localMatch = products.find((p) => p.ean === cleanEan);
    if (localMatch) {
      return localMatch;
    }

    const backendMatch = await fetchBackendProducts({
      query: cleanEan,
      postalCode,
      radiusKm,
      includeUnpriced: true,
    });
    if (backendMatch && backendMatch[0]) {
      mergeProducts(backendMatch, { replaceOffers: true });
      return backendMatch[0];
    }

    const remoteProduct = await lookupOpenFoodFactsByEan(cleanEan);
    if (!remoteProduct) {
      return null;
    }

    mergeProducts([remoteProduct]);
    return remoteProduct;
  };

  const searchLiveCatalog = useCallback(
    async (query: string, category?: string): Promise<ProductItem[]> => {
      const trimmed = query.trim();
      if (trimmed.length < 2) return [];

      const backendItems = await fetchBackendProducts({
        query: trimmed,
        category,
        postalCode,
        radiusKm,
        store: targetStore,
      });
      if (backendItems && backendItems.length > 0) {
        const pricedItems = backendItems.filter((item) => item.offers.length > 0);
        if (pricedItems.length > 0) {
          mergeProducts(pricedItems, { replaceOffers: true });
        }
        return pricedItems;
      }

      return [];
    },
    [mergeProducts, postalCode, radiusKm, targetStore]
  );

  const reportCommunityPrice = async ({
    productId,
    storeName,
    price,
    distanceKm = 1.0,
  }: {
    productId: string;
    storeName: string;
    price: number;
    distanceKm?: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    const normalizedPrice = Number(price.toFixed(2));
    const reportedProduct = products.find((p) => p.id === productId);
    const backendRes = await submitBackendPriceReport({
      productId,
      storeName,
      postalCode,
      price: normalizedPrice,
      product: reportedProduct
        ? {
            ean: reportedProduct.ean,
            name: reportedProduct.name,
            brand: reportedProduct.brand,
            category: reportedProduct.category,
            packageSize: reportedProduct.packageSize,
            imageUrl: reportedProduct.imageUrl,
          }
        : undefined,
    });

    if (!backendRes.ok && !backendRes.offline) {
      return { ok: false, error: backendRes.error ?? 'Preismeldung abgelehnt.' };
    }

    const newOffer: PriceOffer = {
      id: `community-${Date.now()}`,
      storeName,
      branchLabel: `PLZ ${postalCode} · ${distanceKm.toFixed(1).replace('.', ',')} km`,
      storeType:
        storeName.toLowerCase().includes('lidl') ||
        storeName.toLowerCase().includes('aldi') ||
        storeName.toLowerCase().includes('netto')
          ? 'discount'
          : storeName.toLowerCase().includes('dm') || storeName.toLowerCase().includes('rossmann')
            ? 'drugstore'
            : storeName.toLowerCase().includes('mediamarkt') ||
                storeName.toLowerCase().includes('saturn') ||
                storeName.toLowerCase().includes('expert')
              ? 'electronics'
              : storeName.toLowerCase().includes('obi') ||
                  storeName.toLowerCase().includes('bauhaus') ||
                  storeName.toLowerCase().includes('hornbach') ||
                  storeName.toLowerCase().includes('toom') ||
                  storeName.toLowerCase().includes('hagebau')
                ? 'hardware'
                : 'supermarket',
      distanceKm,
      price: normalizedPrice,
      shippingCost: 0,
      unitPriceLabel: 'Community-Meldung',
      source: 'community_scan',
      freshnessLabel: 'Gerade eben gemeldet',
      inStock: true,
    };

    setProducts((prev) =>
      prev.map((product) => {
        if (product.id !== productId) {
          return product;
        }
        const withoutSameStore = product.offers.filter(
          (offer) => offer.storeName.toLowerCase() !== storeName.toLowerCase()
        );
        return {
          ...product,
          offers: [newOffer, ...withoutSameStore],
        };
      })
    );

    return { ok: true };
  };

  const ingestReceiptPhoto = async ({
    storeName,
    branchLabel,
    imageUri,
    imageBase64,
    mimeType,
    detectedItems,
  }: {
    storeName: string;
    branchLabel: string;
    imageUri?: string;
    imageBase64?: string;
    mimeType?: string;
    detectedItems?: Array<{ productId: string; paidPrice: number }>;
  }): Promise<ScannedReceipt> => {
    if (imageBase64) {
      const backendResult = await scanReceiptWithBackend({
        imageBase64,
        mimeType,
        storeNameHint: storeName,
        postalCode,
      });
      if (backendResult.error) {
        throw new Error(backendResult.error);
      }
      if (backendResult.receipt) {
        const enriched: ScannedReceipt = { ...backendResult.receipt, imageUri };
        setReceipts((prev) => [enriched, ...prev]);

        // Immediately merge newly scanned/updated receipt products to the front of the live catalog
        if (backendResult.addedProducts && backendResult.addedProducts.length > 0) {
          setProducts((prev) => {
            const addedByEan = new Map(backendResult.addedProducts!.map((p) => [p.ean, p]));
            const filtered = prev.filter((p) => !addedByEan.has(p.ean));
            return [...backendResult.addedProducts!, ...filtered];
          });
        }

        // If user hasn't locked a manual PLZ and receipt detected a German PLZ, switch to receipt region
        if (
          backendResult.postalCode &&
          /^\d{5}$/.test(backendResult.postalCode) &&
          !hasManualLocationRef.current &&
          backendResult.postalCode !== postalCode
        ) {
          setPostalCodeState(backendResult.postalCode);
          if (backendResult.city) {
            setCityName(backendResult.city);
          }
        }
        return enriched;
      }
      if (!backendResult.offline) {
        throw new Error('Kassenbon konnte nicht ausgewertet werden.');
      }
    }

    const linesInput = detectedItems ?? [
      { productId: 'cola-12x1', paidPrice: 14.49 },
      { productId: 'oatly-barista', paidPrice: 2.19 },
      { productId: 'finish-tabs', paidPrice: 12.99 },
    ];

    const lineItems: ReceiptLineItem[] = [];
    let totalPaid = 0;
    let potentialSavings = 0;

    for (const line of linesInput) {
      const product = products.find((p) => p.id === line.productId);
      if (!product) {
        continue;
      }
      const bestOffer = getBestOffer(product, 'all', radiusKm);
      const bestKnownPrice = bestOffer ? bestOffer.price + bestOffer.shippingCost : undefined;
      const diff = bestKnownPrice !== undefined ? Math.max(0, line.paidPrice - bestKnownPrice) : 0;

      totalPaid += line.paidPrice;
      potentialSavings += diff;

      lineItems.push({
        id: `line-${Date.now()}-${product.id}`,
        rawReceiptText: product.name.toUpperCase().slice(0, 22),
        matchedProductId: product.id,
        matchedName: product.name,
        paidPrice: Number(line.paidPrice.toFixed(2)),
        bestKnownPrice,
        bestKnownStore: bestOffer?.storeName,
      });

      void reportCommunityPrice({
        productId: product.id,
        storeName,
        price: line.paidPrice,
        distanceKm: 1.2,
      });
    }

    const receipt: ScannedReceipt = {
      id: `bon-${Date.now()}`,
      storeName,
      branchLabel,
      dateLabel: 'Gerade eben gescannt',
      totalPaid: Number(totalPaid.toFixed(2)),
      potentialSavings: Number(potentialSavings.toFixed(2)),
      imageUri,
      items: lineItems,
    };

    setReceipts((prev) => [receipt, ...prev]);
    return receipt;
  };

  const toggleAlert = (alertId: string) => {
    setAlerts((prev) =>
      prev.map((alert) => (alert.id === alertId ? { ...alert, active: !alert.active } : alert))
    );
  };

  const upsertAlert = (
    productId: string,
    targetPrice: number,
    channel: PriceAlert['channel']
  ) => {
    setAlerts((prev) => {
      const existing = prev.find((a) => a.productId === productId);
      if (existing) {
        return prev.map((a) =>
          a.productId === productId ? { ...a, targetPrice, channel, active: true } : a
        );
      }
      return [
        {
          id: `alert-${Date.now()}`,
          productId,
          targetPrice,
          channel,
          active: true,
        },
        ...prev,
      ];
    });
  };

  const activateProPreview = useCallback((cycle: ProBillingCycle = 'yearly') => {
    setIsPro(true);
    setProBillingCycle(cycle);
    void AsyncStorage.setItem(
      PRO_STORAGE_KEY,
      JSON.stringify({ isPro: true, cycle })
    ).catch(() => {});
  }, []);

  const deactivatePro = useCallback(() => {
    setIsPro(false);
    setRadiusKm((prev) => (prev > 20 ? 20 : prev));
    void AsyncStorage.setItem(
      PRO_STORAGE_KEY,
      JSON.stringify({ isPro: false, cycle: proBillingCycle })
    ).catch(() => {});
  }, [proBillingCycle]);

  const resetLocalAppData = () => {
    setBasket([]);
    setCustomListItems([]);
    setReceipts([]);
    setAlerts([]);
    setEnabledCouponIds([]);
    setTargetStoreState('Alle');
    setPostalCode('10115');
    setRadiusKm(10);
    setIsPro(false);
    void AsyncStorage.removeItem('preiso_kassenbon_onboarding_v1');
    void AsyncStorage.removeItem(PRO_STORAGE_KEY);
  };

  return (
    <PreisoContext.Provider
      value={{
        postalCode,
        setPostalCode,
        cityName,
        loadingLocation,
        radiusKm,
        setRadiusKm,
        targetStore,
        setTargetStore,
        rematchingStore,
        products,
        catalogTotalCount,
        loadingMoreProducts,
        getCategoryCatalogInfo,
        ensureCategoryCatalogLoaded,
        loadMoreCatalogProducts,
        basket,
        customListItems,
        receipts,
        alerts,
        coupons,
        enabledCouponIds,
        couponSavings,
        basketOptimization,
        targetStoreTrip,
        totalBasketItemsCount,
        toggleCoupon,
        addToBasket,
        setBasketQuantity,
        toggleBasketChecked,
        swapBasketProduct,
        addSmartShoppingInput,
        toggleCustomListChecked,
        setCustomListQuantity,
        clearCheckedItems,
        findOrFetchProductByEan,
        searchLiveCatalog,
        reportCommunityPrice,
        ingestReceiptPhoto,
        toggleAlert,
        upsertAlert,
        isPro,
        proBillingCycle,
        activateProPreview,
        deactivatePro,
        resetLocalAppData,
      }}>
      {children}
    </PreisoContext.Provider>
  );
}

export function usePreiso() {
  const ctx = useContext(PreisoContext);
  if (!ctx) {
    throw new Error('usePreiso must be used inside PreisoProvider');
  }
  return ctx;
}
