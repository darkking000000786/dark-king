import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Boxes,
  Check,
  Download,
  LayoutGrid,
  Lock,
  Package,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { formatCents } from '../data/catalog';
import type {
  CatalogOverride,
  OrderRecord,
  OrderStatus,
  Product,
  ProductAvailability,
} from '../types/shop';
import { SafeImage } from './SafeImage';

type AdminTab = 'overview' | 'orders' | 'catalog' | 'customers';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  orders: OrderRecord[];
  catalog: Product[];
  overrides: Record<string, CatalogOverride>;
  onSignIn: () => void;
  onReturnShop: () => void;
  onAdvanceOrder: (order: OrderRecord) => Promise<void>;
  onPostCustomScan: (params: {
    order: OrderRecord;
    nextStatus: OrderStatus;
    hub: string;
    note: string;
  }) => Promise<void>;
  onSaveCatalogOverride: (override: CatalogOverride) => Promise<void>;
  onResetCatalogOverride: (productId: string) => Promise<void>;
}

const STATUS_META: Record<
  OrderStatus,
  { label: string; colorClass: string; progress: number }
> = {
  confirmed: { label: 'Confirmed', colorClass: 'text-[#1E40AF]', progress: 15 },
  packed: { label: 'Packed', colorClass: 'text-[#D97706]', progress: 38 },
  in_transit: { label: 'In Transit', colorClass: 'text-[#1E40AF]', progress: 65 },
  out_for_delivery: { label: 'Out for Delivery', colorClass: 'text-[#0F766E]', progress: 88 },
  delivered: { label: 'Delivered', colorClass: 'text-[#16A34A]', progress: 100 },
};

const ORDERED_STATUSES: OrderStatus[] = [
  'confirmed',
  'packed',
  'in_transit',
  'out_for_delivery',
  'delivered',
];

