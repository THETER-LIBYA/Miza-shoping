'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Gift,
  Heart,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Phone,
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
import { DynamicIcon } from '@/components/ui/clay-icon';
import { ZARKON_COMPANY } from '@/lib/company';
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

type DetailTab = 'overview' | 'delivery' | 'specs';

function parseDescriptionBlocks(raw: string): Array<{ type: 'p' | 'ul'; text?: string; items?: string[] }> {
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

function ResilientProductImage({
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
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F1ECFC] via-[#E9E4FA] to-[#DFE9FF] text-[#6B5DA3] ${className ?? ''}`}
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
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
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

  // Keyboard navigation for lightbox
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

  const ratingDistribution = useMemo(() => {
    return [5, 4, 3, 2, 1].map((star) => {
      const count = reviews.filter((r) => Math.round(r.rating) === star).length;
      const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
      return { star, count, pct };
    });
  }, [reviews]);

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
  const isSoldOut = product.is_unique_asset && product.is_sold;

  const descriptionBlocks = useMemo(
    () => parseDescriptionBlocks(product.description_ar || product.short_description_ar || ''),
    [product.description_ar, product.short_description_ar]
  );
  const isLongDescription =
    (product.description_ar || '').length > 380 || descriptionBlocks.length > 4;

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

  const deliverySteps = requiresOnboarding
    ? [
        {
          num: '01',
          title: 'إتمام الطلب والدفع',
          desc: 'أضف المنتج وأتمم الدفع الآمن من محفظة ميزا شوب أو عبر MyPay.',
        },
        {
          num: '02',
          title: 'إرسال بيانات التجهيز',
          desc: 'ستصلك تعليمات خاصة (مثل البريد الإلكتروني والدومين) لإرسالها من صفحة طلباتك.',
        },
        {
          num: '03',
          title: 'التنفيذ والتسليم',
          desc: `يبدأ فريق زاركون العمل ويسلمك المشروع جاهزاً ${deliveryDuration}.`,
        },
      ]
    : [
        {
          num: '01',
          title: 'إتمام الطلب والدفع',
          desc: 'أتمم الدفع عبر محفظة ميزا شوب أو بوابات الدفع المعتمدة بأمان تام.',
        },
        {
          num: '02',
          title: 'تجهيز الحزمة والترخيص',
          desc: 'يتم تفعيل صلاحية الوصول لحزمة الملفات ودليل التركيب مباشرة في حسابك.',
        },
        {
          num: '03',
          title: 'الاستلام والدعم الفني',
          desc: `تستلم نسختك ${deliveryDuration} مع متابعة ودعم فني من فريق زاركون.`,
        },
      ];

  const tabItems: Array<{ id: DetailTab; label: string; count?: number }> = [
    { id: 'overview', label: 'نظرة عامة', count: product.features.length || undefined },
    { id: 'delivery', label: 'ماذا تستلم', count: product.deliverables.length || undefined },
    { id: 'specs', label: 'المواصفات', count: product.specs.length || undefined },
  ];

  return (
    <div className="min-h-dvh pb-28 lg:pb-14">
      {/* 1. Clean Compact Top Bar (<= 56px, crisp breathing room) */}
      <header className="sticky top-0 z-30 border-b border-[#702BE8]/10 bg-[#F7F3FD]/90 backdrop-blur-xl pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-3.5 sm:px-6">
          <Link
            href="/"
            aria-label="العودة إلى المتجر"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white/95 px-3 text-xs font-bold text-[#17183F] border border-[#702BE8]/12 transition hover:bg-white active:scale-[0.98] whitespace-nowrap"
          >
            <ArrowRight className="h-4 w-4" />
            <span>المتجر</span>
          </Link>

          <Link href="/" className="hidden sm:flex items-center justify-center shrink-0">
            <ZarnixLogo size="sm" showTagline={false} />
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="مشاركة رابط المنتج"
              onClick={handleShare}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-[#17183F] border border-[#702BE8]/12 transition hover:bg-white hover:text-[#702BE8] active:scale-95"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
              onClick={() => toggleFavorite(product.id)}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-[#17183F] border border-[#702BE8]/12 transition hover:bg-white active:scale-95"
            >
              <Heart
                className={`h-4 w-4 transition ${fav ? 'fill-[#E04868] text-[#E04868]' : ''}`}
              />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3.5 sm:px-6 pt-4 sm:pt-7 space-y-8 sm:space-y-10">
        {/* Clean Unboxed Breadcrumb */}
        <nav aria-label="مسار التصفح" className="hidden sm:flex items-center gap-2 text-xs font-semibold text-[#656583]">
          <Link href="/" className="hover:text-[#4F20C7] transition whitespace-nowrap">
            الرئيسية
          </Link>
          <span aria-hidden="true">/</span>
          {categoryName && (
            <>
              <span className="whitespace-nowrap">{categoryName}</span>
              <span aria-hidden="true">/</span>
            </>
          )}
          <span className="text-[#17183F] font-bold truncate max-w-md">{product.title_ar}</span>
        </nav>

        {/* 2. Contiguous Modern 2-Column PDP Hero (Unobstructed Gallery + Structured Purchase Card) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Gallery Column (7 cols on desktop, top on mobile) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="group relative overflow-hidden rounded-[24px] bg-white border border-[#702BE8]/10 shadow-[0_18px_42px_-20px_rgba(79,32,199,0.22)]">
              <div className="relative aspect-[16/11] sm:aspect-[16/10] w-full overflow-hidden bg-[#F1ECFC]">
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
                      <ResilientProductImage
                        src={product.thumbnail_url}
                        alt={activeMedia.caption_ar || product.title_ar}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#17183F]/55 text-white p-4 text-center">
                        {isSafeHttpUrl(activeMedia.url) && (
                          <a
                            href={activeMedia.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-extrabold text-[#17183F] shadow-lg transition hover:bg-[#F7F3FD]"
                          >
                            <Play className="h-4 w-4 fill-current text-[#702BE8]" />
                            <span>مشاهدة فيديو المعاينة</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <ResilientProductImage
                    src={activeMedia?.url || product.thumbnail_url}
                    alt={activeMedia?.caption_ar || product.title_ar}
                    onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                    className="h-full w-full object-cover cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                )}

                {/* Image Counter & Zoom Affordance (clean, minimal, non-intrusive) */}
                {activeMedia?.media_type !== 'video' && (
                  <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-[#17183F]/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md tabular-nums">
                      {activeMediaIdx + 1} / {mediaList.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLightboxForUrl(activeMedia?.url || product.thumbnail_url)}
                      aria-label="تكبير الصورة"
                      className="pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#17183F]/65 px-2.5 text-[11px] font-bold text-white backdrop-blur-md transition hover:bg-[#17183F]/85"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">تكبير</span>
                    </button>
                  </div>
                )}

                {/* Gallery Arrows when multiple slides exist */}
                {mediaList.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="الصورة السابقة"
                      onClick={() =>
                        setActiveMediaIdx((i) => (i - 1 + mediaList.length) % mediaList.length)
                      }
                      className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#17183F] shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="الصورة التالية"
                      onClick={() => setActiveMediaIdx((i) => (i + 1) % mediaList.length)}
                      className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#17183F] shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Thumbnail Strip */}
            {mediaList.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {mediaList.map((m, idx) => {
                  const isActive = activeMediaIdx === idx;
                  return (
                    <button
                      key={m.id || idx}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      className={`relative h-[68px] w-[100px] sm:h-[76px] sm:w-[116px] shrink-0 overflow-hidden rounded-2xl border-2 transition ${
                        isActive
                          ? 'border-[#702BE8] shadow-sm opacity-100'
                          : 'border-white/90 opacity-75 hover:opacity-100'
                      }`}
                    >
                      {m.media_type === 'video' ? (
                        <div className="relative h-full w-full bg-[#17183F]">
                          <ResilientProductImage
                            src={product.thumbnail_url}
                            alt={m.caption_ar || 'فيديو'}
                            className="h-full w-full object-cover opacity-70"
                          />
                          <div className="absolute inset-0 flex items-center justify-center text-white">
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#17183F] shadow">
                              <Play className="h-3.5 w-3.5 fill-current" />
                            </span>
                          </div>
                        </div>
                      ) : (
                        <ResilientProductImage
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

            {/* Quick Value Highlights directly below gallery on desktop (airier rhythm) */}
            {product.highlights.length > 0 && (
              <div className="hidden lg:grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-2.5 pt-1">
                {product.highlights.slice(0, 5).map((h) => (
                  <div
                    key={h.label_ar}
                    className="flex items-center gap-2.5 rounded-2xl bg-white/85 px-3 py-2.5 border border-[#702BE8]/8"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFF] text-[#5B21B6]">
                      <DynamicIcon name={h.icon_key} className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold leading-snug text-[#17183F] line-clamp-2">
                      {h.label_ar}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sticky Purchase & Identity Column (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <div className="rounded-[26px] bg-white p-5 sm:p-6 border border-[#702BE8]/12 shadow-[0_18px_42px_-22px_rgba(79,32,199,0.2)] space-y-5">
              {/* Quiet Unboxed Metadata Line (Zero-Pill Discipline) */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#656583]">
                {categoryName && <span className="text-[#5B21B6] font-bold">{categoryName}</span>}
                {categoryName && <span aria-hidden="true">·</span>}
                <span>{deliveryMeta.short_ar}</span>
                {product.badge_label_ar && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[#17183F]">{product.badge_label_ar}</span>
                  </>
                )}
              </div>

              {/* Balanced Typography Header */}
              <div className="space-y-2">
                <h1 className="text-[24px] sm:text-[28px] font-black leading-[1.28] tracking-tight text-[#17183F] [text-wrap:balance]">
                  {product.title_ar}
                </h1>
                {product.subtitle_ar && (
                  <p className="text-sm font-bold leading-relaxed text-[#5B21B6]">
                    {product.subtitle_ar}
                  </p>
                )}
                {product.short_description_ar && (
                  <p className="text-[13.5px] leading-[1.75] text-[#555574]">
                    {product.short_description_ar}
                  </p>
                )}
              </div>

              {/* Honest Rating Row */}
              <div className="flex items-center gap-2 text-xs">
                <div className="flex items-center gap-0.5 text-[#F59E0B]">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`h-3.5 w-3.5 ${
                        totalReviews > 0 && n <= Math.round(avgRating)
                          ? 'fill-[#F59E0B] text-[#F59E0B]'
                          : 'text-[#DDD6F3]'
                      }`}
                    />
                  ))}
                </div>
                {totalReviews > 0 ? (
                  <span className="font-bold text-[#17183F] tabular-nums">
                    {avgRating.toFixed(1)}{' '}
                    <span className="font-medium text-[#656583]">
                      ({totalReviews} تقييم موثق)
                    </span>
                  </span>
                ) : (
                  <span className="font-medium text-[#656583]">
                    لا توجد تقييمات موثقة بعد
                  </span>
                )}
              </div>

              {/* Hairline Divider */}
              <div className="h-px bg-[#702BE8]/10" />

              {/* Clean Price Block (Tabular Numerals, No Neon Candy Pills) */}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-[30px] sm:text-[34px] font-black leading-none text-[#17183F] tabular-nums">
                    {formatLYD(product.price_lyd)}
                  </span>
                  {product.original_price_lyd && product.original_price_lyd > product.price_lyd && (
                    <span className="text-sm font-semibold text-[#8A8AA6] line-through tabular-nums">
                      {formatLYD(product.original_price_lyd)}
                    </span>
                  )}
                </div>
                {discount > 0 && (
                  <span className="text-xs font-extrabold text-[#B45309] tabular-nums">
                    وفّر {discount}%
                  </span>
                )}
              </div>

              {/* Structured Key Facts List (Clean Hairline Rows, Zero Pill Soup) */}
              <dl className="divide-y divide-[#702BE8]/8 rounded-2xl bg-[#FAF8FE] px-4 py-1 text-xs">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-2 font-semibold text-[#656583]">
                    <Clock className="h-4 w-4 text-[#702BE8] shrink-0" />
                    <span>مدة التسليم</span>
                  </dt>
                  <dd className="font-extrabold text-[#17183F] text-left">{deliveryDuration}</dd>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-2 font-semibold text-[#656583]">
                    <Server className="h-4 w-4 text-[#702BE8] shrink-0" />
                    <span>نوع التسليم</span>
                  </dt>
                  <dd className="font-bold text-[#17183F] text-left">{deliveryMeta.short_ar}</dd>
                </div>

                {product.hosting_duration_months && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="font-semibold text-[#656583]">الاستضافة المشمولة</dt>
                    <dd className="font-bold text-[#17183F] tabular-nums">
                      {product.hosting_duration_months} شهراً
                    </dd>
                  </div>
                )}

                {product.domain_included && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="font-semibold text-[#656583]">اسم النطاق (Domain)</dt>
                    <dd className="font-bold text-[#0E7A58]">مشمول ضمن السعر</dd>
                  </div>
                )}

                {product.delivery_type !== 'full_source_package' && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="font-semibold text-[#656583]">التجديد السنوي لاحقاً</dt>
                    <dd className="font-bold text-[#17183F]">
                      {product.renewal_included ? 'مشمول' : 'مدفوع حسب التجديد'}
                    </dd>
                  </div>
                )}

                {product.is_unique_asset && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="font-semibold text-[#656583]">التوفر</dt>
                    <dd className={`font-extrabold ${isSoldOut ? 'text-[#E04868]' : 'text-[#0E7A58]'}`}>
                      {isSoldOut ? 'تم البيع' : 'نسخة حصرية واحدة متاحة'}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Post-purchase Setup Notice (subtle surface contrast, NO thick left border) */}
              {requiresOnboarding && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#702BE8]/15 bg-[#F6F2FE] px-3.5 py-3 text-xs leading-relaxed text-[#4B219F]">
                  <ClipboardCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#702BE8]" />
                  <p>
                    <span className="font-extrabold">بعد إتمام الدفع:</span> ستصلك تعليمات تجهيز
                    خاصة (مثل إنشاء بريد Gmail وتحديد الدومين) لإرسالها مباشرة عبر قسم{' '}
                    <strong>مشترياتي وطلباتي</strong>.
                  </p>
                </div>
              )}

              {/* Primary CTA Stack (Desktop + Tablet — Mobile uses sticky bottom dock) */}
              <div className="hidden sm:grid grid-cols-1 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={handleBuyNow}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl z-btn-buy text-sm font-extrabold text-white transition hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
                >
                  <Zap className="h-4 w-4 fill-[#FFBD35] text-[#FFBD35]" />
                  <span>{isSoldOut ? 'تم بيع هذا المشروع' : 'اشتري الآن'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => addToCart(product)}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#702BE8]/25 bg-[#F4EEFF] text-sm font-extrabold text-[#4F20C7] transition hover:bg-[#ECE2FF] active:scale-[0.99] disabled:opacity-50"
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>أضف إلى السلة</span>
                </button>
              </div>

              {/* Secondary Preview Actions */}
              {(safeLiveDemo || safeVideoPreview) && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {safeLiveDemo && (
                    <a
                      href={safeLiveDemo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#702BE8]/15 bg-white px-3.5 text-xs font-bold text-[#17183F] transition hover:border-[#702BE8]/35 hover:text-[#5B21B6] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>معاينة حية</span>
                    </a>
                  )}
                  {safeVideoPreview && (
                    <a
                      href={safeVideoPreview}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#702BE8]/15 bg-white px-3.5 text-xs font-bold text-[#17183F] transition hover:border-[#702BE8]/35 hover:text-[#5B21B6] whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5 text-[#702BE8]" />
                      <span>فيديو توضيحي</span>
                    </a>
                  )}
                </div>
              )}

              {/* Subtle Trust Footer inside purchase card */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#702BE8]/8 text-[11px] font-semibold text-[#656583]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0E7A58]" />
                  <span>دفع موثق من شركة زاركون</span>
                </span>
                <Link href="/zarkon" className="text-[#5B21B6] font-bold hover:underline whitespace-nowrap">
                  عن الشركة
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Mobile Highlights Row (compact, airy, scannable) */}
        {product.highlights.length > 0 && (
          <section className="lg:hidden grid grid-cols-2 gap-2.5">
            {product.highlights.slice(0, 4).map((h) => (
              <div
                key={h.label_ar}
                className="flex items-center gap-2.5 rounded-2xl bg-white/90 px-3 py-3 border border-[#702BE8]/10"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFF] text-[#5B21B6]">
                  <DynamicIcon name={h.icon_key} className="h-4 w-4" />
                </span>
                <span className="text-xs font-bold leading-snug text-[#17183F]">
                  {h.label_ar}
                </span>
              </div>
            ))}
          </section>
        )}

        {/* 3. Organized Interactive Details Tabs Section */}
        <section className="rounded-[26px] bg-white border border-[#702BE8]/10 shadow-[0_14px_34px_-20px_rgba(79,32,199,0.16)] overflow-hidden">
          {/* Segmented Tab Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#702BE8]/10 bg-[#FAF8FE] px-3 sm:px-6 pt-3 pb-0">
            {tabItems.map((tab) => {
              const active = detailTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailTab(tab.id)}
                  className={`relative shrink-0 whitespace-nowrap px-4 py-3 text-xs sm:text-sm font-extrabold transition ${
                    active ? 'text-[#4F20C7]' : 'text-[#656583] hover:text-[#17183F]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`text-[11px] font-bold tabular-nums ${
                          active ? 'text-[#702BE8]' : 'text-[#9696B0]'
                        }`}
                      >
                        ({tab.count})
                      </span>
                    )}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="pdp-active-tab-bar"
                      transition={{ type: 'spring', stiffness: 460, damping: 38 }}
                      className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-[#702BE8]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-5 sm:p-8">
            <AnimatePresence mode="wait">
              {detailTab === 'overview' && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-8"
                >
                  {/* Readable Editorial Description */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="flex items-center gap-2 text-base font-black text-[#17183F]">
                      <FileText className="h-4 w-4 text-[#702BE8]" />
                      <h2>وصف المشروع والتفاصيل</h2>
                    </div>

                    <div
                      className={`space-y-3.5 max-w-[68ch] text-[14px] sm:text-[15px] leading-[1.9] text-[#3F3F5E] ${
                        isLongDescription && !expandedDesc ? 'max-h-[260px] overflow-hidden relative' : ''
                      }`}
                    >
                      {descriptionBlocks.length > 0 ? (
                        descriptionBlocks.map((block, idx) =>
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
                        )
                      ) : (
                        <p className="text-[#656583]">
                          تفاصيل إضافية لهذا المنتج متاحة عند التواصل مع فريق شركة زاركون.
                        </p>
                      )}

                      {isLongDescription && !expandedDesc && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" />
                      )}
                    </div>

                    {isLongDescription && (
                      <button
                        type="button"
                        onClick={() => setExpandedDesc((v) => !v)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#702BE8]/20 bg-[#FAF8FE] px-4 text-xs font-extrabold text-[#4F20C7] transition hover:bg-[#F1ECFC]"
                      >
                        <span>{expandedDesc ? 'عرض أقل' : 'قراءة الوصف كاملاً'}</span>
                      </button>
                    )}
                  </div>

                  {/* Key Features List */}
                  <div className="lg:col-span-5 lg:border-r lg:border-[#702BE8]/10 lg:pr-8 space-y-4">
                    <h3 className="text-base font-black text-[#17183F]">أبرز المميزات</h3>
                    {product.features.length > 0 ? (
                      <ul className="divide-y divide-[#702BE8]/8">
                        {product.features.map((f) => (
                          <li
                            key={f.id}
                            className="flex items-start gap-3 py-3 text-[13.5px] font-semibold leading-relaxed text-[#17183F]"
                          >
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7A58]" />
                            <span>{f.label_ar}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#656583]">
                        جميع المميزات الأساسية موضحة ضمن وصف المنتج ومواصفاته التقنية.
                      </p>
                    )}
                  </div>
                </motion.div>
              )}

              {detailTab === 'delivery' && (
                <motion.div
                  key="delivery"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-8"
                >
                  {/* 3-Step Horizontal Delivery Timeline */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="text-base font-black text-[#17183F]">
                        آلية التنفيذ والاستلام ({deliveryMeta.label_ar})
                      </h2>
                      <span className="text-xs font-bold text-[#5B21B6]">
                        المدة المتوقعة: {deliveryDuration}
                      </span>
                    </div>
                    <p className="max-w-[68ch] text-[13.5px] leading-[1.8] text-[#555574]">
                      {deliveryMeta.desc_ar}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                      {deliverySteps.map((step) => (
                        <div
                          key={step.num}
                          className="rounded-2xl border border-[#702BE8]/10 bg-[#FAF8FE] p-4 space-y-1.5"
                        >
                          <span className="text-xs font-black text-[#702BE8] tabular-nums">
                            الخطوة {step.num}
                          </span>
                          <h3 className="text-sm font-black text-[#17183F]">{step.title}</h3>
                          <p className="text-xs leading-[1.75] text-[#555574]">{step.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Deliverables & Transfer Checklist */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-[#702BE8]/10">
                    <div className="space-y-3">
                      <h3 className="flex items-center gap-2 text-sm font-black text-[#17183F]">
                        <Gift className="h-4 w-4 text-[#702BE8]" />
                        <span>ماذا ستحصل عليه ضمن السعر؟</span>
                      </h3>
                      {product.deliverables.length > 0 ? (
                        <ul className="divide-y divide-[#702BE8]/8">
                          {product.deliverables.map((d) => (
                            <li
                              key={d.id}
                              className="flex items-start gap-2.5 py-2.5 text-[13px] font-semibold leading-relaxed text-[#17183F]"
                            >
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#702BE8]" />
                              <span>{d.label_ar}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[#656583]">
                          يُسلّم المشروع وفق نموذج {deliveryMeta.short_ar}.
                        </p>
                      )}
                    </div>

                    <div className="space-y-3">
                      <h3 className="flex items-center gap-2 text-sm font-black text-[#17183F]">
                        <ClipboardCheck className="h-4 w-4 text-[#0E7A58]" />
                        <span>خطوات التسليم ونقل الملكية</span>
                      </h3>
                      {product.transfer_checklist_ar.length > 0 ? (
                        <ol className="divide-y divide-[#702BE8]/8">
                          {product.transfer_checklist_ar.map((item, idx) => (
                            <li
                              key={item}
                              className="flex items-start gap-3 py-2.5 text-[13px] leading-relaxed text-[#17183F]"
                            >
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#E5F8F1] text-[10px] font-black text-[#0E7A58] tabular-nums">
                                {idx + 1}
                              </span>
                              <span className="font-semibold">{item}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs leading-[1.8] text-[#555574]">
                          يتم التسليم عبر فريق شركة زاركون مع التحقق الكامل من تشغيل المشروع قبل إغلاق الطلب.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* License Note */}
                  {product.license_summary_ar && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-[#0E7A58]/15 bg-[#F2FBF7] px-4 py-3 text-xs leading-relaxed text-[#115E46]">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7A58]" />
                      <p>
                        <strong className="font-extrabold">ملخص الترخيص:</strong>{' '}
                        {product.license_summary_ar}
                      </p>
                    </div>
                  )}
                </motion.div>
              )}

              {detailTab === 'specs' && (
                <motion.div
                  key="specs"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-4"
                >
                  <div className="flex items-center gap-2 text-base font-black text-[#17183F]">
                    <Server className="h-4 w-4 text-[#702BE8]" />
                    <h2>المواصفات التقنية الكاملة</h2>
                  </div>

                  {product.specs.length > 0 ? (
                    <div className="overflow-hidden rounded-2xl border border-[#702BE8]/12">
                      <dl className="divide-y divide-[#702BE8]/10 text-[13px] sm:text-sm">
                        {product.specs.map((spec, idx) => (
                          <div
                            key={spec.id}
                            className={`grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 px-4 sm:px-5 py-3.5 ${
                              idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8FE]'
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
                  ) : (
                    <p className="text-xs text-[#656583]">
                      لم يتم إدراج مواصفات تقنية تفصيلية بعد لهذا المنتج.
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>

        {/* 4. Verified Customer Reviews Section (Always clean, real Supabase data only) */}
        <section className="rounded-[26px] bg-white border border-[#702BE8]/10 shadow-[0_14px_34px_-20px_rgba(79,32,199,0.14)] p-5 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#17183F]">
                آراء وتقييمات العملاء
              </h2>
              <p className="mt-0.5 text-xs text-[#656583]">
                تقييمات موثقة حصرياً من عملاء أتمّوا شراء المنتج عبر ميزا شوب.
              </p>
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
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#702BE8]/25 bg-[#F4EEFF] px-4 text-xs font-extrabold text-[#4F20C7] transition hover:bg-[#ECE2FF] whitespace-nowrap"
            >
              {reviewFormOpen ? 'إلغاء' : 'أضف تقييمك'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Rating Summary */}
            <div className="md:col-span-4 rounded-2xl bg-[#FAF8FE] p-5 border border-[#702BE8]/8 space-y-4">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-[#17183F] tabular-nums">
                  {totalReviews > 0 ? avgRating.toFixed(1) : '—'}
                </span>
                <span className="text-sm font-bold text-[#656583]">من 5</span>
              </div>
              <div className="flex items-center gap-1 text-[#F59E0B]">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-4 w-4 ${
                      totalReviews > 0 && n <= Math.round(avgRating)
                        ? 'fill-[#F59E0B] text-[#F59E0B]'
                        : 'text-[#DDD6F3]'
                    }`}
                  />
                ))}
                <span className="mr-2 text-xs font-semibold text-[#656583] tabular-nums">
                  {totalReviews > 0 ? `${totalReviews} تقييم` : '0 تقييمات'}
                </span>
              </div>
              {reviews.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[#702BE8]/8">
                  {ratingDistribution.map((row) => (
                    <div key={row.star} className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="w-8 text-[#555574] tabular-nums">{row.star} ★</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EAE5F7]">
                        <div
                          className="h-full rounded-full bg-[#F59E0B] transition-all"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-7 text-left text-[#656583] tabular-nums">
                        {row.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reviews List or Honest Empty State */}
            <div className="md:col-span-8 space-y-4">
              {reviewFormOpen && (
                <form
                  onSubmit={handleSubmitReview}
                  className="rounded-2xl border border-[#702BE8]/20 bg-[#F9F6FF] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#17183F]">اختر تقييمك</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setReviewRating(n)}
                          aria-label={`${n} نجوم`}
                          className="p-1"
                        >
                          <Star
                            className={`h-5 w-5 transition ${
                              n <= reviewRating
                                ? 'fill-[#F59E0B] text-[#F59E0B]'
                                : 'text-[#CFC8EA]'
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
                    placeholder="شاركنا تجربتك الحقيقية مع المنتج وسرعة التسليم..."
                    className="w-full rounded-xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 text-xs leading-relaxed outline-none focus:border-[#702BE8]"
                  />
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl z-btn-primary px-5 text-xs font-extrabold text-white disabled:opacity-60"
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
                <div className="divide-y divide-[#702BE8]/10">
                  {reviews.slice(0, 8).map((rev) => (
                    <article key={rev.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-black text-[#17183F]">{rev.reviewer_name}</span>
                          {rev.is_verified_purchase && (
                            <>
                              <span aria-hidden="true" className="text-[#CFC8EA]">
                                ·
                              </span>
                              <span className="font-bold text-[#0E7A58]">مشتري موثق</span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-[#CFC8EA]">
                            ·
                          </span>
                          <span className="text-[#656583]">{formatArabicDate(rev.created_at)}</span>
                        </div>
                        <div className="flex items-center gap-0.5 text-[#F59E0B]">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`h-3.5 w-3.5 ${
                                n <= rev.rating ? 'fill-[#F59E0B]' : 'text-[#DDD6F3]'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-[13.5px] leading-[1.8] text-[#4A4A6A]">
                        {rev.comment_ar}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-[#702BE8]/20 bg-[#FAF8FE] px-5 py-8 text-center space-y-1.5">
                  <p className="text-sm font-black text-[#17183F]">لا توجد تقييمات موثقة بعد</p>
                  <p className="mx-auto max-w-md text-xs leading-relaxed text-[#656583]">
                    نحن لا نعرض أي تقييمات وهمية في MIZA - ميزا شوب. تظهر آراء العملاء هنا تلقائياً
                    بمجرد إتمام أول عملية شراء موثقة لهذا المنتج.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 5. Quiet ZARKON Company Assurance Bar */}
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-[#702BE8]/12 bg-white/85 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFF] text-[#5B21B6]">
              <Building2 className="h-5 w-5" />
            </span>
            <div className="text-xs leading-relaxed">
              <p className="font-black text-[#17183F]">{ZARKON_COMPANY.nameAr}</p>
              <p className="text-[#656583]">
                {ZARKON_COMPANY.cityAr}، {ZARKON_COMPANY.streetAr} · تأسست عام{' '}
                <span className="tabular-nums">{ZARKON_COMPANY.foundedYear}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <a
              href={ZARKON_COMPANY.phoneHref}
              dir="ltr"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#702BE8]/15 bg-[#FAF8FE] px-3.5 text-[#17183F] hover:border-[#702BE8]/35 tabular-nums whitespace-nowrap"
            >
              <Phone className="h-3.5 w-3.5 text-[#702BE8]" />
              <span>{ZARKON_COMPANY.phoneDisplay}</span>
            </a>
            <Link
              href="/zarkon"
              className="inline-flex min-h-[40px] items-center gap-1.5 px-2 text-[#5B21B6] hover:underline whitespace-nowrap"
            >
              <span>تعرّف على الشركة</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* 6. Related Products (Real catalog items only) */}
        {relatedProducts.length > 0 && (
          <section className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-black text-[#17183F]">
                حلول ومنتجات أخرى قد تهمك
              </h2>
              <Link
                href="/"
                className="text-xs font-bold text-[#5B21B6] hover:underline whitespace-nowrap"
              >
                عرض الكل
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {relatedProducts.slice(0, 3).map((rel) => {
                const relMeta = getDeliveryTypeMeta(rel.delivery_type);
                return (
                  <Link
                    key={rel.id}
                    href={`/products/${rel.slug}`}
                    className="group flex flex-col overflow-hidden rounded-2xl bg-white border border-[#702BE8]/10 transition duration-200 hover:-translate-y-0.5 hover:border-[#702BE8]/25 hover:shadow-[0_14px_30px_-18px_rgba(79,32,199,0.28)]"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden bg-[#F1ECFC]">
                      <ResilientProductImage
                        src={rel.thumbnail_url}
                        alt={rel.title_ar}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-4 gap-2">
                      <p className="text-[11px] font-semibold text-[#656583]">
                        {relMeta.short_ar}
                      </p>
                      <h3 className="text-sm font-black text-[#17183F] leading-snug line-clamp-1">
                        {rel.title_ar}
                      </h3>
                      <p className="text-xs text-[#656583] leading-relaxed line-clamp-2 flex-1">
                        {rel.short_description_ar || rel.subtitle_ar}
                      </p>
                      <div className="flex items-center justify-between pt-2 border-t border-[#702BE8]/8">
                        <span className="text-sm font-black text-[#4F20C7] tabular-nums">
                          {formatLYD(rel.price_lyd)}
                        </span>
                        <span className="text-[11px] font-bold text-[#17183F] group-hover:text-[#702BE8] transition">
                          التفاصيل ←
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Mobile-only Sticky Bottom Purchase Bar (clean, compact, <= 15% cap) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 z-bottom-nav sm:hidden pb-safe">
        <div className="mx-auto flex max-w-6xl items-center gap-2.5 px-3.5 py-2.5">
          <div className="min-w-0 pl-1">
            <p className="text-[10px] font-semibold text-[#656583] leading-none">السعر</p>
            <p className="mt-1 text-[15px] font-black text-[#17183F] tabular-nums leading-none whitespace-nowrap">
              {formatLYD(product.price_lyd)}
            </p>
          </div>
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <button
              type="button"
              disabled={isSoldOut}
              onClick={() => addToCart(product)}
              aria-label="أضف إلى السلة"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#702BE8]/25 bg-[#F4EEFF] text-[#4F20C7] transition active:scale-95 disabled:opacity-50"
            >
              <ShoppingCart className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              disabled={isSoldOut}
              onClick={handleBuyNow}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl z-btn-buy px-3 text-xs font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
            >
              <Zap className="h-4 w-4 shrink-0 fill-[#FFBD35] text-[#FFBD35]" />
              <span>{isSoldOut ? 'تم البيع' : 'اشتري الآن'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox with Keyboard & Arrow Navigation */}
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
