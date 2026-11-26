# Security Specification — Solvik Objects Storefront

## 1. Data Invariants
1. **Identity Isolation**: Every user-owned document (`users/{userId}`, `private`, `preferences`, `cartItems`, `orders`, `items`, `events`) MUST match `request.auth.uid` on writes and reads (or bootstrapped verified admin).
2. **PII Isolation**: Email, phone, and street address are isolated inside `/users/{userId}/private/{docId}` and never readable by other authenticated users.
3. **Master Gate Enforcement**: `orders/{orderId}/items/{itemId}` and `orders/{orderId}/events/{eventId}` validate parent ownership via `get(/databases/$(database)/documents/orders/$(orderId))`.
4. **State Machine Integrity**: New orders MUST start with `status == 'confirmed'` and `progressPercent == 15`. Forward transitions follow `confirmed -> packed -> in_transit -> out_for_delivery -> delivered`. Once `delivered`, updates are blocked (Terminal State Locking).
5. **Temporal Integrity**: `createdAt`, `updatedAt`, and `occurredAt` MUST equal `request.time`.
6. **Immutability**: `orderNumber`, `userId`, `createdAt`, `subtotalCents`, `shippingCents`, `totalCents`, and `itemCount` cannot change after order creation.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/orders/ord_1` without auth.
2. **Identity Spoofing**: User A creates `/orders/ord_2` with `userId: "user_B"`.
3. **Shadow / Ghost Field Injection**: Create `/users/user_A` with extra `{ isAdmin: true }`.
4. **PII Cross-User Read**: User A reads `/users/user_B/private/shipping`.
5. **Blanket List Scraping**: User A queries `collection('orders')` without `where('userId', '==', userA)`.
6. **State Shortcutting on Create**: User A creates `/orders/ord_3` with `status: "delivered"`.
7. **Terminal State Tampering**: User A updates an already `delivered` order back to `in_transit`.
8. **Financial Tampering**: User A updates `totalCents` from `24000` to `100` on an existing order.
9. **Resource Exhaustion / ID Poisoning**: Create `/orders/<1500-char-id>` or inject a 50KB `shippingSummary`.
10. **Timestamp Forgery**: Create `/orders/ord_4` with a backdated client timestamp instead of `serverTimestamp()`.
11. **Orphaned Order Item**: Create `/orders/nonexistent_order/items/item_1` without a valid parent order.
12. **Unverified Email Spoof**: Write `/orders/ord_5` with `email_verified: false`.
