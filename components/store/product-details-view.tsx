'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Gift,
  Heart,
  Loader2,
  Play,
  Send,
  Server,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  X,
  Zap,
} from 'lucide-react';
import type { Product, Review } from '@/types/zarnix';
import { useStore } from '@/context/store-context';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';
import { ClayIconBox, DynamicIcon } from '@/components/ui/clay-icon';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  resolveEffectiveDeliveryDuration,
  resolveRequiresBuyerSubmission,
} from '@/lib/delivery-onboarding';
import {
  calcDiscountPercent,
  formatArabicDate,
  formatLYD,
  getDeliveryTypeMeta,
  isSafeHttpUrl,
} from '@/lib/format';

export function ProductDetailsView({ product }: { product: Product }) {
  const router = useRouter();
  const {
    user,
    orders,
    status,
    deliveryMeta: deliveryMetaMap,
    addToCart,
    toggleFavorite,
    isFavorite,
    setActiveTab,
    setAuthModalOpen,
    showToast,
  } = useStore();

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [expandedInfo, setExpandedInfo] = useState(false);

  // Real reviews from Supabase (strictly zero fake reviews)
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadReviews = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !status.supabaseConfigured) return;
    const { data } = await supabase
      .from('reviews')
      .select('id, product_id, user_id, rating, comment_ar, is_verified_purchase, created_at, profiles(full_name)')
      .eq('product_id', product.id)
      .eq('is_visible', true)
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) {
      setReviews(
        data.map((r) => {
          const raw = r as unknown as {
            id: string;
            product_id: string;
            user_id: string;
            rating: number;
            comment_ar: string;
            is_verified_purchase: boolean;
            created_at: string;
            profiles?: { full_name?: string } | { full_name?: string }[] | null;
          };
          const prof = Array.isArray(raw.profiles) ? raw.profiles[0] : raw.profiles;
          return {
            id: raw.id,
            product_id: raw.product_id,
            user_id: raw.user_id,
            reviewer_name: prof?.full_name || 'عميل موثق',
            rating: raw.rating,
            comment_ar: raw.comment_ar,
            is_verified_purchase: raw.is_verified_purchase,
            created_at: raw.created_at,
          };
        })
      );
      setReviewIdx(0);
    }
  }, [product.id, status.supabaseConfigured]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadReviews(), 0);
    return () => window.clearTimeout(t);
  }, [loadReviews]);

  const hasPurchased = orders.some((o) =>
    o.items.some((item) => item.product_id === product.id && o.status !== 'cancelled' && o.status !== 'refunded')
  );

  const totalReviews = reviews.length > 0 ? reviews.length : product.reviews_count;
  const avgRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : product.rating_avg;
  const currentReview = reviews.length > 0 ? reviews[reviewIdx % reviews.length] : null;

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !status.supabaseConfigured) {
      showToast('إرسال التقييم يتطلب ربط قاعدة البيانات Supabase أولاً.', 'error');
      return;
    }
    if (!hasPurchased) {
      showToast('لا يمكن إرسال تقييم إلا بعد إتمام شراء هذا المنتج.', 'error');
      return;
    }
    if (reviewComment.trim().length < 5) {
      showToast('يرجى كتابة تعليق لا يقل عن 5 أحرف.', 'error');
      return;
    }
    setSubmittingReview(true);
    try {
      const { error } = await supabase.from('reviews').upsert(
        {
          product_id: product.id,
          user_id: user.id,
          rating: reviewRating,
          comment_ar: reviewComment.trim(),
          is_verified_purchase: true,
        },
        { onConflict: 'product_id,user_id' }
      );
      if (error) {
        showToast('تعذر حفظ التقييم، تأكد من صلاحية الشراء الموثق.', 'error');
        return;
      }
      setReviewComment('');
      setReviewFormOpen(false);
      showToast('تم نشر تقييمك الموثق بنجاح', 'success');
      await loadReviews();
    } finally {
      setSubmittingReview(false);
    }
  };

  const fav = isFavorite(product.id);
  const discount = calcDiscountPercent(product.price_lyd, product.original_price_lyd);
  const deliveryMeta = getDeliveryTypeMeta(product.delivery_type);
  const deliveryDuration = resolveEffectiveDeliveryDuration(product, deliveryMetaMap);
  const requiresOnboarding = resolveRequiresBuyerSubmission(product, deliveryMetaMap);
  const mediaList =
    product.media.length > 0
      ? product.media
      : [{ id: 'default', media_type: 'image' as const, url: product.thumbnail_url, caption_ar: product.title_ar }];

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.title_ar, url: shareUrl });
        return;
      } catch {
        // Fallback copy below
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('تم نسخ رابط المنتج للمشاركة', 'success');
    } catch {
      showToast('تعذر نسخ الرابط', 'error');
    }
  };

  return (
    <div className="min-h-dvh pb-28">
      {/* 1. Top Details Header with balanced breathing room */}
      <header className="sticky top-0 z-30 bg-[#F4F0FC]/88 backdrop-blur-xl border-b border-[#702BE8]/10 pt-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5">
          <Link
            href="/"
            aria-label="العودة"
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-sm border border-[#702BE8]/12 transition active:scale-95"
          >
            <ArrowRight className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </Link>

          <Link href="/" className="flex min-w-0 flex-1 items-center justify-center px-1">
            <ZarnixLogo size="sm" showTagline hideTaglineOnMobile />
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label="مشاركة"
              onClick={handleShare}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-sm border border-[#702BE8]/12 transition active:scale-95"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="إضافة للمفضلة"
              onClick={() => toggleFavorite(product.id)}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-sm border border-[#702BE8]/12 transition active:scale-95"
            >
              <Heart
                className={`h-4 w-4 ${fav ? 'fill-[#E04868] text-[#E04868]' : ''}`}
              />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-3.5 px-3 sm:px-4 pt-2.5">
        {/* 2. Luminous Full-Bleed Split Hero matching original Product Details reference */}
        <section className="relative overflow-hidden rounded-[26px] border border-white/90 shadow-[0_20px_44px_-18px_rgba(79,32,199,0.28)] min-h-[268px] sm:min-h-[310px] bg-gradient-to-br from-[#EDE8FD] via-[#DFE8FF] to-[#D4E4FF]">
          <img
            src={mediaList[activeMediaIdx]?.url || product.thumbnail_url}
            alt={product.title_ar}
            referrerPolicy="no-referrer"
            onClick={() => setLightboxUrl(mediaList[activeMediaIdx]?.url || product.thumbnail_url)}
            className="absolute inset-0 h-full w-full object-cover object-left cursor-zoom-in"
          />
          {/* Smooth RTL directional scrim keeps right typography crisp while 3D showcase shines on left */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#F7F3FE]/95 via-[#F4F0FC]/76 via-50% to-[#F4F0FC]/10 to-80%" />

          <div className="relative z-10 flex min-h-[268px] sm:min-h-[310px] flex-col justify-center p-4 sm:p-7 max-w-[68%] sm:max-w-[54%]">
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {product.badge_label_ar && (
                <span className="inline-flex items-center rounded-full bg-gradient-to-l from-[#702BE8] to-[#984DFF] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md">
                  {product.badge_label_ar}
                </span>
              )}
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${deliveryMeta.badgeClass}`}>
                {deliveryMeta.short_ar}
              </span>
            </div>

            <h1 className="text-[22px] sm:text-[30px] font-black leading-[1.16] text-[#17183F]">
              {product.title_ar}
            </h1>
            <p className="text-[12.5px] sm:text-sm font-extrabold text-[#4F20C7] mt-0.5">
              {product.subtitle_ar}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs font-semibold leading-relaxed text-[#4E4E70] line-clamp-2 sm:line-clamp-3">
              {product.short_description_ar}
            </p>

            {/* Honest Rating Display */}
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px]">
              <Star className="h-3.5 w-3.5 fill-[#FFBD35] text-[#FFBD35]" />
              {product.reviews_count > 0 ? (
                <span className="font-extrabold text-[#17183F] tabular-nums">
                  {product.rating_avg.toFixed(1)}{' '}
                  <span className="font-medium text-[#656583]">
                    ({product.reviews_count} تقييم موثق)
                  </span>
                </span>
              ) : (
                <span className="font-semibold text-[#5E5E7E]">
                  لا توجد تقييمات موثقة بعد
                </span>
              )}
            </div>

            {/* Bold Price Pill matching Reference Image 1 */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-gradient-to-l from-[#5B24DC] to-[#8F4BFF] px-4 py-1.5 text-[17px] sm:text-xl font-black text-white shadow-lg shadow-[#702BE8]/35 tabular-nums">
                {formatLYD(product.price_lyd)}
              </span>
              {product.original_price_lyd && product.original_price_lyd > product.price_lyd && (
                <span className="text-xs font-bold text-[#6E6E8E] line-through tabular-nums">
                  {formatLYD(product.original_price_lyd)}
                </span>
              )}
              {discount > 0 && (
                <span className="rounded-full bg-[#FFBD35] px-2.5 py-0.5 text-[10px] font-black text-[#17183F] shadow-sm">
                  خصم {discount}%
                </span>
              )}
            </div>
            <div className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-extrabold text-[#4F20C7] border border-[#702BE8]/15 shadow-sm">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#702BE8]" />
              <span>مدة التسليم المتوقعة: {deliveryDuration}</span>
            </div>
          </div>
        </section>

        {/* 3. Preview Media Carousel matching Reference Image 1 */}
        <section>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {mediaList.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setActiveMediaIdx(idx);
                  if (m.media_type === 'image' || m.media_type === 'logo') {
                    setLightboxUrl(m.url);
                  }
                }}
                className={`relative h-[78px] w-[112px] shrink-0 overflow-hidden rounded-2xl border-2 transition ${
                  activeMediaIdx === idx
                    ? 'border-[#702BE8] shadow-md'
                    : 'border-white opacity-85 hover:opacity-100'
                }`}
              >
                <img
                  src={m.url}
                  alt={m.caption_ar || product.title_ar}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                {m.media_type === 'video' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#17183F]/45 text-white">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#17183F] shadow">
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </span>
                    <span className="mt-1 text-[9px] font-bold">مشاهدة معاينة</span>
                  </div>
                )}
              </button>
            ))}
          </div>
          {mediaList.length > 1 && (
            <div className="mt-2 flex items-center justify-center gap-1.5">
              {mediaList.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMediaIdx(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    i === activeMediaIdx ? 'w-5 bg-[#702BE8]' : 'w-1.5 bg-[#CFC8EA]'
                  }`}
                />
              ))}
            </div>
          )}
        </section>

        {/* 4. Five Mini Feature Highlights Row matching Reference Image 1 */}
        {product.highlights.length > 0 && (
          <section className="grid grid-cols-5 gap-2">
            {product.highlights.slice(0, 5).map((h) => (
              <div
                key={h.label_ar}
                className="z-category-tile flex flex-col items-center justify-center rounded-2xl px-1.5 py-2.5 text-center"
              >
                <ClayIconBox name={h.icon_key} size="sm" from="#702BE8" to="#3999F5" />
                <span className="mt-1.5 text-[10px] font-extrabold leading-tight text-[#17183F]">
                  {h.label_ar}
                </span>
              </div>
            ))}
          </section>
        )}

        {/* 5. Delivery-Model Specific Notice Card (varies cleanly by the 3 types!) */}
        <section className="z-glass-card rounded-[24px] p-4 border border-[#702BE8]/15">
          <div className="flex items-start gap-3">
            <ClayIconBox
              name={
                product.delivery_type === 'existing_live_project'
                  ? 'globe'
                  : product.delivery_type === 'installed_hosted'
                  ? 'cloud'
                  : 'code'
              }
              size="md"
              from={product.delivery_type === 'existing_live_project' ? '#10B981' : '#702BE8'}
              to={product.delivery_type === 'existing_live_project' ? '#1DBB87' : '#3999F5'}
            />
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-black text-[#17183F]">{deliveryMeta.label_ar}</h2>
              <p className="mt-0.5 text-xs text-[#656583] leading-relaxed">
                {deliveryMeta.desc_ar}
              </p>

              <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 rounded-xl bg-[#EFEAFE] px-2.5 py-1 text-[#4F20C7] border border-[#702BE8]/15">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>مدة التسليم المتوقعة: {deliveryDuration}</span>
                </span>
                {product.hosting_duration_months && (
                  <span className="rounded-xl bg-[#DCEBFF] px-2.5 py-1 text-[#1D5BB8]">
                    الاستضافة: {product.hosting_duration_months} شهراً
                  </span>
                )}
                {product.domain_included && (
                  <span className="rounded-xl bg-[#EFEAFE] px-2.5 py-1 text-[#4F20C7]">
                    دومين مشمول
                  </span>
                )}
                {product.delivery_type !== 'full_source_package' && (
                  <span className="rounded-xl bg-[#FEF3C7] px-2.5 py-1 text-[#92400E]">
                    التجديد لاحقاً: {product.renewal_included ? 'مشمول' : 'مدفوع'}
                  </span>
                )}
                {product.is_unique_asset && (
                  <span className="rounded-xl bg-[#E5F8F1] px-2.5 py-1 text-[#0E7A58]">
                    بيع حصري لمرة واحدة فقط
                  </span>
                )}
              </div>

              {requiresOnboarding && (
                <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-[#702BE8]/20 bg-[#F7F3FF] px-3 py-2.5 text-[11px] leading-relaxed text-[#4F20C7]">
                  <ClipboardCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#702BE8]" />
                  <p>
                    <strong className="font-extrabold">خطوة بسيطة بعد الدفع:</strong>{' '}
                    ستظهر لك تعليمات التجهيز الخاصة (مثل إنشاء بريد Gmail جديد وتحديد الدومين) لإرسالها للفريق مباشرة من قسم <strong>مشترياتي وطلباتي</strong>.
                  </p>
                </div>
              )}

              {product.live_demo_url && isSafeHttpUrl(product.live_demo_url) && (
                <a
                  href={product.live_demo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white border border-[#702BE8]/25 px-4 py-2 text-xs font-extrabold text-[#4F20C7] shadow-sm"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>معاينة رابط المشروع الحقيقي</span>
                </a>
              )}

              {product.transfer_checklist_ar.length > 0 && (
                <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#17183F]">
                  {product.transfer_checklist_ar.map((item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#1DBB87] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* 6. Product Info Split Card matching Reference Image 1 */}
        <section className="z-glass-card rounded-[26px] p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#EFEAFE] px-3.5 py-1.5 text-xs font-black text-[#17183F]">
                <DynamicIcon name="file-text" className="h-4 w-4 text-[#702BE8]" />
                <span>معلومات المنتج</span>
              </div>
              <p
                className={`text-xs sm:text-sm leading-relaxed text-[#4E4E70] ${
                  expandedInfo ? '' : 'line-clamp-4'
                }`}
              >
                {product.description_ar}
              </p>
              <ul className="space-y-1.5">
                {product.features.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-xs font-bold text-[#17183F]">
                    <CheckCircle2 className="h-4 w-4 text-[#702BE8] shrink-0" />
                    <span>{f.label_ar}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setExpandedInfo((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#17183F] border border-[#702BE8]/15 shadow-sm"
              >
                <span>{expandedInfo ? 'عرض أقل' : 'عرض المزيد'}</span>
                <ChevronDown className={`h-3.5 w-3.5 transition ${expandedInfo ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div className="md:col-span-5 overflow-hidden rounded-[22px] bg-gradient-to-br from-[#EFEAFE] to-[#DCEBFF] p-2">
              <img
                src={product.thumbnail_url}
                alt={`تفاصيل ${product.title_ar}`}
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full rounded-[16px] object-cover"
              />
            </div>
          </div>
        </section>

        {/* 7. Side-by-side Specs & Deliverables matching Reference Image 1 */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Technical Specs */}
          <div className="z-glass-card rounded-[24px] p-4 flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-[#17183F] mb-2.5">
                <Server className="h-4 w-4 text-[#3999F5]" />
                <span>المواصفات التقنية</span>
              </h3>
              <ul className="space-y-1.5 text-xs">
                {product.specs.map((spec) => (
                  <li key={spec.id} className="flex items-center justify-between gap-2 text-[#17183F]">
                    <span className="font-bold text-[#656583]">{spec.spec_label}</span>
                    <span className="font-extrabold text-[#17183F]">{spec.spec_value}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="hidden xs:flex shrink-0">
              <ClayIconBox name="database" size="lg" from="#3999F5" to="#702BE8" />
            </div>
          </div>

          {/* What you'll receive */}
          <div className="z-glass-card rounded-[24px] p-4 flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-[#17183F] mb-2.5">
                <Gift className="h-4 w-4 text-[#702BE8]" />
                <span>ماذا الذي ستحصل عليه؟</span>
              </h3>
              <ul className="space-y-1.5 text-xs">
                {product.deliverables.map((d) => (
                  <li key={d.id} className="flex items-center gap-1.5 font-bold text-[#17183F]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#702BE8] shrink-0" />
                    <span>{d.label_ar}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="hidden xs:flex shrink-0">
              <ClayIconBox name="code" size="lg" from="#702BE8" to="#4F20C7" />
            </div>
          </div>
        </section>

        {/* License Summary */}
        {product.license_summary_ar && (
          <section className="flex items-center gap-2.5 rounded-2xl bg-white/80 px-4 py-3 text-xs text-[#656583] border border-[#702BE8]/10">
            <ShieldCheck className="h-4 w-4 text-[#1DBB87] shrink-0" />
            <span>{product.license_summary_ar}</span>
          </section>
        )}

        {/* 8. Customer Reviews Card matching Reference Image 1 (Strictly real Supabase reviews!) */}
        <section className="z-glass-card rounded-[24px] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-[#17183F]">
              <Star className="h-4 w-4 fill-[#FFBD35] text-[#FFBD35]" />
              <span>آراء العملاء</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    setAuthModalOpen(true);
                    return;
                  }
                  setReviewFormOpen((v) => !v);
                }}
                className="rounded-full bg-[#EFEAFE] px-3 py-1.5 text-[11px] font-extrabold text-[#4F20C7] transition active:scale-95"
              >
                {reviewFormOpen ? 'إلغاء' : 'أضف تقييمك'}
              </button>
              <button
                type="button"
                aria-label="التقييم السابق"
                disabled={reviews.length <= 1}
                onClick={() =>
                  setReviewIdx((i) => (i - 1 + reviews.length) % reviews.length)
                }
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F0FC] text-[#4F20C7] disabled:text-[#C5BCE0] transition active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="التقييم التالي"
                disabled={reviews.length <= 1}
                onClick={() => setReviewIdx((i) => (i + 1) % reviews.length)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F0FC] text-[#4F20C7] disabled:text-[#C5BCE0] transition active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-center pl-4 border-l border-[#702BE8]/12 shrink-0">
              <div className="flex items-center justify-center gap-0.5 text-[#FFBD35]">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-3.5 w-3.5 ${
                      totalReviews > 0 && n <= Math.round(avgRating)
                        ? 'fill-[#FFBD35]'
                        : 'text-[#DDD6F3]'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-1 text-xl font-black text-[#17183F] tabular-nums">
                {totalReviews > 0 ? `${avgRating.toFixed(1)} / 5` : '— / 5'}
              </p>
              <p className="text-[10px] text-[#656583] tabular-nums">
                {totalReviews > 0
                  ? `من ${totalReviews} تقييم موثق`
                  : '0 تقييمات موثقة'}
              </p>
            </div>

            {currentReview ? (
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-[#17183F]">
                    {currentReview.reviewer_name}
                  </span>
                  {currentReview.is_verified_purchase && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F8F1] px-2 py-0.5 text-[10px] font-bold text-[#0E7A58]">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>مشتري موثق</span>
                    </span>
                  )}
                  <span className="text-[10px] text-[#8A8AA6]">
                    {formatArabicDate(currentReview.created_at)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#4E4E70]">
                  &ldquo;{currentReview.comment_ar}&rdquo;
                </p>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-[#656583]">
                لا يتم عرض أي تقييمات وهمية أو غير موثقة في MIZA - ميزا شوب. تظهر المراجعات هنا تلقائياً
                فقط من العملاء الذين أتمّوا شراء المنتج عبر قاعدة البيانات.
              </p>
            )}
          </div>

          {reviewFormOpen && (
            <form
              onSubmit={handleSubmitReview}
              className="rounded-2xl bg-[#F7F3FD] border border-[#702BE8]/15 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#17183F]">تقييمك للمنتج</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReviewRating(n)}
                      aria-label={`${n} نجوم`}
                      className="p-0.5"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          n <= reviewRating ? 'fill-[#FFBD35] text-[#FFBD35]' : 'text-[#CFC8EA]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              {!status.supabaseConfigured && (
                <p className="rounded-xl bg-[#FEF3C7] px-3 py-2 text-[11px] font-bold text-[#92400E]">
                  إرسال التقييمات يتطلب ربط Supabase، وسيُقبل فقط من حساب أتم شراء المنتج.
                </p>
              )}
              {status.supabaseConfigured && !hasPurchased && (
                <p className="rounded-xl bg-[#EFEAFE] px-3 py-2 text-[11px] font-bold text-[#4F20C7]">
                  تقييمات المنتجات مخصصة للعملاء الذين أتمّوا شراء هذا المنتج فقط.
                </p>
              )}
              <textarea
                rows={2}
                required
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="اكتب تجربتك الحقيقية مع المنتج..."
                className="w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 text-xs outline-none"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl z-btn-primary text-xs font-extrabold text-white disabled:opacity-60"
              >
                {submittingReview ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>نشر التقييم الموثق</span>
              </button>
            </form>
          )}
        </section>
      </main>

      {/* 9. Fixed Bottom Action Bar matching Reference Image 1 */}
      <div className="fixed bottom-0 left-0 right-0 z-40 z-bottom-nav w-full overflow-hidden pb-safe">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
          <button
            type="button"
            aria-label="المفضلة"
            onClick={() => toggleFavorite(product.id)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#702BE8]/15 bg-white shadow-sm transition active:scale-95 sm:h-12 sm:w-12"
          >
            <Heart
              className={`h-5 w-5 ${fav ? 'fill-[#E04868] text-[#E04868]' : 'text-[#17183F]'}`}
            />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              disabled={product.is_unique_asset && product.is_sold}
              onClick={() => addToCart(product)}
              className="flex h-11 min-w-0 flex-[1.15] items-center justify-center gap-1.5 rounded-full z-btn-primary px-2.5 text-[12px] font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50 sm:h-12 sm:flex-1 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <ShoppingCart className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">أضف إلى السلة</span>
            </button>

            <span className="hidden h-6 w-px shrink-0 bg-[#702BE8]/15 sm:block" aria-hidden="true" />

            <button
              type="button"
              disabled={product.is_unique_asset && product.is_sold}
              onClick={() => {
                addToCart(product);
                setActiveTab('cart');
                router.push('/');
              }}
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full z-btn-buy px-2.5 text-[12px] font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50 sm:h-12 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Zap className="h-4 w-4 shrink-0 fill-[#FFBD35] text-[#FFBD35]" />
              <span className="whitespace-nowrap">
                {product.is_unique_asset && product.is_sold ? 'تم البيع' : 'اشتري الآن'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#17183F]/90 p-4 backdrop-blur-sm"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt={product.title_ar}
            referrerPolicy="no-referrer"
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
