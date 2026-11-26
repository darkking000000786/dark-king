/**
 * Firestore Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Run against Firebase Emulator Suite when validating rules locally.
 */

export const dirtyDozenPayloads = [
  { name: '01_Unauthenticated_Order_Create', path: '/orders/ord_01', auth: null, expected: 'PERMISSION_DENIED' },
  { name: '02_Identity_Spoof_UserId', path: '/orders/ord_02', auth: { uid: 'userA', email_verified: true }, data: { userId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: '03_Shadow_Field_isAdmin', path: '/users/userA', auth: { uid: 'userA', email_verified: true }, data: { uid: 'userA', isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '04_Cross_User_PII_Get', path: '/users/userB/private/shipping', auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: '05_Unscoped_Order_List', path: '/orders', auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: '06_Order_State_Shortcut_On_Create', path: '/orders/ord_06', auth: { uid: 'userA', email_verified: true }, data: { status: 'delivered' }, expected: 'PERMISSION_DENIED' },
  { name: '07_Terminal_Delivered_Mutation', path: '/orders/ord_delivered', auth: { uid: 'userA', email_verified: true }, data: { status: 'in_transit' }, expected: 'PERMISSION_DENIED' },
  { name: '08_Order_Total_Tampering', path: '/orders/ord_08', auth: { uid: 'userA', email_verified: true }, data: { totalCents: 100 }, expected: 'PERMISSION_DENIED' },
  { name: '09_Oversized_Document_ID', path: `/orders/${'a'.repeat(200)}`, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: '10_Client_Timestamp_Forgery', path: '/orders/ord_10', auth: { uid: 'userA', email_verified: true }, data: { createdAt: new Date(0) }, expected: 'PERMISSION_DENIED' },
  { name: '11_Orphaned_Order_Item', path: '/orders/missing_order/items/item_1', auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: '12_Unverified_Email_Write', path: '/orders/ord_12', auth: { uid: 'userA', email_verified: false }, expected: 'PERMISSION_DENIED' },
];
