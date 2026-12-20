import React from 'react';

export function ZarnixLogo({
  showTagline = true,
  size = 'md',
}: {
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const boxSize =
    size === 'sm' ? 'h-9 w-9 rounded-[11px]' : size === 'lg' ? 'h-14 w-14 rounded-[18px]' : 'h-11 w-11 rounded-[14px]';
  const handleSize =
    size === 'sm' ? 'h-2.5 w-4 -top-1.5 border-[2.5px]' : size === 'lg' ? 'h-4 w-7 -top-2.5 border-[4px]' : 'h-3 w-5 -top-2 border-[3px]';
  const zText = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-3xl' : 'text-2xl';
  const brandText = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-[21px]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      {/* 3D glossy shopping bag with M mark */}
      <span className="relative pt-1 shrink-0 inline-block">
        <span
          className={`block absolute left-1/2 -translate-x-1/2 rounded-t-full border-b-0 border-[#9C5CFF] ${handleSize}`}
        />
        <span
          className={`relative flex items-center justify-center bg-gradient-to-br from-[#A659FF] via-[#6F2BE8] to-[#3999F5] z-clay-icon ${boxSize}`}
        >
          <span
            className={`font-black leading-none text-white drop-shadow-[0_2px_4px_rgba(23,24,63,0.35)] ${zText}`}
          >
            M
          </span>
        </span>
      </span>

      <span className="block leading-tight text-right" dir="rtl">
        <span className={`font-extrabold tracking-tight whitespace-nowrap flex items-center gap-1.5 ${brandText}`}>
          <span className="text-[#17183F]">MIZA</span>
          <span className="text-[#702BE8]/45 font-black text-[0.8em]">-</span>
          <span className="text-[#702BE8]">ميزا شوب</span>
        </span>
        {showTagline && (
          <span
            dir="rtl"
            className="block text-[10px] font-medium text-[#656583] whitespace-nowrap mt-0.5"
          >
            كل ما تحتاجه في عالم التطبيقات والويب
          </span>
        )}
      </span>
    </span>
  );
}
