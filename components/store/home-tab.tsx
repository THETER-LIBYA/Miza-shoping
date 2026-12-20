'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, ShoppingBag } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { ProductCard } from './product-card';
import { ClayIconBox } from '@/components/ui/clay-icon';
import { PWAInstallButton } from '@/components/pwa/pwa-install-button';

export function HomeTab() {
  const {
    banners,
    categories,
    products,
    catalogLoading,
    setActiveTab,
    setSelectedCategoryId,
    setSelectedDeliveryFilter,
    status,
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

  const handleBannerAction = (href?: string) => {
    if (!href) {
      setActiveTab('categories');
      return;
    }
    if (href.startsWith('categories:')) {
      setSelectedCategoryId(null);
      setSelectedDeliveryFilter(href.split(':')[1] || null);
      setActiveTab('categories');
      return;
    }
    setSelectedCategoryId(null);
    setSelectedDeliveryFilter(null);
    setActiveTab('categories');
  };

  const featuredProducts = useMemo(
    () => products.filter((p) => p.is_published).slice(0, 6),
    [products]
  );

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Hero Banner Carousel matching Reference Image 2 */}
      {activeSlide && (
        <section className="px-4">
          <div className="relative overflow-hidden rounded-[26px] border border-white/80 shadow-[0_18px_40px_-16px_rgba(79,32,199,0.28)] min-h-[210px] sm:min-h-[260px] bg-gradient-to-br from-[#F4F0FC] via-[#E8EDFF] to-[#DCEBFF]">
            <img
              src={activeSlide.image_url}
              alt={activeSlide.title_ar}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-left"
            />
            {/* Measured light scrim on right side for high-contrast RTL Arabic typography */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#F6F2FE]/95 via-[#F4F0FC]/82 to-[#F4F0FC]/15 sm:via-[#F4F0FC]/70" />

            <div className="relative z-10 flex min-h-[210px] sm:min-h-[260px] flex-col justify-center p-5 sm:p-8 max-w-[68%] sm:max-w-[54%]">
              {activeSlide.kicker_ar && (
                <span className="mb-2 inline-flex w-fit items-center rounded-full bg-gradient-to-l from-[#702BE8] to-[#984DFF] px-3 py-1 text-[11px] font-bold text-white shadow-md shadow-[#702BE8]/25">
                  {activeSlide.kicker_ar}
                </span>
              )}
              <h1 className="text-[22px] sm:text-[32px] font-black leading-[1.18] text-[#17183F] text-balance">
                {activeSlide.title_ar}
              </h1>
              {activeSlide.subtitle_ar && (
                <p className="mt-1.5 text-[12px] sm:text-[14px] font-semibold leading-relaxed text-[#4E4E70]">
                  {activeSlide.subtitle_ar}
                </p>
              )}
              <button
                type="button"
                onClick={() => handleBannerAction(activeSlide.cta_href)}
                className="mt-3.5 inline-flex min-h-[42px] w-fit items-center gap-2 rounded-full z-btn-primary px-5 py-2 text-[13px] font-extrabold text-white transition active:scale-95"
              >
                <span className="whitespace-nowrap">{activeSlide.cta_label_ar || 'تصفح المتجر'}</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#17183F]/80">
                  <ArrowLeft className="h-3.5 w-3.5 text-white" />
                </span>
              </button>
            </div>
          </div>

          {/* Carousel Indicators */}
          {heroSlides.length > 1 && (
            <div className="mt-2.5 flex items-center justify-center gap-1.5">
              {heroSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`شريحة ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIdx % heroSlides.length
                      ? 'w-6 bg-[#702BE8]'
                      : 'w-2 bg-[#CFC8EA] hover:bg-[#9D8CE0]'
                  }`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Optional compact PWA install prompt when browser allows */}
      <div className="px-4 empty:hidden">
        <PWAInstallButton />
      </div>

      {/* 2. Horizontal Categories Row matching Reference 3D clay tiles */}
      <section className="px-4">
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 snap-x">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCategoryId(cat.id);
                setSelectedDeliveryFilter(null);
                setActiveTab('categories');
              }}
              className="z-category-tile snap-start flex w-[84px] sm:w-[104px] shrink-0 flex-col items-center rounded-[20px] px-2 py-3 text-center transition active:scale-95 hover:-translate-y-0.5"
            >
              <ClayIconBox
                name={cat.icon_key}
                from={cat.color_from}
                to={cat.color_to}
                size="md"
              />
              <span className="mt-2 text-[11px] font-extrabold leading-tight text-[#17183F] line-clamp-2 min-h-[2em]">
                {cat.name_ar}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Latest Products Header + 2-Column Rich Grid */}
      <section className="px-4 pt-1">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[19px] sm:text-[22px] font-black text-[#17183F] flex items-center gap-2">
            <span className="inline-block h-5 w-1.5 rounded-full bg-[#702BE8]" />
            <span>أحدث المنتجات</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(null);
              setSelectedDeliveryFilter(null);
              setActiveTab('categories');
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-2 text-xs font-extrabold text-[#17183F] shadow-sm border border-[#702BE8]/15 transition active:scale-95 hover:text-[#702BE8]"
          >
            <span>عرض الكل</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {catalogLoading
            ? [1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="z-glass-card rounded-[22px] p-2.5 space-y-2.5 animate-pulse"
                >
                  <div className="aspect-[4/3] w-full rounded-[16px] bg-[#E8E0F7]" />
                  <div className="h-3.5 w-3/4 rounded-full bg-[#E8E0F7]" />
                  <div className="h-3 w-1/2 rounded-full bg-[#EFEAFE]" />
                  <div className="flex items-center justify-between pt-1">
                    <div className="h-5 w-14 rounded-full bg-[#E8E0F7]" />
                    <div className="h-8 w-20 rounded-xl bg-[#EFEAFE]" />
                  </div>
                </div>
              ))
            : featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
        </div>
      </section>

      {/* 4. Mid Promo Rocket Banner matching Reference */}
      {promoBanner && (
        <section className="px-4 pt-1">
          <div className="relative overflow-hidden rounded-[24px] shadow-[0_14px_30px_-14px_rgba(57,153,245,0.45)] min-h-[116px] sm:min-h-[140px]">
            <img
              src={promoBanner.image_url}
              alt={promoBanner.title_ar}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-left"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#3D4FE0]/88 via-[#5D72EC]/65 to-transparent" />

            <div className="relative z-10 flex min-h-[116px] sm:min-h-[140px] items-center justify-between gap-3 p-4 sm:p-6">
              <div className="max-w-[66%]">
                <h3 className="text-[17px] sm:text-[22px] font-black text-white leading-tight drop-shadow-sm">
                  {promoBanner.title_ar}
                </h3>
                <p className="mt-1 text-[11px] sm:text-[13px] font-semibold text-white/90">
                  {promoBanner.subtitle_ar}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleBannerAction(promoBanner.cta_href)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#17183F] shadow-lg transition active:scale-95 hover:bg-[#F4F0FC]"
              >
                <span className="whitespace-nowrap">{promoBanner.cta_label_ar || 'اكتشف المزيد'}</span>
                <ChevronRight className="h-3.5 w-3.5 rotate-180 text-[#702BE8]" />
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
              title: 'شراء آمن وموثوق',
              sub: 'حماية قاعدة البيانات والصلاحيات',
              icon: 'shield',
              from: '#10B981',
              to: '#1DBB87',
            },
            {
              title: 'تسليم رقمي منظم',
              sub: 'فوري للمنتجات التي تدعمه',
              icon: 'zap',
              from: '#F59E0B',
              to: '#FFBD35',
            },
            {
              title: 'دعم فني متخصص',
              sub: 'تذاكر دعم لمتابعة طلباتك',
              icon: 'headphones',
              from: '#702BE8',
              to: '#9B5CFF',
            },
            {
              title: 'طرق دفع متعددة',
              sub:
                status.enabledPaymentMethods.length > 0
                  ? `${status.enabledPaymentMethods.length} وسائل مفعلة عبر MyPay`
                  : 'تهيئة MyPay بالدينار الليبي',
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

      {/* Honest subtle setup status notice only when Supabase isn't linked yet */}
      {!status.supabaseConfigured && (
        <section className="px-4">
          <div className="flex items-start gap-3 rounded-2xl bg-white/80 p-3.5 border border-[#702BE8]/15 text-xs text-[#656583]">
            <ShoppingBag className="h-4 w-4 text-[#702BE8] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#17183F]">بيئة العرض الجاهزة للربط</p>
              <p className="mt-0.5 leading-relaxed">
                لتفعيل تسجيل الدخول عبر Resala وشحن المحفظة عبر MyPay والمشتريات الحية، أضف متغيرات{' '}
                <span className="font-mono text-[#4F20C7]">Supabase</span> و{' '}
                <span className="font-mono text-[#4F20C7]">Resala</span> و{' '}
                <span className="font-mono text-[#4F20C7]">MyPay</span> على الخادم.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
