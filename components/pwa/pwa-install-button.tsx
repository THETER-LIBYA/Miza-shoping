'use client';

import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/use-pwa-install';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (!isInstallable && !isIOS) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowIOSGuide(true);
          }
        }}
        className={
          compact
            ? 'flex items-center gap-1.5 rounded-full bg-[#EFEAFE] px-3 py-2 text-xs font-bold text-[#4F20C7] transition active:scale-95 whitespace-nowrap shrink-0'
            : 'flex w-full items-center justify-between rounded-2xl bg-gradient-to-l from-[#702BE8] to-[#3999F5] p-4 text-white shadow-lg shadow-[#702BE8]/25 transition active:scale-[0.98]'
        }
      >
        <span className="flex items-center gap-2.5">
          <span
            className={
              compact
                ? 'inline-flex'
                : 'flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm'
            }
          >
            {compact ? (
              <Download className="h-3.5 w-3.5" />
            ) : (
              <Smartphone className="h-5 w-5" />
            )}
          </span>
          <span className="block text-right">
            <span className={compact ? 'block text-xs font-bold' : 'block text-sm font-bold'}>
              {compact ? 'تثبيت التطبيق' : 'ثبّت تطبيق MIZA - ميزا شوب'}
            </span>
            {!compact && (
              <span className="block text-xs text-white/85">
                وصول أسرع بملء الشاشة كتطبيق هاتف حقيقي
              </span>
            )}
          </span>
        </span>
        {!compact && <Download className="h-5 w-5 opacity-90" />}
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#17183F]/45 backdrop-blur-sm p-4 sm:items-center"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-extrabold text-[#17183F]">
                تثبيت التطبيق على iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F0FC] text-[#656583]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="space-y-3 text-sm text-[#656583] leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFEAFE] text-xs font-bold text-[#702BE8]">
                  1
                </span>
                <span>
                  اضغط على زر <strong className="text-[#17183F]">مشاركة (Share)</strong>{' '}
                  <Share className="inline h-3.5 w-3.5 text-[#3999F5]" /> في شريط Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFEAFE] text-xs font-bold text-[#702BE8]">
                  2
                </span>
                <span>
                  اختر <strong className="text-[#17183F]">إضافة إلى الشاشة الرئيسية</strong>{' '}
                  ثم اضغط <strong className="text-[#17183F]">إضافة</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-2xl z-btn-primary py-3 text-sm font-bold text-white"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
