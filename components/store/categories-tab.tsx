'use client';

import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { ProductCard } from './product-card';
import { ClayIconBox } from '@/components/ui/clay-icon';

export function CategoriesTab() {
  const {
    categories,
    products,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedDeliveryFilter,
    setSelectedDeliveryFilter,
  } = useStore();

  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');

  const filtered = useMemo(() => {
    let list = products.filter((p) => {
      if (selectedCategoryId && p.category_id !== selectedCategoryId) return false;
      if (selectedDeliveryFilter && p.delivery_type !== selectedDeliveryFilter) return false;
      return true;
    });
    if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.price_lyd - b.price_lyd);
    if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.price_lyd - a.price_lyd);
    return list;
  }, [products, selectedCategoryId, selectedDeliveryFilter, sortBy]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId]
  );

  return (
    <div className="space-y-4 px-4 pb-8">
      <div>
        <h1 className="text-[22px] font-black text-[#17183F]">
          {activeCategory ? activeCategory.name_ar : 'أقسام المتجر والحلول'}
        </h1>
        <p className="mt-0.5 text-xs text-[#656583]">
          {activeCategory?.description_ar || 'استعرض المنتجات حسب التصنيف أو نموذج التسليم'}
        </p>
      </div>

      {/* Category Tiles */}
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategoryId(null)}
          className={`shrink-0 rounded-[18px] px-4 py-3 text-xs font-extrabold transition ${
            selectedCategoryId === null
              ? 'z-btn-primary text-white'
              : 'z-category-tile text-[#17183F]'
          }`}
        >
          جميع الأقسام
        </button>
        {categories.map((cat) => {
          const active = selectedCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(active ? null : cat.id)}
              className={`shrink-0 flex items-center gap-2 rounded-[18px] px-3 py-2 text-xs font-extrabold transition ${
                active ? 'z-btn-primary text-white' : 'z-category-tile text-[#17183F]'
              }`}
            >
              <ClayIconBox name={cat.icon_key} from={cat.color_from} to={cat.color_to} size="sm" />
              <span className="whitespace-nowrap">{cat.name_ar}</span>
            </button>
          );
        })}
      </div>

      {/* Delivery Model Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        <SlidersHorizontal className="h-4 w-4 text-[#702BE8] shrink-0" />
        {[
          { id: null, label: 'كل أنواع التسليم' },
          { id: 'full_source_package', label: 'كود مصدري كامل' },
          { id: 'installed_hosted', label: 'منتج جاهز ومركب' },
          { id: 'existing_live_project', label: 'مشروع قائم للبيع' },
        ].map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => setSelectedDeliveryFilter(f.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
              selectedDeliveryFilter === f.id
                ? 'bg-[#17183F] text-white'
                : 'bg-white text-[#656583] border border-[#702BE8]/15'
            }`}
          >
            {f.label}
          </button>
        ))}

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'default' | 'price_asc' | 'price_desc')}
          className="mr-auto shrink-0 rounded-full border border-[#702BE8]/15 bg-white px-3 py-1.5 text-xs font-bold text-[#17183F] outline-none"
        >
          <option value="default">الترتيب الافتراضي</option>
          <option value="price_asc">الأقل سعراً</option>
          <option value="price_desc">الأعلى سعراً</option>
        </select>
      </div>

      {/* Products Grid */}
      {filtered.length === 0 ? (
        <div className="z-glass-card rounded-3xl p-10 text-center">
          <p className="text-sm font-extrabold text-[#17183F]">لا توجد منتجات ضمن هذا التصنيف حالياً</p>
          <p className="mt-1 text-xs text-[#656583]">جرّب اختيار قسم آخر أو إزالة فلتر نوع التسليم.</p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(null);
              setSelectedDeliveryFilter(null);
            }}
            className="mt-4 rounded-full z-btn-primary px-5 py-2.5 text-xs font-bold text-white"
          >
            عرض كل المنتجات
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
