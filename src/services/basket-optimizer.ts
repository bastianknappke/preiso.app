import type { BasketEntry, CouponDeal, PriceOffer, ProductItem } from '@/types/preiso';

export type OfferScope = 'all' | 'local' | 'online';

export function getOfferTotalPrice(offer: PriceOffer): number {
  return Number((offer.price + offer.shippingCost).toFixed(2));
}

export function filterOffersByScope(
  offers: PriceOffer[],
  scope: OfferScope,
  maxRadiusKm: number
): PriceOffer[] {
  return offers
    .filter((offer) => {
      if (offer.storeType === 'online') {
        return scope === 'all' || scope === 'online';
      }
      const withinRadius = offer.distanceKm === null || offer.distanceKm <= maxRadiusKm;
      return withinRadius && (scope === 'all' || scope === 'local');
    })
    .sort((a, b) => getOfferTotalPrice(a) - getOfferTotalPrice(b));
}

export function getBestOffer(
  product: ProductItem,
  scope: OfferScope = 'all',
  maxRadiusKm = 15
): PriceOffer | null {
  const sorted = filterOffersByScope(product.offers, scope, maxRadiusKm);
  return sorted[0] ?? null;
}

export interface StoreBasketSummary {
  storeName: string;
  branchLabel: string;
  distanceKm: number | null;
  isOnline: boolean;
  totalPrice: number;
  coveredItems: number;
  totalItems: number;
}

export interface SplitLineDecision {
  product: ProductItem;
  quantity: number;
  offer: PriceOffer;
  lineTotal: number;
}

export interface BasketOptimizationResult {
  singleStoreRankings: StoreBasketSummary[];
  smartSplitTotal: number;
  smartSplitDecisions: SplitLineDecision[];
  savingsVsBestSingleStore: number;
}

/**
 * Compares buying the full basket in one local store vs. splitting across
 * the cheapest local & online offers (including shipping per store).
 */
export function optimizeBasket(
  entries: BasketEntry[],
  products: ProductItem[],
  maxRadiusKm: number
): BasketOptimizationResult {
  const productMap = new Map(products.map((item) => [item.id, item]));
  const activeLines = entries
    .filter((entry) => entry.quantity > 0)
    .map((entry) => ({ entry, product: productMap.get(entry.productId) }))
    .filter((pair): pair is { entry: BasketEntry; product: ProductItem } => Boolean(pair.product));

  const storeBuckets = new Map<
    string,
    {
      storeName: string;
      branchLabel: string;
      distanceKm: number | null;
      isOnline: boolean;
      shippingCost: number;
      subtotal: number;
      coveredItems: number;
    }
  >();

  const smartDecisionsRaw: Array<{
    product: ProductItem;
    quantity: number;
    offer: PriceOffer;
  }> = [];

  for (const { entry, product } of activeLines) {
    const validOffers = filterOffersByScope(product.offers, 'all', maxRadiusKm);
    if (validOffers.length > 0) {
      smartDecisionsRaw.push({
        product,
        quantity: entry.quantity,
        offer: validOffers[0],
      });
    }

    for (const offer of validOffers) {
      const existing = storeBuckets.get(offer.storeName);
      const itemCost = offer.price * entry.quantity;
      if (!existing) {
        storeBuckets.set(offer.storeName, {
          storeName: offer.storeName,
          branchLabel: offer.branchLabel,
          distanceKm: offer.distanceKm,
          isOnline: offer.storeType === 'online',
          shippingCost: offer.shippingCost,
          subtotal: itemCost,
          coveredItems: 1,
        });
      } else {
        existing.subtotal += itemCost;
        existing.shippingCost = Math.max(existing.shippingCost, offer.shippingCost);
        existing.coveredItems += 1;
      }
    }
  }

  const totalItems = activeLines.length;
  const singleStoreRankings: StoreBasketSummary[] = Array.from(storeBuckets.values())
    .map((bucket) => ({
      storeName: bucket.storeName,
      branchLabel: bucket.branchLabel,
      distanceKm: bucket.distanceKm,
      isOnline: bucket.isOnline,
      totalPrice: Number((bucket.subtotal + bucket.shippingCost).toFixed(2)),
      coveredItems: bucket.coveredItems,
      totalItems,
    }))
    .sort((a, b) => {
      if (b.coveredItems !== a.coveredItems) {
        return b.coveredItems - a.coveredItems;
      }
      return a.totalPrice - b.totalPrice;
    });

  // Charge shipping once per distinct online store in the smart split
  const chargedShippingStores = new Set<string>();
  let smartSplitTotal = 0;
  const smartSplitDecisions: SplitLineDecision[] = smartDecisionsRaw.map((decision) => {
    const addShipping =
      decision.offer.shippingCost > 0 && !chargedShippingStores.has(decision.offer.storeName);
    if (addShipping) {
      chargedShippingStores.add(decision.offer.storeName);
    }
    const lineTotal = Number(
      (decision.offer.price * decision.quantity + (addShipping ? decision.offer.shippingCost : 0)).toFixed(2)
    );
    smartSplitTotal += lineTotal;
    return {
      product: decision.product,
      quantity: decision.quantity,
      offer: decision.offer,
      lineTotal,
    };
  });

  smartSplitTotal = Number(smartSplitTotal.toFixed(2));
  const bestFullSingleStore = singleStoreRankings.find((store) => store.coveredItems === totalItems);
  const savingsVsBestSingleStore = bestFullSingleStore
    ? Number(Math.max(0, bestFullSingleStore.totalPrice - smartSplitTotal).toFixed(2))
    : 0;

  return {
    singleStoreRankings,
    smartSplitTotal,
    smartSplitDecisions,
    savingsVsBestSingleStore,
  };
}

