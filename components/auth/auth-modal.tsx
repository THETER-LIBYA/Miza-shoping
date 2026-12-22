'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Mail,
  ShieldAlert,
  Smartphone,
  UserRound,
  X,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';
import { loginWithBiometricPasskey } from '@/lib/biometrics-client';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    applySession,
    refreshUserData,
    accessToken,
    showToast,
    status,
  } = useStore();
  const [step, setStep] = useState<'phone' | 'otp' | 'profile'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Optional post-registration profile fields
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);

  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  if (!authModalOpen) return null;

  const resetAndClose = () => {
    setErrorMsg(null);
    setStep('phone');
    setOtpDigits(['', '', '', '', '', '']);
    setFullName('');
    setEmail('');
    setSessionToken(null);
    setAuthModalOpen(false);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ZarnixStore' },
        body: JSON.stringify({ phone: phoneInput }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        phone?: string;
        cooldown_seconds?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر إرسال رمز التحقق.');
        return;
      }
      setNormalizedPhone(data.phone || phoneInput);
      setOtpDigits(['', '', '', '', '', '']);
      setCooldown(data.cooldown_seconds ?? 60);
      setStep('otp');
      showToast('تم إرسال رمز التحقق عبر Resala SMS', 'success');
      window.setTimeout(() => inputsRef.current[0]?.focus(), 120);
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }
    const chars = clean.slice(0, 6 - index).split('');
    setOtpDigits((prev) => {
      const next = [...prev];
      chars.forEach((ch, offset) => {
        next[index + offset] = ch;
      });
      return next;
    });
    const nextIdx = Math.min(5, index + chars.length);
    inputsRef.current[nextIdx]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    pasted.split('').forEach((ch, i) => {
      next[i] = ch;
    });
    setOtpDigits(next);
    inputsRef.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setErrorMsg('يرجى إدخال الرمز المكون من 6 أرقام.');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ZarnixStore' },
        body: JSON.stringify({ phone: normalizedPhone || phoneInput, token: code }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        access_token?: string;
        is_new_user?: boolean;
        needs_profile_completion?: boolean;
        user?: { id: string; phone?: string; full_name?: string; email?: string };
        error?: string;
      };
      if (!res.ok || !data.access_token) {
        setErrorMsg(data.error || 'رمز التحقق غير صحيح أو منتهي الصلاحية.');
        return;
      }

      const sessionResult = await applySession(data.access_token, data.user?.id);
      const shouldAskProfile = Boolean(
        data.is_new_user || data.needs_profile_completion || sessionResult.profileIncomplete
      );

      if (shouldAskProfile) {
        setSessionToken(data.access_token);
        setNormalizedPhone(data.user?.phone || sessionResult.user?.phone || normalizedPhone || phoneInput);
        setFullName(data.user?.full_name || '');
        setEmail(data.user?.email || sessionResult.user?.email || '');
        setOtpDigits(['', '', '', '', '', '']);
        setErrorMsg(null);
        setStep('profile');
        window.setTimeout(() => nameInputRef.current?.focus(), 140);
        return;
      }

      showToast('مرحباً بك في MIZA - ميزا شوب', 'success');
      resetAndClose();
    } catch {
      setErrorMsg('حدث خطأ أثناء التحقق من الرمز.');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    setErrorMsg(null);
    setBioLoading(true);
    try {
      const result = await loginWithBiometricPasskey(phoneInput.trim() || undefined);
      if (!result.ok || !result.accessToken) {
        setErrorMsg(result.error || 'تعذر تسجيل الدخول بالبصمة.');
        return;
      }
      const sessionResult = await applySession(result.accessToken);
      if (sessionResult.profileIncomplete) {
        setSessionToken(result.accessToken);
        setNormalizedPhone(sessionResult.user?.phone || phoneInput);
        setFullName('');
        setEmail(sessionResult.user?.email || '');
        setErrorMsg(null);
        setStep('profile');
        window.setTimeout(() => nameInputRef.current?.focus(), 140);
        return;
      }
      showToast('تم تسجيل الدخول بالبصمة بنجاح', 'success');
      resetAndClose();
    } finally {
      setBioLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName && !trimmedEmail) {
      showToast('مرحباً بك في MIZA - ميزا شوب', 'success');
      resetAndClose();
      return;
    }

    setErrorMsg(null);
    setProfileSaving(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      const bearer = sessionToken || accessToken;
      if (bearer) {
        headers.Authorization = `Bearer ${bearer}`;
      }

      const payload: { full_name?: string; email?: string } = {};
      if (trimmedName) payload.full_name = trimmedName;
      if (trimmedEmail) payload.email = trimmedEmail;

      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'تعذر حفظ بياناتك حالياً. يمكنك المتابعة وإضافتها لاحقاً.');
        return;
      }

      await refreshUserData();
      showToast('تم حفظ بياناتك بنجاح، مرحباً بك في ميزا شوب', 'success');
      resetAndClose();
    } catch {
      setErrorMsg('حدث خطأ في الاتصال بالخادم. يمكنك تخطي هذه الخطوة الآن.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSkipProfile = () => {
    showToast('مرحباً بك في MIZA - ميزا شوب', 'success');
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#17183F]/50 backdrop-blur-sm sm:items-center p-0 sm:p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md rounded-t-[30px] sm:rounded-[30px] bg-gradient-to-b from-white to-[#F5F1FD] p-6 pb-8 shadow-2xl border border-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#DDD6F3] sm:hidden" />

        <div className="flex items-center justify-between mb-5">
          <ZarnixLogo size="sm" showTagline={false} />
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F0FC] text-[#656583] hover:text-[#17183F]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {step !== 'profile' && !status.resalaConfigured && (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#FEF3C7]/90 border border-[#F59E0B]/30 p-3 text-xs text-[#78350F]">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
            <p className="leading-relaxed">
              يتطلب إرسال رمز التحقق الفعلي إضافة <strong>RESALA_API_KEY</strong> في متغيرات البيئة
              على الخادم (واختيارياً اسم المرسل أو معرّف القالب). لن يتم محاكاة أي تسجيل دخول وهمي.
            </p>
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <h2 className="text-xl font-black text-[#17183F]">تسجيل الدخول برقم الهاتف</h2>
              <p className="mt-1 text-xs text-[#656583]">
                أدخل رقم هاتفك الليبي (ليبيانا أو المدار) لاستلام رمز تحقق SMS عبر Resala.
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-[#702BE8]/20 bg-white px-3 py-2 focus-within:border-[#702BE8] focus-within:ring-2 focus-within:ring-[#702BE8]/15">
              <Smartphone className="h-5 w-5 text-[#702BE8] shrink-0" />
              <input
                type="tel"
                dir="ltr"
                inputMode="numeric"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="91 234 5678"
                className="w-full bg-transparent py-2 text-base font-bold tracking-wider text-[#17183F] outline-none placeholder:text-[#A4A4BD] text-left"
              />
              <span
                dir="ltr"
                className="rounded-xl bg-[#EFEAFE] px-3 py-1.5 text-sm font-black text-[#4F20C7] shrink-0"
              >
                +218
              </span>
            </div>

            {errorMsg && (
              <p className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || bioLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>إرسال رمز التحقق</span>
            </button>

            <button
              type="button"
              disabled={loading || bioLoading}
              onClick={() => void handleBiometricLogin()}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#702BE8]/25 bg-white text-sm font-extrabold text-[#4F20C7] shadow-sm transition hover:bg-[#F7F4FE] active:scale-[0.98] disabled:opacity-60"
            >
              {bioLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-5 w-5 text-[#702BE8]" />
              )}
              <span>الدخول بالبصمة (Passkey)</span>
            </button>
          </form>
        ) : step === 'otp' ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#702BE8]"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span>تغيير رقم الهاتف</span>
            </button>

            <div>
              <h2 className="text-xl font-black text-[#17183F] flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#702BE8]" />
                <span>أدخل رمز التحقق</span>
              </h2>
              <p className="mt-1 text-xs text-[#656583]">
                تم إرسال رمز مكون من 6 أرقام إلى{' '}
                <span dir="ltr" className="font-bold text-[#17183F]">
                  {normalizedPhone}
                </span>
              </p>
            </div>

            {/* 6 OTP boxes strictly LTR */}
            <div dir="ltr" className="grid grid-cols-6 gap-2">
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    inputsRef.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  onPaste={handleOtpPaste}
                  className="h-14 w-full rounded-2xl border border-[#702BE8]/25 bg-white text-center text-xl font-black text-[#17183F] shadow-sm outline-none focus:border-[#702BE8] focus:ring-2 focus:ring-[#702BE8]/20 tabular-nums"
                />
              ))}
            </div>

            {errorMsg && (
              <p className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>تأكيد والدخول</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => void handleSendOtp()}
                className="text-xs font-bold text-[#702BE8] disabled:text-[#8A8AA6]"
              >
                {cooldown > 0
                  ? `إعادة إرسال الرمز بعد ${cooldown} ثانية`
                  : 'إعادة إرسال الرمز الآن'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E5F8F1] text-[#0E7A58]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-black text-[#17183F]">أكمل بياناتك (اختياري)</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#656583]">
                  تم تفعيل حسابك بنجاح! إضافة اسمك وبريدك الإلكتروني ليست إجبارية، لكنها تساعد على
                  ظهور بياناتك الصحيحة في الطلبات والفواتير وعند تسليم مشترياتك.
                </p>
              </div>
            </div>

            {normalizedPhone && (
              <div className="flex items-center justify-between rounded-2xl bg-[#EFEAFE]/70 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-[#4F20C7]">رقم الهاتف الموثّق</span>
                <span dir="ltr" className="font-black text-[#17183F] tabular-nums">
                  {normalizedPhone}
                </span>
              </div>
            )}

            <label className="block space-y-1.5 text-xs font-bold text-[#656583]">
              <span>الاسم الكامل (اختياري)</span>
              <div className="flex items-center gap-2 rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 focus-within:border-[#702BE8] focus-within:ring-2 focus-within:ring-[#702BE8]/15">
                <UserRound className="h-4 w-4 text-[#702BE8] shrink-0" />
                <input
                  ref={nameInputRef}
                  type="text"
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: محمد علي سالم"
                  className="w-full bg-transparent text-sm font-bold text-[#17183F] outline-none placeholder:text-[#A4A4BD]"
                />
              </div>
            </label>

            <label className="block space-y-1.5 text-xs font-bold text-[#656583]">
              <span>البريد الإلكتروني (اختياري)</span>
              <div className="flex items-center gap-2 rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 focus-within:border-[#702BE8] focus-within:ring-2 focus-within:ring-[#702BE8]/15">
                <Mail className="h-4 w-4 text-[#702BE8] shrink-0" />
                <input
                  type="email"
                  dir="ltr"
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-transparent text-sm font-bold text-[#17183F] outline-none placeholder:text-[#A4A4BD] text-left"
                />
              </div>
            </label>

            {errorMsg && (
              <p className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                {errorMsg}
              </p>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={profileSaving}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-60"
              >
                {profileSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>حفظ والمتابعة</span>
              </button>

              <button
                type="button"
                disabled={profileSaving}
                onClick={handleSkipProfile}
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-[#702BE8]/20 bg-white text-xs font-extrabold text-[#656583] transition hover:bg-[#F7F4FE] hover:text-[#17183F] disabled:opacity-60"
              >
                تخطي الآن، سأكملها لاحقاً
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
