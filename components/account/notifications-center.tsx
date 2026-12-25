'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Loader2,
  MessageSquare,
  Package,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import type { NotificationItem, NotificationPreferences } from '@/types/zarnix';
import { formatArabicDate, isSafeHttpUrl } from '@/lib/format';
import {
  isIosNonStandaloneBrowser,
  playNotificationChime,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from '@/lib/biometrics-client';

const CATEGORIES = [
  { id: 'all', label: 'الكل', icon: Bell },
  { id: 'order', label: 'الطلبات', icon: Package },
  { id: 'wallet', label: 'المحفظة', icon: Wallet },
  { id: 'support', label: 'الدعم', icon: MessageSquare },
  { id: 'security', label: 'الأمان', icon: ShieldAlert },
  { id: 'promo', label: 'العروض', icon: Sparkles },
] as const;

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

function getCategoryStyle(category: string) {
  switch (category) {
    case 'order':
      return { bg: 'bg-blue-50 text-blue-700', label: 'طلب', Icon: Package };
    case 'wallet':
      return { bg: 'bg-emerald-50 text-emerald-700', label: 'محفظة', Icon: Wallet };
    case 'support':
      return { bg: 'bg-amber-50 text-amber-700', label: 'دعم فني', Icon: MessageSquare };
    case 'security':
      return { bg: 'bg-rose-50 text-rose-700', label: 'أمان', Icon: ShieldAlert };
    case 'promo':
      return { bg: 'bg-fuchsia-50 text-fuchsia-700', label: 'عرض', Icon: Sparkles };
    default:
      return { bg: 'bg-violet-50 text-violet-700', label: 'عام', Icon: Bell };
  }
}

export function NotificationsCenter() {
  const {
    user,
    accessToken,
    status,
    notifications,
    unreadNotifications,
    setAuthModalOpen,
    markNotificationRead,
    refreshUserData,
    showToast,
  } = useStore();

  const authHeaders = useCallback(
    (extra?: Record<string, string>) => {
      const h: Record<string, string> = { 'X-Requested-With': 'ZarnixStore', ...extra };
      if (accessToken) h.Authorization = `Bearer ${accessToken}`;
      return h;
    },
    [accessToken]
  );

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushActive, setPushActive] = useState(false);
  const [permStatus, setPermStatus] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const [pushErrorHint, setPushErrorHint] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPreferences = useCallback(async () => {
    if (!user) return;
    setPrefsLoading(true);
    try {
      const res = await fetch('/api/notifications/preferences', {
        credentials: 'include',
        headers: authHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as { preferences?: NotificationPreferences };
        if (data.preferences) setPrefs(data.preferences);
      }
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermStatus(Notification.permission);
      } else {
        setPermStatus('unsupported');
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        setPushActive(Boolean(sub));
      }
    } finally {
      setPrefsLoading(false);
    }
  }, [user, authHeaders]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadPreferences();
    }, 0);
    const onSwMessage = (event: MessageEvent) => {
      const msgType = event.data?.type;
      if (msgType === 'PUSH_SUBSCRIPTION_CHANGED' && status.vapidPublicKey && user) {
        void subscribeBrowserToPush(status.vapidPublicKey, accessToken).then(() =>
          void loadPreferences()
        );
      } else if (msgType === 'PUSH_RECEIVED' && user) {
        void refreshUserData();
      }
    };
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.clearTimeout(t);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [loadPreferences, status.vapidPublicKey, accessToken, user, refreshUserData]);

  const handleTogglePref = async (key: keyof NotificationPreferences) => {
    const nextVal = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await fetch('/api/notifications/preferences', {
        method: 'PATCH',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ [key]: nextVal }),
      });
      const data = (await res.json()) as { preferences?: NotificationPreferences; error?: string };
      if (!res.ok) {
        setPrefs((prev) => ({ ...prev, [key]: !nextVal }));
        showToast(data.error || 'تعذر حفظ التفضيل.', 'error');
        return;
      }
      if (data.preferences) setPrefs(data.preferences);
      showToast('تم تحديث إعدادات الإشعارات', 'success');
    } catch {
      setPrefs((prev) => ({ ...prev, [key]: !nextVal }));
      showToast('حدث خطأ في الاتصال بالخادم.', 'error');
    }
  };

  const handleEnablePush = async () => {
    setPushErrorHint(null);
    if (!status.vapidPublicKey) {
      const msg = 'مفاتيح الإشعارات الفورية (VAPID) غير مضافة على الخادم بعد.';
      setPushErrorHint(msg);
      showToast(msg, 'info');
      return;
    }
    setPushBusy(true);
    try {
      const result = await subscribeBrowserToPush(status.vapidPublicKey, accessToken);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermStatus(Notification.permission);
      }
      if (result.ok) {
        setPushActive(true);
        setPushErrorHint(null);
        showToast('تم تفعيل الإشعارات الفورية على هذا الجهاز بنجاح', 'success');
        if (prefs.sound_enabled) playNotificationChime();
      } else {
        const msg = result.error || 'تعذر تفعيل الإشعارات الفورية.';
        setPushErrorHint(msg);
        showToast(msg, 'error');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      await unsubscribeBrowserFromPush(accessToken);
      setPushActive(false);
      setPushErrorHint(null);
      showToast('تم إيقاف الإشعارات الفورية لهذا الجهاز', 'info');
    } finally {
      setPushBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyId('all');
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        await refreshUserData();
        showToast('تم تعليم جميع الإشعارات كمقروءة', 'success');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClearRead = async () => {
    setBusyId('clear');
    try {
      const res = await fetch('/api/notifications?clear_read=1', {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      if (res.ok) {
        await refreshUserData();
        showToast('تم حذف الإشعارات المقروءة', 'info');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOne = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/notifications?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      if (res.ok) {
        await refreshUserData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyDelivery = async () => {
    setTesting(true);
    try {
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pushConfigured?: boolean;
        push?: { sent?: number; failed?: number; totalDevices?: number };
      };
      if (!res.ok) {
        showToast(data.error || 'تعذر التحقق من جاهزية التنبيهات.', 'error');
        return;
      }
      if (prefs.sound_enabled) playNotificationChime();
      await refreshUserData();
      const sent = data.push?.sent ?? 0;
      const total = data.push?.totalDevices ?? 0;
      if (sent > 0) {
        showToast(`تم التأكيد بنجاح: وصل الإشعار إلى حسابك وإلى ${sent} جهاز عبر الخلفية`, 'success');
      } else if (!data.pushConfigured) {
        showToast('تم حفظ الإشعار في حسابك، لكن خدمة إشعارات الخلفية غير مفعّلة على الخادم بعد.', 'info');
      } else if (total === 0) {
        showToast('وصل الإشعار داخل التطبيق. اضغط "تفعيل الآن" بالأعلى لاستلامه حتى عند إغلاق التطبيق.', 'info');
      } else {
        showToast('وصل الإشعار داخل التطبيق، لكن فشل الإرسال الخارجي للجهاز. أعد تفعيل الإشعارات.', 'error');
      }
    } finally {
      setTesting(false);
    }
  };

  if (!user) {
    return (
      <div className="z-glass-card rounded-[26px] p-8 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFEAFE] text-[#702BE8]">
          <BellRing className="h-7 w-7" />
        </div>
        <h2 className="text-base font-black text-[#17183F]">مركز الإشعارات الفورية</h2>
        <p className="mt-1 text-xs text-[#656583]">
          سجّل دخولك لاستلام تنبيهات الطلبات والمحفظة وتنبيهات الأمان لحظياً على هاتفك.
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

  const filtered: NotificationItem[] =
    selectedCategory === 'all'
      ? notifications
      : notifications.filter((n) => n.category === selectedCategory);

  return (
    <div className="space-y-4">
      {/* Header card */}
      <div className="z-glass-card rounded-[24px] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-[#17183F] flex items-center gap-2">
              <BellRing className="h-5 w-5 text-[#702BE8]" />
              <span>مركز الإشعارات</span>
              {unreadNotifications > 0 && (
                <span className="rounded-full bg-[#EF4444] px-2 py-0.5 text-[10px] font-black text-white tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </h2>
            <p className="text-[11px] text-[#656583]">
              تحديثات لحظية للطلبات والمحفظة وتنبيهات الأمان عبر إشعارات الجهاز
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPrefs((prev) => !prev)}
            className={`flex h-10 w-10 items-center justify-center rounded-2xl border transition ${
              showPrefs
                ? 'bg-[#702BE8] text-white border-[#702BE8]'
                : 'bg-white text-[#17183F] border-[#702BE8]/15'
            }`}
            aria-label="إعدادات الإشعارات"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Web Push Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F4F0FC] px-3.5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                pushActive ? 'bg-emerald-100 text-emerald-700' : 'bg-white text-[#702BE8]'
              }`}
            >
              {pushActive ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#17183F]">
                {pushActive ? 'الإشعارات الفورية مفعّلة على جهازك' : 'فعّل إشعارات الجهاز الفورية'}
              </p>
              <p className="text-[10px] text-[#656583]">
                {status.pushConfigured
                  ? 'تصلك تنبيهات الدفع والأمان حتى عند إغلاق التطبيق'
                  : 'سيتم تفعيل تنبيهات الخلفية فور جاهزية خدمة الإشعارات'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pushActive ? (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleDisablePush()}
                className="rounded-xl bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#B91C1C] border border-rose-200"
              >
                {pushBusy ? '...' : 'إيقاف'}
              </button>
            ) : (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleEnablePush()}
                className="rounded-xl bg-[#702BE8] px-3.5 py-1.5 text-[11px] font-bold text-white"
              >
                {pushBusy ? 'جارٍ التفعيل...' : 'تفعيل الآن'}
              </button>
            )}
          </div>
          {(pushErrorHint || permStatus === 'denied' || isIosNonStandaloneBrowser()) && !pushActive && (
            <div className="w-full rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[10.5px] font-semibold leading-relaxed text-amber-900">
              {pushErrorHint ||
                (permStatus === 'denied'
                  ? 'تم حظر إذن الإشعارات لهذا الموقع في متصفحك. اضغط أيقونة الإعدادات/القفل بجانب رابط zarkon.ly ثم اسمح بالإشعارات وأعد المحاولة.'
                  : 'على iPhone/iPad: اضغط زر المشاركة ثم "إضافة إلى الشاشة الرئيسية" وافتح التطبيق لتفعيل الإشعارات الفورية.')}
            </div>
          )}
        </div>

        {/* Preferences Drawer */}
        {showPrefs && (
          <div className="rounded-2xl border border-[#702BE8]/15 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black text-[#17183F]">تخصيص التنبيهات</p>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleVerifyDelivery()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#F4F0FC] px-2.5 py-1 text-[10.5px] font-bold text-[#4F20C7] hover:bg-[#EAE0FF] disabled:opacity-60"
              >
                {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                <span>التحقق من وصول التنبيهات</span>
              </button>
            </div>
            {prefsLoading ? (
              <div className="py-4 text-center text-xs text-[#656583]">جارٍ التحميل...</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    ['orders_enabled', 'تحديثات الطلبات والتسليم'],
                    ['wallet_enabled', 'عمليات المحفظة والشحن'],
                    ['security_enabled', 'تنبيهات الأمان والدخول'],
                    ['promos_enabled', 'العروض والتحديثات الجديدة'],
                    ['sound_enabled', 'صوت الإشعار داخل التطبيق'],
                    ['vibration_enabled', 'الاهتزاز عند وصول تنبيه'],
                  ] as Array<[keyof NotificationPreferences, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void handleTogglePref(key)}
                    className="flex items-center justify-between rounded-xl bg-[#F7F4FE] px-3 py-2.5 text-right"
                  >
                    <span className="text-[11px] font-bold text-[#17183F]">{label}</span>
                    <span
                      className={`h-5 w-9 rounded-full p-0.5 transition ${
                        prefs[key] ? 'bg-[#702BE8]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 rounded-full bg-white shadow transition ${
                          prefs[key] ? '-translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Filter Chips & Bulk Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                    active
                      ? 'bg-[#702BE8] text-white'
                      : 'bg-white text-[#656583] border border-[#702BE8]/15'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {unreadNotifications > 0 && (
              <button
                type="button"
                disabled={busyId === 'all'}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4F20C7]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>قراءة الكل</span>
              </button>
            )}
            {notifications.some((n) => n.is_read) && (
              <button
                type="button"
                disabled={busyId === 'clear'}
                onClick={() => void handleClearRead()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#B91C1C]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>مسح المقروء</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="z-glass-card rounded-[24px] p-8 text-center">
            <Bell className="mx-auto h-9 w-9 text-[#A798E8]" />
            <p className="mt-2 text-xs font-bold text-[#17183F]">لا توجد إشعارات ضمن هذا التصنيف.</p>
          </div>
        ) : (
          filtered.map((n) => {
            const meta = getCategoryStyle(n.category);
            const Icon = meta.Icon;
            return (
              <div
                key={n.id}
                className={`rounded-[22px] border p-3.5 transition ${
                  n.is_read
                    ? 'bg-white/75 border-[#702BE8]/10'
                    : 'bg-[#F1ECFE] border-[#702BE8]/30 shadow-sm'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.bg}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.is_read) void markNotificationRead(n.id);
                      if (n.action_href && (n.action_href.startsWith('/') || isSafeHttpUrl(n.action_href))) {
                        window.location.assign(n.action_href);
                      }
                    }}
                    className="min-w-0 flex-1 text-right"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-black text-[#17183F]">{n.title_ar}</p>
                      {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-[#702BE8]" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#656583]">{n.body_ar}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[#8A8AA6]">
                      <span>{meta.label}</span>
                      <span>•</span>
                      <span>{formatArabicDate(n.created_at)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === n.id}
                    onClick={() => void handleDeleteOne(n.id)}
                    aria-label="حذف الإشعار"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