export interface AppliedCouponDiscount {
  coupon: CouponDeal;
  discountAmount: number;
  storeSubtotal: number;
}

export interface CouponSavingsResult {
  totalCouponDiscount: number;
  netTotalAfterCoupons: number;
  appliedCoupons: AppliedCouponDiscount[];
}

export function calculateCouponSavings(
  optimization: BasketOptimizationResult,
  coupons: CouponDeal[],
  enabledCouponIds: string[]
): CouponSavingsResult {
  const enabledSet = new Set(enabledCouponIds);
  const storeSubtotals = new Map<string, number>();

  for (const decision of optimization.smartSplitDecisions) {
    const chain = decision.offer.storeName.toLowerCase();
    storeSubtotals.set(chain, (storeSubtotals.get(chain) ?? 0) + decision.lineTotal);
  }

  const appliedCoupons: AppliedCouponDiscount[] = [];
  let totalDiscount = 0;

  for (const coupon of coupons) {
    if (!enabledSet.has(coupon.id) || coupon.discountType === 'info') {
      continue;
    }
    const chainKey = coupon.storeChain.toLowerCase();
    const matchedStore = Array.from(storeSubtotals.entries()).find(
      ([storeName]) => storeName === chainKey || storeName.startsWith(chainKey)
    );
    if (!matchedStore) continue;

    const storeSubtotal = Number(matchedStore[1].toFixed(2));
    if (storeSubtotal < coupon.minSpend) continue;

    const discount =
      coupon.discountType === 'fixed_eur'
        ? Math.min(storeSubtotal, coupon.discountValue)
        : Number((storeSubtotal * (coupon.discountValue / 100)).toFixed(2));

    if (discount <= 0) continue;
    totalDiscount += discount;
    appliedCoupons.push({
      coupon,
      discountAmount: Number(discount.toFixed(2)),
      storeSubtotal,
    });
  }

  totalDiscount = Number(totalDiscount.toFixed(2));
  const netTotalAfterCoupons = Number(
    Math.max(0, optimization.smartSplitTotal - totalDiscount).toFixed(2)
  );

  return {
    totalCouponDiscount: totalDiscount,
    netTotalAfterCoupons,
    appliedCoupons,
  };
}

