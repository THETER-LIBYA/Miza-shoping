'use client';

import React from 'react';
import Link from 'next/link';
import { Star, ShoppingCart, Clock, Crown } from 'lucide-react';
import type { Product } from '@/types/zarnix';
import { useStore } from '@/context/store-context';
import {
  resolveProductSetupChoiceMeta,
  resolveStorefrontCardDuration,
} from '@/lib/delivery-onboarding';
import { calcDiscountPercent } from '@/lib/format';
import { getDeliveryShortLabel } from '@/lib/i18n';

const BADGE_TONES: Record<string, string> = {
  purple: 'bg-gradient-to-l from-[#702BE8] to-[#984DFF] text-white',
  green: 'bg-gradient-to-l from-[#10B981] to-[#1DBB87] text-white',
  gold: 'bg-gradient-to-l from-[#F59E0B] to-[#FFBD35] text-[#17183F]',
  blue: 'bg-gradient-to-l from-[#2563EB] to-[#3999F5] text-white',
  violet: 'bg-gradient-to-l from-[#6D28D9] to-[#8B5CF6] text-white',
};

export function ProductCard({ product }: { product: Product }) {
  const { deliveryMeta: deliveryMetaMap, storeSettings, formatPrice, lang, t } = useStore();
  const reviewsEnabled = storeSettings.features.reviews_enabled;
  const discount = calcDiscountPercent(product.price_lyd, product.original_price_lyd);
  const badgeClass = BADGE_TONES[product.badge_tone ?? 'purple'] ?? BADGE_TONES.purple;
  const deliveryShort = getDeliveryShortLabel(product.delivery_type, lang);
  const deliveryDuration = resolveStorefrontCardDuration(product, deliveryMetaMap);
  const choiceMeta = resolveProductSetupChoiceMeta(product, deliveryMetaMap);
  const isExclusiveOneOfOne =
    Boolean(product.is_unique_asset) || product.delivery_type === 'existing_live_project';

  return (
    <article className="z-product-card group relative flex h-full flex-col overflow-hidden rounded-[22px] transition-transform duration-200 hover:-translate-y-0.5">
      {/* Edge-to-edge lush visual preview blending smoothly into card body */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[16/11] w-full overflow-hidden bg-gradient-to-br from-[#EFEAFE] via-[#E3EAFF] to-[#DCEBFF]"
      >
        <img
          src={product.thumbnail_url || '/images/hero-zarnix.jpg'}
          alt={product.title_ar}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white via-white/45 to-transparent" />

        {/* Corner status badge */}
        {product.is_unique_asset && product.is_sold ? (
          <span className="absolute top-2 right-2 rounded-full bg-[#17183F]/90 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md">
            {t.soldBadge}
          </span>
        ) : product.badge_label_ar ? (
          <span
            className={`absolute top-2 right-2 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-md ${badgeClass}`}
          >
            {product.badge_label_ar}
          </span>
        ) : discount > 0 ? (
          <span className="absolute top-2 right-2 rounded-full bg-[#FFBD35] px-2.5 py-0.5 text-[10px] font-bold text-[#17183F] shadow-md">
            {lang === 'en' ? `${discount}% ${t.discountLabel}` : `${t.discountLabel} ${discount}%`}
          </span>
        ) : product.is_best_seller ? (
          <span className="absolute top-2 right-2 rounded-full bg-gradient-to-l from-[#702BE8] to-[#984DFF] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md">
            {t.bestSellerBadge}
          </span>
        ) : null}

        {isExclusiveOneOfOne && !product.is_sold && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#17183F]/88 px-2 py-0.5 text-[9.5px] font-black text-[#FFCA45] shadow-md backdrop-blur-sm tabular-nums">
            <Crown className="h-2.5 w-2.5 shrink-0" />
            <span>{t.exclusiveBadge1of1}</span>
          </span>
        )}
      </Link>

      {/* Compact glass body matching reference proportions */}
      <div className="flex flex-1 flex-col px-2.5 pb-2.5 pt-1">
        <div className="flex items-center justify-between gap-1 text-[10px] mb-1">
          <span className="font-semibold text-[#656583] truncate">
            {deliveryShort}
            {choiceMeta.allowSetupChoice ? ` · ${t.availableWithSetup}` : ''}
          </span>
          {reviewsEnabled && product.reviews_count > 0 && (
            <span className="inline-flex items-center gap-0.5 font-bold text-[#17183F] tabular-nums shrink-0">
              <Star className="h-3 w-3 fill-[#FFBD35] text-[#FFBD35]" />
              {product.rating_avg.toFixed(1)}
              <span className="text-[#8A8AA6] font-normal">({product.reviews_count})</span>
            </span>
          )}
        </div>
        <div className="mb-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#5B24DC]/90">
          <Clock className="h-3 w-3 shrink-0" />
          <span className="truncate">{deliveryDuration}</span>
        </div>
        {isExclusiveOneOfOne && !product.is_sold && (
          <div className="mb-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full bg-[#FFF7E0] border border-[#F59E0B]/30 px-2 py-0.5 text-[9.5px] font-extrabold text-[#92400E]">
            <Crown className="h-2.5 w-2.5 shrink-0 text-[#D97706]" />
            <span className="truncate">{t.exclusiveCardLine}</span>
          </div>
        )}

        <Link href={`/products/${product.slug}`} className="block">
          <h3 className="text-[12.5px] sm:text-[13.5px] font-black leading-snug text-[#17183F] line-clamp-2 min-h-[2.25rem]">
            {product.title_ar}
          </h3>
        </Link>

        {/* Price row */}
        <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
          <span className="text-[15.5px] sm:text-[17px] font-black text-[#5B24DC]">
            {formatPrice(product.price_lyd)}
          </span>
          {product.original_price_lyd && product.original_price_lyd > product.price_lyd && (
            <span className="text-[10.5px] font-semibold text-[#8A8AA6] line-through">
              {formatPrice(product.original_price_lyd)}
            </span>
          )}
        </div>

        {/* Sleek glossy action pill */}
        <Link
          href={`/products/${product.slug}`}
          className="mt-2 flex min-h-[36px] sm:min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full z-btn-soft px-3 py-1.5 text-[11.5px] font-extrabold text-[#17183F] transition active:scale-[0.97] hover:text-[#4F20C7]"
        >
          <ShoppingCart className="h-3.5 w-3.5 text-[#5B24DC]" />
          <span className="whitespace-nowrap">{t.productDetails}</span>
        </Link>
      </div>
    </article>
  );
}
