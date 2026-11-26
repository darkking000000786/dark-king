import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { ArrowRight, Bell, Check, ShieldCheck, Sparkles, Truck, X } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { Header, type ActiveSection } from './components/Header';
import { OrderTrackingView } from './components/OrderTrackingView';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { RecommendationSection } from './components/RecommendationSection';
import { SafeImage } from './components/SafeImage';
import {
  StorefrontCommandBar,
  type SortMode,
} from './components/StorefrontCommandBar';
import { CATALOG, CATEGORIES, HERO_IMAGE, PRODUCT_MAP } from './data/catalog';
import {
  auth,
  clampString,
  clampStringList,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeId,
} from './lib/firebase';
import {
  dispatchOrderStatusNotification,
  getNotificationPermission,
  requestNotificationPermission,
  type NotificationPermissionState,
  type ShipmentToastPayload,
} from './lib/orderNotificationService';
import {
  bumpCategoryWeight,
  computePersonalizedRecommendations,
  DEFAULT_SIGNALS,
} from './lib/recommendationEngine';
import type {
  CartItem,
  CatalogOverride,
  OrderEventRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  Product,
  ProductAvailability,
  ProductCategory,
  RecommendationSignals,
  ShippingProfile,
  StyleTag,
} from './types/shop';

const GUEST_CART_KEY = 'solvik_guest_cart_v1';
const GUEST_SIGNALS_KEY = 'solvik_guest_signals_v1';

function toMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function makeCartItemId(productId: string, variant: string): string {
  return sanitizeId(`${productId}__${variant.toLowerCase().replace(/\s+/g, '_')}`);
}

const NEXT_STAGE_MAP: Record<
  OrderStatus,
  {
    status: OrderStatus;
    progressPercent: number;
    etaText: string;
    hub: (city: string) => string;
    title: string;
    detail: string;
  } | null