export interface TargetStoreTripSummary {
  storeName: string;
  branchLabel: string | null;
  coveredItems: Array<{
    product: ProductItem;
    quantity: number;
    offer: PriceOffer;
    lineTotal: number;
  }>;
  missingItems: Array<{
    product: ProductItem;
    quantity: number;
    fallbackOffer: PriceOffer | null;
  }>;
  totalItems: number;
  subtotal: number;
  shippingCost: number;
  appliedCoupons: AppliedCouponDiscount[];
  totalCouponDiscount: number;
  netTotal: number;
}

export function storeMatchesTarget(storeName: string, targetStore: string): boolean {
  const a = storeName.trim().toLowerCase();
  const b = targetStore.trim().toLowerCase();
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function getOfferForStore(
  product: ProductItem,
  targetStore: string,
  maxRadiusKm: number
): PriceOffer | null {
  const scoped = filterOffersByScope(product.offers, 'all', maxRadiusKm);
  return scoped.find((o) => storeMatchesTarget(o.storeName, targetStore)) ?? null;
}

export function analyzeTargetStoreBasket(
  entries: BasketEntry[],
  products: ProductItem[],
  maxRadiusKm: number,
  targetStore: string,
  coupons: CouponDeal[],
  enabledCouponIds: string[]
): TargetStoreTripSummary | null {
  if (!targetStore || targetStore === 'Alle') return null;

  const productMap = new Map(products.map((item) => [item.id, item]));
  const activeLines = entries
    .filter((entry) => entry.quantity > 0)
    .map((entry) => ({ entry, product: productMap.get(entry.productId) }))
    .filter((pair): pair is { entry: BasketEntry; product: ProductItem } => Boolean(pair.product));

  const coveredItems: TargetStoreTripSummary['coveredItems'] = [];
  const missingItems: TargetStoreTripSummary['missingItems'] = [];
  let branchLabel: string | null = null;
  let subtotal = 0;
  let shippingCost = 0;

  for (const { entry, product } of activeLines) {
    const storeOffer = getOfferForStore(product, targetStore, maxRadiusKm);
    if (storeOffer) {
      if (!branchLabel) branchLabel = storeOffer.branchLabel;
      const lineTotal = Number((storeOffer.price * entry.quantity).toFixed(2));
      subtotal += lineTotal;
      shippingCost = Math.max(shippingCost, storeOffer.shippingCost);
      coveredItems.push({
        product,
        quantity: entry.quantity,
        offer: storeOffer,
        lineTotal,
      });
    } else {
      const fallbackOffer = getBestOffer(product, 'all', maxRadiusKm);
      missingItems.push({
        product,
        quantity: entry.quantity,
        fallbackOffer,
      });
    }
  }

  subtotal = Number(subtotal.toFixed(2));
  const enabledSet = new Set(enabledCouponIds);
  const appliedCoupons: AppliedCouponDiscount[] = [];
  let totalCouponDiscount = 0;

  for (const coupon of coupons) {
    if (!enabledSet.has(coupon.id) || coupon.discountType === 'info') continue;
    if (!storeMatchesTarget(coupon.storeChain, targetStore)) continue;
    if (subtotal < coupon.minSpend) continue;
    const discount =
      coupon.discountType === 'fixed_eur'
        ? Math.min(subtotal, coupon.discountValue)
        : Number((subtotal * (coupon.discountValue / 100)).toFixed(2));
    if (discount <= 0) continue;
    totalCouponDiscount += discount;
    appliedCoupons.push({
      coupon,
      discountAmount: Number(discount.toFixed(2)),
      storeSubtotal: subtotal,
    });
  }

  totalCouponDiscount = Number(totalCouponDiscount.toFixed(2));
  const netTotal = Number(Math.max(0, subtotal + shippingCost - totalCouponDiscount).toFixed(2));

  return {
    storeName: targetStore,
    branchLabel,
    coveredItems,
    missingItems,
    totalItems: activeLines.length,
    subtotal: Number((subtotal + shippingCost).toFixed(2)),
    shippingCost,
    appliedCoupons,
    totalCouponDiscount,
    netTotal,
  };
}

export function formatEuro(value: number): string {
  return `${value.toFixed(2).replace('.', ',')} €`;
}
