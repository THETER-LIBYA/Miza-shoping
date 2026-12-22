'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Fingerprint, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { verifyBiometricStepUp } from '@/lib/biometrics-client';

export function BiometricLockOverlay() {
  const { user, accessToken, signOut, showToast } = useStore();
  const [lockEnabled, setLockEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkLockSetting = useCallback(async () => {
    if (!user) {
      setLockEnabled(false);
      setLocked(false);
      return;
    }
    const headers: Record<string, string> = { 'X-Requested-With': 'ZarnixStore' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      const [prefRes, devRes] = await Promise.all([
        fetch('/api/notifications/preferences', { credentials: 'include', headers }),
        fetch('/api/auth/passkey/devices', { credentials: 'include', headers }),
      ]);
      if (!prefRes.ok || !devRes.ok) return;
      const [prefData, devData] = (await Promise.all([
        prefRes.json(),
        devRes.json(),
      ])) as [
        { preferences?: { biometric_lock_enabled?: boolean } },
        { devices?: Array<{ id: string }> },
      ];
      const hasPasskeys = (devData.devices?.length ?? 0) > 0;
      const enabled = Boolean(prefData.preferences?.biometric_lock_enabled) && hasPasskeys;
      setLockEnabled(enabled);
      if (!enabled) setLocked(false);
    } catch {
      // silent fallback
    }
  }, [user, accessToken]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void checkLockSetting();
    }, 0);
    return () => window.clearTimeout(t);
  }, [checkLockSetting]);

  useEffect(() => {
    if (!lockEnabled || !user) return;
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt > 0) {
        if (Date.now() - hiddenAt > 3000) {
          setLocked(true);
          setError(null);
        }
        hiddenAt = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [lockEnabled, user]);

  if (!locked || !user) return null;

  const handleUnlock = async () => {
    setError(null);
    setVerifying(true);
    try {
      const res = await verifyBiometricStepUp('security', accessToken);
      if (res.ok) {
        setLocked(false);
        showToast('تم فتح التطبيق بالبصمة بنجاح', 'success');
      } else if (res.code === 'NO_PASSKEYS') {
        setLockEnabled(false);
        setLocked(false);
        showToast('لا توجد بصمة مسجلة حالياً؛ تم فتح التطبيق تلقائياً.', 'info');
      } else {
        setError(res.error || 'تعذر التحقق بالبصمة.');
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#17183F]/95 px-6 text-center text-white backdrop-blur-2xl"
    >
      <div className="w-full max-w-sm space-y-5 rounded-3xl border border-white/15 bg-white/10 p-7 shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/30 ring-4 ring-violet-400/20">
          <Fingerprint className="h-9 w-9 text-emerald-300" />
        </div>
        <div>
          <h2 className="text-xl font-black">التطبيق مقفل للحماية</h2>
          <p className="mt-1 text-xs text-white/75">
            أكّد هويتك بالبصمة لمتابعة استخدام حسابك ومحفظتك بأمان.
          </p>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={verifying}
          onClick={() => void handleUnlock()}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#702BE8] to-[#9844F8] px-5 text-sm font-extrabold text-white shadow-lg disabled:opacity-60"
        >
          {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          <span>فتح بالبصمة</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setLocked(false);
            void signOut();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-white/70 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );
}
