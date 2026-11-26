import type { User } from 'firebase/auth';
import { MapPin, Search, X } from 'lucide-react';
import { CATEGORIES } from '../data/catalog';
import type { ProductCategory } from '../types/shop';

export type SortMode = 'recommended' | 'rating' | 'price-asc' | 'price-desc';

interface StorefrontCommandBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedCategory: 'All' | ProductCategory;
  onSelectCategory: (cat: 'All' | ProductCategory) => void;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  user: User | null;
  shippingCity: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  activeOrdersCount: number;
  onJumpOrders: () => void;
}

export function StorefrontCommandBar({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  sortMode,
  onSortChange,
  user,
  shippingCity,
  onSignIn,
  onSignOut,
  activeOrdersCount,
  onJumpOrders,
}: StorefrontCommandBarProps) {
  return (
    <div className="bg-[#F2F0EC] border-b border-black/[0.08]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center gap-3">
        {/* Deliver-to & Search Bar (Amazon-style utility row) */}
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="hidden md:flex items-center gap-1.5 text-xs text-[#57534E] shrink-0 pr-2">
            <MapPin className="w-4 h-4 text-[#141413]" strokeWidth={1.75} />
            <div className="leading-tight">
              <span className="block text-[11px]">Deliver to</span>
              <span className="font-semibold text-[#141413] whitespace-nowrap">
                {shippingCity || 'San Francisco 94107'}
              </span>
            </div>
          </div>

          <div className="flex flex-1 min-w-0 bg-white border border-black/15 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-[#1E40AF]">
            <label htmlFor="dept-select" className="sr-only">
              Department
            </label>
            <select
              id="dept-select"
              value={selectedCategory}
              onChange={(e) => onSelectCategory(e.target.value as 'All' | ProductCategory)}
              className="hidden sm:block bg-[#F7F6F3] border-r border-black/10 px-3 py-2 text-xs font-medium text-[#141413] focus:outline-none shrink-0"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Departments' : cat}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-0 flex items-center">
              <Search className="w-4 h-4 text-[#57534E] ml-3 shrink-0" strokeWidth={1.75} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search speakers, lamps, leather bags, keyboards..."
                aria-label="Search Solvik catalog"
                className="w-full px-3 py-2 text-sm text-[#141413] placeholder:text-[#78716C] bg-transparent focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="p-2 text-[#57534E] hover:text-[#141413]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Sort + Account + Live Orders Shortcut */}
        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <label htmlFor="sort-select" className="text-xs text-[#57534E] whitespace-nowrap">
              Sort by
            </label>
            <select
              id="sort-select"
              value={sortMode}
              onChange={(e) => onSortChange(e.target.value as SortMode)}
              className="bg-white border border-black/15 rounded-lg px-3 py-1.5 text-xs font-medium text-[#141413] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <option value="recommended">Featured &amp; For You</option>
              <option value="rating">Customer Rating</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>

          {activeOrdersCount > 0 && (
            <button
              type="button"
              onClick={onJumpOrders}
              className="px-3 py-1.5 text-xs font-semibold text-[#1E40AF] bg-white border border-[#1E40AF]/25 rounded-lg hover:bg-[#1E40AF]/5 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              Track ({activeOrdersCount})
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2.5 pl-1">
              <span className="text-xs font-medium text-[#141413] truncate max-w-[140px] tabular-nums">
                {user.displayName || user.email || user.phoneNumber || 'Member'}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#141413] bg-white border border-black/12 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-1.5 text-xs font-semibold text-[#141413] bg-white border border-black/15 hover:border-black/35 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign in · Gmail / OTP
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
