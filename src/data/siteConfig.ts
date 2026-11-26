export const SITE_NAME = 'Solvik';
export const SITE_DOMAIN = 'solvik.rf.gd';
export const SITE_URL = `https://${SITE_DOMAIN}`;
export const SUPPORT_EMAIL = `support@${SITE_DOMAIN}`;

export function getOrderTrackingUrl(orderNumber: string): string {
  return `${SITE_URL}/?order=${encodeURIComponent(orderNumber)}`;
}
