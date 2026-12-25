'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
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
  UserCheck,
  X,
  Download,
  Wrench,
  Zap,
} from 'lucide-react';
import type { FulfillmentChoice, Product, Review } from '@/types/zarnix';
import { useStore } from '@/context/store-context';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';
import { ClayIconBox, DynamicIcon } from '@/components/ui/clay-icon';
import { ProductCard } from '@/components/store/product-card';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  resolveEffectiveDeliveryDuration,
  resolveProductSetupChoiceMeta,
  resolveRequiresBuyerSubmission,
} from '@/lib/delivery-onboarding';
import {
  calcDiscountPercent,
  formatArabicDate,
  formatLYD,
  getDeliveryTypeMeta,
  isSafeHttpUrl,
} from '@/lib/format';

const HIGHLIGHT_COLORS: Array<{ from: string; to: string; iconColor: string }> = [
  { from: '#702BE8', to: '#9B5CFF', iconColor: 'text-[#702BE8]' },
  { from: '#2563EB', to: '#3999F5', iconColor: 'text-[#2563EB]' },
  { from: '#10B981', to: '#1DBB87', iconColor: 'text-[#10B981]' },
  { from: '#7C3AED', to: '#A78BFA', iconColor: 'text-[#7C3AED]' },
  { from: '#F59E0B', to: '#FFBD35', iconColor: 'text-[#F59E0B]' },
];

function isDirectVideoFile(url: string): boolean {
  return /\.(mp4|webm|ogg)(\?.*)?$/i.test(url);
}

