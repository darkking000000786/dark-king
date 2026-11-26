import { CATALOG, PRODUCT_MAP } from '../data/catalog';
import type {
  CartItem,
  OrderItemRecord,
  Product,
  RecommendationSignals,
  RecommendedProduct,
} from '../types/shop';

export const DEFAULT_SIGNALS: RecommendationSignals = {
  viewedIds: [],
  wishlistIds: [],
  preferredCategories: [],
  preferredStyles: [],
  categoryWeights: {},
  recentSearches: [],
};

export function computePersonalizedRecommendations(
  signals: RecommendationSignals,
  cartItems: CartItem[],
  pastOrderItems: OrderItemRecord[],
  limit = 4,
  catalog: Product[] = CATALOG
): RecommendedProduct[] {
  const catalogMap: Record<string, Product> = Object.fromEntries(
    catalog.map((p) => [p.id, p])
  );
  const cartProductIds = new Set(cartItems.map((c) => c.productId));
  const orderedIds = new Set(pastOrderItems.map((o) => o.productId));
  const viewedSet = new Set(signals.viewedIds);
  const wishlistSet = new Set(signals.wishlistIds);

  // Build pair affinity map from cart, wishlist, views, and past orders
  const complementSources = new Map<string, string>();
  const registerComplements = (productId: string) => {
    const p = catalogMap[productId] ?? PRODUCT_MAP[productId];
    if (!p) return;
    for (const compId of p.complements) {
      if (!complementSources.has(compId)) {
        complementSources.set(compId, p.name);
      }
    }
  };

  cartItems.forEach((c) => registerComplements(c.productId));
  signals.wishlistIds.forEach((id) => registerComplements(id));
  signals.viewedIds.slice(0, 4).forEach((id) => registerComplements(id));
  pastOrderItems.slice(0, 4).forEach((o) => registerComplements(o.productId));

  // Derive top style counts from interacted products + explicit preferences
  const styleScores: Record<string, number> = {};
  for (const style of signals.preferredStyles) {
    styleScores[style] = (styleScores[style] ?? 0) + 14;
  }
  for (const id of signals.wishlistIds) {
    const p = PRODUCT_MAP[id];
    p?.styles.forEach((s) => {
      styleScores[s] = (styleScores[s] ?? 0) + 6;
    });
  }
  for (const id of signals.viewedIds) {
    const p = PRODUCT_MAP[id];
    p?.styles.forEach((s) => {
      styleScores[s] = (styleScores[s] ?? 0) + 3;
    });
  }

  const scored: RecommendedProduct[] = catalog.map((product) => {
    let score = 20 - product.featuredRank; // stable baseline
    let reason = `Curated in ${product.category}`;
    let basis: RecommendedProduct['basis'] = 'Curator Pick';

    let bestSignalWeight = 0;

    // 1. Direct paired complement match (highest clarity)
    const pairedWith = complementSources.get(product.id);
    if (pairedWith && !cartProductIds.has(product.id)) {
      const pairBoost = 28;
      score += pairBoost;
      if (pairBoost > bestSignalWeight) {
        bestSignalWeight = pairBoost;
        reason = `Pairs with ${pairedWith}`;
        basis = 'Paired Object';
      }
    }

    // 2. Category behavioral weight
    const catWeight = Number(signals.categoryWeights[product.category] ?? 0);
    if (catWeight > 0) {
      const catBoost = Math.min(catWeight * 2.5, 24);
      score += catBoost;
      if (catBoost > bestSignalWeight) {
        bestSignalWeight = catBoost;
        reason = `Matches your ${product.category} interest`;
        basis = 'Category Affinity';
      }
    }

    // 3. Explicit preferred category
    if (signals.preferredCategories.includes(product.category)) {
      score += 12;
      if (12 > bestSignalWeight) {
        bestSignalWeight = 12;
        reason = `Selected category: ${product.category}`;
        basis = 'Category Affinity';
      }
    }

    // 4. Style alignment
    let matchedStyle: string | null = null;
    let styleBoost = 0;
    for (const s of product.styles) {
      const w = styleScores[s] ?? 0;
      if (w > 0) {
        styleBoost += w * 0.7;
        matchedStyle = s;
      }
    }
    if (styleBoost > 0 && matchedStyle) {
      score += styleBoost;
      if (styleBoost > bestSignalWeight) {
        bestSignalWeight = styleBoost;
        reason = `Aligned with ${matchedStyle} aesthetic`;
        basis = 'Style Match';
      }
    }

    // 5. Recent search term relevance
    for (const term of signals.recentSearches) {
      const lower = term.toLowerCase();
      if (
        product.name.toLowerCase().includes(lower) ||
        product.category.toLowerCase().includes(lower) ||
        product.summary.toLowerCase().includes(lower)
      ) {
        score += 15;
        if (15 > bestSignalWeight) {
          bestSignalWeight = 15;
          reason = `Related to "${term}"`;
          basis = 'Category Affinity';
        }
      }
    }

    // 6. Wishlist revisit & gentle de-prioritization of items already in bag
    if (wishlistSet.has(product.id) && !cartProductIds.has(product.id)) {
      score += 10;
      if (bestSignalWeight < 10) {
        reason = 'Saved to your shortlist';
        basis = 'Style Match';
      }
    }

    if (viewedSet.has(product.id) && !cartProductIds.has(product.id)) {
      score += 4;
    }

    if (cartProductIds.has(product.id)) {
      score -= 18;
    }

    if (orderedIds.has(product.id)) {
      score -= 6;
    }

    return {
      product,
      score: Math.round(score),
      reason,
      basis,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function bumpCategoryWeight(
  weights: Record<string, number>,
  category: Product['category'],
  delta: number
): Record<string, number> {
  const next = { ...weights };
  const current = Number(next[category] ?? 0);
  next[category] = Math.min(Math.round((current + delta) * 10) / 10, 50);
  return next;
}
