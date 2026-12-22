'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useStore } from '@/context/store-context';

export function ZarnixLogo({
  showTagline = true,
  hideTaglineOnMobile = false,
  size = 'md',
}: {
  showTagline?: boolean;
  hideTaglineOnMobile?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgError, setImgError] = useState(false);
  const { storeSettings } = useStore();

  const rawName = storeSettings.store.name.trim();
  const dashSplit = rawName.split(/\s+[-–—]\s+/);
  const hasTwoParts = dashSplit.length === 2 && dashSplit[0] && dashSplit[1];
  const tagline = storeSettings.store.tagline_ar.trim();

  const boxSize =
    size === 'sm'
      ? 'h-8 w-8 rounded-[10px]'
      : size === 'lg'
        ? 'h-14 w-14 rounded-[18px]'
        : 'h-9 w-9 sm:h-10 sm:w-10 rounded-[12px]';

  const brandText =
    size === 'sm'
      ? 'text-[14px]'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-[15px] sm:text-[18px]';

  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 sm:gap-2.5 select-none">
      {/* Crafted MIZA brand monogram icon */}
      <span
        className={`relative shrink-0 overflow-hidden bg-white shadow-[0_6px_16px_-6px_rgba(79,32,199,0.28)] ring-1 ring-[#702BE8]/12 ${boxSize}`}
      >
        {!imgError ? (
          <Image
            src="/images/miza-logo-mark.jpg"
            alt={`شعار ${rawName}`}
            fill
            priority={size !== 'sm'}
            sizes="64px"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="object-cover scale-[1.72]"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#17183F] via-[#702BE8] to-[#3999F5] font-black text-white text-sm">
            M
          </span>
        )}
      </span>

      <span className="block min-w-0 leading-tight text-right" dir="rtl">
        <span
          className={`flex items-center gap-1 font-black tracking-tight whitespace-nowrap ${brandText}`}
        >
          {hasTwoParts ? (
            <>
              <span className="text-[#17183F]">{dashSplit[0]}</span>
              <span className="text-[#702BE8]/45 text-[0.82em]">·</span>
              <span className="text-[#702BE8]">{dashSplit[1]}</span>
            </>
          ) : (
            <span className="text-[#17183F] truncate">{rawName}</span>
          )}
        </span>
        {showTagline && tagline && (
          <span
            dir="rtl"
            className={`${
              hideTaglineOnMobile ? 'hidden sm:block' : 'block'
            } text-[10px] font-semibold text-[#656583] whitespace-nowrap mt-0.5 truncate`}
          >
            {tagline}
          </span>
        )}
      </span>
    </span>
  );
}
