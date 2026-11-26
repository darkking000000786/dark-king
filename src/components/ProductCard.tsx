import { Bookmark, Star } from 'lucide-react';
import { formatCents } from '../data/catalog';
import type { Product } from '../types/shop';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  recommendationReason?: string;
  onInspect: (product: Product) => void;
  onAddToCart: (product: Product, variant: string) => void;
  onBuyNow: (product: Product, variant: string) => void;
  onToggleWishlist: (product: Product) => void;
}

export function ProductCard({
  product,
  isWishlisted,
  recommendationReason,
  onInspect,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
}: ProductCardProps) {
  const defaultVariant = product.variants[0];

  return (
    <article className="group bg-white border border-black/[0.08] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative bg-[#F2F0EC] aspect-[4/3] overflow-hidden">
        <button
          type="button"
          onClick={() => onInspect(product)}
          className="w-full h-full block text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1E40AF]"
          aria-label={`View details for ${product.name}`}
        >
          <SafeImage
            src={product.image}
            alt={product.name}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>

        <button
          type="button"
          onClick={() => onToggleWishlist(product)}
          aria-label={isWishlisted ? `Remove ${product.name} from saved` : `Save ${product.name}`}
          aria-pressed={isWishlisted}
          className={`absolute top-3 right-3 w-10 h-10 rounded-lg flex items-center justify-center transition-colors border ${
            isWishlisted
              ? 'bg-[#141413] text-white border-[#141413]'
              : 'bg-white/90 text-[#141413] border-black/10 hover:bg-white'
          }`}
        >
          <Bookmark className="w-4 h-4" strokeWidth={1.75} fill={isWishlisted ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#57534E]">
            <span className="font-medium text-[#141413]">{product.brand}</span>
            <span aria-hidden="true">·</span>
            <span>{product.category}</span>
            {product.availability === 'Limited Run' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#1E40AF] font-medium">Limited Run</span>
              </>
            )}
            {product.availability === 'Out of Stock' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#DC2626] font-medium">Out of Stock</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onInspect(product)}
            className="block text-left w-full group-hover:text-[#1E40AF] transition-colors"
          >
            <h3 className="text-base font-semibold text-[#141413] leading-snug">
              {product.name}
            </h3>
          </button>

          <div className="flex items-center gap-2 text-xs text-[#57534E] tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-[#141413]">
              <Star className="w-3.5 h-3.5 text-[#D97706]" fill="#D97706" strokeWidth={1.5} />
              {product.rating.toFixed(1)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{product.reviewCount.toLocaleString()} reviews</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0F766E] font-medium">{product.deliveryNote}</span>
          </div>

          {recommendationReason && (
            <p className="text-xs text-[#1E40AF] font-medium pt-0.5">
              {recommendationReason}
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-black/[0.06] space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-base font-medium text-[#141413] tabular-nums">
              {formatCents(product.priceCents)}
            </span>
            <span className="text-xs text-[#57534E] truncate">{defaultVariant}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={product.availability === 'Out of Stock'}
              onClick={() => onAddToCart(product, defaultVariant)}
              className="px-3 py-2.5 text-xs font-semibold text-[#141413] bg-[#F2F0EC] hover:bg-[#E7E4DD] disabled:opacity-45 disabled:hover:bg-[#F2F0EC] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {product.availability === 'Out of Stock' ? 'Unavailable' : 'Add to Cart'}
            </button>
            <button
              type="button"
              disabled={product.availability === 'Out of Stock'}
              onClick={() => onBuyNow(product, defaultVariant)}
              className="px-3 py-2.5 text-xs font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-45 disabled:hover:bg-[#141413] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Buy Now
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
