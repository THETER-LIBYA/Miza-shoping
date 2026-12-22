'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Fingerprint,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import type { NotificationPreferences, PasskeyDevice } from '@/types/zarnix';
import {
  checkBiometricSupport,
  registerBiometricPasskey,
  verifyBiometricStepUp,
} from '@/lib/biometrics-client';
import { formatArabicDate } from '@/lib/format';

const DEFAULT_PREFS: NotificationPreferences = {
  push_enabled: true,
  orders_enabled: true,
  wallet_enabled: true,
  security_enabled: true,
  promos_enabled: true,
  sound_enabled: true,
  vibration_enabled: true,
  biometric_lock_enabled: false,
  require_biometric_for_wallet: false,
  require_biometric_for_admin: false,
};

export function SecurityCenterPanel() {
  const { user, accessToken, setAuthModalOpen, showToast } = useStore();
  const [devices, setDevices] = useState<PasskeyDevice[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [testingStepUp, setTestingStepUp] = useState(false);
  const [deviceLabel, setDeviceLabel] = useState('');
  const [support, setSupport] = useState<{ supported: boolean; platformAvailable: boolean }>({
    supported: false,
    platformAvailable: false,
  });

  const authHeaders = useCallback(
    (extra?: Record<string, string>) => {
      const h: Record<string, string> = { 'X-Requested-With': 'ZarnixStore', ...extra };
      if (accessToken) h.Authorization = `Bearer ${accessToken}`;
      return h;
    },
    [accessToken]
  );

  const loadSecurityData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [sup, devRes, prefRes] = await Promise.all([
        checkBiometricSupport(),
        fetch('/api/auth/passkey/devices', {
          credentials: 'include',
          headers: authHeaders(),
        }),
        fetch('/api/notifications/preferences', {
          credentials: 'include',
          headers: authHeaders(),
        }),
      ]);
      setSupport(sup);
      if (devRes.ok) {
        const d = (await devRes.json()) as { devices?: PasskeyDevice[]; needsMigration?: boolean };
        setDevices(d.devices ?? []);
        setNeedsMigration(Boolean(d.needsMigration));
      }
      if (prefRes.ok) {
        const p = (await prefRes.json()) as { preferences?: NotificationPreferences };
        if (p.preferences) setPrefs(p.preferences);
      }
    } finally {
      setLoading(false);
    }
  }, [user, authHeaders]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadSecurityData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadSecurityData]);

  const handleEnroll = async () => {
    setRegistering(true);
    try {
      const res = await registerBiometricPasskey(deviceLabel.trim() || undefined, accessToken);
      if (!res.ok) {
        showToast(res.error || 'تعذر تسجيل البصمة.', 'error');
        return;
      }
      setDeviceLabel('');
      showToast('تم ربط البصمة بجهازك بنجاح', 'success');
      await loadSecurityData();
    } finally {
      setRegistering(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch(`/api/auth/passkey/devices?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      showToast('تم إلغاء الجهاز الموثوق بنجاح', 'info');
      await loadSecurityData();
    } else {
      showToast('تعذر إلغاء الجهاز.', 'error');
    }
  };

  const handleToggle = async (key: 'biometric_lock_enabled' | 'require_biometric_for_wallet') => {
    if (!prefs[key] && devices.length === 0) {
      showToast('أضف جهاز بصمة واحد على الأقل أولاً.', 'error');
      return;
    }
    const nextVal = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: nextVal }));
    const res = await fetch('/api/notifications/preferences', {
      method: 'PATCH',
      credentials: 'include',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ [key]: nextVal }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      preferences?: NotificationPreferences;
      error?: string;
    };
    if (!res.ok) {
      setPrefs((prev) => ({ ...prev, [key]: !nextVal }));
      showToast(data.error || 'تعذر تحديث إعداد الحماية.', 'error');
      return;
    }
    if (data.preferences) setPrefs(data.preferences);
    showToast('تم حفظ إعداد الحماية بالبصمة', 'success');
  };

  const handleTestStepUp = async () => {
    setTestingStepUp(true);
    try {
      const res = await verifyBiometricStepUp('security', accessToken);
      if (res.ok) {
        showToast('تم التحقق من هويتك بالبصمة بنجاح', 'success');
      } else {
        showToast(res.error || 'فشل التحقق بالبصمة.', 'error');
      }
    } finally {
      setTestingStepUp(false);
    }
  };

  if (!user) {
    return (
      <div className="z-glass-card rounded-[26px] p-8 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFEAFE] text-[#702BE8]">
          <Fingerprint className="h-7 w-7" />
        </div>
        <h2 className="text-base font-black text-[#17183F]">الأمان والحماية بالبصمة</h2>
        <p className="mt-1 text-xs text-[#656583]">
          سجّل دخولك لتفعيل الدخول بالبصمة وقفل التطبيق وحماية عمليات المحفظة.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="mt-4 rounded-full z-btn-primary px-6 py-2.5 text-xs font-extrabold text-white"
        >
          تسجيل الدخول
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-[26px] bg-gradient-to-l from-[#17183F] via-[#2B1F68] to-[#5B24DC] p-5 text-white shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
              <span>حماية عالية بدون تخزين محلي</span>
            </div>
            <h2 className="mt-3 text-lg font-black">مركز الأمان والبصمة</h2>
            <p className="mt-1 text-xs text-white/80 leading-relaxed">
              تتم إدارة جلستك عبر ملفات تعريف ارتباط مشفرة وآمنة دون حفظ أي مفاتيح أو أرصدة داخل
              المتصفح.
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <Fingerprint className="h-7 w-7 text-emerald-300" />
          </div>
        </div>
      </div>

      {/* Enroll new passkey */}
      <div className="z-glass-card rounded-[24px] p-4 space-y-3">
        <h3 className="text-sm font-black text-[#17183F] flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#702BE8]" />
          <span>إضافة بصمة / جهاز موثوق (Face ID / Touch ID)</span>
        </h3>
        {needsMigration && (
          <p className="rounded-xl bg-rose-50 p-3 text-[11px] font-bold text-rose-800">
            جداول البصمة غير جاهزة في قاعدة البيانات بعد. تأكد من تنفيذ جميع ملفات الترحيل SQL.
          </p>
        )}
        {!support.supported && (
          <p className="rounded-xl bg-amber-50 p-3 text-[11px] font-bold text-amber-800">
            متصفحك الحالي لا يدعم مفاتيح المرور البيومترية (WebAuthn). جرّب متصفحاً حديثاً عبر HTTPS.
          </p>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={deviceLabel}
            onChange={(e) => setDeviceLabel(e.target.value)}
            placeholder="اسم الجهاز (مثال: هاتفي الشخصي)"
            className="flex-1 rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 text-xs font-bold text-[#17183F] outline-none focus:border-[#702BE8]"
          />
          <button
            type="button"
            disabled={registering || !support.supported}
            onClick={() => void handleEnroll()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl z-btn-primary px-5 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
          >
            {registering ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            <span>تفعيل البصمة الآن</span>
          </button>
        </div>
      </div>

      {/* Biometric protection toggles */}
      <div className="z-glass-card rounded-[24px] p-4 space-y-3">
        <h3 className="text-sm font-black text-[#17183F]">قواعد الحماية البيومترية</h3>
        <button
          type="button"
          onClick={() => void handleToggle('biometric_lock_enabled')}
          className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#F7F4FE] p-3.5 text-right"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#702BE8]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-black text-[#17183F]">قفل التطبيق بالبصمة عند العودة</p>
              <p className="text-[11px] text-[#656583]">يطلب البصمة تلقائياً عند العودة للتطبيق</p>
            </div>
          </div>
          <span
            className={`h-6 w-11 rounded-full p-0.5 transition ${
              prefs.biometric_lock_enabled ? 'bg-[#702BE8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition ${
                prefs.biometric_lock_enabled ? '-translate-x-5' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleToggle('require_biometric_for_wallet')}
          className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#F7F4FE] p-3.5 text-right"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-emerald-600">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-black text-[#17183F]">تأكيد عمليات المحفظة بالبصمة</p>
              <p className="text-[11px] text-[#656583]">
                تحقق إلزامي على الخادم قبل أي عملية شراء من الرصيد
              </p>
            </div>
          </div>
          <span
            className={`h-6 w-11 rounded-full p-0.5 transition ${
              prefs.require_biometric_for_wallet ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition ${
                prefs.require_biometric_for_wallet ? '-translate-x-5' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        {devices.length > 0 && (
          <button
            type="button"
            disabled={testingStepUp}
            onClick={() => void handleTestStepUp()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#702BE8]/20 bg-white py-2.5 text-xs font-extrabold text-[#4F20C7]"
          >
            {testingStepUp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>اختبار التحقق بالبصمة الآن</span>
          </button>
        )}
      </div>

      {/* Trusted devices list */}
      <div className="z-glass-card rounded-[24px] p-4 space-y-3">
        <h3 className="text-sm font-black text-[#17183F]">الأجهزة الموثوقة ({devices.length})</h3>
        {loading ? (
          <div className="py-6 text-center text-xs text-[#656583]">جارٍ تحميل الأجهزة...</div>
        ) : devices.length === 0 ? (
          <p className="rounded-2xl bg-[#F7F4FE] p-4 text-center text-xs text-[#656583]">
            لا توجد بصمات مسجلة بعد. أضف جهازك الأول لحماية حسابك ومحفظتك.
          </p>
        ) : (
          <div className="space-y-2">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#702BE8]/10 bg-white p-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFE] text-[#702BE8]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black text-[#17183F]">{d.device_name}</p>
                    <p className="text-[10px] text-[#656583]">
                      أُضيف في {formatArabicDate(d.created_at)}
                      {d.last_used_at ? ` • آخر استخدام: ${formatArabicDate(d.last_used_at)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevoke(d.id)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                  aria-label="إلغاء الجهاز"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
