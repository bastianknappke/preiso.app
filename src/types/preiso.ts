export type StoreType =
  | 'supermarket'
  | 'discount'
  | 'drugstore'
  | 'electronics'
  | 'hardware'
  | 'online';

export type PriceSource = 'prospekt' | 'community_bon' | 'community_scan' | 'online_feed';

export type ProductCategory =
  | 'Getränke'
  | 'Haushalt'
  | 'Lebensmittel'
  | 'Drogerie'
  | 'Elektronik'
  | 'Baumarkt';

export interface PriceOffer {
  id: string;
  storeName: string;
  branchLabel: string;
  storeType: StoreType;
  distanceKm: number | null;
  price: number;
  shippingCost: number;
  unitPriceLabel: string;
  source: PriceSource;
  freshnessLabel: string;
  validUntilLabel?: string;
  deliveryEtaLabel?: string;
  affiliateUrl?: string;
  inStock: boolean;
}

export interface ProductItem {
  id: string;
  ean: string;
  name: string;
  brand: string;
  category: ProductCategory;
  packageSize: string;
  imageUrl?: string;
  offers: PriceOffer[];
}

export interface BasketEntry {
  productId: string;
  quantity: number;
  checked?: boolean;
  sourceQuery?: string;
  alternatives?: ProductItem[];
}

export interface CustomListItem {
  id: string;
  title: string;
  quantity: number;
  category: string;
  checked: boolean;
}

export interface ReceiptLineItem {
  id: string;
  rawReceiptText: string;
  matchedProductId?: string;
  matchedName: string;
  quantity?: number;
  unitPrice?: number;
  paidPrice: number;
  bestKnownPrice?: number;
  bestKnownStore?: string;
}

export interface ScannedReceipt {
  id: string;
  storeName: string;
  branchLabel: string;
  dateLabel: string;
  totalPaid: number;
  potentialSavings: number;
  imageUri?: string;
  items: ReceiptLineItem[];
}

export interface PriceAlert {
  id: string;
  productId: string;
  targetPrice: number;
  channel: 'both' | 'local' | 'online';
  active: boolean;
}

export interface CouponDeal {
  id: string;
  storeChain: string;
  title: string;
  discountType: 'percent' | 'fixed_eur' | 'info';
  discountValue: number;
  minSpend: number;
  category: string;
  activationType: 'app_coupon' | 'newsletter' | 'referral' | 'club' | 'spar_abo' | 'code';
  codeOrHint: string;
  validUntilLabel: string;
  conditionsText: string;
  sourceLabel: string;
}
