'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Gift,
  Heart,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Play,
  Send,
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
import { ProductCard } from '@/components/store/product-card';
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

const BADGE_TONES: Record<string, string> = {
  purple: 'bg-gradient-to-l from-[#702BE8] to-[#984DFF] text-white',
  green: 'bg-gradient-to-l from-[#10B981] to-[#1DBB87] text-white',
  gold: 'bg-gradient-to-l from-[#F59E0B] to-[#FFBD35] text-[#17183F]',
  blue: 'bg-gradient-to-l from-[#2563EB] to-[#3999F5] text-white',
  violet: 'bg-gradient-to-l from-[#6D28D9] to-[#8B5CF6] text-white',
};

function parseDescriptionBlocks(
  raw: string
): Array<{ type: 'p' | 'ul'; text?: string; items?: string[] }> {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: Array<{ type: 'p' | 'ul'; text?: string; items?: string[] }> = [];
  let currentList: string[] = [];

  const flushList = () => {
    if (currentList.length > 0) {
      blocks.push({ type: 'ul', items: currentList });
      currentList = [];
    }
  };

  for (const line of lines) {
    const bulletMatch = line.match(/^(?:[-•*✔✓]|\d+[.)-])\s+(.+)$/);
    if (bulletMatch) {
      currentList.push(bulletMatch[1].trim());
    } else {
      flushList();
      blocks.push({ type: 'p', text: line });
    }
  }
  flushList();
  return blocks;
}

function isDirectVideoFile(url: string): boolean {
  return /\.(mp4|webm|ogg)(\?.*)?$/i.test(url);
}

function ResilientImage({
  src,
  alt,
  className,
  onClick,
}: {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setFailed(false), 0);
    return () => window.clearTimeout(t);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#EFEAFE] via-[#E3EAFF] to-[#DCEBFF] text-[#6B5DA3] ${className ?? ''}`}
      >
        <ImageIcon className="h-9 w-9 opacity-60" />
        <span className="mt-2 px-4 text-center text-xs font-bold line-clamp-2 opacity-80">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      onClick={onClick}
      className={className}
    />
  );
}

