'use client';

import React from 'react';
import Link from 'next/link';
import { Star, ShoppingCart } from 'lucide-react';
import type { Product } from '@/types/zarnix';
import { calcDiscountPercent, formatLYD, getDeliveryTypeMeta } from '@/lib/format';

const BADGE_TONES: Record<string, string> = {
  purple: 'bg-gradient-to-l from-[#702BE8] to-[#984DFF] text-white',
  green: 'bg-gradient-to-l from-[#10B981] to-[#1DBB87] text-white',
  gold: 'bg-gradient-to-l from-[#F59E0B] to-[#FFBD35] text-[#17183F]',
  blue: 'bg-gradient-to-l from-[#2563EB] to-[#3999F5] text-white',
  violet: 'bg-gradient-to-l from-[#6D28D9] to-[#8B5CF6] text-white',
};

export function ProductCard({ product }: { product: Product }) {
  const discount = calcDiscountPercent(product.price_lyd, product.original_price_lyd);
  const badgeClass = BADGE_TONES[product.badge_tone ?? 'purple'] ?? BADGE_TONES.purple;
  const deliveryMeta = getDeliveryTypeMeta(product.delivery_type);

  return (
    <article className="z-product-card group relative flex h-full flex-col overflow-hidden rounded-[22px] p-2.5 transition-transform duration-200 hover:-translate-y-0.5">
      {/* Large visual preview frame */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-gradient-to-br from-[#EFEAFE] via-[#E3EAFF] to-[#DCEBFF]"
      >
        <img
          src={product.thumbnail_url || '/images/hero-zarnix.jpg'}
          alt={product.title_ar}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17183F]/15 via-transparent to-transparent" />

        {/* Corner status badge */}
        {product.is_unique_asset && product.is_sold ? (
          <span className="absolute top-2 left-2 rounded-full bg-[#17183F]/90 px-2.5 py-1 text-[10px] font-bold text-white shadow-md">
            تم البيع
          </span>
        ) : product.badge_label_ar ? (
          <span
            className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-[10px] font-bold shadow-md ${badgeClass}`}
          >
            {product.badge_label_ar}
          </span>
        ) : discount > 0 ? (
          <span className="absolute top-2 left-2 rounded-full bg-[#FFBD35] px-2.5 py-1 text-[10px] font-bold text-[#17183F] shadow-md">
            خصم {discount}%
          </span>
        ) : null}
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col pt-2.5 px-0.5">
        <div className="flex items-center justify-between gap-1 mb-1">
          <span className="text-[10px] font-semibold text-[#656583] truncate">
            {deliveryMeta.short_ar}
          </span>
          {product.reviews_count > 0 ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#17183F] tabular-nums shrink-0">
              <Star className="h-3 w-3 fill-[#FFBD35] text-[#FFBD35]" />
              {product.rating_avg.toFixed(1)}
              <span className="text-[#656583] font-normal">({product.reviews_count})</span>
            </span>
          ) : (
            <span className="text-[10px] font-medium text-[#702BE8]/80 shrink-0">
              {product.instant_delivery ? 'تسليم رقمي' : 'تجهيز وإشراف'}
            </span>
          )}
        </div>

        <Link href={`/products/${product.slug}`} className="block">
          <h3 className="text-[13px] font-extrabold leading-snug text-[#17183F] line-clamp-2 min-h-[2.4rem]">
            {product.title_ar}
          </h3>
        </Link>

        {/* Price row */}
        <div className="mt-2 flex items-baseline gap-2 tabular-nums">
          <span className="text-[16px] font-black text-[#5B24DC]">
            {formatLYD(product.price_lyd)}
          </span>
          {product.original_price_lyd && product.original_price_lyd > product.price_lyd && (
            <span className="text-[11px] font-semibold text-[#8A8AA6] line-through">
              {formatLYD(product.original_price_lyd)}
            </span>
          )}
        </div>

        {/* Action button matching reference pill style */}
        <Link
          href={`/products/${product.slug}`}
          className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full z-btn-soft px-3 py-2 text-[12px] font-extrabold text-[#17183F] transition active:scale-[0.97] hover:text-[#4F20C7]"
        >
          <ShoppingCart className="h-3.5 w-3.5 text-[#5B24DC]" />
          <span className="whitespace-nowrap">تفاصيل المنتج</span>
        </Link>
      </div>
    </article>
  );
}
