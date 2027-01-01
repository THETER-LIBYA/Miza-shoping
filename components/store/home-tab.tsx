'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Building2, ChevronRight, ShoppingBag } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { isSafeHttpUrl } from '@/lib/format';
import type { AccountSection, AppTab } from '@/types/zarnix';
import { ProductCard } from './product-card';
import { ClayIconBox } from '@/components/ui/clay-icon';
import { PWAInstallButton } from '@/components/pwa/pwa-install-button';

const BANNER_TABS = new Set<AppTab>(['home', 'categories', 'cart', 'favorites', 'account']);
const BANNER_SECTIONS = new Set<AccountSection>([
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

export function HomeTab() {
  const router = useRouter();
  const {
    banners,
    categories,
    products,
    catalogLoading,
    setActiveTab,
    setAccountSection,
    setSelectedCategoryId,
    setSelectedDeliveryFilter,
    status,
    storeSettings,
    isInternational,
    lang,
    isRtl,
    t,
  } = useStore();

  const heroSlides = useMemo(
    () => banners.filter((b) => b.placement === 'hero' && b.is_active),
    [banners]
  );
  const promoBanner = useMemo(
    () => banners.find((b) => b.placement === 'promo_mid' && b.is_active),
    [banners]
  );

  const [slideIdx, setSlideIdx] = useState(0);
  const activeSlide = heroSlides[slideIdx % Math.max(1, heroSlides.length)];

  const handleBannerAction = (rawHref?: string) => {
    const href = rawHref?.trim();
    if (!href) {
      setSelectedCategoryId(null);
      setSelectedDeliveryFilter(null);
      setActiveTab('categories');
      return;
    }
    if (href.startsWith('categories:')) {
      setSelectedCategoryId(null);
      setSelectedDeliveryFilter(href.split(':')[1] || null);
      setActiveTab('categories');
      return;
    }
    if (href === 'categories') {
      setSelectedCategoryId(null);
      setSelectedDeliveryFilter(null);
      setActiveTab('categories');
      return;
    }
    if (href.startsWith('/?')) {
      const params = new URLSearchParams(href.slice(2));
      const tab = params.get('tab') as AppTab | null;
      const section = params.get('section') as AccountSection | null;
      const category = params.get('category');
      const delivery = params.get('delivery');
      if (category) setSelectedCategoryId(category);
      else if (tab === 'categories') setSelectedCategoryId(null);
      if (delivery) setSelectedDeliveryFilter(delivery);
      else if (tab === 'categories') setSelectedDeliveryFilter(null);
      if (section && BANNER_SECTIONS.has(section)) setAccountSection(section);
      if (tab && BANNER_TABS.has(tab)) {
        setActiveTab(tab);
        return;
      }
      if (section && BANNER_SECTIONS.has(section)) {
        setActiveTab('account');
        return;
      }
    }
    if (href.startsWith('/') && !href.startsWith('//')) {
      router.push(href);
      return;
    }
    if (isSafeHttpUrl(href)) {
      window.location.assign(href);
      return;
    }
    setSelectedCategoryId(null);
    setSelectedDeliveryFilter(null);
    setActiveTab('categories');
  };

  const featuredProducts = useMemo(() => {
    const published = products.filter((p) => p.is_published);
    const ranked = [...published].sort((a, b) => {
      const featDiff = Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured));
      if (featDiff !== 0) return featDiff;
      const bestDiff = Number(Boolean(b.is_best_seller)) - Number(Boolean(a.is_best_seller));
      return bestDiff;
    });
    return ranked.slice(0, 6);
  }, [products]);

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Full-bleed luminous Hero Banner matching original storefront reference */}
      {activeSlide && (
        <section className="px-0 sm:px-4">
          <div className="relative overflow-hidden rounded-b-[28px] sm:rounded-[28px] border-b sm:border border-white/80 shadow-[0_18px_40px_-18px_rgba(79,32,199,0.3)] min-h-[218px] sm:min-h-[270px] bg-gradient-to-br from-[#EDE8FD] via-[#DFE8FF] to-[#D4E4FF]">
            <img
              src={activeSlide.image_url}
              alt={activeSlide.title_ar}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-left"
            />
            {/* Delicate right-side scrim keeps Arabic text razor sharp while keeping 3D laptop & icons vivid */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#F7F3FE]/92 via-[#F4F0FC]/60 via-45% to-transparent to-72%" />

            <div className="relative z-10 flex min-h-[218px] sm:min-h-[270px] flex-col justify-center px-4 py-5 pb-9 sm:p-8 sm:pb-10 max-w-[62%] sm:max-w-[52%]">
              {activeSlide.kicker_ar && (
                <span className="mb-2 inline-flex w-fit items-center rounded-full bg-gradient-to-l from-[#6F2BE8] to-[#984DFF] px-3 py-1 text-[10.5px] font-bold text-white shadow-md shadow-[#702BE8]/30">
                  {activeSlide.kicker_ar}
                </span>
              )}
              <h1 className="text-[21px] sm:text-[32px] font-black leading-[1.16] text-[#17183F] text-balance drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]">
                {activeSlide.title_ar}
              </h1>
              {activeSlide.subtitle_ar && (
                <p className="mt-1.5 text-[11px] sm:text-[13.5px] font-bold leading-snug text-[#46466B]">
                  {activeSlide.subtitle_ar}
                </p>
              )}
              <button
                type="button"
                onClick={() => handleBannerAction(activeSlide.cta_href)}
                className="mt-3.5 inline-flex min-h-[40px] w-fit items-center gap-2 rounded-full z-btn-primary px-4 sm:px-5 py-2 text-[12px] sm:text-[13px] font-extrabold text-white transition active:scale-95"
              >
                <span className="whitespace-nowrap">{activeSlide.cta_label_ar || t.browseStore}</span>
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-[#17183F]/85">
                  <ArrowLeft className={`h-3 w-3 sm:h-3.5 sm:w-3.5 text-white ${isRtl ? '' : 'rotate-180'}`} />
                </span>
              </button>
            </div>

            {/* Carousel Indicators inside bottom edge like reference */}
            {heroSlides.length > 1 && (
              <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5">
                {heroSlides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`شريحة ${idx + 1}`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-2 rounded-full transition-all ${
                      idx === slideIdx % heroSlides.length
                        ? 'w-6 bg-[#702BE8] shadow-sm'
                        : 'w-2 bg-white/85 ring-1 ring-[#702BE8]/25 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Optional compact PWA install prompt when browser allows */}
      <div className="px-4 empty:hidden">
        <PWAInstallButton />
      </div>

      {/* 2. Compact glossy Category Tiles — 5 to 6 visible across mobile */}
      <section className="px-3 sm:px-4">
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 snap-x">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCategoryId(cat.id);
                setSelectedDeliveryFilter(null);
                setActiveTab('categories');
              }}
              className="z-category-tile snap-start flex w-[72px] sm:w-[98px] shrink-0 flex-col items-center rounded-[18px] px-1.5 py-2.5 text-center transition active:scale-95 hover:-translate-y-0.5"
            >
              <ClayIconBox
                name={cat.icon_key}
                from={cat.color_from}
                to={cat.color_to}
                size="sm"
              />
              <span className="mt-1.5 text-[10px] sm:text-[11px] font-extrabold leading-[1.2] text-[#17183F] line-clamp-2 min-h-[2em]">
                {cat.name_ar}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Latest Products Header + 2-Column Rich Glass Grid */}
      <section className="px-3 sm:px-4 pt-1">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[18px] sm:text-[22px] font-black text-[#17183F] flex items-center gap-2">
            <span className="inline-block h-5 w-1 rounded-full bg-[#702BE8]" />
            <span>{t.latestProducts}</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(null);
              setSelectedDeliveryFilter(null);
              setActiveTab('categories');
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-[11.5px] font-extrabold text-[#17183F] shadow-sm border border-[#702BE8]/15 transition active:scale-95 hover:text-[#702BE8]"
          >
            <span>{t.viewAll}</span>
            <ArrowLeft className={`h-3.5 w-3.5 ${isRtl ? '' : 'rotate-180'}`} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
          {catalogLoading
            ? [1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="z-glass-card rounded-[22px] overflow-hidden animate-pulse"
                >
                  <div className="aspect-[16/11] w-full bg-[#E8E0F7]" />
                  <div className="p-2.5 space-y-2">
                    <div className="h-3.5 w-3/4 rounded-full bg-[#E8E0F7]" />
                    <div className="h-3 w-1/2 rounded-full bg-[#EFEAFE]" />
                    <div className="h-8 w-full rounded-full bg-[#EFEAFE]" />
                  </div>
                </div>
              ))
            : featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
        </div>
      </section>

      {/* 4. Luminous Mid Promo Rocket Banner matching Reference */}
      {promoBanner && (
        <section className="px-3 sm:px-4 pt-1">
          <div className="relative overflow-hidden rounded-[24px] shadow-[0_14px_30px_-14px_rgba(57,153,245,0.5)] min-h-[112px] sm:min-h-[138px]">
            <img
              src={promoBanner.image_url}
              alt={promoBanner.title_ar}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-left"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#2E4BE2]/76 via-[#4B74F2]/44 to-transparent" />

            <div className="relative z-10 flex min-h-[112px] sm:min-h-[138px] items-center justify-between gap-3 p-4 sm:p-6">
              <div className="max-w-[64%]">
                <h3 className="text-[16px] sm:text-[22px] font-black text-white leading-tight drop-shadow-sm">
                  {promoBanner.title_ar}
                </h3>
                <p className="mt-1 text-[11px] sm:text-[13px] font-semibold text-white/95">
                  {promoBanner.subtitle_ar}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleBannerAction(promoBanner.cta_href)}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 sm:px-4 py-1.5 text-[11.5px] sm:text-xs font-extrabold text-[#17183F] shadow-lg transition active:scale-95 hover:bg-[#F4F0FC]"
              >
                <span className="whitespace-nowrap">{promoBanner.cta_label_ar || t.discoverMore}</span>
                <ChevronRight className={`h-3.5 w-3.5 text-[#702BE8] ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 5. Four Store Trust Cards */}
      <section className="px-4 pt-1">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            {
              title: t.trustSecurityTitle,
              sub: t.trustSecuritySub,
              icon: 'shield',
              from: '#10B981',
              to: '#1DBB87',
            },
            {
              title: t.trustDeliveryTitle,
              sub: t.trustDeliverySub,
              icon: 'zap',
              from: '#F59E0B',
              to: '#FFBD35',
            },
            {
              title: t.trustSupportTitle,
              sub: t.trustSupportSub,
              icon: 'headphones',
              from: '#702BE8',
              to: '#9B5CFF',
            },
            {
              title: isInternational ? t.trustPaymentUsdtTitle : t.trustPaymentTitle,
              sub: isInternational
                ? t.trustPaymentUsdtSub
                : status.enabledPaymentMethods.length > 0
                  ? lang === 'en'
                    ? `${status.enabledPaymentMethods.length} local payment methods enabled`
                    : `${status.enabledPaymentMethods.length} وسائل دفع محلية مفعلة`
                  : t.trustPaymentLocalFallback,
              icon: 'credit-card',
              from: '#2563EB',
              to: '#3999F5',
            },
          ].map((feat) => (
            <div
              key={feat.title}
              className="z-category-tile flex flex-col items-center rounded-[20px] px-3 py-3.5 text-center"
            >
              <ClayIconBox name={feat.icon} from={feat.from} to={feat.to} size="sm" />
              <p className="mt-2 text-[12px] font-extrabold text-[#17183F] leading-tight">
                {feat.title}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-[#656583] leading-snug">
                {feat.sub}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. ZARKON Parent Company Trust Banner */}
      {storeSettings.zarkon.show_home_card && (
        <section className="px-4 pt-1">
          <div className="flex flex-col justify-between gap-4 rounded-[24px] bg-[#17183F] p-5 text-white sm:flex-row sm:items-center sm:p-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#C6B2FF]">
                <Building2 className="h-4 w-4 shrink-0" />
                <span>{t.zarkonDevelopedBy} {storeSettings.zarkon.brand_en}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{t.footerFounded} {storeSettings.zarkon.founded_year}</span>
              </div>
              <h2 className="text-lg font-black leading-snug sm:text-xl">
                {storeSettings.zarkon.name_ar}
              </h2>
              <p className="text-xs leading-relaxed text-white/75">
                {storeSettings.zarkon.address_ar}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <Link
                href="/zarkon"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#17183F] transition hover:bg-[#EFEAFE] whitespace-nowrap"
              >
                <span>{t.zarkonLearnMore}</span>
                <ArrowLeft className={`h-3.5 w-3.5 ${isRtl ? '' : 'rotate-180'}`} />
              </Link>
              <Link
                href="/zarkon#contact"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/25 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-white/10 whitespace-nowrap"
              >
                {t.zarkonCustomProject}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Subtle service readiness notice only if core DB isn't connected */}
      {!status.supabaseConfigured && (
        <section className="px-4">
          <div className="flex items-start gap-3 rounded-2xl bg-white/85 p-3.5 border border-[#702BE8]/15 text-xs text-[#656583]">
            <ShoppingBag className="h-4 w-4 text-[#702BE8] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#17183F]">{t.dbUpdatingTitle}</p>
              <p className="mt-0.5 leading-relaxed">
                {t.dbUpdatingSub}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
