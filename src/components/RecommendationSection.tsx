import { RotateCcw } from 'lucide-react';
import { STYLE_TAGS } from '../data/catalog';
import type {
  Product,
  RecommendationSignals,
  RecommendedProduct,
  StyleTag,
} from '../types/shop';
import { ProductCard } from './ProductCard';

interface RecommendationSectionProps {
  recommendations: RecommendedProduct[];
  signals: RecommendationSignals;
  onToggleStyle: (style: StyleTag) => void;
  onResetSignals: () => void;
  onInspect: (product: Product) => void;
  onAddToCart: (product: Product, variant: string) => void;
  onBuyNow: (product: Product, variant: string) => void;
  onToggleWishlist: (product: Product) => void;
  expandedView?: boolean;
}

export function RecommendationSection({
  recommendations,
  signals,
  onToggleStyle,
  onResetSignals,
  onInspect,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  expandedView = false,
}: RecommendationSectionProps) {
  const wishlistSet = new Set(signals.wishlistIds);
  const hasBehavioralSignals =
    signals.viewedIds.length > 0 ||
    signals.wishlistIds.length > 0 ||
    signals.preferredStyles.length > 0 ||
    signals.recentSearches.length > 0;

  return (
    <section
      aria-labelledby="rec-heading"
      className={expandedView ? 'py-10' : 'py-12 border-t border-black/[0.08]'}
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-[#1E40AF]">
              Personalized Storefront Feed
            </p>
            <h2
              id="rec-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-[#141413] tracking-tight text-balance"
            >
              {hasBehavioralSignals
                ? 'Recommended based on your browsing & saved objects'
                : 'Picked for your space & daily routine'}
            </h2>
            <p className="text-sm text-[#57534E]">
              Rankings update immediately as you inspect products, save favorites, search, or select design styles below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F0EC] rounded-lg">
              {STYLE_TAGS.map((style) => {
                const active = signals.preferredStyles.includes(style);
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onToggleStyle(style)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#141413] shadow-sm'
                        : 'text-[#57534E] hover:text-[#141413]'
                    }`}
                  >
                    {style}
                  </button>
                );
              })}
            </div>

            {hasBehavioralSignals && (
              <button
                type="button"
                onClick={onResetSignals}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#57534E] hover:text-[#141413] bg-white border border-black/12 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset signals
              </button>
            )}
          </div>
        </div>

        {/* Live Signal Summary Strip (clean unboxed text) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534E] pb-1">
          <span>
            Recently viewed: <strong className="text-[#141413] tabular-nums">{signals.viewedIds.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Saved items: <strong className="text-[#141413] tabular-nums">{signals.wishlistIds.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Preferred styles:{' '}
            <strong className="text-[#141413]">
              {signals.preferredStyles.length > 0 ? signals.preferredStyles.join(', ') : 'All styles'}
            </strong>
          </span>
          {signals.recentSearches.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Recent search:{' '}
                <strong className="text-[#141413]">{signals.recentSearches[0]}</strong>
              </span>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {recommendations.map((rec) => (
            <ProductCard
              key={rec.product.id}
              product={rec.product}
              isWishlisted={wishlistSet.has(rec.product.id)}
              recommendationReason={`${rec.basis} · ${rec.reason}`}
              onInspect={onInspect}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
