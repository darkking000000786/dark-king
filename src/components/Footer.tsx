import type { ActiveSection } from './Header';
import { SITE_DOMAIN, SITE_NAME, SITE_URL, SUPPORT_EMAIL } from '../data/siteConfig';

interface FooterProps {
  onNavigate: (section: ActiveSection) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-black/[0.08] bg-[#F2F0EC]/60 mt-12">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <p className="font-display text-lg font-bold text-[#141413]">{SITE_NAME}</p>
            <a
              href={SITE_URL}
              className="font-mono text-xs text-[#1E40AF] hover:underline"
            >
              {SITE_DOMAIN}
            </a>
          </div>
          <p className="text-xs text-[#57534E]">
            Portland &amp; San Francisco Fulfillment Hubs · Free 2-day delivery over $150 ·{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-[#141413] underline-offset-2 hover:underline">
              {SUPPORT_EMAIL}
            </a>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#57534E]">
          <button type="button" onClick={() => onNavigate('shop')} className="hover:text-[#141413]">
            Shop All
          </button>
          <button type="button" onClick={() => onNavigate('for-you')} className="hover:text-[#141413]">
            Personalized Picks
          </button>
          <button type="button" onClick={() => onNavigate('orders')} className="hover:text-[#141413]">
            Track Orders
          </button>
          <button type="button" onClick={() => onNavigate('studio')} className="hover:text-[#141413]">
            Craft &amp; Materials
          </button>
        </div>
      </div>
    </footer>
  );
}
