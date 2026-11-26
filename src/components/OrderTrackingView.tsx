import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import type { NotificationPermissionState } from '../lib/orderNotificationService';
import { formatCents } from '../data/catalog';
import { getOrderTrackingUrl } from '../data/siteConfig';
import type {
  OrderEventRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
} from '../types/shop';
import { SafeImage } from './SafeImage';

interface OrderTrackingViewProps {
  user: User | null;
  orders: OrderRecord[];
  activeOrderId: string | null;
  orderItems: OrderItemRecord[];
  orderEvents: OrderEventRecord[];
  notificationPermission: NotificationPermissionState;
  onRequestNotifications: () => void;
  onSelectOrder: (orderId: string) => void;
  onAdvanceOrderStage: (order: OrderRecord) => Promise<void>;
  onBuyAgain: (item: OrderItemRecord) => void;
  onSignIn: () => void;
  onShopNow: () => void;
}

const STAGES: Array<{
  key: OrderStatus;
  label: string;
  shortDesc: string;
}> = [
  { key: 'confirmed', label: 'Order Confirmed', shortDesc: 'Verified & queued' },
  { key: 'packed', label: 'Packed at Studio', shortDesc: 'Sealed for transit' },
  { key: 'in_transit', label: 'In Transit', shortDesc: 'Regional carrier hub' },
  { key: 'out_for_delivery', label: 'Out for Delivery', shortDesc: 'Local courier van' },
  { key: 'delivered', label: 'Delivered', shortDesc: 'Signed at destination' },
];

const SAMPLE_ORDER: OrderRecord = {
  id: 'sample-preview',
  orderNumber: 'SLV-849201',
  userId: 'preview',
  recipientName: 'Preview Customer',
  shippingCity: 'San Francisco',
  shippingSummary: '742 Howard St · San Francisco 94107',
  status: 'in_transit',
  currentHub: 'Oakland Regional Sort Facility',
  carrierName: 'Solvik Priority Air',
  trackingCode: 'SLV992048112US',
  etaText: 'Arriving tomorrow by 6:00 PM',
  progressPercent: 65,
  subtotalCents: 68500,
  shippingCents: 0,
  totalCents: 68500,
  itemCount: 2,
  createdAtMs: Date.now() - 1000 * 60 * 60 * 14,
  updatedAtMs: Date.now() - 1000 * 60 * 18,
};

const SAMPLE_ITEMS: OrderItemRecord[] = [
  {
    id: 's1',
    orderId: 'sample-preview',
    userId: 'preview',
    productId: 'monolith-speaker',
    productName: 'Monolith Wireless Speaker',
    variant: 'Anodized Silver',
    image: '/src/assets/images/prod_monolith_speaker_1795707551602.jpg',
    quantity: 1,
    unitPriceCents: 54000,
  },
  {
    id: 's2',
    orderId: 'sample-preview',
    userId: 'preview',
    productId: 'kyoto-pourover-kettle',
    productName: 'Kyoto Gooseneck Kettle',
    variant: 'Obsidian / Walnut',
    image: '/src/assets/images/prod_kyoto_kettle_1795707552408.jpg',
    quantity: 1,
    unitPriceCents: 14500,
  },
];

const SAMPLE_EVENTS: OrderEventRecord[] = [
  {
    id: 'ev3',
    orderId: 'sample-preview',
    userId: 'preview',
    status: 'in_transit',
    title: 'Arrived at Regional Sort Facility',
    location: 'Oakland, CA',
    detail: 'Parcel cleared automated weigh-in and routed to San Francisco local dispatch.',
    occurredAtMs: Date.now() - 1000 * 60 * 18,
  },
  {
    id: 'ev2',
    orderId: 'sample-preview',
    userId: 'preview',
    status: 'packed',
    title: 'Packed & Carrier Label Assigned',
    location: 'Portland Studio Hub, OR',
    detail: 'Protective molded pulp packaging sealed; handed to Solvik Priority Air.',
    occurredAtMs: Date.now() - 1000 * 60 * 60 * 8,
  },
  {
    id: 'ev1',
    orderId: 'sample-preview',
    userId: 'preview',
    status: 'confirmed',
    title: 'Order Confirmed',
    location: 'Solvik Order Desk',
    detail: 'Payment authorized and fulfillment priority reserved.',
    occurredAtMs: Date.now() - 1000 * 60 * 60 * 14,
  },
];