> = {
  confirmed: {
    status: 'packed',
    progressPercent: 38,
    etaText: 'Preparing carrier handoff · Est. 2 days',
    hub: () => 'Portland Fulfillment Studio, OR',
    title: 'Packed & Quality Checked',
    detail: 'Items cushioned in molded pulp trays and sealed with carrier barcode.',
  },
  packed: {
    status: 'in_transit',
    progressPercent: 65,
    etaText: 'In transit · Arriving tomorrow by 6:00 PM',
    hub: (city) => `${city || 'Regional'} Air & Sort Hub`,
    title: 'Arrived at Regional Sort Facility',
    detail: 'Parcel cleared hub sorting and loaded onto regional express linehaul.',
  },
  in_transit: {
    status: 'out_for_delivery',
    progressPercent: 88,
    etaText: 'Out for delivery · Arriving today by 5:00 PM',
    hub: (city) => `${city || 'Local'} Courier Dispatch Van #14`,
    title: 'Out for Delivery',
    detail: 'Parcel scanned onto local electric courier route for doorstep delivery.',
  },
  out_for_delivery: {
    status: 'delivered',
    progressPercent: 100,
    etaText: 'Delivered today',
    hub: (city) => `Delivered — ${city || 'Destination'}`,
    title: 'Delivered to Recipient',
    detail: 'Handed to recipient at front entrance. Digital delivery confirmation recorded.',
  },
  delivered: null,
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeSection, setActiveSection] = useState<ActiveSection>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('order') ? 'orders' : 'shop';
    } catch {
      return 'shop';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_CART_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [signals, setSignals] = useState<RecommendationSignals>(() => {
    try {
      const raw = localStorage.getItem(GUEST_SIGNALS_KEY);
      return raw ? { ...DEFAULT_SIGNALS, ...(JSON.parse(raw) as Partial<RecommendationSignals>) } : DEFAULT_SIGNALS;
    } catch {
      return DEFAULT_SIGNALS;
    }
  });

  const [savedShipping, setSavedShipping] = useState<ShippingProfile | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [catalogOverrides, setCatalogOverrides] = useState<Record<string, CatalogOverride>>({});
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeOrderItems, setActiveOrderItems] = useState<OrderItemRecord[]>([]);
  const [activeOrderEvents, setActiveOrderEvents] = useState<OrderEventRecord[]>([]);
  const [recentOrderedItems, setRecentOrderedItems] = useState<OrderItemRecord[]>([]);

  const [inspectedProduct, setInspectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [shipmentAlert, setShipmentAlert] = useState<ShipmentToastPayload | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());
  const previousOrderStatusesRef = useRef<Map<string, OrderStatus>>(new Map());
  const ordersHydratedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!shipmentAlert) return;
    const t = window.setTimeout(() => setShipmentAlert(null), 6500);
    return () => window.clearTimeout(t);
  }, [shipmentAlert]);

  useEffect(() => {
    if (orders.length === 0) return;
    try {
      const targetOrderParam = new URLSearchParams(window.location.search).get('order');
      if (!targetOrderParam) return;
      const match = orders.find(
        (o) =>
          o.orderNumber.toLowerCase() === targetOrderParam.toLowerCase() ||
          o.id === targetOrderParam
      );
      if (match && activeOrderId !== match.id) {
        setActiveOrderId(match.id);
      }
    } catch {
      // ignore invalid URL search params
    }
  }, [orders, activeOrderId]);

  // Persist guest state locally when signed out
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cartItems));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [cartItems, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(GUEST_SIGNALS_KEY, JSON.stringify(signals));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [signals, user]);

  // Auth listener + user profile bootstrap + guest merge
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setOrders([]);
        setAdminOrders([]);
        setHasAdminDoc(false);
        setActiveOrderId(null);
        setActiveOrderItems([]);
        setActiveOrderEvents([]);
        setSavedShipping(null);
        previousOrderStatusesRef.current.clear();
        ordersHydratedRef.current = false;
        return;
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        setHasAdminDoc(adminSnap.exists());
      } catch {
        setHasAdminDoc(false);
      }

      const userPath = `users/${nextUser.uid}`;
      try {
        const userRef = doc(db, 'users', nextUser.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: nextUser.uid,
            displayName: clampString(
              nextUser.displayName || nextUser.phoneNumber || nextUser.email || 'Solvik Member',
              80
            ),
            photoURL: clampString(nextUser.photoURL || '', 500),
            preferredStyles: clampStringList(signals.preferredStyles, 8),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Merge any guest cart items into Firestore cart subcollection
        let guestCart: CartItem[] = [];
        try {
          const rawCart = localStorage.getItem(GUEST_CART_KEY);
          guestCart = rawCart ? (JSON.parse(rawCart) as CartItem[]) : [];
        } catch {
          guestCart = [];
        }
        if (guestCart.length > 0) {
          const batch = writeBatch(db);
          for (const item of guestCart) {
            const cId = sanitizeId(item.id);
            batch.set(doc(db, 'users', nextUser.uid, 'cartItems', cId), {
              uid: nextUser.uid,
              productId: sanitizeId(item.productId),
              variant: clampString(item.variant, 64),
              quantity: Math.max(1, Math.min(20, Math.round(item.quantity))),
              unitPriceCents: Math.max(100, Math.round(item.unitPriceCents)),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          localStorage.removeItem(GUEST_CART_KEY);
        }

        // Ensure preferences/signals doc exists and merge guest browsing signals
        const sigRef = doc(db, 'users', nextUser.uid, 'preferences', 'signals');
        const sigSnap = await getDoc(sigRef);
        if (!sigSnap.exists()) {
          await setDoc(sigRef, {
            uid: nextUser.uid,
            viewedIds: clampStringList(signals.viewedIds, 20),
            wishlistIds: clampStringList(signals.wishlistIds, 20),
            preferredCategories: clampStringList(signals.preferredCategories, 6),
            preferredStyles: clampStringList(signals.preferredStyles, 8),
            categoryWeights: signals.categoryWeights,
            recentSearches: clampStringList(signals.recentSearches, 8),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    });

    return () => unsub();
  }, []);

  const isAdmin = Boolean(
    user && ((user.email === 'kmkindustries1@gmail.com' && user.emailVerified) || hasAdminDoc)
  );

  // Publicly readable catalog overrides (price, stock, delivery note)
  useEffect(() => {
    const overridesPath = 'catalogOverrides';
    const unsubOverrides = onSnapshot(
      collection(db, 'catalogOverrides'),
      (snap) => {
        const nextMap: Record<string, CatalogOverride> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          nextMap[d.id] = {
            productId: String(data.productId || d.id),
            priceCents: Number(data.priceCents),
            availability: data.availability as ProductAvailability,
            deliveryNote: String(data.deliveryNote),
          };
        });
        setCatalogOverrides(nextMap);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, overridesPath)
    );
    return () => unsubOverrides();
  }, []);

  // Admin-wide real-time order stream across all customers
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setAdminOrders([]);
      return;
    }

    const adminOrdersPath = 'orders';
    const unsubAdminOrders = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        const nextOrders: OrderRecord[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              orderNumber: String(data.orderNumber),
              userId: String(data.userId),
              recipientName: String(data.recipientName),
              shippingCity: String(data.shippingCity),
              shippingSummary: String(data.shippingSummary),
              status: data.status as OrderStatus,
              currentHub: String(data.currentHub),
              carrierName: String(data.carrierName),
              trackingCode: String(data.trackingCode),
              etaText: String(data.etaText),
              progressPercent: Number(data.progressPercent),
              subtotalCents: Number(data.subtotalCents),
              shippingCents: Number(data.shippingCents),
              totalCents: Number(data.totalCents),
              itemCount: Number(data.itemCount),
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAdminOrders(nextOrders);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, adminOrdersPath)
    );

    return () => unsubAdminOrders();
  }, [authReady, user, isAdmin]);

  // Firestore real-time listeners (strictly gated on authReady && user)
  useEffect(() => {
    if (!authReady || !user) return;

    const cartPath = `users/${user.uid}/cartItems`;
    const unsubCart = onSnapshot(
      query(collection(db, 'users', user.uid, 'cartItems'), where('uid', '==', user.uid)),
      (snapshot) => {
        const next: CartItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId),
            variant: String(data.variant),
            quantity: Number(data.quantity),
            unitPriceCents: Number(data.unitPriceCents),
          };
        });
        setCartItems(next);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, cartPath)
    );

    const sigPath = `users/${user.uid}/preferences/signals`;
    const unsubSignals = onSnapshot(
      doc(db, 'users', user.uid, 'preferences', 'signals'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSignals({
            viewedIds: Array.isArray(d.viewedIds) ? d.viewedIds : [],
            wishlistIds: Array.isArray(d.wishlistIds) ? d.wishlistIds : [],
            preferredCategories: Array.isArray(d.preferredCategories) ? d.preferredCategories : [],
            preferredStyles: Array.isArray(d.preferredStyles) ? d.preferredStyles : [],
            categoryWeights:
              d.categoryWeights && typeof d.categoryWeights === 'object' ? d.categoryWeights : {},
            recentSearches: Array.isArray(d.recentSearches) ? d.recentSearches : [],
          });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, sigPath)
    );

    const shippingPath = `users/${user.uid}/private/shipping`;
    const unsubShipping = onSnapshot(
      doc(db, 'users', user.uid, 'private', 'shipping'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSavedShipping({
            email: String(d.email || ''),
            fullName: String(d.fullName || ''),
            phone: String(d.phone || ''),
            addressLine: String(d.addressLine || ''),
            city: String(d.city || ''),
            postalCode: String(d.postalCode || ''),
          });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, shippingPath)
    );

    const ordersPath = 'orders';
    const unsubOrders = onSnapshot(
      query(
        collection(db, 'orders'),
        where('userId', '==', user.uid)
      ),
      (snapshot) => {
        const nextOrders: OrderRecord[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              orderNumber: String(data.orderNumber),
              userId: String(data.userId),
              recipientName: String(data.recipientName),
              shippingCity: String(data.shippingCity),
              shippingSummary: String(data.shippingSummary),
              status: data.status as OrderStatus,
              currentHub: String(data.currentHub),
              carrierName: String(data.carrierName),
              trackingCode: String(data.trackingCode),
              etaText: String(data.etaText),
              progressPercent: Number(data.progressPercent),
              subtotalCents: Number(data.subtotalCents),
              shippingCents: Number(data.shippingCents),
              totalCents: Number(data.totalCents),
              itemCount: Number(data.itemCount),
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);

        if (ordersHydratedRef.current) {
          for (const ord of nextOrders) {
            const prevStatus = previousOrderStatusesRef.current.get(ord.id);
            dispatchOrderStatusNotification({
              order: ord,
              previousStatus: prevStatus,
              onFallbackToast: (payload) => setShipmentAlert(payload),
              onSelectOrder: (orderId) => {
                setActiveOrderId(orderId);
                setActiveSection('orders');
              },
            });
          }
        }

        const nextMap = new Map<string, OrderStatus>();
        for (const ord of nextOrders) {
          nextMap.set(ord.id, ord.status);
        }
        previousOrderStatusesRef.current = nextMap;
        ordersHydratedRef.current = true;

        setOrders(nextOrders);
        setActiveOrderId((prev) => {
          if (prev && nextOrders.some((o) => o.id === prev)) return prev;
          return nextOrders[0]?.id ?? null;
        });
      },
      (error) => handleFirestoreError(error, OperationType.LIST, ordersPath)
    );

    return () => {
      unsubCart();
      unsubSignals();
      unsubShipping();
      unsubOrders();
    };
  }, [authReady, user]);

  // Listen to active order items + live events subcollections
  useEffect(() => {
    if (!authReady || !user || !activeOrderId) {
      setActiveOrderItems([]);
      setActiveOrderEvents([]);
      return;
    }

    const itemsPath = `orders/${activeOrderId}/items`;
    const unsubItems = onSnapshot(
      query(collection(db, 'orders', activeOrderId, 'items'), where('userId', '==', user.uid)),
      (snap) => {
        const nextItems: OrderItemRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            orderId: String(data.orderId),
            userId: String(data.userId),
            productId: String(data.productId),
            productName: String(data.productName),
            variant: String(data.variant),
            image: String(data.image),
            quantity: Number(data.quantity),
            unitPriceCents: Number(data.unitPriceCents),
          };
        });
        setActiveOrderItems(nextItems);
        setRecentOrderedItems(nextItems);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, itemsPath)
    );

    const eventsPath = `orders/${activeOrderId}/events`;
    const unsubEvents = onSnapshot(
      query(
        collection(db, 'orders', activeOrderId, 'events'),
        where('userId', '==', user.uid)
      ),
      (snap) => {
        const nextEvents: OrderEventRecord[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              orderId: String(data.orderId),
              userId: String(data.userId),
              status: data.status as OrderStatus,
              title: String(data.title),
              location: String(data.location),
              detail: String(data.detail),
              occurredAtMs: toMillis(data.occurredAt),
            };
          })
          .sort((a, b) => b.occurredAtMs - a.occurredAtMs);
        setActiveOrderEvents(nextEvents);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, eventsPath)
    );

    return () => {
      unsubItems();
      unsubEvents();
    };
  }, [authReady, user, activeOrderId]);

  const persistSignals = useCallback(
    async (next: RecommendationSignals) => {
      setSignals(next);
      if (!user) return;
      const sigPath = `users/${user.uid}/preferences/signals`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'preferences', 'signals'), {
          uid: user.uid,
          viewedIds: clampStringList(next.viewedIds, 20),
          wishlistIds: clampStringList(next.wishlistIds, 20),
          preferredCategories: clampStringList(next.preferredCategories, 6),
          preferredStyles: clampStringList(next.preferredStyles, 8),
          categoryWeights: next.categoryWeights,
          recentSearches: clampStringList(next.recentSearches, 8),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, sigPath);
      }
    },
    [user]
  );

  // Track debounced search queries in personalization signals
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) return;
    const t = window.setTimeout(() => {
      if (signals.recentSearches[0]?.toLowerCase() === trimmed.toLowerCase()) return;
      const next: RecommendationSignals = {
        ...signals,
        recentSearches: clampStringList([trimmed, ...signals.recentSearches], 8),
      };
      void persistSignals(next);
    }, 800);
    return () => window.clearTimeout(t);
  }, [searchQuery, signals, persistSignals]);

  const handleRequestNotifications = async () => {
    const nextPerm = await requestNotificationPermission();
    setNotificationPermission(nextPerm);
    if (nextPerm === 'granted') {
      showToast('Browser delivery alerts enabled');
    } else if (nextPerm === 'denied') {
      showToast('System alerts blocked — in-app toast alerts active');
    }
  };

  const handleSignIn = () => {
    setIsAuthOpen(true);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setCartItems([]);
    showToast('Signed out');
  };

  const handleInspectProduct = (product: Product) => {
    setInspectedProduct(product);
    const next: RecommendationSignals = {
      ...signals,
      viewedIds: clampStringList([product.id, ...signals.viewedIds], 20),
      categoryWeights: bumpCategoryWeight(signals.categoryWeights, product.category, 2),
    };
    void persistSignals(next);
  };

  const handleToggleWishlist = (product: Product) => {
    const exists = signals.wishlistIds.includes(product.id);
    const wishlistIds = exists
      ? signals.wishlistIds.filter((id) => id !== product.id)
      : clampStringList([product.id, ...signals.wishlistIds], 20);
    const next: RecommendationSignals = {
      ...signals,
      wishlistIds,
      categoryWeights: bumpCategoryWeight(
        signals.categoryWeights,
        product.category,
        exists ? -1 : 4
      ),
    };
    void persistSignals(next);
    showToast(exists ? `Removed ${product.name} from saved` : `Saved ${product.name}`);
  };

  const handleToggleStyle = (style: StyleTag) => {
    const exists = signals.preferredStyles.includes(style);
    const preferredStyles = exists
      ? signals.preferredStyles.filter((s) => s !== style)
      : clampStringList([...signals.preferredStyles, style], 8) as StyleTag[];
    void persistSignals({ ...signals, preferredStyles });
  };

  const handleResetSignals = () => {
    void persistSignals(DEFAULT_SIGNALS);
    showToast('Personalization signals reset');
  };

  const handleSelectCategory = (cat: 'All' | ProductCategory) => {
    setSelectedCategory(cat);
    if (cat !== 'All') {
      const next: RecommendationSignals = {
        ...signals,
        categoryWeights: bumpCategoryWeight(signals.categoryWeights, cat, 1.5),
      };
      void persistSignals(next);
    }
  };

  const upsertCartItem = async (product: Product, variant: string, addQty = 1) => {
    const cartItemId = makeCartItemId(product.id, variant);
    const existingItem = cartItems.find((c) => c.id === cartItemId);
    const nextQty = Math.min(20, (existingItem?.quantity ?? 0) + addQty);

    if (user) {
      const path = `users/${user.uid}/cartItems/${cartItemId}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'cartItems', cartItemId), {
          uid: user.uid,
          productId: product.id,
          variant: clampString(variant, 64),
          quantity: nextQty,
          unitPriceCents: product.priceCents,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    } else {
      setCartItems((prev) => {
        if (existingItem) {
          return prev.map((c) => (c.id === cartItemId ? { ...c, quantity: nextQty } : c));
        }
        return [
          ...prev,
          {
            id: cartItemId,
            productId: product.id,
            variant,
            quantity: nextQty,
            unitPriceCents: product.priceCents,
          },
        ];
      });
    }

    const nextSignals: RecommendationSignals = {
      ...signals,
      categoryWeights: bumpCategoryWeight(signals.categoryWeights, product.category, 3),
    };
    void persistSignals(nextSignals);
  };

  const handleAddToCart = (product: Product, variant: string, qty = 1) => {
    void upsertCartItem(product, variant, qty);
    showToast(`Added ${product.name} to Cart`);
  };

  const handleBuyNow = (product: Product, variant: string, qty = 1) => {
    void upsertCartItem(product, variant, qty);
    setIsCartOpen(true);
  };

  const handleUpdateCartQty = async (cartItemId: string, nextQty: number) => {
    if (nextQty <= 0) {
      await handleRemoveCartItem(cartItemId);
      return;
    }
    const item = cartItems.find((c) => c.id === cartItemId);
    if (!item) return;
    const clampedQty = Math.min(20, Math.max(1, nextQty));
    if (user) {
      const path = `users/${user.uid}/cartItems/${cartItemId}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'cartItems', cartItemId), {
          uid: user.uid,
          productId: item.productId,
          variant: item.variant,
          quantity: clampedQty,
          unitPriceCents: item.unitPriceCents,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    } else {
      setCartItems((prev) =>
        prev.map((c) => (c.id === cartItemId ? { ...c, quantity: clampedQty } : c))
      );
    }
  };

  const handleRemoveCartItem = async (cartItemId: string) => {
    if (user) {
      const path = `users/${user.uid}/cartItems/${cartItemId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'cartItems', cartItemId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    } else {
      setCartItems((prev) => prev.filter((c) => c.id !== cartItemId));
    }
  };

  const handlePlaceOrder = async (shipping: ShippingProfile) => {
    if (!user || cartItems.length === 0) return;
    setIsSubmittingOrder(true);
    setCheckoutError(null);

    const subtotalCents = cartItems.reduce(
      (sum, item) => sum + item.unitPriceCents * item.quantity,
      0
    );
    const shippingCents = subtotalCents >= 15000 ? 0 : 1400;
    const totalCents = subtotalCents + shippingCents;
    const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

    const orderNumSuffix = Math.floor(100000 + Math.random() * 899999);
    const orderId = sanitizeId(`ord_${Date.now()}_${orderNumSuffix}`);
    const orderNumber = `SLV-${orderNumSuffix}`;
    const trackingCode = `SLV${orderNumSuffix}US`;

    const orderPath = `orders/${orderId}`;
    try {
      const batch = writeBatch(db);

      batch.set(doc(db, 'orders', orderId), {
        orderNumber,
        userId: user.uid,
        recipientName: clampString(shipping.fullName, 100),
        shippingCity: clampString(shipping.city, 80),
        shippingSummary: clampString(
          `${shipping.addressLine} · ${shipping.city} ${shipping.postalCode}`,
          240
        ),
        status: 'confirmed',
        currentHub: 'Solvik Order Desk · Portland, OR',
        carrierName: 'Solvik Priority Air',
        trackingCode,
        etaText: 'Confirmed · Preparing dispatch (2-day delivery)',
        progressPercent: 15,
        subtotalCents,
        shippingCents,
        totalCents,
        itemCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      cartItems.forEach((item, idx) => {
        const product = PRODUCT_MAP[item.productId];
        const itemId = sanitizeId(`item_${idx}_${item.productId}`);
        batch.set(doc(db, 'orders', orderId, 'items', itemId), {
          orderId,
          userId: user.uid,
          productId: item.productId,
          productName: clampString(product?.name || item.productId, 120),
          variant: clampString(item.variant, 64),
          image: clampString(product?.image || '', 200),
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
        });
      });

      batch.set(doc(db, 'orders', orderId, 'events', `evt_${Date.now()}_confirmed`), {
        orderId,
        userId: user.uid,
        status: 'confirmed',
        title: 'Order Confirmed & Reserved',
        location: 'Solvik Order Desk · Portland, OR',
        detail: `Payment authorized for ${itemCount} object${itemCount > 1 ? 's' : ''}; fulfillment bin assigned.`,
        occurredAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', user.uid, 'private', 'shipping'), {
        uid: user.uid,
        email: clampString(shipping.email, 160),
        fullName: clampString(shipping.fullName, 100),
        phone: clampString(shipping.phone, 32),
        addressLine: clampString(shipping.addressLine, 200),
        city: clampString(shipping.city, 80),
        postalCode: clampString(shipping.postalCode, 24),
        updatedAt: serverTimestamp(),
      });

      cartItems.forEach((item) => {
        batch.delete(doc(db, 'users', user.uid, 'cartItems', sanitizeId(item.id)));
      });

      await batch.commit();

      setActiveOrderId(orderId);
      setIsCartOpen(false);
      setActiveSection('orders');
      showToast(`Order #${orderNumber} confirmed — live tracking active`);
    } catch (error) {
      setCheckoutError('Could not complete your order. Please verify your details and try again.');
      handleFirestoreError(error, OperationType.WRITE, orderPath);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const liveCatalog = useMemo(
    () =>
      CATALOG.map((item) => {
        const override = catalogOverrides[item.id];
        if (!override) return item;
        return {
          ...item,
          priceCents: override.priceCents,
          availability: override.availability,
          deliveryNote: override.deliveryNote,
        };
      }),
    [catalogOverrides]
  );

  const liveProductMap = useMemo(
    () => Object.fromEntries(liveCatalog.map((item) => [item.id, item])),
    [liveCatalog]
  );

  const handleAdvanceOrderStage = useCallback(
    async (order: OrderRecord) => {
      if (!user) return;
      const transition = NEXT_STAGE_MAP[order.status];
      if (!transition) return;

      const hub = clampString(transition.hub(order.shippingCity), 120);
      const orderPath = `orders/${order.id}`;

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'orders', order.id), {
          status: transition.status,
          currentHub: hub,
          etaText: transition.etaText,
          progressPercent: transition.progressPercent,
          updatedAt: serverTimestamp(),
        });

        const evtId = sanitizeId(`evt_${Date.now()}_${transition.status}`);
        batch.set(doc(db, 'orders', order.id, 'events', evtId), {
          orderId: order.id,
          userId: order.userId,
          status: transition.status,
          title: transition.title,
          location: hub,
          detail: transition.detail,
          occurredAt: serverTimestamp(),
        });

        await batch.commit();
        showToast(`Order #${order.orderNumber}: ${transition.title}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, orderPath);
      }
    },
    [user, showToast]
  );

  const handlePostCustomScan = useCallback(
    async ({
      order,
      nextStatus,
      hub,
      note,
    }: {
      order: OrderRecord;
      nextStatus: OrderStatus;
      hub: string;
      note: string;
    }) => {
      if (!user || !isAdmin || order.status === 'delivered') return;

      const statusMeta: Record<
        OrderStatus,
        { progressPercent: number; etaText: string; title: string }
      > = {
        confirmed: {
          progressPercent: 15,
          etaText: 'Confirmed · Preparing dispatch (2-day delivery)',
          title: 'Order Confirmed',
        },
        packed: {
          progressPercent: 38,
          etaText: 'Preparing carrier handoff · Est. 2 days',
          title: 'Packed at Studio',
        },
        in_transit: {
          progressPercent: 65,
          etaText: 'In transit · Arriving tomorrow by 6:00 PM',
          title: 'In Transit Scan',
        },
        out_for_delivery: {
          progressPercent: 88,
          etaText: 'Out for delivery · Arriving today by 5:00 PM',
          title: 'Out for Delivery',
        },
        delivered: {
          progressPercent: 100,
          etaText: 'Delivered today',
          title: 'Delivered to Recipient',
        },
      };

      const meta = statusMeta[nextStatus];
      const cleanHub = clampString(hub, 120);
      const orderPath = `orders/${order.id}`;

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'orders', order.id), {
          status: nextStatus,
          currentHub: cleanHub,
          etaText: meta.etaText,
          progressPercent: meta.progressPercent,
          updatedAt: serverTimestamp(),
        });

        const evtId = sanitizeId(`evt_${Date.now()}_${nextStatus}`);
        batch.set(doc(db, 'orders', order.id, 'events', evtId), {
          orderId: order.id,
          userId: order.userId,
          status: nextStatus,
          title: meta.title,
          location: cleanHub,
          detail: clampString(note, 240),
          occurredAt: serverTimestamp(),
        });

        await batch.commit();
        showToast(`Dispatched #${order.orderNumber} → ${meta.title}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, orderPath);
      }
    },
    [user, isAdmin, showToast]
  );

  const handleSaveCatalogOverride = useCallback(
    async (override: CatalogOverride) => {
      if (!user || !isAdmin) return;
      const path = `catalogOverrides/${override.productId}`;
      try {
        await setDoc(doc(db, 'catalogOverrides', sanitizeId(override.productId)), {
          productId: sanitizeId(override.productId),
          priceCents: Math.max(100, Math.min(5000000, Math.round(override.priceCents))),
          availability: override.availability,
          deliveryNote: clampString(override.deliveryNote, 64),
          updatedAt: serverTimestamp(),
        });
        showToast('Catalog override published');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, isAdmin, showToast]
  );

  const handleResetCatalogOverride = useCallback(
    async (productId: string) => {
      if (!user || !isAdmin) return;
      const path = `catalogOverrides/${productId}`;
      try {
        await deleteDoc(doc(db, 'catalogOverrides', sanitizeId(productId)));
        showToast('Restored default catalog settings');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user, isAdmin, showToast]
  );

  const handleBuyAgain = (item: OrderItemRecord) => {
    const product = liveProductMap[item.productId] ?? PRODUCT_MAP[item.productId];
    if (!product) return;
    handleAddToCart(product, item.variant, 1);
    setIsCartOpen(true);
  };

  const recommendations = useMemo(
    () =>
      computePersonalizedRecommendations(
        signals,
        cartItems,
        recentOrderedItems,
        4,
        liveCatalog
      ),
    [signals, cartItems, recentOrderedItems, liveCatalog]
  );

  const recommendationReasonMap = useMemo(() => {
    const map: Record<string, string> = {};
    recommendations.forEach((r) => {
      map[r.product.id] = `${r.basis} · ${r.reason}`;
    });
    return map;
  }, [recommendations]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = liveCatalog.filter((item) => {
      const catMatch = selectedCategory === 'All' || item.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });

    const rankedMap = new Map(
      computePersonalizedRecommendations(
        signals,
        cartItems,
        recentOrderedItems,
        liveCatalog.length,
        liveCatalog
      ).map((r, index) => [r.product.id, index])
    );

    return [...list].sort((a, b) => {
      if (sortMode === 'price-asc') return a.priceCents - b.priceCents;
      if (sortMode === 'price-desc') return b.priceCents - a.priceCents;
      if (sortMode === 'rating') return b.reviewCount * b.rating > a.reviewCount * a.rating ? 1 : -1;
      return (rankedMap.get(a.id) ?? 99) - (rankedMap.get(b.id) ?? 99);
    });
  }, [liveCatalog, searchQuery, selectedCategory, sortMode, signals, cartItems, recentOrderedItems]);

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const activeOrdersCount = orders.filter((o) => o.status !== 'delivered').length;
  const wishlistSet = useMemo(() => new Set(signals.wishlistIds), [signals.wishlistIds]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-[#141413]">
      <Header
        activeSection={activeSection}
        onNavigate={setActiveSection}
        cartCount={cartCount}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <StorefrontCommandBar
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (activeSection !== 'shop' && val.trim().length > 0) {
            setActiveSection('shop');
          }
        }}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          handleSelectCategory(cat);
          if (activeSection !== 'shop') setActiveSection('shop');
        }}
        sortMode={sortMode}
        onSortChange={setSortMode}
        user={user}
        shippingCity={savedShipping?.city || null}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        activeOrdersCount={activeOrdersCount}
        onJumpOrders={() => setActiveSection('orders')}
      />

      <main className="flex-1">
        {activeSection === 'shop' && (
          <>
            {/* Hero Showcase */}
            {!searchQuery.trim() && selectedCategory === 'All' && (
              <section className="border-b border-black/[0.08] bg-white">
                <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                    <div className="lg:col-span-5 flex flex-col justify-between gap-6 py-2">
                      <div className="space-y-4">
                        <p className="text-xs font-semibold text-[#1E40AF]">
                          Same-Day Dispatch · Free 2-Day Shipping Over $150
                        </p>
                        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#141413] leading-[1.08] text-balance">
                          Everyday studio objects, personalized and tracked live.
                        </h1>
                        <p className="text-sm sm:text-base text-[#57534E] leading-relaxed max-w-md">
                          Discover acoustic hardware, architectural lighting, and tactile carry tailored to your tastes—with real-time hub-to-doorstep milestone tracking on every order.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <a
                          href="#catalog-grid"
                          className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
                        >
                          Shop Catalog
                          <ArrowRight className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setActiveSection('orders')}
                          className="px-5 py-3 text-sm font-semibold text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] rounded-lg transition-colors whitespace-nowrap"
                        >
                          Track Live Order
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <div className="rounded-2xl overflow-hidden bg-[#F2F0EC] aspect-[16/9] lg:h-full">
                        <SafeImage
                          src={HERO_IMAGE}
                          alt="Solvik studio desk featuring Monolith speaker and Arc cantilever lamp"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Catalog Section */}
            <section id="catalog-grid" className="py-10 sm:py-12">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#141413]">
                      {searchQuery.trim()
                        ? `Results for "${searchQuery.trim()}"`
                        : selectedCategory === 'All'
                        ? 'Featured Marketplace'
                        : selectedCategory}
                    </h2>
                    <p className="text-xs text-[#57534E] mt-0.5 tabular-nums">
                      Showing {filteredCatalog.length} of {CATALOG.length} studio objects
                    </p>
                  </div>

                  {/* Interactive Category Filter Tabs */}
                  <div
                    role="tablist"
                    aria-label="Filter by department"
                    className="flex items-center gap-1 p-1 bg-[#F2F0EC] rounded-lg overflow-x-auto max-w-full"
                  >
                    {CATEGORIES.map((cat) => {
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSelectCategory(cat)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#141413] shadow-sm'
                              : 'text-[#57534E] hover:text-[#141413]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredCatalog.length === 0 ? (
                  <div className="bg-white border border-black/[0.08] rounded-2xl p-10 text-center space-y-3">
                    <p className="text-base font-semibold text-[#141413]">
                      No objects match "{searchQuery}"
                    </p>
                    <p className="text-sm text-[#57534E]">
                      Try clearing your search or switching back to All Departments.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('All');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#141413] rounded-lg"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {filteredCatalog.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        isWishlisted={wishlistSet.has(product.id)}
                        recommendationReason={recommendationReasonMap[product.id]}
                        onInspect={handleInspectProduct}
                        onAddToCart={(p, v) => handleAddToCart(p, v, 1)}
                        onBuyNow={(p, v) => handleBuyNow(p, v, 1)}
                        onToggleWishlist={handleToggleWishlist}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Personalized Recommendations Strip */}
            <RecommendationSection
              recommendations={recommendations}
              signals={signals}
              onToggleStyle={handleToggleStyle}
              onResetSignals={handleResetSignals}
              onInspect={handleInspectProduct}
              onAddToCart={(p, v) => handleAddToCart(p, v, 1)}
              onBuyNow={(p, v) => handleBuyNow(p, v, 1)}
              onToggleWishlist={handleToggleWishlist}
            />
          </>
        )}

        {activeSection === 'for-you' && (
          <RecommendationSection
            expandedView
            recommendations={computePersonalizedRecommendations(
              signals,
              cartItems,
              recentOrderedItems,
              8,
              liveCatalog
            )}
            signals={signals}
            onToggleStyle={handleToggleStyle}
            onResetSignals={handleResetSignals}
            onInspect={handleInspectProduct}
            onAddToCart={(p, v) => handleAddToCart(p, v, 1)}
            onBuyNow={(p, v) => handleBuyNow(p, v, 1)}
            onToggleWishlist={handleToggleWishlist}
          />
        )}

        {activeSection === 'orders' && (
          <OrderTrackingView
            user={user}
            orders={orders}
            activeOrderId={activeOrderId}
            orderItems={activeOrderItems}
            orderEvents={activeOrderEvents}
            notificationPermission={notificationPermission}
            onRequestNotifications={handleRequestNotifications}
            onSelectOrder={setActiveOrderId}
            onAdvanceOrderStage={handleAdvanceOrderStage}
            onBuyAgain={handleBuyAgain}
            onSignIn={handleSignIn}
            onShopNow={() => setActiveSection('shop')}
          />
        )}

        {activeSection === 'studio' && (
          <section className="py-12">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-10">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold text-[#1E40AF]">Studio Standards</p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#141413]">
                  Engineered materials, transparent fulfillment.
                </h1>
                <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
                  Every product in the Solvik marketplace ships directly from our Portland and San Francisco studio hubs with live scan verification at every transit checkpoint.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white border border-black/[0.08] rounded-2xl p-6 space-y-3">
                  <Truck className="w-6 h-6 text-[#141413]" strokeWidth={1.75} />
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    Live Hub-to-Doorstep Scans
                  </h2>
                  <p className="text-sm text-[#57534E] leading-relaxed">
                    Orders sync continuously via real-time cloud listeners from warehouse packing through regional air sort and local courier dispatch.
                  </p>
                </div>

                <div className="bg-white border border-black/[0.08] rounded-2xl p-6 space-y-3">
                  <Sparkles className="w-6 h-6 text-[#141413]" strokeWidth={1.75} />
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    Transparent Personalization
                  </h2>
                  <p className="text-sm text-[#57534E] leading-relaxed">
                    Recommendations adapt in real time to your inspected items, saved list, and style preferences—and you can reset your signals anytime.
                  </p>
                </div>

                <div className="bg-white border border-black/[0.08] rounded-2xl p-6 space-y-3">
                  <ShieldCheck className="w-6 h-6 text-[#141413]" strokeWidth={1.75} />
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    2-Year Hardware Warranty
                  </h2>
                  <p className="text-sm text-[#57534E] leading-relaxed">
                    CNC-milled electronics, lighting pivots, and leather goods are backed by 30-day studio returns and direct replacement support.
                  </p>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setActiveSection('shop')}
                  className="px-5 py-3 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors"
                >
                  Return to Storefront
                </button>
              </div>
            </div>
          </section>
        )}

        {activeSection === 'admin' && (
          <AdminDashboard
            user={user}
            isAdmin={isAdmin}
            orders={adminOrders}
            catalog={liveCatalog}
            overrides={catalogOverrides}
            onSignIn={handleSignIn}
            onReturnShop={() => setActiveSection('shop')}
            onAdvanceOrder={handleAdvanceOrderStage}
            onPostCustomScan={handlePostCustomScan}
            onSaveCatalogOverride={handleSaveCatalogOverride}
            onResetCatalogOverride={handleResetCatalogOverride}
          />
        )}
      </main>

      <Footer onNavigate={setActiveSection} />

      <ProductDetailModal
        product={inspectedProduct}
        isWishlisted={inspectedProduct ? wishlistSet.has(inspectedProduct.id) : false}
        onClose={() => setInspectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        onToggleWishlist={handleToggleWishlist}
        onInspectProduct={handleInspectProduct}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        user={user}
        savedShipping={savedShipping}
        isSubmittingOrder={isSubmittingOrder}
        checkoutError={checkoutError}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onSignIn={handleSignIn}
        onPlaceOrder={handlePlaceOrder}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={(method) =>
          showToast(method === 'gmail' ? 'Signed in with Gmail' : 'Phone number verified & signed in')
        }
      />

      {/* Non-blocking action feedback toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 bg-[#141413] text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 text-xs font-medium max-w-sm"
        >
          <Check className="w-4 h-4 text-[#34D399] shrink-0" />
          <span className="truncate">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="text-[#93C5FD] hover:underline font-semibold whitespace-nowrap shrink-0"
          >
            View Cart
          </button>
        </div>
      )}

      {/* Shipment Status Alert Toast (fallback when system Notification API is unavailable or unpermitted) */}
      {shipmentAlert && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-20 right-5 z-50 bg-white border border-black/15 text-[#141413] p-4 rounded-xl shadow-xl max-w-sm w-[calc(100vw-2.5rem)] space-y-2"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1E40AF]">
              <Bell className="w-4 h-4 shrink-0" />
              <span>{shipmentAlert.title}</span>
            </div>
            <button
              type="button"
              onClick={() => setShipmentAlert(null)}
              aria-label="Dismiss shipment alert"
              className="text-[#78716C] hover:text-[#141413] p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-[#57534E] leading-relaxed">{shipmentAlert.body}</p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setActiveOrderId(shipmentAlert.orderId);
                setActiveSection('orders');
                setShipmentAlert(null);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
            >
              View Shipment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
