'use client';

import React, { useEffect } from 'react';
import { Bell, Search } from 'lucide-react';
import { useStore } from '@/context/store-context';
import type { AccountSection, AppTab } from '@/types/zarnix';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';
import { HomeTab } from './home-tab';
import { CategoriesTab } from './categories-tab';
import { CartTab } from './cart-tab';
import { FavoritesTab } from './favorites-tab';
import { AccountTab } from '@/components/account/account-tab';
import { BottomNav } from './bottom-nav';
import { SearchSheet } from './search-sheet';
import { AuthModal } from '@/components/auth/auth-modal';
import { BiometricLockOverlay } from '@/components/auth/biometric-lock-overlay';
import { SplashScreen } from './splash-screen';

const VALID_TABS = new Set<AppTab>(['home', 'categories', 'cart', 'favorites', 'account']);
const VALID_SECTIONS = new Set<AccountSection>([
  'overview',
  'orders',
  'wallet',
  'notifications',
  'security',
  'support',
  'profile',
  'policies',
]);

export function StoreAppShell() {
  const {
    activeTab,
    setActiveTab,
    setAccountSection,
    setSearchOpen,
    unreadNotifications,
  } = useStore();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab') as AppTab | null;
    const section = params.get('section') as AccountSection | null;
    if (tab && VALID_TABS.has(tab)) {
      setActiveTab(tab);
    }
    if (section && VALID_SECTIONS.has(section)) {
      setAccountSection(section);
    }
  }, [setActiveTab, setAccountSection]);

  return (
    <div className="min-h-dvh pb-24">
      <SplashScreen />
      {/* Compact Mobile-First Header matching Reference Image 2 */}
      <header className="sticky top-0 z-30 bg-[#F5F1FD]/82 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-2.5">
          {/* Notification Bell */}
          <button
            type="button"
            aria-label="الإشعارات"
            onClick={() => {
              setAccountSection('notifications');
              setActiveTab('account');
            }}
            className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.22)] border border-white transition active:scale-95"
          >
            <Bell className="h-5 w-5" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -left-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-black text-white shadow tabular-nums">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          {/* Center ZarnixStore 3D Brand Lockup */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="shrink-0"
          >
            <ZarnixLogo size="md" showTagline />
          </button>

          {/* Search Button */}
          <button
            type="button"
            aria-label="بحث"
            onClick={() => setSearchOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.22)] border border-white transition active:scale-95"
          >
            <Search className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-4xl pt-2">
        {activeTab === 'home' && <HomeTab />}
        {activeTab === 'categories' && <CategoriesTab />}
        {activeTab === 'cart' && <CartTab />}
        {activeTab === 'favorites' && <FavoritesTab />}
        {activeTab === 'account' && <AccountTab />}
      </main>

      {/* Fixed Bottom App Navigation */}
      <BottomNav />

      {/* Overlays */}
      <SearchSheet />
      <AuthModal />
      <BiometricLockOverlay />
    </div>
  );
}
