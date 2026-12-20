'use client';

import React from 'react';
import {
  Grid2x2,
  Heart,
  Home,
  ShoppingCart,
  User,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import type { AppTab } from '@/types/zarnix';

const TABS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'categories', label: 'الأقسام', icon: Grid2x2 },
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'cart', label: 'السلة', icon: ShoppingCart },
  { id: 'favorites', label: 'المفضلة', icon: Heart },
  { id: 'account', label: 'حسابي', icon: User },
];

export function BottomNav({ onNavigate }: { onNavigate?: (tab: AppTab) => void }) {
  const { activeTab, setActiveTab, cartCount, favorites } = useStore();

  const handleClick = (tab: AppTab) => {
    setActiveTab(tab);
    onNavigate?.(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed bottom-0 left-0 right-0 z-40 z-bottom-nav pb-safe"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-5 items-center px-2 py-1.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const badge =
            tab.id === 'cart'
              ? cartCount
              : tab.id === 'favorites'
              ? favorites.length
              : 0;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleClick(tab.id)}
              className="group relative flex min-h-[52px] flex-col items-center justify-center rounded-2xl transition active:scale-95"
            >
              {isActive ? (
                <span className="z-active-tab -mt-3 flex h-[54px] w-[72px] flex-col items-center justify-center rounded-[22px] text-white transition-all">
                  <Icon className="h-5 w-5" />
                  <span className="mt-0.5 text-[10px] font-bold leading-none whitespace-nowrap">
                    {tab.label}
                  </span>
                </span>
              ) : (
                <span className="relative flex flex-col items-center justify-center text-[#5B4D84] group-hover:text-[#702BE8]">
                  <span className="relative inline-block">
                    <Icon className="h-5 w-5" />
                    {badge > 0 && (
                      <span className="absolute -top-2 -left-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-extrabold text-white shadow-sm tabular-nums">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 text-[10px] font-bold leading-none whitespace-nowrap">
                    {tab.label}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
