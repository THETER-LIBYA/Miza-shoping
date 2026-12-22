'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CreditCard,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { playNotificationChime } from '@/lib/biometrics-client';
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

const MUTE_KEY = 'miza_admin_bell_mute';

function targetTabForNotification(item: StaffNotificationItem): AdminTab {
  const cat = item.category;
  const href = item.action_href || '';
  if (cat === 'order' || href.includes('orders')) return 'orders';
  if (cat === 'wallet' || href.includes('payments') || href.includes('wallet')) return 'payments';
  if (cat === 'support' || href.includes('reviews') || href.includes('ticket')) return 'reviews';
  if (cat === 'security') return 'security';
  return 'notifications';
}

function CategoryIcon({ category }: { category: string }) {
  if (category === 'order') return <ShoppingBag className="h-3.5 w-3.5 text-sky-600" />;
  if (category === 'wallet') return <Wallet className="h-3.5 w-3.5 text-emerald-600" />;
  if (category === 'support') return <MessageSquare className="h-3.5 w-3.5 text-amber-600" />;
  if (category === 'security') return <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />;
  if (category === 'promo') return <CreditCard className="h-3.5 w-3.5 text-[#702BE8]" />;
  return <Bell className="h-3.5 w-3.5 text-[#702BE8]" />;
}

export function AdminBellPopover({
  accessToken,
  isStaffReady,
  onNavigate,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNavigate: (tab: AdminTab) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<StaffNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevUnreadRef = useRef<number | null>(null);
  const mutedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(MUTE_KEY) === '1';
        mutedRef.current = saved;
        setMuted(saved);
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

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
        unreadCount?: number;
      };
      const nextUnread = Number(data.unreadCount ?? 0);
      if (
        prevUnreadRef.current !== null &&
        nextUnread > prevUnreadRef.current &&
        !mutedRef.current
      ) {
        playNotificationChime();
      }
      prevUnreadRef.current = nextUnread;
      setItems(data.items ?? []);
      setUnreadCount(nextUnread);
    } catch {
      // silent polling failure
    }
  }, [accessToken, isStaffReady]);

  useEffect(() => {
    if (!isStaffReady) {
      prevUnreadRef.current = null;
      return;
    }
    const initTimer = window.setTimeout(() => void fetchMine(), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchMine();
      }
    }, 30000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [isStaffReady, fetchMine]);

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
      if (prevUnreadRef.current !== null) {
        prevUnreadRef.current = Math.max(0, prevUnreadRef.current - 1);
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
        prevUnreadRef.current = 0;
      }
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="إشعارات الإدارة"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchMine();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-[#702BE8]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white shadow-sm tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-11 z-50 w-80 max-w-[90vw] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-[#17183F]">تنبيهات الإدارة</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-black text-rose-600 tabular-nums">
                  {unreadCount} جديد
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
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
                  title="تحديد الكل كمقروء"
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#F3EDFF] px-2 text-[10px] font-bold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-50"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>قراءة الكل</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400 font-semibold">
                لا توجد تنبيهات إدارية حالياً.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void markOneAndJump(item)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-right transition hover:bg-slate-50 ${
                    item.is_read ? 'opacity-75' : 'bg-[#FAF7FF]'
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

          <div className="border-t border-slate-100 bg-slate-50 px-3 py-2">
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
