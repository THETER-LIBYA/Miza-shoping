'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Bell, Globe, Search } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { buildSafeMailHref, buildSafeTelHref } from '@/lib/public-settings';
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
  'downloads',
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
    storeSettings,
    lang,
    setLang,
    t,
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
      {/* Compact Mobile-First Header with balanced breathing room */}
      <header className="sticky top-0 z-30 border-b border-[#702BE8]/8 bg-[#F5F1FD]/88 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          {/* Notification Bell */}
          <button
            type="button"
            aria-label={t.notificationsLabel}
            onClick={() => {
              setAccountSection('notifications');
              setActiveTab('account');
            }}
            className="relative flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95"
          >
            <Bell className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -left-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-black text-white shadow tabular-nums">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          {/* Center MIZA Brand Lockup */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex min-w-0 flex-1 items-center justify-center px-1"
          >
            <ZarnixLogo size="md" showTagline hideTaglineOnMobile />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Compact Auto-detected Language Switcher */}
            <button
              type="button"
              aria-label={t.switchLangAria}
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="flex h-10 items-center gap-1 rounded-full bg-white/95 px-2.5 text-[11px] font-black text-[#4F20C7] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95 hover:bg-[#F4F0FC]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{t.switchLangLabel}</span>
            </button>

            {/* Search Button */}
            <button
              type="button"
              aria-label={t.searchLabel}
              onClick={() => setSearchOpen(true)}
              className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95"
            >
              <Search className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
            </button>
          </div>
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

      {/* Quiet Official ZARKON Footer */}
      {storeSettings.zarkon.show_footer && (
        <footer className="mx-auto mt-6 max-w-4xl border-t border-[#702BE8]/12 px-4 py-6 text-center text-[11px] text-[#656583] sm:text-right">
          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <p className="font-bold text-[#17183F]">
              {storeSettings.zarkon.brand_en} — {storeSettings.zarkon.name_ar}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-semibold">
              <Link href="/zarkon" className="text-[#4F20C7] hover:underline whitespace-nowrap">
                {t.footerAbout}
              </Link>
              <span aria-hidden="true">·</span>
              <a
                href={buildSafeTelHref(storeSettings.store.support_phone)}
                dir="ltr"
                className="hover:text-[#17183F] tabular-nums"
              >
                {storeSettings.store.support_phone}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={buildSafeMailHref(storeSettings.store.support_email)}
                dir="ltr"
                className="hover:text-[#17183F]"
              >
                {storeSettings.store.support_email}
              </a>
            </div>
          </div>
          <p className="mt-1.5 text-[10px] text-[#7A7A99]">
            {storeSettings.zarkon.address_ar} · {t.footerFounded} {storeSettings.zarkon.founded_year}
          </p>
        </footer>
      )}

      {/* Fixed Bottom App Navigation */}
      <BottomNav />

      {/* Overlays */}
      <SearchSheet />
      <AuthModal />
      <BiometricLockOverlay />
    </div>
  );
}
