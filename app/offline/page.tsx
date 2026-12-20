'use client';

import { RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';
import Link from 'next/link';

export default function OfflinePage() {
  return (
    <main
      dir="rtl"
      className="flex min-h-screen flex-col items-center justify-center bg-[#F4F0FC] px-5 py-10 text-center"
    >
      <div className="w-full max-w-md rounded-3xl border border-violet-200/80 bg-white/95 p-8 shadow-xl shadow-violet-900/10">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
          <WifiOff className="h-8 w-8" />
        </div>
        <h1 className="mb-2 text-2xl font-black text-slate-900">لا يوجد اتصال بالإنترنت</h1>
        <p className="mb-6 text-sm leading-7 text-slate-600">
          يبدو أنك غير متصل بالشبكة حالياً. لحماية حسابك ومحفظتك، لا يتم تخزين أي بيانات مالية أو
          خاصة محلياً داخل المتصفح.
        </p>

        <div className="mb-6 flex items-center justify-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>بياناتك المالية وجلساتك محمية بالكامل على الخادم</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#702BE8] to-[#9844F8] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:opacity-95"
          >
            <RefreshCw className="h-4 w-4" />
            <span>إعادة المحاولة</span>
          </button>
          <Link
            href="/"
            className="flex flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    </main>
  );
}
