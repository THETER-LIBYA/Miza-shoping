'use client';

import React from 'react';
import { Heart } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { ProductCard } from './product-card';

export function FavoritesTab() {
  const { products, favorites, setActiveTab, t } = useStore();
  const favProducts = products.filter((p) => favorites.includes(p.id));

  return (
    <div className="space-y-4 px-4 pb-8">
      <div>
        <h1 className="text-[22px] font-black text-[#17183F]">{t.favoritesTitle}</h1>
        <p className="mt-0.5 text-xs text-[#656583]">
          {t.favoritesSub}
        </p>
      </div>

      {favProducts.length === 0 ? (
        <div className="z-glass-card rounded-[26px] p-10 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-[#EFEAFE] text-[#E04868]">
            <Heart className="h-8 w-8" />
          </div>
          <h2 className="text-base font-black text-[#17183F]">{t.favoritesEmptyTitle}</h2>
          <p className="mt-1 text-xs text-[#656583]">
            {t.favoritesEmptySub}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className="mt-5 rounded-full z-btn-primary px-6 py-3 text-xs font-extrabold text-white"
          >
            {t.browseProducts}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {favProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
