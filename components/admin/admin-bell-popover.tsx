'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2,
  AlertCircle,
  Bell,
  BellRing,
  CheckCheck,
  CreditCard,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { playNotificationChime, subscribeBrowserToPush } from '@/lib/biometrics-client';
import { formatArabicDate } from '@/lib/format';
import { adminHeaders, type AdminTab } from './admin-types';

interface StaffNotificationItem {
  id: string;
  title_ar: string;
  body_ar: string;
  category: string;
  action_href?: string | null;
  is_read: boolean;
  created_at: string;
}

interface LiveActionAlert {
  id: string;
  kind: 'order' | 'ticket' | 'deposit';
  title_ar: string;
  body_ar: string;
  tab: AdminTab;
  created_at: string;
}

const MUTE_KEY = 'miza_admin_bell_mute';

function targetTabForNotification(item: StaffNotificationItem): AdminTab {
  const cat = item.category;
  const href = item.action_href || '';
  if (cat === 'order' || href.includes('orders')) return 'orders';
  if (href.includes('tab=usdt') || href.includes('usdt')) return 'usdt';
  if (cat === 'wallet' || href.includes('payments') || href.includes('wallet')) return 'payments';
  if (href.includes('live-chat')) return 'live-chat';
  if (cat === 'support' || href.includes('reviews') || href.includes('ticket')) return 'reviews';
  if (cat === 'security') return 'security';
  return 'notifications';
}

function CategoryIcon({ category }: { category: string }) {
  if (category === 'order') return <ShoppingBag className="h-3.5 w-3.5 text-sky-600" />;
  if (category === 'wallet' || category === 'deposit') {
    return <Wallet className="h-3.5 w-3.5 text-emerald-600" />;
  }
  if (category === 'support' || category === 'ticket') {
    return <MessageSquare className="h-3.5 w-3.5 text-amber-600" />;
  }
  if (category === 'security') return <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />;
  if (category === 'promo') return <CreditCard className="h-3.5 w-3.5 text-[#702BE8]" />;
  return <Bell className="h-3.5 w-3.5 text-[#702BE8]" />;
}