export function ProductDetailsView({
  product,
  relatedProducts = [],
}: {
  product: Product;
  relatedProducts?: Product[];
}) {
  const router = useRouter();
  const {
    user,
    orders,
    status,
    categories,
    deliveryMeta: deliveryMetaMap,
    addToCart,
    toggleFavorite,
    isFavorite,
    setActiveTab,
    setAuthModalOpen,
    showToast,
  } = useStore();

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [expandedDesc, setExpandedDesc] = useState(false);

  // Real reviews from Supabase (strictly zero fake reviews)
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadReviews = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !status.supabaseConfigured) return;
    const { data } = await supabase
      .from('reviews')
      .select(
        'id, product_id, user_id, rating, comment_ar, is_verified_purchase, created_at, profiles(full_name)'
      )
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
    }
  }, [product.id, status.supabaseConfigured]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadReviews(), 0);
    return () => window.clearTimeout(t);
  }, [loadReviews]);

  const mediaList = useMemo(() => {
    const base =
      product.media.length > 0
        ? product.media
        : [
            {
              id: 'default',
              media_type: 'image' as const,
              url: product.thumbnail_url,
              caption_ar: product.title_ar,
            },
          ];
    return base.filter((m) => Boolean(m.url && m.url.trim()));
  }, [product.media, product.thumbnail_url, product.title_ar]);

  const imageOnlySlides = useMemo(
    () => mediaList.filter((m) => m.media_type !== 'video'),
    [mediaList]
  );

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowLeft' && imageOnlySlides.length > 1) {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % imageOnlySlides.length));
      } else if (e.key === 'ArrowRight' && imageOnlySlides.length > 1) {
        setLightboxIdx((i) =>
          i === null ? null : (i - 1 + imageOnlySlides.length) % imageOnlySlides.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, imageOnlySlides.length]);

  const activeMedia = mediaList[activeMediaIdx] ?? mediaList[0];
  const categoryName = categories.find((c) => c.id === product.category_id)?.name_ar;

  const hasPurchased = orders.some((o) =>
    o.items.some(
      (item) =>
        item.product_id === product.id && o.status !== 'cancelled' && o.status !== 'refunded'
    )
  );

  const totalReviews = reviews.length > 0 ? reviews.length : product.reviews_count;
  const avgRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : product.rating_avg;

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
  const badgeClass = BADGE_TONES[product.badge_tone ?? 'purple'] ?? BADGE_TONES.purple;
  const deliveryMeta = getDeliveryTypeMeta(product.delivery_type);
  const deliveryDuration = resolveEffectiveDeliveryDuration(product, deliveryMetaMap);
  const requiresOnboarding = resolveRequiresBuyerSubmission(product, deliveryMetaMap);
  const isSoldOut = product.is_unique_asset && product.is_sold;

  const descriptionBlocks = useMemo(
    () => parseDescriptionBlocks(product.description_ar || product.short_description_ar || ''),
    [product.description_ar, product.short_description_ar]
  );
  const isLongDescription =
    (product.description_ar || '').length > 420 || descriptionBlocks.length > 5;

  const safeLiveDemo =
    product.live_demo_url && isSafeHttpUrl(product.live_demo_url)
      ? product.live_demo_url
      : null;
  const safeVideoPreview =
    product.video_preview_url && isSafeHttpUrl(product.video_preview_url)
      ? product.video_preview_url
      : null;

  const openLightboxForUrl = (url: string) => {
    const idx = imageOnlySlides.findIndex((s) => s.url === url);
    if (idx >= 0) setLightboxIdx(idx);
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.title_ar, url: shareUrl });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('تم نسخ رابط المنتج للمشاركة', 'success');
    } catch {
      showToast('تعذر نسخ الرابط', 'error');
    }
  };

  const handleBuyNow = () => {
    if (isSoldOut) return;
    addToCart(product);
    setActiveTab('cart');
    router.push('/');
  };

  return (
    <div className="min-h-dvh pb-28">
      {/* Sticky Header matching StoreAppShell style exactly */}
      <header className="sticky top-0 z-30 border-b border-[#702BE8]/8 bg-[#F5F1FD]/88 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          <Link
            href="/"
            aria-label="العودة إلى المتجر"
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95"
          >
            <ArrowRight className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </Link>

          <Link href="/" className="flex min-w-0 flex-1 items-center justify-center px-1">
            <ZarnixLogo size="md" showTagline hideTaglineOnMobile />
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="مشاركة"
              onClick={handleShare}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95"
            >
              <Share2 className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              aria-label={fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
              onClick={() => toggleFavorite(product.id)}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.2)] border border-[#702BE8]/10 transition active:scale-95"
            >
              <Heart
                className={`h-[18px] w-[18px] transition ${
                  fav ? 'fill-[#E04868] text-[#E04868]' : ''
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3 sm:px-4 pt-3 space-y-4">
        {/* 1. Luminous Hero Gallery Card (same rounded-[26px] glass system as home) */}
        <section className="space-y-2.5">
          <div className="z-glass-card relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#EDE8FD] via-[#E3EAFF] to-[#DCEBFF]">
            <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden">
              {activeMedia?.media_type === 'video' ? (
                isDirectVideoFile(activeMedia.url) ? (
                  <video
                    src={activeMedia.url}
                    controls
                    playsInline
                    className="h-full w-full object-cover bg-[#17183F]"
                  />
                ) : (
                  <div className="relative h-full w-full">
                    <ResilientImage
                      src={product.thumbnail_url}
                      alt={activeMedia.caption_ar || product.title_ar}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-[#17183F]/45">
                      {isSafeHttpUrl(activeMedia.url) && (
                        <a
                          href={activeMedia.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-extrabold text-[#17183F] shadow-lg transition active:scale-95"
                        >
                          <Play className="h-4 w-4 fill-current text-[#702BE8]" />
                          <span>تشغيل فيديو المعاينة</span>
                        </a>
                      )}
                    </div>
                  </div>
                )
              ) : (
                <ResilientImage
                  src={activeMedia?.url || product.thumbnail_url}
                  alt={activeMedia?.caption_ar || product.title_ar}
                  onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                  className="h-full w-full object-cover cursor-zoom-in"
                />
              )}

              {/* Subtle bottom scrim so controls stay clear without obscuring artwork */}
              {activeMedia?.media_type !== 'video' && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#17183F]/28 to-transparent" />
              )}

              {/* Top-right status badge matching ProductCard */}
              <div className="absolute top-3 right-3 flex flex-wrap items-center gap-1.5">
                {isSoldOut ? (
                  <span className="rounded-full bg-[#17183F]/90 px-3 py-1 text-[10.5px] font-bold text-white shadow-md">
                    تم البيع
                  </span>
                ) : product.badge_label_ar ? (
                  <span
                    className={`rounded-full px-3 py-1 text-[10.5px] font-bold shadow-md ${badgeClass}`}
                  >
                    {product.badge_label_ar}
                  </span>
                ) : discount > 0 ? (
                  <span className="rounded-full bg-[#FFBD35] px-3 py-1 text-[10.5px] font-bold text-[#17183F] shadow-md tabular-nums">
                    خصم {discount}%
                  </span>
                ) : null}
              </div>

              {/* Bottom counter & zoom controls */}
              {activeMedia?.media_type !== 'video' && (
                <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#17183F]/60 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm tabular-nums">
                    {activeMediaIdx + 1} / {mediaList.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                    aria-label="تكبير الصورة"
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-white/90 px-3 text-[11px] font-extrabold text-[#17183F] shadow-sm transition active:scale-95"
                  >
                    <Maximize2 className="h-3.5 w-3.5 text-[#702BE8]" />
                    <span>تكبير</span>
                  </button>
                </div>
              )}

              {/* Prev / Next arrows */}
              {mediaList.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="الصورة السابقة"
                    onClick={() =>
                      setActiveMediaIdx((i) => (i - 1 + mediaList.length) % mediaList.length)
                    }
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/88 text-[#17183F] shadow-md backdrop-blur-sm transition active:scale-95"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="الصورة التالية"
                    onClick={() => setActiveMediaIdx((i) => (i + 1) % mediaList.length)}
                    className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/88 text-[#17183F] shadow-md backdrop-blur-sm transition active:scale-95"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Thumbnails */}
          {mediaList.length > 1 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {mediaList.map((m, idx) => {
                const active = activeMediaIdx === idx;
                return (
                  <button
                    key={m.id || idx}
                    type="button"
                    onClick={() => setActiveMediaIdx(idx)}
                    className={`relative h-[60px] w-[92px] sm:h-[68px] sm:w-[106px] shrink-0 overflow-hidden rounded-2xl border-2 transition ${
                      active
                        ? 'border-[#702BE8] shadow-md opacity-100'
                        : 'border-white/80 opacity-70 hover:opacity-100'
                    }`}
                  >
                    {m.media_type === 'video' ? (
                      <div className="relative h-full w-full bg-[#17183F]">
                        <ResilientImage
                          src={product.thumbnail_url}
                          alt={m.caption_ar || 'فيديو'}
                          className="h-full w-full object-cover opacity-70"
                        />
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#702BE8] shadow">
                            <Play className="h-3 w-3 fill-current" />
                          </span>
                        </span>
                      </div>
                    ) : (
                      <ResilientImage
                        src={m.url}
                        alt={m.caption_ar || product.title_ar}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Main Info, Price & Actions Card */}
        <section className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-4">
          {/* Category, Delivery Badge & Rating */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {categoryName && (
                <span className="rounded-full bg-[#EFEAFE] px-3 py-1 text-[11px] font-extrabold text-[#4F20C7]">
                  {categoryName}
                </span>
              )}
              <span className="rounded-full bg-white/90 border border-[#702BE8]/15 px-3 py-1 text-[11px] font-bold text-[#17183F]">
                {deliveryMeta.short_ar}
              </span>
            </div>

            {totalReviews > 0 ? (
              <div className="inline-flex items-center gap-1 rounded-full bg-[#FFF8E6] px-2.5 py-1 text-[11px] font-extrabold text-[#17183F] tabular-nums">
                <Star className="h-3.5 w-3.5 fill-[#FFBD35] text-[#FFBD35]" />
                <span>{avgRating.toFixed(1)}</span>
                <span className="font-semibold text-[#656583]">({totalReviews})</span>
              </div>
            ) : (
              <span className="text-[11px] font-semibold text-[#8A8AA6]">بدون تقييمات بعد</span>
            )}
          </div>

          {/* Harmonious Title & Summary */}
          <div className="space-y-1.5">
            <h1 className="text-[22px] sm:text-[28px] font-black leading-[1.3] text-[#17183F] [text-wrap:balance]">
              {product.title_ar}
            </h1>
            {product.subtitle_ar && (
              <p className="text-[13.5px] sm:text-[15px] font-bold leading-relaxed text-[#5B24DC]">
                {product.subtitle_ar}
              </p>
            )}
            {product.short_description_ar && (
              <p className="text-[13px] sm:text-[14px] leading-[1.8] text-[#555574]">
                {product.short_description_ar}
              </p>
            )}
          </div>

          {/* Price Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-gradient-to-l from-[#F6F2FE] via-white to-[#EEF4FF] border border-[#702BE8]/12 px-4 py-3.5">
            <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
              <span className="text-[26px] sm:text-[32px] font-black leading-none text-[#5B24DC]">
                {formatLYD(product.price_lyd)}
              </span>
              {product.original_price_lyd && product.original_price_lyd > product.price_lyd && (
                <span className="text-sm font-semibold text-[#8A8AA6] line-through">
                  {formatLYD(product.original_price_lyd)}
                </span>
              )}
              {discount > 0 && (
                <span className="rounded-full bg-[#FFBD35] px-2.5 py-0.5 text-[11px] font-black text-[#17183F]">
                  وفّر {discount}%
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11.5px] font-extrabold text-[#4F20C7] shadow-sm border border-[#702BE8]/12">
              <Clock className="h-3.5 w-3.5 text-[#702BE8] shrink-0" />
              <span>{deliveryDuration}</span>
            </div>
          </div>

          {/* Compact Delivery & Terms Details */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
              <p className="text-[10.5px] font-semibold text-[#7A7A99]">نوع التسليم</p>
              <p className="mt-0.5 font-extrabold text-[#17183F] leading-snug">
                {deliveryMeta.short_ar}
              </p>
            </div>
            <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
              <p className="text-[10.5px] font-semibold text-[#7A7A99]">مدة التسليم</p>
              <p className="mt-0.5 font-extrabold text-[#17183F] leading-snug">
                {deliveryDuration}
              </p>
            </div>
            {product.hosting_duration_months ? (
              <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
                <p className="text-[10.5px] font-semibold text-[#7A7A99]">الاستضافة المشمولة</p>
                <p className="mt-0.5 font-extrabold text-[#17183F] tabular-nums">
                  {product.hosting_duration_months} شهراً
                </p>
              </div>
            ) : null}
            {product.domain_included ? (
              <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
                <p className="text-[10.5px] font-semibold text-[#7A7A99]">اسم النطاق</p>
                <p className="mt-0.5 font-extrabold text-[#0E7A58]">مشمول ضمن السعر</p>
              </div>
            ) : null}
            {product.delivery_type !== 'full_source_package' ? (
              <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
                <p className="text-[10.5px] font-semibold text-[#7A7A99]">التجديد السنوي</p>
                <p className="mt-0.5 font-extrabold text-[#17183F]">
                  {product.renewal_included ? 'مشمول' : 'مدفوع لاحقاً'}
                </p>
              </div>
            ) : null}
            {product.is_unique_asset ? (
              <div className="rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3 py-2.5">
                <p className="text-[10.5px] font-semibold text-[#7A7A99]">التوفر</p>
                <p
                  className={`mt-0.5 font-extrabold ${
                    isSoldOut ? 'text-[#E04868]' : 'text-[#0E7A58]'
                  }`}
                >
                  {isSoldOut ? 'تم البيع' : 'نسخة حصرية واحدة'}
                </p>
              </div>
            ) : null}
          </div>

          {/* Post-Purchase Setup Notice */}
          {requiresOnboarding && (
            <div className="flex items-start gap-2.5 rounded-[18px] bg-[#EFEAFE]/80 border border-[#702BE8]/15 px-3.5 py-3 text-xs leading-relaxed text-[#4F20C7]">
              <ClipboardCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#702BE8]" />
              <p>
                <strong className="font-extrabold">بعد إتمام الدفع:</strong> ستظهر لك تعليمات
                التجهيز (مثل إنشاء بريد Gmail والدومين) لإرسالها إلينا مباشرة عبر قسم{' '}
                <strong>طلباتي</strong>.
              </p>
            </div>
          )}

          {/* Action Buttons matching Store Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={isSoldOut}
              onClick={handleBuyNow}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full z-btn-buy px-5 text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50"
            >
              <Zap className="h-4 w-4 fill-[#FFBD35] text-[#FFBD35]" />
              <span>{isSoldOut ? 'تم بيع هذا المشروع' : 'اشتري الآن'}</span>
            </button>
            <button
              type="button"
              disabled={isSoldOut}
              onClick={() => addToCart(product)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full z-btn-soft px-5 text-sm font-extrabold text-[#17183F] transition active:scale-[0.98] hover:text-[#4F20C7] disabled:opacity-50"
            >
              <ShoppingCart className="h-4 w-4 text-[#5B24DC]" />
              <span>أضف إلى السلة</span>
            </button>
          </div>

          {/* Optional Safe Preview Links */}
          {(safeLiveDemo || safeVideoPreview) && (
            <div className="flex flex-wrap gap-2">
              {safeLiveDemo && (
                <a
                  href={safeLiveDemo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-[#17183F] border border-[#702BE8]/15 shadow-sm transition hover:text-[#5B24DC] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[#702BE8]" />
                  <span>معاينة حية</span>
                </a>
              )}
              {safeVideoPreview && (
                <a
                  href={safeVideoPreview}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-[#17183F] border border-[#702BE8]/15 shadow-sm transition hover:text-[#5B24DC] whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 text-[#702BE8]" />
                  <span>فيديو توضيحي</span>
                </a>
              )}
            </div>
          )}
        </section>

        {/* 3. Highlights Tiles matching HomeTab style */}
        {product.highlights.length > 0 && (
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {product.highlights.map((h) => (
              <div
                key={h.label_ar}
                className="z-category-tile flex flex-col items-center rounded-[20px] px-3 py-3 text-center"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#702BE8] to-[#3999F5] text-white z-clay-icon">
                  <DynamicIcon name={h.icon_key} className="h-4 w-4" />
                </span>
                <span className="mt-2 text-[11.5px] font-extrabold leading-snug text-[#17183F]">
                  {h.label_ar}
                </span>
              </div>
            ))}
          </section>
        )}

        {/* 4. Organized Description Card */}
        {(descriptionBlocks.length > 0 || product.description_ar) && (
          <section className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <ClayIconBox name="file-text" from="#702BE8" to="#9B5CFF" size="sm" />
              <div>
                <h2 className="text-[16px] sm:text-[18px] font-black text-[#17183F] leading-tight">
                  وصف المنتج والتفاصيل
                </h2>
                <p className="text-[11px] font-semibold text-[#656583]">
                  ملخص واضح ومنظم لما يقدمه المشروع
                </p>
              </div>
            </div>

            <div
              className={`space-y-3 text-[13.5px] sm:text-[14.5px] leading-[1.9] text-[#3F3F5E] ${
                isLongDescription && !expandedDesc
                  ? 'max-h-[250px] overflow-hidden relative'
                  : ''
              }`}
            >
              {descriptionBlocks.map((block, idx) =>
                block.type === 'ul' ? (
                  <ul key={idx} className="space-y-2 pr-1">
                    {(block.items ?? []).map((item, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <Check className="mt-1.5 h-4 w-4 shrink-0 text-[#702BE8]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p key={idx}>{block.text}</p>
                )
              )}

              {isLongDescription && !expandedDesc && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#F7F3FE] to-transparent" />
              )}
            </div>

            {isLongDescription && (
              <button
                type="button"
                onClick={() => setExpandedDesc((v) => !v)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-full z-btn-soft px-4 text-xs font-extrabold text-[#4F20C7] transition active:scale-95"
              >
                {expandedDesc ? 'عرض أقل' : 'قراءة الوصف كاملاً'}
              </button>
            )}
          </section>
        )}

        {/* 5. Features & Deliverables Side by Side (Clean Aligned Glass Cards) */}
        {(product.features.length > 0 || product.deliverables.length > 0) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {product.features.length > 0 && (
              <div className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-3.5">
                <div className="flex items-center gap-3">
                  <ClayIconBox name="zap" from="#10B981" to="#1DBB87" size="sm" />
                  <h2 className="text-[16px] font-black text-[#17183F]">أبرز المميزات</h2>
                </div>
                <ul className="divide-y divide-[#702BE8]/8">
                  {product.features.map((f) => (
                    <li
                      key={f.id}
                      className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0 text-[13px] font-semibold leading-relaxed text-[#17183F]"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      <span>{f.label_ar}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {product.deliverables.length > 0 && (
              <div className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-3.5">
                <div className="flex items-center gap-3">
                  <ClayIconBox name="gift" from="#702BE8" to="#3999F5" size="sm" />
                  <h2 className="text-[16px] font-black text-[#17183F]">ماذا ستحصل عليه؟</h2>
                </div>
                <ul className="divide-y divide-[#702BE8]/8">
                  {product.deliverables.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0 text-[13px] font-semibold leading-relaxed text-[#17183F]"
                    >
                      <Gift className="mt-0.5 h-4 w-4 shrink-0 text-[#702BE8]" />
                      <span>{d.label_ar}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* 6. Technical Specs Card (clean aligned alternating rows) */}
        {product.specs.length > 0 && (
          <section className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-3.5">
            <div className="flex items-center gap-3">
              <ClayIconBox name="server" from="#2563EB" to="#3999F5" size="sm" />
              <h2 className="text-[16px] font-black text-[#17183F]">المواصفات التقنية</h2>
            </div>
            <div className="overflow-hidden rounded-[18px] border border-[#702BE8]/10 bg-white/80">
              <dl className="divide-y divide-[#702BE8]/8 text-[13px]">
                {product.specs.map((spec, idx) => (
                  <div
                    key={spec.id}
                    className={`grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 px-4 py-3 ${
                      idx % 2 === 0 ? 'bg-white/90' : 'bg-[#F8F5FE]'
                    }`}
                  >
                    <dt className="font-bold text-[#656583]">{spec.spec_label}</dt>
                    <dd className="sm:col-span-2 font-extrabold text-[#17183F] leading-relaxed">
                      {spec.spec_value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        )}

        {/* 7. Transfer Steps & License Summary */}
        {(product.transfer_checklist_ar.length > 0 || product.license_summary_ar) && (
          <section className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <ClayIconBox name="shield" from="#10B981" to="#1DBB87" size="sm" />
              <div>
                <h2 className="text-[16px] font-black text-[#17183F]">آلية التسليم والترخيص</h2>
                <p className="text-[11px] font-semibold text-[#656583]">
                  {deliveryMeta.label_ar} · {deliveryDuration}
                </p>
              </div>
            </div>

            <p className="text-[13px] leading-[1.8] text-[#555574]">{deliveryMeta.desc_ar}</p>

            {product.transfer_checklist_ar.length > 0 && (
              <ol className="space-y-2">
                {product.transfer_checklist_ar.map((item, idx) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 rounded-[16px] bg-white/85 border border-[#702BE8]/10 px-3.5 py-2.5 text-[13px] font-semibold leading-relaxed text-[#17183F]"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFEAFE] text-[10.5px] font-black text-[#5B24DC] tabular-nums">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            )}

            {product.license_summary_ar && (
              <div className="flex items-start gap-2.5 rounded-[16px] bg-[#E8F9F2] border border-[#10B981]/20 px-3.5 py-3 text-xs leading-relaxed text-[#0E6A4C]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <p>
                  <strong className="font-extrabold">ملخص الترخيص:</strong>{' '}
                  {product.license_summary_ar}
                </p>
              </div>
            )}
          </section>
        )}

        {/* 8. Verified Customer Reviews Card */}
        <section className="z-glass-card rounded-[26px] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <ClayIconBox name="bar-chart" from="#F59E0B" to="#FFBD35" size="sm" />
              <div>
                <h2 className="text-[16px] font-black text-[#17183F]">تقييمات العملاء</h2>
                <p className="text-[11px] font-semibold text-[#656583] tabular-nums">
                  {totalReviews > 0
                    ? `${avgRating.toFixed(1)} من 5 · ${totalReviews} تقييم موثق`
                    : 'تقييمات حقيقية من عملاء أتمّوا الشراء'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthModalOpen(true);
                  return;
                }
                setReviewFormOpen((v) => !v);
              }}
              className="inline-flex min-h-[38px] items-center justify-center rounded-full z-btn-soft px-4 text-xs font-extrabold text-[#4F20C7] transition active:scale-95 whitespace-nowrap"
            >
              {reviewFormOpen ? 'إلغاء' : 'أضف تقييمك'}
            </button>
          </div>

          {reviewFormOpen && (
            <form
              onSubmit={handleSubmitReview}
              className="rounded-[20px] bg-white/90 border border-[#702BE8]/15 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#17183F]">اختر التقييم</span>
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
                        className={`h-5 w-5 transition ${
                          n <= reviewRating ? 'fill-[#FFBD35] text-[#FFBD35]' : 'text-[#D6CEE8]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {!status.supabaseConfigured && (
                <p className="rounded-xl bg-[#FEF3C7] px-3 py-2 text-[11px] font-bold text-[#92400E]">
                  إرسال التقييمات يتطلب ربط قاعدة البيانات وسيُقبل فقط من حساب أتم شراء المنتج.
                </p>
              )}
              {status.supabaseConfigured && !hasPurchased && (
                <p className="rounded-xl bg-[#EFEAFE] px-3 py-2 text-[11px] font-bold text-[#4F20C7]">
                  تقييمات المنتجات مخصصة للعملاء الذين أتمّوا شراء هذا المنتج فقط.
                </p>
              )}

              <textarea
                rows={3}
                required
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="شاركنا تجربتك الحقيقية مع المنتج..."
                className="w-full rounded-2xl border border-[#702BE8]/15 bg-[#FBF9FF] px-3.5 py-2.5 text-xs leading-relaxed outline-none focus:border-[#702BE8]"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-full z-btn-primary px-5 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {submittingReview ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>نشر التقييم الموثق</span>
              </button>
            </form>
          )}

          {reviews.length > 0 ? (
            <div className="space-y-2.5">
              {reviews.slice(0, 8).map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-[18px] bg-white/88 border border-[#702BE8]/10 p-3.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-black text-[#17183F]">{rev.reviewer_name}</span>
                      {rev.is_verified_purchase && (
                        <span className="rounded-full bg-[#E8F9F2] px-2 py-0.5 text-[10px] font-bold text-[#0E6A4C]">
                          مشتري موثق
                        </span>
                      )}
                      <span className="text-[11px] text-[#7A7A99]">
                        {formatArabicDate(rev.created_at)}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= rev.rating ? 'fill-[#FFBD35] text-[#FFBD35]' : 'text-[#DDD6F3]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[13px] leading-[1.8] text-[#4A4A6A]">{rev.comment_ar}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-[18px] bg-white/75 border border-dashed border-[#702BE8]/18 px-4 py-6 text-center space-y-1">
              <p className="text-xs font-black text-[#17183F]">لا توجد تقييمات موثقة بعد</p>
              <p className="text-[11.5px] leading-relaxed text-[#656583]">
                لا نعرض أي تقييمات وهمية في MIZA - ميزا شوب؛ تظهر آراء العملاء هنا بعد إتمام أول
                عملية شراء موثقة.
              </p>
            </div>
          )}
        </section>

        {/* 9. Related Products using Store's EXACT Native ProductCard Grid */}
        {relatedProducts.length > 0 && (
          <section className="pt-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] sm:text-[20px] font-black text-[#17183F] flex items-center gap-2">
                <span className="inline-block h-5 w-1 rounded-full bg-[#702BE8]" />
                <span>منتجات أخرى قد تهمك</span>
              </h2>
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-extrabold text-[#17183F] shadow-sm border border-[#702BE8]/15 transition hover:text-[#702BE8]"
              >
                <span>عرض الكل</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 sm:grid-cols-3">
              {relatedProducts.slice(0, 3).map((rel) => (
                <ProductCard key={rel.id} product={rel} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Fixed Bottom Purchase Bar matching BottomNav style */}
      <div className="fixed bottom-0 left-0 right-0 z-40 z-bottom-nav pb-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="shrink-0">
            <p className="text-[10px] font-semibold text-[#656583] leading-none">السعر</p>
            <p className="mt-1 text-[16px] sm:text-[18px] font-black text-[#5B24DC] tabular-nums leading-none whitespace-nowrap">
              {formatLYD(product.price_lyd)}
            </p>
          </div>
          <div className="flex flex-1 max-w-xs items-center gap-2">
            <button
              type="button"
              disabled={isSoldOut}
              onClick={() => addToCart(product)}
              aria-label="أضف إلى السلة"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full z-btn-soft text-[#5B24DC] transition active:scale-95 disabled:opacity-50"
            >
              <ShoppingCart className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              disabled={isSoldOut}
              onClick={handleBuyNow}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full z-btn-buy px-4 text-xs sm:text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
            >
              <Zap className="h-4 w-4 shrink-0 fill-[#FFBD35] text-[#FFBD35]" />
              <span>{isSoldOut ? 'تم البيع' : 'اشتري الآن'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxIdx !== null && imageOnlySlides[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F1028]/92 p-4 backdrop-blur-sm"
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            aria-label="إغلاق المعاينة"
            onClick={() => setLightboxIdx(null)}
            className="absolute top-5 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>

          {imageOnlySlides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="السابقة"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx(
                    (i) => ((i ?? 0) - 1 + imageOnlySlides.length) % imageOnlySlides.length
                  );
                }}
                className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="التالية"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((i) => ((i ?? 0) + 1) % imageOnlySlides.length);
                }}
                className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            </>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center gap-3 max-w-5xl"
          >
            <img
              src={imageOnlySlides[lightboxIdx].url}
              alt={imageOnlySlides[lightboxIdx].caption_ar || product.title_ar}
              referrerPolicy="no-referrer"
              className="max-h-[82dvh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
            <p className="text-xs font-semibold text-white/80 tabular-nums">
              {lightboxIdx + 1} / {imageOnlySlides.length}
              {imageOnlySlides[lightboxIdx].caption_ar
                ? ` · ${imageOnlySlides[lightboxIdx].caption_ar}`
                : ''}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
