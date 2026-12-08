import type { Icon } from '@phosphor-icons/react';
import {
  ArrowsLeftRight,
  ArrowUUpLeft,
  Bag,
  Basket,
  Car,
  FilmSlate,
  ForkKnife,
  Heartbeat,
  House,
  Lightning,
  Package,
  Repeat,
  Wallet,
} from '@phosphor-icons/react';

export interface CategoryMeta {
  colorLight: string;
  colorDark: string;
  icon: Icon;
}

export const CATEGORY_META: Record<string, CategoryMeta> = {
  Food: { colorLight: '#1D4ED8', colorDark: '#60A5FA', icon: ForkKnife },
  Groceries: { colorLight: '#15803D', colorDark: '#4ADE80', icon: Basket },
  Travel: { colorLight: '#0369A1', colorDark: '#38BDF8', icon: Car },
  Bills: { colorLight: '#B45309', colorDark: '#FBBF24', icon: Lightning },
  Rent: { colorLight: '#1E3A8A', colorDark: '#93C5FD', icon: House },
  Shopping: { colorLight: '#BE123C', colorDark: '#FB7185', icon: Bag },
  Entertainment: { colorLight: '#4338CA', colorDark: '#818CF8', icon: FilmSlate },
  Health: { colorLight: '#0F766E', colorDark: '#2DD4BF', icon: Heartbeat },
  Transfers: { colorLight: '#475569', colorDark: '#94A3B8', icon: ArrowsLeftRight },
  Others: { colorLight: '#64748B', colorDark: '#CBD5E1', icon: Package },
  Income: { colorLight: '#15803D', colorDark: '#4ADE80', icon: Wallet },
  Refund: { colorLight: '#0369A1', colorDark: '#38BDF8', icon: ArrowUUpLeft },
  'Self transfer': { colorLight: '#64748B', colorDark: '#94A3B8', icon: Repeat },
};

const FALLBACK_META: CategoryMeta = {
  colorLight: '#64748B',
  colorDark: '#94A3B8',
  icon: Package,
};

export function getCategoryMeta(category: string): CategoryMeta {
  return CATEGORY_META[category] ?? FALLBACK_META;
}

export function getCategoryColor(category: string, theme: 'light' | 'dark'): string {
  const meta = getCategoryMeta(category);
  return theme === 'dark' ? meta.colorDark : meta.colorLight;
}