export function AdminBellPopover({
  accessToken,
  isStaffReady,
  vapidPublicKey,
  onNavigate,
  onNewAlert,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  vapidPublicKey?: string | null;
  onNavigate: (tab: AdminTab) => void;
  onNewAlert?: (message: string) => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<StaffNotificationItem[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<LiveActionAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalAttention, setTotalAttention] = useState(0);
  const [adminDeviceRegistered, setAdminDeviceRegistered] = useState<boolean | null>(null);
  const [activatingPush, setActivatingPush] = useState(false);
  const [muted, setMuted] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [pushPerm, setPushPerm] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('granted');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevAttentionRef = useRef<number | null>(null);
  const prevLiveIdsRef = useRef<Set<string> | null>(null);
  const mutedRef = useRef(false);
  const baseTitleRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && !baseTitleRef.current) {
        baseTitleRef.current = document.title.replace(/^\(\d+\)\s*/, '');
      }
      try {
        const saved = window.localStorage.getItem(MUTE_KEY) === '1';
        mutedRef.current = saved;
        setMuted(saved);
      } catch {
        // ignore storage errors
      }
      if ('Notification' in window) {
        setPushPerm(Notification.permission);
      } else {
        setPushPerm('unsupported');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || !baseTitleRef.current) return;
    document.title =
      totalAttention > 0 ? `(${totalAttention}) ${baseTitleRef.current}` : baseTitleRef.current;
  }, [totalAttention]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    try {
      window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const fetchMine = useCallback(async () => {
    if (!isStaffReady) return;
    try {
      const res = await fetch('/api/admin/notifications?scope=mine', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        items?: StaffNotificationItem[];
        liveAlerts?: LiveActionAlert[];
        unreadCount?: number;
        totalAttention?: number;
        staffPushDevices?: number;
      };
      const nextItems = data.items ?? [];
      const nextLive = data.liveAlerts ?? [];
      const nextUnread = Number(data.unreadCount ?? 0);
      const nextAttention = Number(data.totalAttention ?? nextUnread + nextLive.length);

      const newLiveItem =
        prevLiveIdsRef.current !== null
          ? nextLive.find((a) => !prevLiveIdsRef.current!.has(a.id))
          : undefined;

      if (
        prevAttentionRef.current !== null &&
        (nextAttention > prevAttentionRef.current || Boolean(newLiveItem))
      ) {
        if (!mutedRef.current) {
          playNotificationChime();
        }
        if (newLiveItem) {
          onNewAlert?.(`تنبيه عاجل: ${newLiveItem.title_ar}`);
        } else if (nextItems[0] && !nextItems[0].is_read) {
          onNewAlert?.(`إشعار جديد: ${nextItems[0].title_ar}`);
        }
      }

      prevAttentionRef.current = nextAttention;
      prevLiveIdsRef.current = new Set(nextLive.map((a) => a.id));
      setItems(nextItems);
      setLiveAlerts(nextLive);
      setUnreadCount(nextUnread);
      setTotalAttention(nextAttention);
    } catch {
      // silent polling failure
    }
  }, [accessToken, isStaffReady, onNewAlert]);

  const checkAdminDevicePush = useCallback(async () => {
    if (!isStaffReady || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (!sub?.endpoint) {
        setAdminDeviceRegistered(false);
        return;
      }
      const res = await fetch(
        `/api/admin/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`,
        {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }
      );
      if (!res.ok) return;
      const json = (await res.json().catch(() => ({}))) as { registered?: boolean };
      setAdminDeviceRegistered(Boolean(json.registered));
    } catch {
      // ignore transient errors
    }
  }, [accessToken, isStaffReady]);

  const handleQuickEnableAdminPush = async () => {
    if (!vapidPublicKey) {
      setOpen(false);
      onNavigate('notifications');
      return;
    }
    setActivatingPush(true);
    try {
      const result = await subscribeBrowserToPush(
        vapidPublicKey,
        accessToken,
        '/api/admin/push/subscribe'
      );
      if (result.ok) {
        setAdminDeviceRegistered(true);
        if ('Notification' in window) setPushPerm(Notification.permission);
        playNotificationChime();
        onNotify?.('تم تفعيل إشعارات الإدارة الخارجية على هذا الجهاز بنجاح!', 'success');
      } else {
        onNotify?.(result.error || 'تعذر تفعيل إشعارات الإدارة.', 'error');
      }
    } finally {
      setActivatingPush(false);
    }
  };

  useEffect(() => {
    if (!isStaffReady) {
      prevAttentionRef.current = null;
      prevLiveIdsRef.current = null;
      return;
    }
    const initTimer = window.setTimeout(() => {
      void fetchMine();
      void checkAdminDevicePush();
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchMine();
      }
    }, 15000);
    const onFocus = () => {
      void fetchMine();
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPushPerm(Notification.permission);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') void fetchMine();
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        void fetchMine();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [isStaffReady, fetchMine, checkAdminDevicePush]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markOneAndJump = async (item: StaffNotificationItem) => {
    if (!item.is_read) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      setTotalAttention((t) => Math.max(0, t - 1));
      if (prevAttentionRef.current !== null) {
        prevAttentionRef.current = Math.max(0, prevAttentionRef.current - 1);
      }
      void fetch('/api/admin/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: item.id }),
      });
    }
    setOpen(false);
    onNavigate(targetTabForNotification(item));
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
        setUnreadCount(0);
        setTotalAttention(liveAlerts.length);
        prevAttentionRef.current = liveAlerts.length;
      }
    } finally {
      setMarkingAll(false);
    }
  };

  const needsPushSetup =
    pushPerm !== 'unsupported' &&
    (pushPerm !== 'granted' || adminDeviceRegistered === false);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="إشعارات الإدارة"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            void fetchMine();
            void checkAdminDevicePush();
          }
        }}
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl border bg-white transition hover:bg-slate-50 hover:text-[#702BE8] ${
          liveAlerts.length > 0
            ? 'border-rose-200 text-rose-600'
            : 'border-slate-200 text-slate-600'
        }`}
      >
        <Bell className="h-4 w-4" />
        {totalAttention > 0 && (
          <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white shadow-sm tabular-nums">
            {totalAttention > 99 ? '99+' : totalAttention}
          </span>
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-11 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs font-black text-[#17183F]">تنبيهات الإدارة</span>
              {totalAttention > 0 && (
                <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-black text-rose-600 tabular-nums">
                  {totalAttention} بانتظارك
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={toggleMute}
                title={muted ? 'تشغيل صوت التنبيه' : 'كتم صوت التنبيه'}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => void handleMarkAll()}
                  title="تحديد الرسائل كمقروءة"
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#F3EDFF] px-2 text-[10px] font-bold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-50"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>قراءة الكل</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[65vh] sm:max-h-96 overflow-y-auto">
            {/* Live Operational Alerts (Always pinned until resolved) */}
            {liveAlerts.length > 0 && (
              <div className="border-b border-amber-100 bg-amber-50/40">
                <div className="flex items-center gap-1.5 px-3.5 pt-2.5 pb-1 text-[10px] font-black text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span>عمليات بانتظار إجراء منك الآن ({liveAlerts.length})</span>
                </div>
                <div className="divide-y divide-amber-100/80">
                  {liveAlerts.map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onNavigate(alert.tab);
                      }}
                      className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-right transition hover:bg-amber-50"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-amber-200">
                        <CategoryIcon category={alert.kind} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-black text-[#17183F] line-clamp-1">
                          {alert.title_ar}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-600 line-clamp-2 leading-relaxed">
                          {alert.body_ar}
                        </p>
                        <p className="mt-1 text-[9px] font-bold text-amber-700">
                          {formatArabicDate(alert.created_at)} · اضغط للفتح فوراً
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Stored Notification Log */}
            <div className="divide-y divide-slate-100">
              {items.length === 0 && liveAlerts.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400 font-semibold">
                  لا توجد تنبيهات أو طلبات معلقة حالياً.
                </div>
              ) : (
                items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void markOneAndJump(item)}
                    className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-right transition hover:bg-slate-50 ${
                      item.is_read ? 'opacity-70' : 'bg-[#FAF7FF]'
                    }`}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200">
                      <CategoryIcon category={item.category} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[11px] font-black text-[#17183F] line-clamp-1">
                          {item.title_ar}
                        </p>
                        {!item.is_read && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#702BE8]" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-600 line-clamp-2 leading-relaxed">
                        {item.body_ar}
                      </p>
                      <p className="mt-1 text-[9px] font-semibold text-slate-400">
                        {formatArabicDate(item.created_at)}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 space-y-1.5">
            {needsPushSetup && (
              <button
                type="button"
                disabled={activatingPush}
                onClick={() => void handleQuickEnableAdminPush()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#702BE8] py-2 text-[10.5px] font-extrabold text-white hover:bg-[#5B21B6] disabled:opacity-60"
              >
                {activatingPush ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BellRing className="h-3.5 w-3.5" />
                )}
                <span>
                  {activatingPush
                    ? 'جارٍ التفعيل...'
                    : 'تفعيل إشعارات الإدارة الخارجية على هذا الجهاز'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('notifications');
              }}
              className="w-full rounded-xl bg-white border border-slate-200 py-1.5 text-[11px] font-extrabold text-[#5B21B6] hover:bg-[#F3EDFF]"
            >
              فتح مركز الإشعارات الكامل
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
