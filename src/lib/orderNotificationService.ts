import type { OrderRecord, OrderStatus } from '../types/shop';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export interface ShipmentToastPayload {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  title: string;
  body: string;
}

export interface NotificationDispatchResult {
  dispatched: boolean;
  channel: 'system' | 'toast' | 'none';
}

const dispatchedTransitionKeys = new Set<string>();

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function shouldNotifyOrderTransition(
  previousStatus: OrderStatus | undefined,
  nextStatus: OrderStatus
): boolean {
  if (!previousStatus || previousStatus === nextStatus) {
    return false;
  }
  if (previousStatus === 'packed' && (nextStatus === 'in_transit' || nextStatus === 'out_for_delivery')) {
    return true;
  }
  if (previousStatus === 'in_transit' && nextStatus === 'out_for_delivery') {
    return true;
  }
  return false;
}

export function dispatchOrderStatusNotification(params: {
  order: OrderRecord;
  previousStatus: OrderStatus | undefined;
  onFallbackToast: (payload: ShipmentToastPayload) => void;
  onSelectOrder?: (orderId: string) => void;
}): NotificationDispatchResult {
  const { order, previousStatus, onFallbackToast, onSelectOrder } = params;

  if (!shouldNotifyOrderTransition(previousStatus, order.status)) {
    return { dispatched: false, channel: 'none' };
  }

  const dedupeKey = `${order.id}:${previousStatus}->${order.status}`;
  if (dispatchedTransitionKeys.has(dedupeKey)) {
    return { dispatched: false, channel: 'none' };
  }
  dispatchedTransitionKeys.add(dedupeKey);

  const isOutForDelivery = order.status === 'out_for_delivery';
  const title = isOutForDelivery
    ? `Order #${order.orderNumber} is out for delivery`
    : `Order #${order.orderNumber} is now in transit`;

  const body = isOutForDelivery
    ? `${order.currentHub} · ${order.etaText}`
    : `Left studio hub · ${order.currentHub} · ${order.etaText}`;

  const permission = getNotificationPermission();

  if (permission === 'granted') {
    try {
      const notification = new Notification(title, {
        body,
        tag: `solvik-order-${order.id}-${order.status}`,
      });
      notification.onclick = () => {
        window.focus();
        onSelectOrder?.(order.id);
        notification.close();
      };
      return { dispatched: true, channel: 'system' };
    } catch {
      // Sandboxed iframes or restricted contexts may block Notification constructor; fall back to toast
    }
  }

  onFallbackToast({
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    title,
    body,
  });

  return { dispatched: true, channel: 'toast' };
}
