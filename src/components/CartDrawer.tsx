import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, Lock, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatCents, PRODUCT_MAP } from '../data/catalog';
import type { CartItem, ShippingProfile } from '../types/shop';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  user: User | null;
  savedShipping: ShippingProfile | null;
  isSubmittingOrder: boolean;
  checkoutError: string | null;
  onUpdateQty: (cartItemId: string, nextQty: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onSignIn: () => void;
  onPlaceOrder: (shipping: ShippingProfile) => Promise<void>;
}

const FREE_SHIPPING_THRESHOLD_CENTS = 15000;
const STANDARD_SHIPPING_CENTS = 1400;

export function CartDrawer({
  isOpen,
  onClose,
  items,
  user,
  savedShipping,
  isSubmittingOrder,
  checkoutError,
  onUpdateQty,
  onRemoveItem,
  onSignIn,
  onPlaceOrder,
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout'>('bag');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStep('bag');
      setFormError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (savedShipping) {
      setFullName(savedShipping.fullName || user?.displayName || '');
      setEmail(savedShipping.email || user?.email || '');
      setPhone(savedShipping.phone || user?.phoneNumber || '');
      setAddressLine(savedShipping.addressLine || '');
      setCity(savedShipping.city || '');
      setPostalCode(savedShipping.postalCode || '');
    } else if (user) {
      setFullName((prev) => prev || user.displayName || '');
      setEmail((prev) => prev || user.email || '');
      setPhone((prev) => prev || user.phoneNumber || '');
    }
  }, [savedShipping, user]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const subtotalCents = items.reduce(
    (sum, item) => sum + item.unitPriceCents * item.quantity,
    0
  );
  const qualifiesFreeShipping = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS || subtotalCents === 0;
  const shippingCents = qualifiesFreeShipping ? 0 : STANDARD_SHIPPING_CENTS;
  const totalCents = subtotalCents + shippingCents;
  const remainingForFree = Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents);

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim() || !email.trim() || !phone.trim() || !addressLine.trim() || !city.trim() || !postalCode.trim()) {
      setFormError('Please complete all delivery address fields.');
      return;
    }
    await onPlaceOrder({
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      addressLine: addressLine.trim(),
      city: city.trim(),
      postalCode: postalCode.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart and checkout"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl border-l border-black/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-black/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#141413]" />
            <h2 className="font-display text-lg font-bold text-[#141413]">
              {step === 'bag' ? `Your Cart (${items.reduce((s, i) => s + i.quantity, 0)})` : 'Express Checkout'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#57534E] hover:text-[#141413] hover:bg-[#F2F0EC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Bar */}
        {items.length > 0 && (
          <div className="px-6 py-3 bg-[#FAF9F7] border-b border-black/[0.06] space-y-1.5">
            <p className="text-xs text-[#141413] font-medium">
              {qualifiesFreeShipping
                ? 'Your order qualifies for free 2-day tracked delivery.'
                : `Add ${formatCents(remainingForFree)} more for free 2-day delivery.`}
            </p>
            <div className="h-1.5 bg-black/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F766E] transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((subtotalCents / FREE_SHIPPING_THRESHOLD_CENTS) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <ShoppingBag className="w-10 h-10 text-[#78716C]" strokeWidth={1.5} />
              <p className="text-base font-semibold text-[#141413]">Your cart is empty</p>
              <p className="text-sm text-[#57534E] max-w-xs">
                Explore curated audio, lighting, and daily objects—every order includes live carrier tracking.
              </p>
            </div>
          ) : step === 'bag' ? (
            <div className="space-y-4">
              {items.map((item) => {
                const product = PRODUCT_MAP[item.productId];
                if (!product) return null;
                return (
                  <div
                    key={item.id}
                    className="flex gap-4 pb-4 border-b border-black/[0.06] last:border-b-0"
                  >
                    <div className="w-20 h-20 rounded-lg overflow-hidden bg-[#F2F0EC] shrink-0">
                      <SafeImage
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#141413] truncate">
                            {product.name}
                          </h3>
                          <p className="text-xs text-[#57534E]">{item.variant}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${product.name}`}
                          className="p-1.5 text-[#78716C] hover:text-[#DC2626] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <div className="flex items-center border border-black/15 rounded-md">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="w-8 h-8 flex items-center justify-center text-[#141413] hover:bg-black/5"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-mono tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="w-8 h-8 flex items-center justify-center text-[#141413] hover:bg-black/5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <span className="font-mono text-sm font-medium text-[#141413] tabular-nums">
                          {formatCents(item.unitPriceCents * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
              {!user && (
                <div className="p-4 rounded-xl bg-[#F2F0EC] border border-black/10 space-y-3">
                  <p className="text-xs font-semibold text-[#141413]">
                    Sign in required for real-time order tracking
                  </p>
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    Sign in with Gmail or verify your mobile number via SMS OTP to save delivery details and track carrier milestones.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors"
                  >
                    Sign in with Gmail or Phone OTP
                  </button>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label htmlFor="ship-name" className="block text-xs font-medium text-[#141413] mb-1">
                    Recipient Full Name
                  </label>
                  <input
                    id="ship-name"
                    type="text"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ship-email" className="block text-xs font-medium text-[#141413] mb-1">
                      Receipt Email
                    </label>
                    <input
                      id="ship-email"
                      type="email"
                      required
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ship-phone" className="block text-xs font-medium text-[#141413] mb-1">
                      Delivery Phone
                    </label>
                    <input
                      id="ship-phone"
                      type="tel"
                      required
                      maxLength={32}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 415 555 0194"
                      className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ship-address" className="block text-xs font-medium text-[#141413] mb-1">
                    Street Address
                  </label>
                  <input
                    id="ship-address"
                    type="text"
                    required
                    maxLength={200}
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="742 Evergreen Terrace, Apt 4B"
                    className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ship-city" className="block text-xs font-medium text-[#141413] mb-1">
                      City
                    </label>
                    <input
                      id="ship-city"
                      type="text"
                      required
                      maxLength={80}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="San Francisco"
                      className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ship-postal" className="block text-xs font-medium text-[#141413] mb-1">
                      Postal Code
                    </label>
                    <input
                      id="ship-postal"
                      type="text"
                      required
                      maxLength={24}
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="94107"
                      className="w-full px-3 py-2 text-sm border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                    />
                  </div>
                </div>
              </div>

              {(formError || checkoutError) && (
                <p className="text-xs font-medium text-[#DC2626] bg-[#DC2626]/10 px-3 py-2 rounded-lg">
                  {formError || checkoutError}
                </p>
              )}
            </form>
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-black/[0.08] bg-[#FAF9F7] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#57534E]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCents(subtotalCents)}</span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>2-Day Tracked Shipping</span>
                <span className="font-mono tabular-nums">
                  {shippingCents === 0 ? 'Free' : formatCents(shippingCents)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-[#141413] pt-2 border-t border-black/[0.06]">
                <span>Order Total</span>
                <span className="font-mono text-base tabular-nums">{formatCents(totalCents)}</span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                Proceed to Checkout
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="px-4 py-3 text-sm font-medium text-[#141413] bg-white border border-black/15 rounded-lg hover:bg-black/5 transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={!user || isSubmittingOrder}
                  className="flex-1 py-3 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-45 disabled:hover:bg-[#141413] rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isSubmittingOrder ? 'Placing Order...' : 'Place Order'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
