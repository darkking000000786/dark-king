export type ProductCategory =
  | 'Audio & Tech'
  | 'Home & Lighting'
  | 'Carry & Objects'
  | 'Desk & Studio';

export type StyleTag =
  | 'Architectural'
  | 'Acoustic'
  | 'Tactile Craft'
  | 'Workspace';

export type ProductAvailability = 'In Stock' | 'Limited Run' | 'Out of Stock';

export interface Product {
  id: string;
  brand: string;
  name: string;
  category: ProductCategory;
  styles: StyleTag[];
  priceCents: number;
  rating: number;
  reviewCount: number;
  deliveryNote: string;
  image: string;
  variants: string[];
  summary: string;
  materials: string;
  dimensions: string;
  availability: ProductAvailability;
  complements: string[];
  featuredRank: number;
}

export interface CatalogOverride {
  productId: string;
  priceCents: number;
  availability: ProductAvailability;
  deliveryNote: string;
}

export interface CartItem {
  id: string;
  productId: string;
  variant: string;
  quantity: number;
  unitPriceCents: number;
}

export type OrderStatus =
  | 'confirmed'
  | 'packed'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  recipientName: string;
  shippingCity: string;
  shippingSummary: string;
  status: OrderStatus;
  currentHub: string;
  carrierName: string;
  trackingCode: string;
  etaText: string;
  progressPercent: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  itemCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  userId: string;
  productId: string;
  productName: string;
  variant: string;
  image: string;
  quantity: number;
  unitPriceCents: number;
}

export interface OrderEventRecord {
  id: string;
  orderId: string;
  userId: string;
  status: OrderStatus;
  title: string;
  location: string;
  detail: string;
  occurredAtMs: number;
}

export interface RecommendationSignals {
  viewedIds: string[];
  wishlistIds: string[];
  preferredCategories: ProductCategory[];
  preferredStyles: StyleTag[];
  categoryWeights: Record<string, number>;
  recentSearches: string[];
}

export interface ShippingProfile {
  email: string;
  fullName: string;
  phone: string;
  addressLine: string;
  city: string;
  postalCode: string;
}

export interface RecommendedProduct {
  product: Product;
  score: number;
  reason: string;
  basis: 'Paired Object' | 'Category Affinity' | 'Style Match' | 'Curator Pick';
}