function formatShortDate(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csvContent = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminDashboard({
  user,
  isAdmin,
  orders,
  catalog,
  overrides,
  onSignIn,
  onReturnShop,
  onAdvanceOrder,
  onPostCustomScan,
  onSaveCatalogOverride,
  onResetCatalogOverride,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [scanStatus, setScanStatus] = useState<OrderStatus>('in_transit');
  const [scanHub, setScanHub] = useState('');
  const [scanNote, setScanNote] = useState('');
  const [isDispatching, setIsDispatching] = useState(false);

  const [customerSearch, setCustomerSearch] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [draftAvailability, setDraftAvailability] = useState<Record<string, ProductAvailability>>({});
  const [draftDelivery, setDraftDelivery] = useState<Record<string, string>>({});
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [exportedCount, setExportedCount] = useState<number | null>(null);

  const metrics = useMemo(() => {
    const grossCents = orders.reduce((sum, o) => sum + o.totalCents, 0);
    const activeCount = orders.filter((o) => o.status !== 'delivered').length;
    const deliveredCount = orders.filter((o) => o.status === 'delivered').length;
    const avgOrderCents = orders.length > 0 ? Math.round(grossCents / orders.length) : 0;
    const completionRate =
      orders.length > 0 ? Math.round((deliveredCount / orders.length) * 100) : 0;

    const stageCounts: Record<OrderStatus, number> = {
      confirmed: 0,
      packed: 0,
      in_transit: 0,
      out_for_delivery: 0,
      delivered: 0,
    };
    orders.forEach((o) => {
      stageCounts[o.status] = (stageCounts[o.status] ?? 0) + 1;
    });

    return {
      grossCents,
      activeCount,
      deliveredCount,
      avgOrderCents,
      completionRate,
      stageCounts,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== 'all' && ord.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.recipientName.toLowerCase().includes(q) ||
        ord.shippingCity.toLowerCase().includes(q) ||
        ord.trackingCode.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, statusFilter]);

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || orders[0] || null;

  const customers = useMemo(() => {
    const map = new Map<
      string,
      {
        userId: string;
        recipientName: string;
        city: string;
        orderCount: number;
        totalSpentCents: number;
        latestOrderNumber: string;
        latestStatus: OrderStatus;
        lastOrderAtMs: number;
      }
    >();

    for (const ord of orders) {
      const existing = map.get(ord.userId);
      if (!existing) {
        map.set(ord.userId, {
          userId: ord.userId,
          recipientName: ord.recipientName,
          city: ord.shippingCity,
          orderCount: 1,
          totalSpentCents: ord.totalCents,
          latestOrderNumber: ord.orderNumber,
          latestStatus: ord.status,
          lastOrderAtMs: ord.createdAtMs,
        });
      } else {
        existing.orderCount += 1;
        existing.totalSpentCents += ord.totalCents;
        if (ord.createdAtMs > existing.lastOrderAtMs) {
          existing.lastOrderAtMs = ord.createdAtMs;
          existing.latestOrderNumber = ord.orderNumber;
          existing.latestStatus = ord.status;
          existing.city = ord.shippingCity;
          existing.recipientName = ord.recipientName;
        }
      }
    }

    const list = Array.from(map.values()).sort((a, b) => b.totalSpentCents - a.totalSpentCents);
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.recipientName.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.latestOrderNumber.toLowerCase().includes(q)
    );
  }, [orders, customerSearch]);

  if (!user || !isAdmin) {
    return (
      <section className="py-12">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="bg-white border border-black/10 rounded-xl p-8 space-y-5">
            <div className="w-10 h-10 rounded-lg bg-[#F2F0EC] flex items-center justify-center text-[#141413]">
              <Lock className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#1E40AF]">Administrator Console</p>
              <h1 className="font-display text-2xl font-bold text-[#141413]">
                {user ? 'Admin access required' : 'Sign in to open Admin Dashboard'}
              </h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                {user
                  ? `Signed in as ${user.email || user.phoneNumber || user.uid}. Order dispatch, inventory pricing overrides, and store metrics are restricted to verified administrator accounts.`
                  : 'Sign in with a verified store administrator Gmail account to inspect live orders, dispatch carrier milestones, and manage catalog pricing.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
              >
                {user ? 'Switch Account' : 'Sign in as Admin'}
              </button>
              <button
                type="button"
                onClick={onReturnShop}
                className="px-4 py-2.5 text-sm font-medium text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] rounded-lg transition-colors whitespace-nowrap"
              >
                Return to Storefront
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'orders', label: 'Orders & Dispatch', icon: Package },
    { id: 'catalog', label: 'Catalog & Stock', icon: Boxes },
    { id: 'customers', label: 'Customers', icon: Users },
  ];

  const activeBreadcrumbLabel = navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  const hasActiveOrderFilter =
    activeTab === 'orders' && (statusFilter !== 'all' || orderSearch.trim().length > 0);
  const currentOrdersList = activeTab === 'orders' ? filteredOrders : orders;

  const handleExportOrdersCsv = (targetList: OrderRecord[] = currentOrdersList) => {
    if (targetList.length === 0) return;

    const header = [
      'Order Number',
      'Order ID',
      'Status',
      'Progress (%)',
      'Created At (ISO)',
      'Updated At (ISO)',
      'Customer ID',
      'Recipient Name',
      'Shipping City',
      'Shipping Address',
      'Carrier',
      'Tracking Code',
      'Current Hub',
      'ETA',
      'Item Count',
      'Subtotal (USD)',
      'Shipping (USD)',
      'Total (USD)',
    ];
    const body = targetList.map((o) => [
      o.orderNumber,
      o.id,
      STATUS_META[o.status].label,
      String(o.progressPercent),
      new Date(o.createdAtMs).toISOString(),
      new Date(o.updatedAtMs).toISOString(),
      o.userId,
      o.recipientName,
      o.shippingCity,
      o.shippingSummary,
      o.carrierName,
      o.trackingCode,
      o.currentHub,
      o.etaText,
      String(o.itemCount),
      (o.subtotalCents / 100).toFixed(2),
      (o.shippingCents / 100).toFixed(2),
      (o.totalCents / 100).toFixed(2),
    ]);

    const dateStamp = new Date().toISOString().slice(0, 10);
    const scopeSlug =
      activeTab === 'orders' && statusFilter !== 'all' ? `-${statusFilter}` : '';
    downloadCsv(`solvik-orders${scopeSlug}-${dateStamp}.csv`, [header, ...body]);
    setExportedCount(targetList.length);
    window.setTimeout(() => setExportedCount(null), 2500);
  };

  const handleSelectOrderForDispatch = (ord: OrderRecord) => {
    setSelectedOrderId(ord.id);
    const currentIdx = ORDERED_STATUSES.indexOf(ord.status);
    const nextIdx = Math.min(ORDERED_STATUSES.length - 1, currentIdx + 1);
    setScanStatus(ORDERED_STATUSES[nextIdx]);
    setScanHub(`${ord.shippingCity} Regional Hub`);
    setScanNote('');
  };

  const handleCustomScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || selectedOrder.status === 'delivered' || isDispatching) return;
    if (!scanHub.trim() || !scanNote.trim()) return;
    try {
      setIsDispatching(true);
      await onPostCustomScan({
        order: selectedOrder,
        nextStatus: scanStatus,
        hub: scanHub.trim(),
        note: scanNote.trim(),
      });
      setScanNote('');
    } finally {
      setIsDispatching(false);
    }
  };

  const handleSaveRow = async (product: Product) => {
    const rawDollars = draftPrices[product.id] ?? (product.priceCents / 100).toString();
    const parsedDollars = Number.parseFloat(rawDollars);
    const priceCents = Number.isFinite(parsedDollars)
      ? Math.max(100, Math.min(5000000, Math.round(parsedDollars * 100)))
      : product.priceCents;

    const availability = draftAvailability[product.id] ?? product.availability;
    const deliveryNote = (draftDelivery[product.id] ?? product.deliveryNote).trim() || product.deliveryNote;

    try {
      setSavingProductId(product.id);
      await onSaveCatalogOverride({
        productId: product.id,
        priceCents,
        availability,
        deliveryNote: deliveryNote.slice(0, 64),
      });
    } finally {
      setSavingProductId(null);
    }
  };

  return (
    <section className="py-6 sm:py-8">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="bg-white border border-black/[0.08] rounded-xl overflow-hidden flex flex-col lg:flex-row min-h-[640px]">
          {/* Left Workspace Sidebar (240px desktop) */}
          <aside className="lg:w-[240px] shrink-0 bg-[#FAF9F7] border-b lg:border-b-0 lg:border-r border-black/[0.08] p-4 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="px-2 pt-1">
                <p className="text-[11px] font-semibold text-[#57534E]">Operations Console</p>
                <p className="font-display text-base font-bold text-[#141413]">Solvik Admin</p>
              </div>

              <nav aria-label="Admin sections" className="flex lg:flex-col gap-1 overflow-x-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`px-3 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-[#141413] border border-black/[0.08] shadow-xs'
                          : 'text-[#57534E] hover:text-[#141413] hover:bg-black/[0.03]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="hidden lg:block px-2 pt-4 border-t border-black/[0.06] space-y-1 text-xs">
              <p className="font-medium text-[#141413] truncate">{user.email}</p>
              <p className="text-[#0F766E] font-medium">Verified Admin · Live Sync</p>
            </div>
          </aside>

          {/* Main Workspace Viewport */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Contextual Breadcrumb Bar */}
            <div className="px-6 py-4 border-b border-black/[0.08] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-[#57534E]">
                <span>Solvik Admin</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-[#141413]">{activeBreadcrumbLabel}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportOrdersCsv(currentOrdersList)}
                  disabled={currentOrdersList.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap tabular-nums"
                >
                  {exportedCount !== null ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span className="text-[#0F766E]">
                        Exported {exportedCount} order{exportedCount === 1 ? '' : 's'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {hasActiveOrderFilter ? 'Export Filtered CSV' : 'Export Orders CSV'} (
                        {currentOrdersList.length})
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="p-6 flex-1 space-y-6">
              {activeTab === 'overview' && (
                <>
                  {/* 4 KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl border border-black/[0.08] bg-[#FAF9F7] space-y-1">
                      <p className="text-xs text-[#57534E]">Gross Order Volume</p>
                      <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                        {formatCents(metrics.grossCents)}
                      </p>
                      <p className="text-[11px] text-[#57534E] tabular-nums">
                        Across {orders.length} total order{orders.length === 1 ? '' : 's'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-black/[0.08] bg-[#FAF9F7] space-y-1">
                      <p className="text-xs text-[#57534E]">Active Shipments</p>
                      <p className="font-mono text-2xl font-semibold text-[#1E40AF] tabular-nums">
                        {metrics.activeCount}
                      </p>
                      <p className="text-[11px] text-[#57534E]">In fulfillment or transit</p>
                    </div>

                    <div className="p-4 rounded-xl border border-black/[0.08] bg-[#FAF9F7] space-y-1">
                      <p className="text-xs text-[#57534E]">Delivered Orders</p>
                      <p className="font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
                        {metrics.deliveredCount}
                      </p>
                      <p className="text-[11px] text-[#57534E] tabular-nums">
                        {metrics.completionRate}% fulfillment completion
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-black/[0.08] bg-[#FAF9F7] space-y-1">
                      <p className="text-xs text-[#57534E]">Average Order Value</p>
                      <p className="font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                        {formatCents(metrics.avgOrderCents)}
                      </p>
                      <p className="text-[11px] text-[#57534E] tabular-nums">
                        {Object.keys(overrides).length} live catalog overrides
                      </p>
                    </div>
                  </div>

                  {/* Pipeline Stage Breakdown */}
                  <div className="border border-black/[0.08] rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base font-bold text-[#141413]">
                        Fulfillment Pipeline Distribution
                      </h2>
                      <span className="text-xs text-[#57534E] tabular-nums">
                        {orders.length} orders tracked
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                      {ORDERED_STATUSES.map((st) => {
                        const count = metrics.stageCounts[st];
                        const pct = orders.length > 0 ? Math.round((count / orders.length) * 100) : 0;
                        return (
                          <div key={st} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[#141413]">
                                {STATUS_META[st].label}
                              </span>
                              <span className="font-mono text-[#57534E] tabular-nums">{count}</span>
                            </div>
                            <div className="h-2 bg-[#F2F0EC] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#141413] transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Recent Orders Table */}
                  <div className="border border-black/[0.08] rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-black/[0.08] flex items-center justify-between bg-[#FAF9F7]">
                      <h2 className="font-display text-base font-bold text-[#141413]">
                        Recent Store Orders
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="text-xs font-semibold text-[#1E40AF] hover:underline"
                      >
                        Open Dispatch Queue
                      </button>
                    </div>

                    {orders.length === 0 ? (
                      <div className="p-8 text-center space-y-2">
                        <p className="text-sm font-semibold text-[#141413]">No orders in database yet</p>
                        <p className="text-xs text-[#57534E]">
                          Orders placed by any storefront customer will stream here in real time.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-black/[0.08] text-[11px] font-semibold text-[#57534E]">
                              <th className="py-2.5 px-4">Order #</th>
                              <th className="py-2.5 px-4">Customer</th>
                              <th className="py-2.5 px-4">Destination</th>
                              <th className="py-2.5 px-4">Status</th>
                              <th className="py-2.5 px-4 text-right">Total</th>
                              <th className="py-2.5 px-4 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.06] text-xs">
                            {orders.slice(0, 6).map((ord) => (
                              <tr key={ord.id} className="hover:bg-[#FAF9F7] h-11">
                                <td className="px-4 font-mono font-semibold text-[#141413] tabular-nums whitespace-nowrap">
                                  #{ord.orderNumber}
                                </td>
                                <td className="px-4 text-[#141413] whitespace-nowrap">
                                  {ord.recipientName}
                                </td>
                                <td className="px-4 text-[#57534E] whitespace-nowrap">
                                  {ord.shippingCity}
                                </td>
                                <td className={`px-4 font-semibold whitespace-nowrap ${STATUS_META[ord.status].colorClass}`}>
                                  {STATUS_META[ord.status].label}
                                </td>
                                <td className="px-4 text-right font-mono font-medium text-[#141413] tabular-nums whitespace-nowrap">
                                  {formatCents(ord.totalCents)}
                                </td>
                                <td className="px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectOrderForDispatch(ord);
                                      setActiveTab('orders');
                                    }}
                                    className="text-xs font-semibold text-[#1E40AF] hover:underline"
                                  >
                                    Manage
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'orders' && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative w-full sm:w-72">
                      <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Search order #, recipient, city..."
                        className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 bg-[#F2F0EC] rounded-lg overflow-x-auto max-w-full">
                        {(['all', ...ORDERED_STATUSES] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFilter(st)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              statusFilter === st
                                ? 'bg-white text-[#141413] shadow-xs'
                                : 'text-[#57534E] hover:text-[#141413]'
                            }`}
                          >
                            {st === 'all' ? 'All' : STATUS_META[st].label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleExportOrdersCsv(filteredOrders)}
                        disabled={filteredOrders.length === 0}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#141413] bg-white border border-black/15 hover:border-black/35 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export List ({filteredOrders.length})</span>
                      </button>
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="border border-black/[0.08] rounded-xl p-10 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#141413]">No matching orders</p>
                      <p className="text-xs text-[#57534E]">
                        Try clearing the status filter or search query.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                      <div className="xl:col-span-7 border border-black/[0.08] rounded-xl overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-black/[0.08] bg-[#FAF9F7] text-[11px] font-semibold text-[#57534E]">
                                <th className="py-2.5 px-3.5">Order</th>
                                <th className="py-2.5 px-3.5">Recipient</th>
                                <th className="py-2.5 px-3.5">Status</th>
                                <th className="py-2.5 px-3.5 text-right">Total</th>
                                <th className="py-2.5 px-3.5 text-right">Quick Step</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-black/[0.06] text-xs">
                              {filteredOrders.map((ord) => {
                                const isSelected = selectedOrder?.id === ord.id;
                                return (
                                  <tr
                                    key={ord.id}
                                    onClick={() => handleSelectOrderForDispatch(ord)}
                                    className={`cursor-pointer h-11 transition-colors ${
                                      isSelected ? 'bg-[#1E40AF]/[0.05]' : 'hover:bg-[#FAF9F7]'
                                    }`}
                                  >
                                    <td className="px-3.5 font-mono font-semibold text-[#141413] tabular-nums whitespace-nowrap">
                                      #{ord.orderNumber}
                                    </td>
                                    <td className="px-3.5 text-[#141413] whitespace-nowrap">
                                      {ord.recipientName} · <span className="text-[#57534E]">{ord.shippingCity}</span>
                                    </td>
                                    <td className={`px-3.5 font-semibold whitespace-nowrap ${STATUS_META[ord.status].colorClass}`}>
                                      {STATUS_META[ord.status].label}
                                    </td>
                                    <td className="px-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                                      {formatCents(ord.totalCents)}
                                    </td>
                                    <td className="px-3.5 text-right whitespace-nowrap">
                                      {ord.status !== 'delivered' ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void onAdvanceOrder(ord);
                                          }}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-md"
                                        >
                                          <RefreshCw className="w-3 h-3" />
                                          Advance
                                        </button>
                                      ) : (
                                        <span className="text-[11px] text-[#57534E]">Complete</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Dispatch & Carrier Scan Panel */}
                      {selectedOrder && (
                        <div className="xl:col-span-5 border border-black/[0.08] rounded-xl p-5 bg-[#FAF9F7] space-y-4">
                          <div className="flex items-start justify-between gap-3 pb-3 border-b border-black/[0.06]">
                            <div>
                              <p className="font-mono text-xs font-semibold text-[#1E40AF] tabular-nums">
                                #{selectedOrder.orderNumber} · {selectedOrder.trackingCode}
                              </p>
                              <h3 className="font-display text-base font-bold text-[#141413] mt-0.5">
                                {selectedOrder.recipientName}
                              </h3>
                              <p className="text-xs text-[#57534E]">{selectedOrder.shippingSummary}</p>
                            </div>
                            <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                              {formatShortDate(selectedOrder.updatedAtMs)}
                            </span>
                          </div>

                          <div className="text-xs space-y-1">
                            <p className="text-[#57534E]">
                              Current Hub: <strong className="text-[#141413]">{selectedOrder.currentHub}</strong>
                            </p>
                            <p className="text-[#57534E]">
                              ETA: <strong className="text-[#141413]">{selectedOrder.etaText}</strong>
                            </p>
                          </div>

                          {selectedOrder.status === 'delivered' ? (
                            <p className="text-xs font-medium text-[#16A34A] pt-2">
                              Order reached terminal Delivered state. No further dispatches required.
                            </p>
                          ) : (
                            <form onSubmit={handleCustomScanSubmit} className="space-y-3 pt-1">
                              <div>
                                <label htmlFor="admin-next-status" className="block text-xs font-semibold text-[#141413] mb-1">
                                  Set Milestone Status
                                </label>
                                <select
                                  id="admin-next-status"
                                  value={scanStatus}
                                  onChange={(e) => setScanStatus(e.target.value as OrderStatus)}
                                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                >
                                  {ORDERED_STATUSES.slice(
                                    ORDERED_STATUSES.indexOf(selectedOrder.status) + 1
                                  ).map((st) => (
                                    <option key={st} value={st}>
                                      {STATUS_META[st].label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label htmlFor="admin-hub" className="block text-xs font-semibold text-[#141413] mb-1">
                                  Facility / Hub Location
                                </label>
                                <input
                                  id="admin-hub"
                                  type="text"
                                  required
                                  maxLength={120}
                                  value={scanHub}
                                  onChange={(e) => setScanHub(e.target.value)}
                                  placeholder="Oakland Regional Air Hub"
                                  className="w-full px-3 py-2 text-xs bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                />
                              </div>

                              <div>
                                <label htmlFor="admin-scan-note" className="block text-xs font-semibold text-[#141413] mb-1">
                                  Carrier Scan Detail
                                </label>
                                <input
                                  id="admin-scan-note"
                                  type="text"
                                  required
                                  maxLength={240}
                                  value={scanNote}
                                  onChange={(e) => setScanNote(e.target.value)}
                                  placeholder="Cleared sort belt; loaded onto local courier route."
                                  className="w-full px-3 py-2 text-xs bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                />
                              </div>

                              <button
                                type="submit"
                                disabled={isDispatching}
                                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-2"
                              >
                                <Send className="w-3.5 h-3.5" />
                                {isDispatching ? 'Posting Scan...' : 'Dispatch Live Update'}
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'catalog' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#141413]">
                        Catalog Pricing &amp; Stock Controls
                      </h2>
                      <p className="text-xs text-[#57534E]">
                        Changes publish immediately to the live storefront via Firestore.
                      </p>
                    </div>
                  </div>

                  <div className="border border-black/[0.08] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-black/[0.08] bg-[#FAF9F7] text-[11px] font-semibold text-[#57534E]">
                          <th className="py-2.5 px-4">Product</th>
                          <th className="py-2.5 px-4">Price (USD)</th>
                          <th className="py-2.5 px-4">Availability</th>
                          <th className="py-2.5 px-4">Delivery Promise</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.06] text-xs">
                        {catalog.map((prod) => {
                          const hasOverride = Boolean(overrides[prod.id]);
                          const priceVal =
                            draftPrices[prod.id] ?? (prod.priceCents / 100).toFixed(0);
                          const availVal = draftAvailability[prod.id] ?? prod.availability;
                          const delivVal = draftDelivery[prod.id] ?? prod.deliveryNote;

                          return (
                            <tr key={prod.id} className="hover:bg-[#FAF9F7]">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3 min-w-[200px]">
                                  <div className="w-10 h-10 rounded-md overflow-hidden bg-[#F2F0EC] shrink-0">
                                    <SafeImage
                                      src={prod.image}
                                      alt={prod.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[#141413] truncate">{prod.name}</p>
                                    <p className="text-[11px] text-[#57534E]">
                                      {prod.category}
                                      {hasOverride ? ' · Live Override' : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="number"
                                  min={1}
                                  max={50000}
                                  step="1"
                                  aria-label={`Price for ${prod.name}`}
                                  value={priceVal}
                                  onChange={(e) =>
                                    setDraftPrices((prev) => ({
                                      ...prev,
                                      [prod.id]: e.target.value,
                                    }))
                                  }
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-black/15 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                />
                              </td>
                              <td className="py-3 px-4">
                                <select
                                  aria-label={`Availability for ${prod.name}`}
                                  value={availVal}
                                  onChange={(e) =>
                                    setDraftAvailability((prev) => ({
                                      ...prev,
                                      [prod.id]: e.target.value as ProductAvailability,
                                    }))
                                  }
                                  className="px-2.5 py-1.5 text-xs bg-white border border-black/15 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                >
                                  <option value="In Stock">In Stock</option>
                                  <option value="Limited Run">Limited Run</option>
                                  <option value="Out of Stock">Out of Stock</option>
                                </select>
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="text"
                                  maxLength={64}
                                  aria-label={`Delivery promise for ${prod.name}`}
                                  value={delivVal}
                                  onChange={(e) =>
                                    setDraftDelivery((prev) => ({
                                      ...prev,
                                      [prod.id]: e.target.value,
                                    }))
                                  }
                                  className="w-44 px-2.5 py-1.5 text-xs bg-white border border-black/15 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                                />
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  disabled={savingProductId === prod.id}
                                  onClick={() => void handleSaveRow(prod)}
                                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-md transition-colors"
                                >
                                  {savingProductId === prod.id ? 'Saving...' : 'Save'}
                                </button>
                                {hasOverride && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDraftPrices((prev) => {
                                        const next = { ...prev };
                                        delete next[prod.id];
                                        return next;
                                      });
                                      setDraftAvailability((prev) => {
                                        const next = { ...prev };
                                        delete next[prod.id];
                                        return next;
                                      });
                                      setDraftDelivery((prev) => {
                                        const next = { ...prev };
                                        delete next[prod.id];
                                        return next;
                                      });
                                      void onResetCatalogOverride(prod.id);
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#141413]"
                                  >
                                    Reset
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'customers' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#141413]">
                        Customer Order Directory
                      </h2>
                      <p className="text-xs text-[#57534E] tabular-nums">
                        {customers.length} active buyer{customers.length === 1 ? '' : 's'} derived from order ledger
                      </p>
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search recipient or city..."
                        className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                      />
                    </div>
                  </div>

                  {customers.length === 0 ? (
                    <div className="border border-black/[0.08] rounded-xl p-10 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#141413]">No customers recorded yet</p>
                      <p className="text-xs text-[#57534E]">
                        Buyers appear here automatically once their first order is confirmed.
                      </p>
                    </div>
                  ) : (
                    <div className="border border-black/[0.08] rounded-xl overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-black/[0.08] bg-[#FAF9F7] text-[11px] font-semibold text-[#57534E]">
                            <th className="py-2.5 px-4">Customer</th>
                            <th className="py-2.5 px-4">Primary City</th>
                            <th className="py-2.5 px-4 text-right">Orders</th>
                            <th className="py-2.5 px-4">Latest Order</th>
                            <th className="py-2.5 px-4 text-right">Total Spend</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.06] text-xs">
                          {customers.map((c) => (
                            <tr key={c.userId} className="hover:bg-[#FAF9F7] h-11">
                              <td className="px-4 font-semibold text-[#141413] whitespace-nowrap">
                                {c.recipientName}
                              </td>
                              <td className="px-4 text-[#57534E] whitespace-nowrap">{c.city}</td>
                              <td className="px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {c.orderCount}
                              </td>
                              <td className="px-4 whitespace-nowrap">
                                <span className="font-mono text-[#141413] tabular-nums">
                                  #{c.latestOrderNumber}
                                </span>{' '}
                                <span className={STATUS_META[c.latestStatus].colorClass}>
                                  · {STATUS_META[c.latestStatus].label}
                                </span>
                              </td>
                              <td className="px-4 text-right font-mono font-semibold text-[#141413] tabular-nums whitespace-nowrap">
                                {formatCents(c.totalSpentCents)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
