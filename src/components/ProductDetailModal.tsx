import { useEffect, useState } from 'react';
import { Bookmark, Check, Star, Truck, X } from 'lucide-react';
import { formatCents, PRODUCT_MAP } from '../data/catalog';
import type { Product } from '../types/shop';
import { SafeImage } from './SafeImage';

interface ProductDetailModalProps {
  product: Product | null;
  isWishlisted: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, variant: string, quantity: number) => void;
  onBuyNow: (product: Product, variant: string, quantity: number) => void;
  onToggleWishlist: (product: Product) => void;
  onInspectProduct: (product: Product) => void;
}

export function ProductDetailModal({
  product,
  isWishlisted,
  onClose,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onInspectProduct,
}: ProductDetailModalProps) {
  const [selectedVariant, setSelectedVariant] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    if (product) {
      setSelectedVariant(product.variants[0]);
      setQuantity(1);
      setAddedFeedback(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const complements = product.complements
    .map((id) => PRODUCT_MAP[id])
    .filter((item): item is Product => Boolean(item));

  const handleAdd = () => {
    onAddToCart(product, selectedVariant || product.variants[0], quantity);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-black/10 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.08]">
          <div className="flex items-center gap-2 text-xs text-[#57534E]">
            <span className="font-semibold text-[#141413]">{product.brand}</span>
            <span aria-hidden="true">·</span>
            <span>{product.category}</span>
            <span aria-hidden="true">·</span>
            <span>{product.availability}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#57534E] hover:text-[#141413] hover:bg-[#F2F0EC] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Sticky Imagery & Spec Sheet */}
          <div className="md:col-span-6 bg-[#FAF9F7] p-6 space-y-5 border-b md:border-b-0 md:border-r border-black/[0.08]">
            <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#F2F0EC]">
              <SafeImage
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-4 py-2 border-b border-black/[0.06]">
                <span className="text-[#57534E]">Materials</span>
                <span className="text-[#141413] font-medium text-right">{product.materials}</span>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-black/[0.06]">
                <span className="text-[#57534E]">Dimensions</span>
                <span className="text-[#141413] font-medium text-right tabular-nums">
                  {product.dimensions}
                </span>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <span className="text-[#57534E]">Styles</span>
                <span className="text-[#141413] font-medium text-right">
                  {product.styles.join(' · ')}
                </span>
              </div>
            </div>
          </div>

          {/* Right Contiguous Purchase Module */}
          <div className="md:col-span-6 p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div>
                <h2 id="pdp-title" className="font-display text-2xl font-bold text-[#141413] leading-tight">
                  {product.name}
                </h2>
                <div className="flex items-center gap-2 mt-2 text-xs text-[#57534E] tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#141413]">
                    <Star className="w-3.5 h-3.5 text-[#D97706]" fill="#D97706" />
                    {product.rating.toFixed(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{product.reviewCount.toLocaleString()} verified reviews</span>
                </div>
              </div>

              <div className="flex items-baseline gap-3">
                <span className="font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                  {formatCents(product.priceCents)}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                  <Truck className="w-3.5 h-3.5" />
                  {product.deliveryNote}
                </span>
              </div>

              <p className="text-sm text-[#57534E] leading-relaxed">{product.summary}</p>

              {/* Finish / Variant Selector */}
              <div className="space-y-2 pt-1">
                <span className="block text-xs font-semibold text-[#141413]">
                  Finish: <span className="font-normal text-[#57534E]">{selectedVariant}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((variant) => {
                    const active = selectedVariant === variant;
                    return (
                      <button
                        key={variant}
                        type="button"
                        onClick={() => setSelectedVariant(variant)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-white text-[#141413] border-black/15 hover:border-black/40'
                        }`}
                      >
                        {variant}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity + Buy Actions */}
              <div className="flex items-center gap-3 pt-2">
                <div className="flex items-center border border-black/15 rounded-lg bg-[#FAF9F7]">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="w-10 h-10 text-sm font-semibold text-[#141413] hover:bg-black/5 transition-colors"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-sm font-mono tabular-nums">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                    aria-label="Increase quantity"
                    className="w-10 h-10 text-sm font-semibold text-[#141413] hover:bg-black/5 transition-colors"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleWishlist(product)}
                  aria-label={isWishlisted ? 'Remove from saved' : 'Save for later'}
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                    isWishlisted
                      ? 'bg-[#141413] text-white border-[#141413]'
                      : 'bg-white text-[#141413] border-black/15 hover:border-black/40'
                  }`}
                >
                  <Bookmark className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={product.availability === 'Out of Stock'}
                  onClick={handleAdd}
                  className="px-4 py-3 text-sm font-semibold text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] disabled:opacity-45 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {product.availability === 'Out of Stock' ? (
                    'Out of Stock'
                  ) : addedFeedback ? (
                    <>
                      <Check className="w-4 h-4 text-[#0F766E]" />
                      Added to Cart
                    </>
                  ) : (
                    'Add to Cart'
                  )}
                </button>
                <button
                  type="button"
                  disabled={product.availability === 'Out of Stock'}
                  onClick={() => {
                    onBuyNow(product, selectedVariant || product.variants[0], quantity);
                    onClose();
                  }}
                  className="px-4 py-3 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                >
                  Buy Now
                </button>
              </div>
            </div>

            {/* Frequently Paired Together */}
            {complements.length > 0 && (
              <div className="pt-4 border-t border-black/[0.08] space-y-3">
                <h3 className="text-xs font-semibold text-[#141413]">
                  Frequently bought together
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {complements.map((comp) => (
                    <div
                      key={comp.id}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-black/[0.08] bg-[#FAF9F7]"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectProduct(comp)}
                        className="w-12 h-12 rounded-md overflow-hidden bg-[#F2F0EC] shrink-0"
                      >
                        <SafeImage
                          src={comp.image}
                          alt={comp.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onInspectProduct(comp)}
                          className="text-xs font-semibold text-[#141413] hover:text-[#1E40AF] truncate block w-full text-left"
                        >
                          {comp.name}
                        </button>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs font-mono text-[#57534E] tabular-nums">
                            {formatCents(comp.priceCents)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddToCart(comp, comp.variants[0], 1)}
                            className="text-[11px] font-semibold text-[#1E40AF] hover:underline whitespace-nowrap"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