function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function OrderTrackingView({
  user,
  orders,
  activeOrderId,
  orderItems,
  orderEvents,
  notificationPermission,
  onRequestNotifications,
  onSelectOrder,
  onAdvanceOrderStage,
  onBuyAgain,
  onSignIn,
  onShopNow,
}: OrderTrackingViewProps) {
  const [lookupTerm, setLookupTerm] = useState('');
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const filteredOrders = orders.filter((ord) => {
    if (!lookupTerm.trim()) return true;
    const q = lookupTerm.toLowerCase();
    return (
      ord.orderNumber.toLowerCase().includes(q) ||
      ord.trackingCode.toLowerCase().includes(q) ||
      ord.shippingCity.toLowerCase().includes(q)
    );
  });

  const activeOrder =
    orders.find((o) => o.id === activeOrderId) || filteredOrders[0] || orders[0] || null;

  useEffect(() => {
    if (!autoAdvance || !activeOrder || activeOrder.status === 'delivered') {
      if (activeOrder?.status === 'delivered') setAutoAdvance(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        setIsAdvancing(true);
        await onAdvanceOrderStage(activeOrder);
      } finally {
        setIsAdvancing(false);
      }
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [autoAdvance, activeOrder, onAdvanceOrderStage]);

  const handleManualAdvance = async () => {
    if (!activeOrder || activeOrder.status === 'delivered' || isAdvancing) return;
    try {
      setIsAdvancing(true);
      await onAdvanceOrderStage(activeOrder);
    } finally {
      setIsAdvancing(false);
    }
  };

  if (!user) {
    return (
      <section className="py-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <p className="text-xs font-semibold text-[#1E40AF]">Real-Time Order Tracking</p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141413]">
                Sign in to track your live shipments
              </h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Every Solvik order streams real-time warehouse, regional hub, and courier scans directly to your account. Sign in with Gmail or Phone OTP to place and track orders across devices.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-3 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
              >
                Sign in · Gmail / OTP
              </button>
              <button
                type="button"
                onClick={onShopNow}
                className="px-5 py-3 text-sm font-medium text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] rounded-lg transition-colors whitespace-nowrap"
              >
                Browse Catalog
              </button>
            </div>
          </div>

          {/* Read-only Sample Shipment Preview */}
          <div className="bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-black/[0.06]">
              <div>
                <p className="text-xs text-[#57534E]">Sample Shipment Preview · Sign in for live account orders</p>
                <h2 className="font-display text-xl font-bold text-[#141413] mt-0.5 tabular-nums">
                  Order #{SAMPLE_ORDER.orderNumber} — {SAMPLE_ORDER.etaText}
                </h2>
              </div>
              <span className="font-mono text-xs text-[#1E40AF] font-medium tabular-nums">
                {SAMPLE_ORDER.carrierName} · {SAMPLE_ORDER.trackingCode}
              </span>
            </div>

            <OrderTimelineCard
              order={SAMPLE_ORDER}
              items={SAMPLE_ITEMS}
              events={SAMPLE_EVENTS}
              isPreview
              onBuyAgain={onBuyAgain}
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0F766E]">
              Live Firestore Sync Active
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141413] mt-1">
              Your Orders &amp; Live Tracking
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onRequestNotifications}
                disabled={notificationPermission === 'granted'}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  notificationPermission === 'granted'
                    ? 'bg-[#0F766E]/10 text-[#0F766E] border-[#0F766E]/25'
                    : 'bg-white text-[#141413] border-black/15 hover:border-black/35'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                {notificationPermission === 'granted'
                  ? 'System Alerts Enabled'
                  : notificationPermission === 'denied'
                  ? 'Alerts Blocked (Using Toast)'
                  : 'Enable Delivery Alerts'}
              </button>
            )}

            {orders.length > 0 && (
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={lookupTerm}
                  onChange={(e) => setLookupTerm(e.target.value)}
                  placeholder="Filter by order #, tracking, or city..."
                  aria-label="Filter your orders"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                />
              </div>
            )}
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="bg-white border border-black/[0.08] rounded-2xl p-10 text-center space-y-4">
            <PackageCheck className="w-10 h-10 text-[#78716C] mx-auto" strokeWidth={1.5} />
            <h2 className="font-display text-xl font-bold text-[#141413]">No orders placed yet</h2>
            <p className="text-sm text-[#57534E] max-w-md mx-auto">
              Add an object to your cart and place an order to watch live warehouse packing, carrier transit, and courier delivery milestones update in real time.
            </p>
            <button
              type="button"
              onClick={onShopNow}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors"
            >
              Shop Featured Objects
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Order List */}
            <aside className="lg:col-span-4 space-y-3">
              {filteredOrders.map((ord) => {
                const selected = activeOrder?.id === ord.id;
                const stageMeta = STAGES.find((s) => s.key === ord.status) || STAGES[0];
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      setAutoAdvance(false);
                      onSelectOrder(ord.id);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors space-y-2 ${
                      selected
                        ? 'bg-white border-[#141413] shadow-sm'
                        : 'bg-white/75 border-black/[0.08] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                        #{ord.orderNumber}
                      </span>
                      <span className="font-mono text-xs font-medium text-[#141413] tabular-nums">
                        {formatCents(ord.totalCents)}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#141413]">{stageMeta.label}</p>
                    <div className="flex items-center justify-between text-xs text-[#57534E]">
                      <span>{ord.shippingCity}</span>
                      <span className="tabular-nums">{ord.itemCount} item{ord.itemCount > 1 ? 's' : ''}</span>
                    </div>
                    <div className="h-1.5 bg-[#F2F0EC] rounded-full overflow-hidden">
                      <motion.div
                        className={`h-full w-full origin-left ${
                          ord.status === 'delivered' ? 'bg-[#0F766E]' : 'bg-[#1E40AF]'
                        }`}
                        initial={false}
                        animate={{ scaleX: Math.max(0, Math.min(1, ord.progressPercent / 100)) }}
                        transition={
                          shouldReduceMotion
                            ? { duration: 0 }
                            : { duration: 0.65, ease: [0.16, 1, 0.3, 1] }
                        }
                      />
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Right Active Shipment Detail */}
            {activeOrder && (
              <div className="lg:col-span-8 bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/[0.08]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] tabular-nums">
                      <span className="font-mono font-semibold text-[#141413]">
                        Order #{activeOrder.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Placed {formatTimestamp(activeOrder.createdAtMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeOrder.carrierName}</span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-[#141413]">
                      {activeOrder.etaText}
                    </h2>
                    <p className="text-xs text-[#57534E] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#141413]" />
                      Current scan: <strong className="text-[#141413]">{activeOrder.currentHub}</strong>
                    </p>
                  </div>

                  {activeOrder.status !== 'delivered' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleManualAdvance}
                        disabled={isAdvancing}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isAdvancing ? 'animate-spin' : ''}`} />
                        {isAdvancing ? 'Scanning...' : 'Scan Next Milestone'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoAdvance((prev) => !prev)}
                        aria-pressed={autoAdvance}
                        className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          autoAdvance
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#FAF9F7] text-[#141413] border-black/15 hover:border-black/35'
                        }`}
                      >
                        {autoAdvance ? 'Auto-Dispatching Live' : 'Auto-Dispatch'}
                      </button>
                    </div>
                  )}
                </div>

                <OrderTimelineCard
                  order={activeOrder}
                  items={orderItems}
                  events={orderEvents}
                  onBuyAgain={onBuyAgain}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

interface OrderTimelineCardProps {
  order: OrderRecord;
  items: OrderItemRecord[];
  events: OrderEventRecord[];
  isPreview?: boolean;
  onBuyAgain: (item: OrderItemRecord) => void;
}

function OrderTimelineCard({
  order,
  items,
  events,
  isPreview = false,
  onBuyAgain,
}: OrderTimelineCardProps) {
  const activeStageIndex = STAGES.findIndex((s) => s.key === order.status);
  const shouldReduceMotion = useReducedMotion();
  const progressRatio = Math.max(0, Math.min(1, order.progressPercent / 100));
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyTrackingLink = async () => {
    try {
      await navigator.clipboard.writeText(getOrderTrackingUrl(order.orderNumber));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  return (
    <div className="space-y-8">
      {/* 5-Stage Progress Rail */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-medium text-[#141413]">
              Tracking: <span className="font-mono">{order.trackingCode}</span>
            </span>
            {!isPreview && (
              <button
                type="button"
                onClick={handleCopyTrackingLink}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E40AF] hover:underline"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3 h-3 text-[#0F766E]" />
                    <span className="text-[#0F766E]">Copied link</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>solvik.rf.gd link</span>
                  </>
                )}
              </button>
            )}
          </div>
          <motion.span
            key={order.progressPercent}
            initial={shouldReduceMotion ? false : { opacity: 0.65, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="font-mono font-semibold text-[#141413] tabular-nums"
          >
            {order.progressPercent}% Complete
          </motion.span>
        </div>

        <div
          role="progressbar"
          aria-label="Order fulfillment progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={order.progressPercent}
          className="relative h-2.5 bg-[#F2F0EC] rounded-full overflow-hidden"
        >
          <motion.div
            className={`h-full w-full origin-left rounded-full ${
              order.status === 'delivered' ? 'bg-[#0F766E]' : 'bg-[#1E40AF]'
            }`}
            initial={false}
            animate={{ scaleX: progressRatio }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.7, ease: [0.16, 1, 0.3, 1] }
            }
          />
          {!shouldReduceMotion && (
            <motion.div
              key={`${order.id}-${order.status}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              initial={{ x: '-100%', opacity: 0 }}
              animate={{ x: '320%', opacity: [0, 1, 0] }}
              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
          {STAGES.map((stage, idx) => {
            const reached = idx <= activeStageIndex;
            const current = idx === activeStageIndex;
            return (
              <motion.div
                key={stage.key}
                initial={false}
                animate={
                  shouldReduceMotion
                    ? undefined
                    : {
                        scale: current ? 1.01 : 1,
                        opacity: reached ? 1 : 0.6,
                      }
                }
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className={`p-3 rounded-xl border transition-colors ${
                  current
                    ? 'border-[#1E40AF]/40 bg-[#1E40AF]/[0.04]'
                    : reached
                    ? 'border-black/10 bg-[#FAF9F7]'
                    : 'border-black/[0.05] bg-white'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  {reached ? (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        order.status === 'delivered' ? 'text-[#0F766E]' : 'text-[#1E40AF]'
                      }`}
                    />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-[#141413] leading-tight">
                    {stage.label}
                  </span>
                </div>
                <p className="text-[11px] text-[#57534E]">{stage.shortDesc}</p>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Carrier Scan Feed & Delivery Summary */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-2 border-t border-black/[0.06]">
        <div className="md:col-span-7 space-y-3">
          <h3 className="text-sm font-semibold text-[#141413] flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#141413]" />
            Live Carrier Scan History
          </h3>
          <div className="space-y-3">
            {events.map((ev, index) => (
              <div
                key={ev.id}
                className="flex gap-3 p-3.5 rounded-xl bg-[#FAF9F7] border border-black/[0.06]"
              >
                <div className="pt-0.5 shrink-0">
                  <div
                    className={`w-2.5 h-2.5 rounded-full ${
                      index === 0 ? 'bg-[#1E40AF]' : 'bg-[#A8A29E]'
                    }`}
                  />
                </div>
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#141413]">{ev.title}</span>
                    <span className="text-[11px] font-mono text-[#57534E] tabular-nums">
                      {formatTimestamp(ev.occurredAtMs)}
                    </span>
                  </div>
                  <p className="text-xs text-[#57534E]">{ev.detail}</p>
                  <p className="text-[11px] font-medium text-[#141413]">{ev.location}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Receipt & Buy Again */}
        <div className="md:col-span-5 space-y-4">
          <div className="p-4 rounded-xl bg-[#FAF9F7] border border-black/[0.06] space-y-2">
            <h3 className="text-xs font-semibold text-[#141413]">Delivery Destination</h3>
            <p className="text-xs text-[#141413] font-medium">{order.recipientName}</p>
            <p className="text-xs text-[#57534E]">{order.shippingSummary}</p>
            <div className="pt-2 border-t border-black/[0.06] flex justify-between text-xs font-semibold text-[#141413]">
              <span>Total Paid</span>
              <span className="font-mono tabular-nums">{formatCents(order.totalCents)}</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#141413]">Items in Shipment</h3>
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-black/[0.08] bg-white"
              >
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#F2F0EC] shrink-0">
                  <SafeImage
                    src={item.image}
                    alt={item.productName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#141413] truncate">{item.productName}</p>
                  <p className="text-[11px] text-[#57534E] tabular-nums">
                    {item.variant} · Qty {item.quantity} · {formatCents(item.unitPriceCents)}
                  </p>
                </div>
                {!isPreview && (
                  <button
                    type="button"
                    onClick={() => onBuyAgain(item)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    Buy again
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
