'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';

export function AdminGateScreen({
  passcodeConfigured,
  onUnlocked,
}: {
  passcodeConfigured: boolean;
  onUnlocked: () => void;
}) {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setErrorMsg('يرجى إدخال كلمة مرور الإدارة.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/gate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
        },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'تعذر فتح بوابة الإدارة.');
        return;
      }
      setPasscode('');
      onUnlocked();
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم أثناء التحقق.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#062417] via-[#041910] to-[#020D08] px-4 py-10 text-white"
    >
      <div className="pointer-events-none absolute -top-28 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl" />

      <div className="relative w-full max-w-[400px] rounded-[28px] border border-emerald-500/20 bg-[#052014]/90 p-7 shadow-2xl shadow-black/50 backdrop-blur-md sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/20 bg-[#082E1E] shadow-inner">
          <ShoppingBag className="h-8 w-8 text-amber-400" strokeWidth={2.2} />
        </div>

        <div className="mt-5 text-center">
          <h1 className="text-2xl font-black tracking-tight text-white">
            بوابة إدارة MIZA Control
          </h1>
          <p className="mt-2 text-xs font-medium leading-relaxed text-emerald-300/80 sm:text-[13px]">
            أدخل كلمة مرور الإدارة للوصول إلى مركز التحكم الكامل.
          </p>
        </div>

        {!passcodeConfigured && (
          <div className="mt-5 flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p className="leading-relaxed">
              لم يتم ضبط متغير البيئة <span dir="ltr" className="font-mono font-bold">ADMIN_PASSCODE</span> على الخادم بعد. أضفه في إعدادات البيئة ثم أعد المحاولة.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="miza-admin-passcode"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-100"
            >
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              <span>كلمة مرور الإدارة</span>
            </label>

            <div className="relative flex items-center">
              <input
                id="miza-admin-passcode"
                type={showPasscode ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                autoFocus
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••"
                className="h-13 w-full rounded-2xl border border-emerald-500/25 bg-[#03140D] pl-11 pr-4 text-left text-base font-bold tracking-widest text-white placeholder:text-emerald-200/30 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="absolute left-3 flex h-8 w-8 items-center justify-center rounded-lg text-emerald-300/70 transition hover:bg-emerald-500/10 hover:text-white"
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#10B981] to-[#22C55E] text-sm font-black text-white shadow-lg shadow-emerald-900/40 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitting ? 'جارٍ التحقق...' : 'دخول لمركز التحكم'}</span>
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-emerald-400/80">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>بوابة إدارية معزولة ومحمية على الخادم</span>
        </div>
      </div>

      <Link
        href="/"
        className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300/75 transition hover:text-white"
      >
        <ArrowRight className="h-3.5 w-3.5" />
        <span>العودة لواجهة المتجر</span>
      </Link>
    </div>
  );
}
