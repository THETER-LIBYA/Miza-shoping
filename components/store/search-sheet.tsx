'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { getDeliveryTypeMeta } from '@/lib/format';

export function SearchSheet() {
  const { searchOpen, setSearchOpen, products, categories, storeSettings, formatPrice } = useStore();
  const reviewsEnabled = storeSettings.features.reviews_enabled;
  const [query, setQuery] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState<string>('all');
  const [onlyDiscount, setOnlyDiscount] = useState(false);
  const [onlyBestSeller, setOnlyBestSeller] = useState(false);
  const catalogMaxPrice = useMemo(() => {
    const highest = products.reduce((m, p) => Math.max(m, Number(p.price_lyd) || 0), 2000);
    return Math.max(2000, Math.ceil(highest / 500) * 500);
  }, [products]);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const effectiveMaxPrice = maxPrice ?? catalogMaxPrice;
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'rating'>('newest');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (deliveryFilter !== 'all' && p.delivery_type !== deliveryFilter) return false;
      if (onlyDiscount && !(p.original_price_lyd && p.original_price_lyd > p.price_lyd)) return false;
      if (onlyBestSeller && !p.is_best_seller) return false;
      if (p.price_lyd > effectiveMaxPrice) return false;
      if (!q) return true;
      const cat = categories.find((c) => c.id === p.category_id);
      return (
        p.title_ar.toLowerCase().includes(q) ||
        p.subtitle_ar.toLowerCase().includes(q) ||
        p.short_description_ar.toLowerCase().includes(q) ||
        (cat?.name_ar.toLowerCase().includes(q) ?? false)
      );
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price_lyd - b.price_lyd);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price_lyd - a.price_lyd);
    if (reviewsEnabled && sortBy === 'rating') return [...list].sort((a, b) => b.rating_avg - a.rating_avg);
    return list;
  }, [products, categories, query, deliveryFilter, onlyDiscount, onlyBestSeller, effectiveMaxPrice, sortBy, reviewsEnabled]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#17183F]/40 backdrop-blur-sm"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="mx-auto mt-0 flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-b-[28px] bg-[#F7F3FD] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Search Bar */}
        <div className="flex items-center gap-2.5 border-b border-[#702BE8]/10 bg-white px-4 py-3 pt-safe">
          <div className="flex flex-1 items-center gap-2 rounded-2xl bg-[#F4F0FC] px-3 py-2.5">
            <Search className="h-4 w-4 text-[#702BE8] shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن تطبيق، متجر، موقع، منظومة POS..."
              className="w-full bg-transparent text-sm font-medium text-[#17183F] outline-none placeholder:text-[#8A8AA6]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[#8A8AA6] hover:text-[#17183F]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="min-h-[42px] rounded-2xl px-3 text-sm font-bold text-[#4F20C7] hover:bg-[#EFEAFE]"
          >
            إغلاق
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-2 bg-white/85 px-4 py-2.5 border-b border-[#702BE8]/10">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <SlidersHorizontal className="h-4 w-4 text-[#702BE8] shrink-0" />
            {[
              { id: 'all', label: 'الكل' },
              { id: 'full_source_package', label: 'كود مصدري' },
              { id: 'installed_hosted', label: 'جاهز ومركب' },
              { id: 'existing_live_project', label: 'مشروع قائم' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setDeliveryFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                  deliveryFilter === f.id
                    ? 'bg-[#702BE8] text-white shadow-sm'
                    : 'bg-white text-[#656583] border border-[#702BE8]/15'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlyDiscount((v) => !v)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                onlyDiscount ? 'bg-[#FFBD35] text-[#17183F]' : 'bg-white text-[#656583] border border-[#702BE8]/15'
              }`}
            >
              الخصومات
            </button>
            <button
              type="button"
              onClick={() => setOnlyBestSeller((v) => !v)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                onlyBestSeller ? 'bg-[#17183F] text-white' : 'bg-white text-[#656583] border border-[#702BE8]/15'
              }`}
            >
              الأكثر مبيعاً
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 text-[11px] font-bold text-[#656583]">
            <label className="flex flex-1 items-center gap-2">
              <span className="shrink-0">السعر الأقصى: {formatPrice(effectiveMaxPrice)}</span>
              <input
                type="range"
                min={50}
                max={catalogMaxPrice}
                step={50}
                value={effectiveMaxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-full accent-[#702BE8]"
              />
            </label>
            <select
              value={!reviewsEnabled && sortBy === 'rating' ? 'newest' : sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc' | 'rating')}
              className="shrink-0 rounded-full border border-[#702BE8]/15 bg-white px-3 py-1 text-xs font-bold text-[#17183F] outline-none"
            >
              <option value="newest">الأحدث</option>
              <option value="price_asc">الأقل سعراً</option>
              <option value="price_desc">الأعلى سعراً</option>
              {reviewsEnabled && <option value="rating">الأعلى تقييماً</option>}
            </select>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {results.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-bold text-[#17183F]">لا توجد منتجات مطابقة لبحثك</p>
              <p className="mt-1 text-xs text-[#656583]">جرّب كلمات أخرى أو إزالة فلاتر التسليم.</p>
            </div>
          ) : (
            results.map((product) => (
              <Link
                key={product.id}
                href={`/products/${product.slug}`}
                onClick={() => setSearchOpen(false)}
                className="flex items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm border border-[#702BE8]/10 transition active:scale-[0.99]"
              >
                <img
                  src={product.thumbnail_url}
                  alt={product.title_ar}
                  referrerPolicy="no-referrer"
                  className="h-16 w-20 rounded-xl object-cover shrink-0 bg-[#EFEAFE]"
                />
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-extrabold text-[#17183F] truncate">
                    {product.title_ar}
                  </h4>
                  <p className="text-[11px] text-[#656583] truncate mt-0.5">
                    {getDeliveryTypeMeta(product.delivery_type).short_ar} · {product.subtitle_ar}
                  </p>
                  <p className="text-sm font-black text-[#5B24DC] mt-1 tabular-nums">
                    {formatPrice(product.price_lyd)}
                  </p>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
