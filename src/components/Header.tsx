export type ActiveSection = 'shop' | 'for-you' | 'orders' | 'studio' | 'admin';

interface HeaderProps {
  activeSection: ActiveSection;
  onNavigate: (section: ActiveSection) => void;
  cartCount: number;
  onOpenCart: () => void;
}

export function Header({ activeSection, onNavigate, cartCount, onOpenCart }: HeaderProps) {
  const navItems: Array<{ id: ActiveSection; label: string }> = [
    { id: 'shop', label: 'Shop' },
    { id: 'for-you', label: 'For You' },
    { id: 'orders', label: 'Orders' },
    { id: 'studio', label: 'Studio' },
    { id: 'admin', label: 'Admin' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#FAF9F7]/95 backdrop-blur-sm border-b border-black/[0.08]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('shop')}
          className="font-display text-xl font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E40AF]"
        >
          Solvik
        </button>

        <nav aria-label="Primary navigation" className="flex items-center gap-6 sm:gap-8">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E40AF] ${
                  isActive
                    ? 'text-[#141413] border-[#141413]'
                    : 'text-[#57534E] border-transparent hover:text-[#141413] hover:border-black/20'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenCart}
          className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E40AF]"
        >
          Cart ({cartCount})
        </button>
      </div>
    </header>
  );
}