function getSpecIconKey(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('front') || lower.includes('واجهة') || lower.includes('تصميم')) return 'code';
  if (lower.includes('ذكاء') || lower.includes('ai') || lower.includes('gemini')) return 'cpu';
  if (lower.includes('data') || lower.includes('قاعدة') || lower.includes('بيانات') || lower.includes('sql')) return 'database';
  if (lower.includes('back') || lower.includes('خادم') || lower.includes('خلفية') || lower.includes('api')) return 'cpu';
  if (lower.includes('host') || lower.includes('استضافة') || lower.includes('سحاب')) return 'cloud';
  if (lower.includes('دفع') || lower.includes('رسائل') || lower.includes('محفظة') || lower.includes('عملة') || lower.includes('ربح') || lower.includes('pay')) return 'credit-card';
  if (lower.includes('لغ') || lower.includes('لغة') || lower.includes('lang')) return 'globe';
  if (lower.includes('أجهز') || lower.includes('جهاز') || lower.includes('طباع') || lower.includes('باركود')) return 'server';
  if (lower.includes('اختبار') || lower.includes('نشر') || lower.includes('deploy')) return 'rocket';
  if (lower.includes('حماي') || lower.includes('أمان') || lower.includes('secur')) return 'shield';
  if (lower.includes('موبايل') || lower.includes('تطبيق') || lower.includes('توافق') || lower.includes('pwa') || lower.includes('mobile')) return 'smartphone';
  if (lower.includes('لوحة') || lower.includes('تحكم') || lower.includes('إدارة')) return 'layout';
  if (lower.includes('فيديو') || lower.includes('مشغل') || lower.includes('بث')) return 'zap';
  if (lower.includes('مشروع') || lower.includes('نوع')) return 'briefcase';
  return 'layers';
}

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
        <ImageIcon className="h-8 w-8 opacity-60" />
        <span className="mt-1.5 px-3 text-center text-[11px] font-bold line-clamp-2 opacity-80">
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
    storeSettings,
    addToCart,
    toggleFavorite,
    isFavorite,
    setActiveTab,
    setAuthModalOpen,
    showToast,
  } = useStore();
  const reviewsEnabled = storeSettings.features.reviews_enabled;

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [expandedInfo, setExpandedInfo] = useState(false);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<FulfillmentChoice>('download_only');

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
    if (!reviewsEnabled) return;
    const t = window.setTimeout(() => void loadReviews(), 0);
    return () => window.clearTimeout(t);
  }, [loadReviews, reviewsEnabled]);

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
  const activeReview =
    reviews.length > 0 ? reviews[reviewIdx % reviews.length] : null;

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
      setReviewIdx(0);
      showToast('تم نشر تقييمك الموثق بنجاح', 'success');
      await loadReviews();
    } finally {
      setSubmittingReview(false);
    }
  };

  const fav = isFavorite(product.id);
  const deliveryMeta = getDeliveryTypeMeta(product.delivery_type);
  const choiceMeta = resolveProductSetupChoiceMeta(product, deliveryMetaMap);
  const effectiveChoice: FulfillmentChoice | undefined = choiceMeta.allowSetupChoice
    ? selectedChoice
    : undefined;
  const effectiveSetupFee =
    choiceMeta.allowSetupChoice && selectedChoice === 'full_setup'
      ? choiceMeta.setupPriceLyd
      : 0;
  const displayPriceLyd = product.price_lyd + effectiveSetupFee;
  const discount = calcDiscountPercent(product.price_lyd, product.original_price_lyd);
  const deliveryDuration = choiceMeta.allowSetupChoice
    ? selectedChoice === 'full_setup'
      ? choiceMeta.setupDurationAr
      : choiceMeta.downloadDurationAr
    : resolveEffectiveDeliveryDuration(product, deliveryMetaMap);
  const requiresOnboarding = choiceMeta.allowSetupChoice
    ? selectedChoice === 'full_setup'
    : resolveRequiresBuyerSubmission(product, deliveryMetaMap);
  const isSoldOut = product.is_unique_asset && product.is_sold;

  const descriptionBlocks = useMemo(
    () => parseDescriptionBlocks(product.description_ar || product.short_description_ar || ''),
    [product.description_ar, product.short_description_ar]
  );

  const visibleFeatures = expandedInfo ? product.features : product.features.slice(0, 4);
  const hasMoreInfo =
    product.features.length > 4 ||
    (product.description_ar || '').length > 260 ||
    descriptionBlocks.length > 2;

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
    addToCart(product, effectiveChoice, effectiveSetupFee);
    setActiveTab('cart');
    router.push('/');
  };

  const titleWords = product.title_ar.trim().split(/\s+/);
  const showSplitTitle = titleWords.length >= 2;

  return (
    <div className="min-h-dvh pb-28">
      {/* 1. Original Floating Glass Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#702BE8]/8 bg-[#F5F1FD]/82 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2.5 px-3.5 sm:px-4 py-2">
          <Link
            href="/"
            aria-label="العودة إلى المتجر"
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white/92 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.22)] border border-[#702BE8]/12 transition active:scale-95"
          >
            <ArrowRight className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </Link>

          <Link href="/" className="flex min-w-0 flex-1 items-center justify-center">
            <ZarnixLogo size="md" showTagline hideTaglineOnMobile />
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="مشاركة"
              onClick={handleShare}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white/92 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.22)] border border-[#702BE8]/12 transition active:scale-95"
            >
              <Share2 className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              aria-label={fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
              onClick={() => toggleFavorite(product.id)}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white/92 text-[#17183F] shadow-[0_6px_16px_-6px_rgba(79,32,199,0.22)] border border-[#702BE8]/12 transition active:scale-95"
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

      <main className="mx-auto max-w-4xl space-y-3.5 pb-6">
        {/* 2. Exact Original Luminous Hero Banner (Full-bleed on mobile, rounded on desktop) */}
        <section className="px-0 sm:px-4 sm:pt-3">
          <div className="relative overflow-hidden rounded-b-[28px] sm:rounded-[28px] border-b sm:border border-white/85 shadow-[0_18px_40px_-18px_rgba(79,32,199,0.34)] min-h-[268px] sm:min-h-[310px] bg-gradient-to-br from-[#EDE8FD] via-[#DFE8FF] to-[#D4E4FF]">
            {/* Hero Visual Backdrop */}
            {activeMedia?.media_type === 'video' ? (
              isDirectVideoFile(activeMedia.url) ? (
                <video
                  src={activeMedia.url}
                  controls
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover bg-[#17183F]"
                />
              ) : (
                <ResilientImage
                  src={product.thumbnail_url}
                  alt={activeMedia.caption_ar || product.title_ar}
                  className="absolute inset-0 h-full w-full object-cover object-left"
                />
              )
            ) : (
              <ResilientImage
                src={activeMedia?.url || product.thumbnail_url}
                alt={activeMedia?.caption_ar || product.title_ar}
                onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                className="absolute inset-0 h-full w-full object-cover object-left cursor-zoom-in"
              />
            )}

            {/* Balanced right-side frosted scrim keeping Arabic copy crisp & left artwork vivid */}
            {!(activeMedia?.media_type === 'video' && isDirectVideoFile(activeMedia.url)) && (
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#F8F5FE]/95 via-[#F3EEFD]/80 via-44% to-transparent to-76%" />
            )}

            {/* Subtle bottom-left zoom button (or play link for external video) */}
            {activeMedia?.media_type === 'video' && !isDirectVideoFile(activeMedia.url) ? (
              safeVideoPreview || isSafeHttpUrl(activeMedia.url) ? (
                <a
                  href={isSafeHttpUrl(activeMedia.url) ? activeMedia.url : safeVideoPreview!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#17183F]/78 px-3.5 py-2 text-[11px] font-extrabold text-white backdrop-blur-md shadow-md transition active:scale-95"
                >
                  <Play className="h-3.5 w-3.5 fill-current text-[#FFBD35]" />
                  <span>مشاهدة المعاينة</span>
                </a>
              ) : null
            ) : activeMedia?.media_type !== 'video' ? (
              <button
                type="button"
                aria-label="تكبير الصورة"
                onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                className="absolute bottom-3 left-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-[#17183F]/45 text-white backdrop-blur-sm transition hover:bg-[#17183F]/70 active:scale-95"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            ) : null}

            {/* Right-aligned Product Identity, Rating & Price Pill (exact screenshot placement!) */}
            {!(activeMedia?.media_type === 'video' && isDirectVideoFile(activeMedia.url)) && (
              <div className="relative z-10 flex min-h-[268px] sm:min-h-[310px] flex-col justify-between px-4 py-4 sm:p-7 max-w-[66%] sm:max-w-[54%] mr-0">
                <div className="space-y-2">
                  {/* Top Badge Pill */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isSoldOut ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#17183F]/90 px-3 py-1 text-[10.5px] font-extrabold text-white shadow-md">
                        تم البيع
                      </span>
                    ) : product.badge_label_ar ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-l from-[#6F2BE8] to-[#984DFF] px-3 py-1 text-[10.5px] font-extrabold text-white shadow-md shadow-[#702BE8]/35">
                        <Zap className="h-3 w-3 fill-[#FFBD35] text-[#FFBD35]" />
                        <span>{product.badge_label_ar}</span>
                      </span>
                    ) : categoryName ? (
                      <span className="inline-flex items-center rounded-full bg-gradient-to-l from-[#6F2BE8] to-[#984DFF] px-3 py-1 text-[10.5px] font-extrabold text-white shadow-md shadow-[#702BE8]/30">
                        {categoryName}
                      </span>
                    ) : null}
                  </div>

                  {/* Balanced Title */}
                  <h1 className="text-[22px] sm:text-[31px] font-black leading-[1.18] tracking-tight text-[#17183F] drop-shadow-[0_1px_0_rgba(255,255,255,0.75)]">
                    {showSplitTitle ? (
                      <>
                        <span>{titleWords[0]} </span>
                        <span className="text-[#6F2BE8]">{titleWords.slice(1).join(' ')}</span>
                      </>
                    ) : (
                      product.title_ar
                    )}
                  </h1>

                  {/* Subtitle */}
                  {product.subtitle_ar && (
                    <p className="text-[13px] sm:text-[16px] font-extrabold leading-snug text-[#17183F]">
                      {product.subtitle_ar}
                    </p>
                  )}

                  {/* Short Description */}
                  {product.short_description_ar && (
                    <p className="text-[11px] sm:text-[12.5px] font-semibold leading-[1.6] text-[#4B4B6F] line-clamp-2">
                      {product.short_description_ar}
                    </p>
                  )}
                </div>

                {/* Bottom Rating + Price Pill Row */}
                <div className="mt-3 space-y-2">
                  {/* Rating Row (Strictly Real Data) */}
                  {reviewsEnabled && totalReviews > 0 ? (
                    <div className="inline-flex items-center gap-1.5 text-[11.5px] sm:text-xs font-extrabold text-[#17183F] tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#FFBD35] text-[#FFBD35]" />
                      <span>{avgRating.toFixed(1)}</span>
                      <span className="font-semibold text-[#5E5E82]">({totalReviews} تقييم)</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5B24DC]">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>{deliveryDuration}</span>
                    </div>
                  )}

                  {/* Signature Purple Price Pill + Strikethrough + Gold Discount Badge */}
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <div className="relative inline-flex flex-col items-center">
                      <span className="inline-flex items-center justify-center rounded-full bg-gradient-to-l from-[#6F2BE8] to-[#944BF8] px-4 sm:px-5 py-1.5 text-[17px] sm:text-[21px] font-black leading-none text-white shadow-[0_10px_22px_-6px_rgba(112,43,232,0.58)] whitespace-nowrap">
                        {formatLYD(displayPriceLyd)}
                      </span>
                      {discount > 0 && effectiveSetupFee === 0 && (
                        <span className="-mt-1.5 rounded-full bg-gradient-to-l from-[#F59E0B] to-[#FFCA45] px-2.5 py-0.5 text-[10px] font-black text-[#17183F] shadow-sm whitespace-nowrap">
                          خصم {discount}%
                        </span>
                      )}
                    </div>

                    {product.original_price_lyd &&
                      product.original_price_lyd > product.price_lyd && (
                        <span className="text-[12.5px] sm:text-sm font-bold text-[#7A7A99] line-through whitespace-nowrap">
                          {formatLYD(product.original_price_lyd)}
                        </span>
                      )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3. Thumbnail Strip + Carousel Dots (EXACT screenshot layout) */}
        {mediaList.length > 1 && (
          <section className="px-3 sm:px-4 space-y-2">
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {mediaList.slice(0, 4).map((m, idx) => {
                const isActive = activeMediaIdx === idx;
                return (
                  <button
                    key={m.id || idx}
                    type="button"
                    onClick={() => setActiveMediaIdx(idx)}
                    className={`relative aspect-[16/11] w-full overflow-hidden rounded-[14px] sm:rounded-[18px] border-2 bg-white shadow-sm transition active:scale-[0.98] ${
                      isActive
                        ? 'border-[#702BE8] ring-2 ring-[#702BE8]/25 shadow-md'
                        : 'border-white/90 opacity-85 hover:opacity-100'
                    }`}
                  >
                    {m.media_type === 'video' ? (
                      <div className="relative h-full w-full bg-[#17183F]">
                        <ResilientImage
                          src={product.thumbnail_url}
                          alt={m.caption_ar || 'معاينة فيديو'}
                          className="h-full w-full object-cover opacity-65"
                        />
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-1">
                          <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white text-[#17183F] shadow-md">
                            <Play className="h-3.5 w-3.5 fill-current mr-0.5" />
                          </span>
                          <span className="text-[8.5px] sm:text-[10px] font-extrabold text-white drop-shadow leading-none truncate max-w-full">
                            {m.caption_ar || 'مشاهدة معاينة'}
                          </span>
                        </div>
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

            {/* Extra thumbnails row if more than 4 */}
            {mediaList.length > 4 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pt-0.5">
                {mediaList.slice(4).map((m, extraIdx) => {
                  const idx = extraIdx + 4;
                  const isActive = activeMediaIdx === idx;
                  return (
                    <button
                      key={m.id || idx}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                        isActive ? 'border-[#702BE8]' : 'border-white/90 opacity-80'
                      }`}
                    >
                      <ResilientImage
                        src={m.url}
                        alt={m.caption_ar || product.title_ar}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Centered Pagination Dots */}
            <div className="flex items-center justify-center gap-1.5 pt-0.5">
              {mediaList.slice(0, 6).map((m, idx) => (
                <button
                  key={m.id || idx}
                  type="button"
                  aria-label={`عرض الوسائط ${idx + 1}`}
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`h-2 rounded-full transition-all ${
                    activeMediaIdx === idx
                      ? 'w-5 bg-[#702BE8] shadow-sm'
                      : 'w-2 bg-[#D3C7F2] hover:bg-[#B8A5EB]'
                  }`}
                />
              ))}
            </div>
          </section>
        )}

        {/* 4. 5-Column Quick Highlights Bar (EXACT screenshot layout!) */}
        {product.highlights.length > 0 && (
          <section className="px-3 sm:px-4">
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {product.highlights.slice(0, 5).map((h, idx) => {
                const palette = HIGHLIGHT_COLORS[idx % HIGHLIGHT_COLORS.length];
                return (
                  <div
                    key={h.label_ar}
                    className="z-category-tile flex flex-col items-center justify-center rounded-[16px] sm:rounded-[20px] px-1 sm:px-2 py-2.5 sm:py-3 text-center"
                  >
                    <span
                      className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-xl text-white shadow-md"
                      style={{
                        background: `linear-gradient(135deg, ${palette.from} 0%, ${palette.to} 100%)`,
                      }}
                    >
                      <DynamicIcon name={h.icon_key} className="h-4 w-4 sm:h-5 sm:w-5" />
                    </span>
                    <span className="mt-1.5 text-[9.5px] sm:text-[11.5px] font-extrabold leading-[1.25] text-[#17183F] line-clamp-2 min-h-[2.4em]">
                      {h.label_ar}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Compact Organized Delivery Duration & Terms Strip */}
        <section className="px-3 sm:px-4 space-y-2">
          <div className="z-glass-card rounded-[20px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[#4F20C7]">
                <Clock className="h-3.5 w-3.5 text-[#702BE8]" />
                <span>مدة التسليم: {deliveryDuration}</span>
              </span>
              <span className="text-[#CFC6EA]" aria-hidden="true">|</span>
              <span className="font-bold text-[#17183F]">{deliveryMeta.short_ar}</span>
              {product.hosting_duration_months ? (
                <>
                  <span className="text-[#CFC6EA]" aria-hidden="true">|</span>
                  <span className="font-bold text-[#4B4B6F] tabular-nums">
                    استضافة {product.hosting_duration_months} شهراً
                  </span>
                </>
              ) : null}
              {product.domain_included ? (
                <>
                  <span className="text-[#CFC6EA]" aria-hidden="true">|</span>
                  <span className="font-extrabold text-[#0E7A58]">نطاق مشمول</span>
                </>
              ) : null}
            </div>

            {(safeLiveDemo || safeVideoPreview) && (
              <div className="flex items-center gap-2">
                {safeLiveDemo && (
                  <a
                    href={safeLiveDemo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFE] px-2.5 py-1 text-[10.5px] font-extrabold text-[#4F20C7] hover:bg-[#E4DBFC] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>معاينة حية</span>
                  </a>
                )}
                {safeVideoPreview && (
                  <a
                    href={safeVideoPreview}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-[#702BE8]/15 px-2.5 py-1 text-[10.5px] font-extrabold text-[#17183F] hover:text-[#5B24DC] whitespace-nowrap"
                  >
                    <Play className="h-3 w-3 text-[#702BE8]" />
                    <span>فيديو</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Dual Fulfillment Choice Selector (Download Only vs Full Setup by Team) */}
          {choiceMeta.allowSetupChoice && (
            <div className="z-glass-card rounded-[22px] p-3.5 sm:p-4 space-y-2.5 border border-[#702BE8]/20">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] sm:text-sm font-black text-[#17183F]">
                  اختر طريقة استلام المشروع
                </h2>
                <span className="text-[10.5px] font-bold text-[#656583]">يمكنك التغيير قبل الدفع</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Option 1: Download Only */}
                <button
                  type="button"
                  onClick={() => setSelectedChoice('download_only')}
                  className={`flex items-start gap-2.5 rounded-2xl border-2 p-3 text-right transition active:scale-[0.99] ${
                    selectedChoice === 'download_only'
                      ? 'border-[#702BE8] bg-[#F5F0FF] shadow-[0_8px_20px_-10px_rgba(112,43,232,0.45)]'
                      : 'border-slate-200/80 bg-white/90 hover:border-[#702BE8]/40'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      selectedChoice === 'download_only'
                        ? 'bg-[#702BE8] text-white'
                        : 'bg-[#EFEAFE] text-[#5B24DC]'
                    }`}
                  >
                    <Download className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#17183F]">
                        {choiceMeta.downloadTitleAr}
                      </span>
                      <span
                        className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                          selectedChoice === 'download_only'
                            ? 'border-[#702BE8] bg-[#702BE8]'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selectedChoice === 'download_only' && (
                          <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                        )}
                      </span>
                    </span>
                    <span className="block text-[10.5px] font-bold text-[#0E7A58]">
                      السعر الأساسي ({formatLYD(product.price_lyd)}) · {choiceMeta.downloadDurationAr}
                    </span>
                    <span className="block text-[10.5px] leading-relaxed text-[#656583]">
                      يظهر المشروع مباشرةً في صفحة التحميلات بحسابك بدون تعبئة بيانات إضافية.
                    </span>
                  </span>
                </button>

                {/* Option 2: Full Setup by Team */}
                <button
                  type="button"
                  onClick={() => setSelectedChoice('full_setup')}
                  className={`flex items-start gap-2.5 rounded-2xl border-2 p-3 text-right transition active:scale-[0.99] ${
                    selectedChoice === 'full_setup'
                      ? 'border-[#702BE8] bg-[#F5F0FF] shadow-[0_8px_20px_-10px_rgba(112,43,232,0.45)]'
                      : 'border-slate-200/80 bg-white/90 hover:border-[#702BE8]/40'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      selectedChoice === 'full_setup'
                        ? 'bg-[#702BE8] text-white'
                        : 'bg-[#EFEAFE] text-[#5B24DC]'
                    }`}
                  >
                    <Wrench className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#17183F]">
                        {choiceMeta.setupTitleAr}
                      </span>
                      <span
                        className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                          selectedChoice === 'full_setup'
                            ? 'border-[#702BE8] bg-[#702BE8]'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selectedChoice === 'full_setup' && (
                          <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                        )}
                      </span>
                    </span>
                    <span className="block text-[10.5px] font-bold text-[#5B24DC] tabular-nums">
                      {choiceMeta.setupPriceLyd > 0
                        ? `+ ${formatLYD(choiceMeta.setupPriceLyd)} إضافية`
                        : 'مشمول بنفس السعر'}
                      {' · '}
                      {choiceMeta.setupDurationAr}
                    </span>
                    <span className="block text-[10.5px] leading-relaxed text-[#656583]">
                      بعد إتمام الدفع ستظهر لك تعليمات التجهيز لنركّب لك المشروع كاملاً.
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {requiresOnboarding ? (
            <div className="flex items-start gap-2 rounded-[18px] bg-[#EFEAFE]/85 border border-[#702BE8]/15 px-3.5 py-2.5 text-[11px] sm:text-xs leading-relaxed text-[#4F20C7]">
              <ClipboardCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#702BE8]" />
              <p>
                <strong className="font-extrabold">بعد إتمام الدفع:</strong> ستظهر لك تعليمات
                التجهيز (مثل إنشاء بريد Gmail والدومين) لإرسالها إلينا عبر قسم{' '}
                <strong>طلباتي</strong>.
              </p>
            </div>
          ) : choiceMeta.allowSetupChoice ? (
            <div className="flex items-start gap-2 rounded-[18px] bg-[#EBFBF5] border border-[#1DBB87]/25 px-3.5 py-2.5 text-[11px] sm:text-xs leading-relaxed text-[#065F46]">
              <Download className="h-4 w-4 shrink-0 mt-0.5 text-[#0E7A58]" />
              <p>
                <strong className="font-extrabold">تحميل مباشر بدون خطوات إضافية:</strong> بعد
                الدفع ستجد ملفات المشروع مباشرةً في{' '}
                <strong>ملفك الشخصي ← التحميلات والملفات</strong>.
              </p>
            </div>
          ) : null}
        </section>

        {/* 5. Product Info Split Card ("معلومات المنتج") — EXACT match to screenshot! */}
        <section className="px-3 sm:px-4">
          <div className="z-glass-card rounded-[26px] p-3.5 sm:p-5 overflow-hidden">
            {/* Soft Lavender Pill Header aligned to right */}
            <div className="mb-3 flex items-center justify-start">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#EBE3FF] px-4 py-1.5 text-[13px] sm:text-[14.5px] font-black text-[#17183F]">
                <FileText className="h-4 w-4 text-[#5B24DC]" />
                <span>معلومات المنتج</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* Right side: Formatted Description + Purple Checkmark Features */}
              <div className="sm:col-span-7 space-y-3 order-1">
                <div
                  className={`space-y-2 text-[12.5px] sm:text-[13.5px] font-semibold leading-[1.8] text-[#2F3052] ${
                    !expandedInfo && hasMoreInfo ? 'line-clamp-4 sm:line-clamp-5' : ''
                  }`}
                >
                  {descriptionBlocks.length > 0 ? (
                    descriptionBlocks.map((block, idx) =>
                      block.type === 'ul' ? (
                        <ul key={idx} className="space-y-1.5">
                          {(block.items ?? []).map((item, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#702BE8] text-white">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p key={idx}>{block.text}</p>
                      )
                    )
                  ) : (
                    <p>{product.short_description_ar}</p>
                  )}
                </div>

                {visibleFeatures.length > 0 && (
                  <ul className="space-y-2 pt-1">
                    {visibleFeatures.map((f) => (
                      <li
                        key={f.id}
                        className="flex items-center gap-2 text-[12.5px] sm:text-[13px] font-extrabold text-[#17183F] leading-snug"
                      >
                        <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B35F0] to-[#5B24DC] text-white shadow-sm">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span>{f.label_ar}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Left side: Featured Artwork + "عرض المزيد" pill button */}
              <div className="sm:col-span-5 relative order-2">
                <div className="relative overflow-hidden rounded-[20px] aspect-[4/3] sm:aspect-[4/4] bg-gradient-to-br from-[#E6E0FC] via-[#DCE8FF] to-[#EFEAFE] border border-white/90 shadow-inner">
                  <ResilientImage
                    src={product.thumbnail_url}
                    alt={product.title_ar}
                    className="h-full w-full object-cover"
                  />
                  {hasMoreInfo && (
                    <div className="absolute inset-x-0 bottom-3 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setExpandedInfo((v) => !v)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white/95 px-4 py-1.5 text-[11.5px] font-extrabold text-[#17183F] shadow-lg border border-[#702BE8]/15 transition active:scale-95 hover:text-[#5B24DC]"
                      >
                        <span>{expandedInfo ? 'عرض أقل' : 'عرض المزيد'}</span>
                        {expandedInfo ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Split Cards: "ماذا الذي ستحصل عليه؟" + "المواصفات التقنية" (full-width stacked on mobile, side-by-side on desktop) */}
        {(product.deliverables.length > 0 || product.specs.length > 0) && (
          <section className="px-3 sm:px-4 grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
            {/* Deliverables Card (Right in RTL) */}
            {product.deliverables.length > 0 && (
              <div className="z-glass-card rounded-[24px] sm:rounded-[26px] p-4 sm:p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ClayIconBox name="gift" from="#702BE8" to="#479AF6" size="sm" />
                    <h2 className="text-[15px] sm:text-[16px] font-black text-[#17183F] leading-tight">
                      ماذا الذي ستحصل عليه؟
                    </h2>
                  </div>
                </div>

                <ul className="divide-y divide-[#702BE8]/8">
                  {product.deliverables.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0 text-[13px] font-extrabold text-[#17183F] leading-[1.65]"
                    >
                      <span className="mt-1 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B35F0] to-[#5B24DC] text-white shadow-sm">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                      <span dir="auto" className="min-w-0 flex-1 break-words text-right">
                        {d.label_ar}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Technical Specs Card (Left in RTL) — clean 2-line rows for crystal-clear Arabic + English reading */}
            {product.specs.length > 0 && (
              <div className="z-glass-card rounded-[24px] sm:rounded-[26px] p-4 sm:p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ClayIconBox name="server" from="#4F20C7" to="#3999F5" size="sm" />
                    <h2 className="text-[15px] sm:text-[16px] font-black text-[#17183F] leading-tight">
                      المواصفات التقنية
                    </h2>
                  </div>
                </div>

                <ul className="divide-y divide-[#702BE8]/10">
                  {product.specs.map((spec) => (
                    <li
                      key={spec.id}
                      className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFE] text-[#5B24DC] border border-[#702BE8]/10">
                        <DynamicIcon
                          name={getSpecIconKey(spec.spec_label)}
                          className="h-3.5 w-3.5"
                        />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5 text-right">
                        <p className="text-[11px] sm:text-[11.5px] font-bold text-[#656583] leading-snug">
                          {spec.spec_label}
                        </p>
                        <p
                          dir="auto"
                          className="text-[12.5px] sm:text-[13px] font-extrabold text-[#17183F] leading-[1.6] break-words whitespace-normal"
                        >
                          {spec.spec_value}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Compact Transfer Steps & License Strip (preserves all real product data cleanly) */}
        {(product.transfer_checklist_ar.length > 0 || product.license_summary_ar) && (
          <section className="px-3 sm:px-4">
            <div className="z-glass-card rounded-[24px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-[13.5px] font-black text-[#17183F]">
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                  <span>خطوات التسليم والترخيص</span>
                </div>
                <span className="text-[11px] font-bold text-[#5B24DC]">{deliveryMeta.label_ar}</span>
              </div>

              {product.transfer_checklist_ar.length > 0 && (
                <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {product.transfer_checklist_ar.map((item, idx) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 rounded-[14px] bg-white/85 border border-[#702BE8]/10 px-3 py-2 text-[11.5px] sm:text-xs font-bold text-[#17183F] leading-snug"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFEAFE] text-[10px] font-black text-[#5B24DC] tabular-nums">
                        {idx + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ol>
              )}

              {product.license_summary_ar && (
                <p className="rounded-[14px] bg-[#E9F9F2] border border-[#10B981]/20 px-3 py-2 text-[11.5px] font-semibold leading-relaxed text-[#0E6A4C]">
                  <strong className="font-extrabold">ملخص الترخيص:</strong>{' '}
                  {product.license_summary_ar}
                </p>
              )}
            </div>
          </section>
        )}

        {/* 7. Customer Reviews Horizontal Card ("آراء العملاء") — controlled globally from Admin */}
        {reviewsEnabled && (
        <section className="px-3 sm:px-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="inline-flex items-center gap-1.5">
              <Star className="h-4 w-4 fill-[#FFBD35] text-[#FFBD35]" />
              <h2 className="text-[14.5px] sm:text-[16px] font-black text-[#17183F]">
                آراء العملاء
              </h2>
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
              className="rounded-full bg-white/95 border border-[#702BE8]/15 px-3 py-1 text-[11px] font-extrabold text-[#5B24DC] shadow-sm transition active:scale-95"
            >
              {reviewFormOpen ? 'إلغاء' : 'أضف تقييمك'}
            </button>
          </div>

          <div className="relative flex items-center gap-2">
            {/* Right Arrow (prev in RTL) */}
            {reviews.length > 1 && (
              <button
                type="button"
                aria-label="التقييم السابق"
                onClick={() => setReviewIdx((i) => (i - 1 + reviews.length) % reviews.length)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-md border border-[#702BE8]/12 transition active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}

            {/* Main Horizontal Review Card */}
            <div className="z-glass-card flex-1 rounded-[24px] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center gap-3 sm:gap-5">
                {/* Right Side: Reviewer Quote or Honest Empty State */}
                <div className="flex flex-1 min-w-0 items-center gap-3">
                  <span className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#EDE7FF] to-[#DCEBFF] border-2 border-white shadow-sm text-[#5B24DC]">
                    <UserCheck className="h-5 w-5" />
                  </span>

                  {activeReview ? (
                    <div className="min-w-0 space-y-1">
                      <p className="text-[12px] sm:text-[13px] font-bold leading-snug text-[#17183F] line-clamp-2">
                        &ldquo;{activeReview.comment_ar}&rdquo;
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-[#5E5E82]">
                        <span>{activeReview.reviewer_name}</span>
                        {activeReview.is_verified_purchase && (
                          <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#702BE8] text-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                        <span className="font-semibold text-[#8A8AA6]">
                          · {formatArabicDate(activeReview.created_at)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[12px] sm:text-[13px] font-extrabold text-[#17183F]">
                        لا توجد تقييمات موثقة بعد
                      </p>
                      <p className="text-[10.5px] sm:text-[11.5px] leading-snug text-[#656583]">
                        تظهر آراء العملاء الحقيقية هنا تلقائياً بعد إتمام أول عملية شراء.
                      </p>
                    </div>
                  )}
                </div>

                {/* Vertical Divider */}
                <div className="h-12 w-px shrink-0 bg-[#702BE8]/15" />

                {/* Left Side: Stars + Big Rating Score */}
                <div className="flex shrink-0 flex-col items-center text-center min-w-[82px] sm:min-w-[104px] tabular-nums">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${
                          totalReviews > 0 && n <= Math.round(avgRating)
                            ? 'fill-[#FFBD35] text-[#FFBD35]'
                            : 'text-[#D8D0EC]'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-[17px] sm:text-[21px] font-black leading-none text-[#17183F]">
                    {totalReviews > 0 ? avgRating.toFixed(1) : '—'}{' '}
                    <span className="text-[11px] font-bold text-[#656583]">/ 5</span>
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-[#656583]">
                    {totalReviews > 0 ? `من ${totalReviews} تقييم` : '0 تقييمات'}
                  </p>
                </div>
              </div>
            </div>

            {/* Left Arrow (next in RTL) */}
            {reviews.length > 1 && (
              <button
                type="button"
                aria-label="التقييم التالي"
                onClick={() => setReviewIdx((i) => (i + 1) % reviews.length)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-md border border-[#702BE8]/12 transition active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Inline Review Submission Form */}
          {reviewFormOpen && (
            <form
              onSubmit={handleSubmitReview}
              className="z-glass-card rounded-[22px] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#17183F]">اختر تقييمك</span>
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
                className="w-full rounded-2xl border border-[#702BE8]/15 bg-white px-3.5 py-2.5 text-xs leading-relaxed outline-none focus:border-[#702BE8]"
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
        </section>
        )}

        {/* Related Products (Native Store Grid) */}
        {relatedProducts.length > 0 && (
          <section className="px-3 sm:px-4 pt-2 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] sm:text-[18px] font-black text-[#17183F] flex items-center gap-2">
                <span className="inline-block h-4 w-1 rounded-full bg-[#702BE8]" />
                <span>منتجات أخرى قد تهمك</span>
              </h2>
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-[11px] font-extrabold text-[#17183F] shadow-sm border border-[#702BE8]/15 transition hover:text-[#702BE8]"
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

      {/* 8. EXACT Original Fixed Floating Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 z-bottom-nav pb-safe">
        <div className="mx-auto flex max-w-4xl items-center gap-2.5 px-3.5 sm:px-4 py-2.5">
          {/* Right (RTL first): Glossy Buy Now Button */}
          <button
            type="button"
            disabled={isSoldOut}
            onClick={handleBuyNow}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full z-btn-buy px-3 text-[13.5px] sm:text-[15px] font-black text-white transition active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
          >
            <Zap className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 fill-[#FFBD35] text-[#FFBD35]" />
            <span>{isSoldOut ? 'تم البيع' : 'اشتري الآن'}</span>
          </button>

          {/* Subtle Divider */}
          <span className="h-7 w-px shrink-0 bg-[#702BE8]/18" aria-hidden="true" />

          {/* Middle: Deep Purple Add to Cart Button */}
          <button
            type="button"
            disabled={isSoldOut}
            onClick={() => addToCart(product, effectiveChoice, effectiveSetupFee)}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full z-btn-primary px-3 text-[13px] sm:text-[14.5px] font-black text-white transition active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
          >
            <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
            <span>أضف إلى السلة</span>
          </button>

          {/* Left (RTL last): Circular Favorite Heart Button */}
          <button
            type="button"
            aria-label={fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
            onClick={() => toggleFavorite(product.id)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#17183F] shadow-[0_8px_18px_-8px_rgba(79,32,199,0.28)] border border-[#702BE8]/12 transition active:scale-95"
          >
            <Heart
              className={`h-5 w-5 transition ${
                fav ? 'fill-[#E04868] text-[#E04868]' : ''
              }`}
            />
          </button>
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
