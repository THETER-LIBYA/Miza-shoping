'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Headphones,
  Loader2,
  MessageCircle,
  Send,
  User,
  X,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import { playNotificationChime } from '@/lib/biometrics-client';
import type { LiveChatMessage, LiveChatThread } from '@/lib/live-chat';

const QUICK_STARTERS = [
  'استفسار عن منتج',
  'مشكلة في الدفع أو الشحن',
  'طلب مشروع مخصّص',
];

function formatShortTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-LY', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function LiveChatWidget() {
  const pathname = usePathname();
  const { user, accessToken } = useStore();

  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<LiveChatThread | null>(null);
  const [loading, setLoading] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevStaffCountRef = useRef<number | null>(null);
  const prevThreadIdRef = useRef<string | null>(null);
  const hiddenRoute =
    !pathname || pathname.startsWith('/admin') || pathname.startsWith('/offline');

  const authHeaders = useCallback(
    (extra?: Record<string, string>): Record<string, string> => {
      const h: Record<string, string> = {
        'X-Requested-With': 'ZarnixStore',
        ...extra,
      };
      if (accessToken) h.Authorization = `Bearer ${accessToken}`;
      return h;
    },
    [accessToken]
  );

  const scrollToBottom = useCallback((smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const fetchThread = useCallback(
    async (markRead = false, silent = true) => {
      if (hiddenRoute) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/live-chat${markRead ? '?markRead=1' : ''}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: authHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { thread?: LiveChatThread | null };
        const nextThread = data.thread ?? null;
        if (nextThread) {
          const staffCount = nextThread.messages.filter((m) => m.sender === 'staff').length;
          if (prevThreadIdRef.current !== nextThread.id) {
            prevThreadIdRef.current = nextThread.id;
            prevStaffCountRef.current = staffCount;
          } else {
            if (prevStaffCountRef.current !== null && staffCount > prevStaffCountRef.current) {
              playNotificationChime();
            }
            prevStaffCountRef.current = staffCount;
          }
        } else {
          prevThreadIdRef.current = null;
          prevStaffCountRef.current = null;
        }
        setThread(nextThread);
      } catch {
        // silent retry on next poll
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [authHeaders, hiddenRoute]
  );

  // Open automatically when arriving from a push notification (?livechat=open)
  useEffect(() => {
    if (hiddenRoute || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('livechat') === 'open') {
      const t = window.setTimeout(() => {
        setOpen(true);
        params.delete('livechat');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }, 0);
      return () => window.clearTimeout(t);
    }
  }, [hiddenRoute]);

  // Initial load + adaptive polling (3.5s while open, 15s while closed)
  useEffect(() => {
    if (hiddenRoute) return;
    const initTimer = window.setTimeout(() => {
      void fetchThread(open, !open);
    }, 0);

    const intervalMs = open ? 3500 : 15000;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchThread(open, true);
      }
    }, intervalMs);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void fetchThread(open, true);
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED' && String(event.data?.href || '').includes('livechat')) {
        void fetchThread(open, true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [hiddenRoute, open, fetchThread]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => scrollToBottom(false), 80);
    return () => window.clearTimeout(t);
  }, [open, thread?.messages.length, scrollToBottom]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 180);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  if (hiddenRoute) return null;

  const unreadCount = open ? 0 : thread?.unread_for_customer ?? 0;
  const messages: LiveChatMessage[] = thread?.messages ?? [];
  const showGuestInputs = !user && messages.length === 0;

  const handleSend = async (textOverride?: string) => {
    const cleanText = (textOverride ?? messageText).trim();
    if (!cleanText || sending) return;
    setErrorMsg(null);
    setSending(true);
    try {
      const res = await fetch('/api/live-chat', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          message: cleanText,
          name: !user ? guestName.trim() || undefined : undefined,
          phone: !user ? guestPhone.trim() || undefined : undefined,
          page_path: pathname,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        thread?: LiveChatThread;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'تعذر إرسال الرسالة حالياً. حاول مجدداً.');
        return;
      }
      if (data.thread) {
        setThread(data.thread);
        prevThreadIdRef.current = data.thread.id;
        prevStaffCountRef.current = data.thread.messages.filter((m) => m.sender === 'staff').length;
      }
      setMessageText('');
      window.setTimeout(() => scrollToBottom(true), 60);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مجدداً.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div dir="rtl">
      {/* Floating Chat Window */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="live-chat-panel"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-label="الدعم المباشر"
            className="fixed inset-x-3 bottom-[84px] z-50 flex max-h-[72dvh] flex-col overflow-hidden rounded-[26px] border border-[#702BE8]/20 bg-white shadow-[0_24px_60px_-15px_rgba(23,24,63,0.32)] sm:inset-x-auto sm:left-6 sm:bottom-6 sm:h-[520px] sm:w-[376px]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 bg-gradient-to-l from-[#702BE8] via-[#5B21C8] to-[#4338CA] px-4 py-3.5 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/18 backdrop-blur-sm">
                  <Headphones className="h-5 w-5 text-white" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#5B21C8] bg-emerald-400" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black leading-tight">الدعم المباشر</p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-white/80">
                    متواجدون لمساعدتك — الرد يصلك هنا مباشرة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق نافذة الدعم"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Optional guest identity strip (only before first message) */}
            {showGuestInputs && (
              <div className="border-b border-slate-100 bg-[#F9F7FF] px-3.5 py-2.5">
                <p className="mb-1.5 flex items-center gap-1 text-[10.5px] font-bold text-[#5B21B6]">
                  <User className="h-3 w-3" />
                  <span>بيانات اختيارية لتسهيل التواصل معك</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="الاسم (اختياري)"
                    className="rounded-xl border border-[#702BE8]/15 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#17183F] outline-none focus:border-[#702BE8]"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="الهاتف (اختياري)"
                    className="rounded-xl border border-[#702BE8]/15 bg-white px-2.5 py-1.5 text-left text-[11.5px] font-semibold text-[#17183F] outline-none focus:border-[#702BE8] tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* Messages Area */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F6F4FB] px-3.5 py-4">
              {loading && messages.length === 0 ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#702BE8]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="space-y-3 py-2 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#702BE8]/10 text-[#702BE8]">
                    <MessageCircle className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-sm font-black text-[#17183F]">أهلاً بك في ميزا شوب</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#656583]">
                      اكتب رسالتك بالأسفل وسيرد عليك فريق الدعم مباشرة في نفس هذه النافذة.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    {QUICK_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => void handleSend(starter)}
                        className="rounded-full border border-[#702BE8]/20 bg-white px-3 py-1.5 text-[11px] font-bold text-[#5B21B6] transition hover:border-[#702BE8] hover:bg-[#F3EDFF]"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isStaff = msg.sender === 'staff';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isStaff ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-sm ${
                          isStaff
                            ? 'rounded-bl-md border border-slate-200/80 bg-white text-[#17183F]'
                            : 'rounded-br-md bg-gradient-to-l from-[#702BE8] to-[#5B21C8] text-white'
                        }`}
                      >
                        {isStaff && (
                          <p className="mb-0.5 text-[10px] font-black text-[#702BE8]">
                            {msg.sender_name || 'فريق الدعم'}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words font-medium">{msg.body}</p>
                      </div>
                      <span className="mt-1 px-1 text-[9.5px] font-semibold text-[#7A7A99] tabular-nums">
                        {formatShortTime(msg.created_at)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {errorMsg && (
              <div className="border-t border-rose-100 bg-rose-50 px-3.5 py-2 text-[11px] font-bold text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2 border-t border-slate-100 bg-white p-3"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="اكتب رسالتك هنا..."
                className="max-h-24 min-h-[42px] flex-1 resize-none rounded-2xl border border-slate-200 bg-[#F8F7FC] px-3.5 py-2.5 text-[12.5px] font-medium text-[#17183F] outline-none transition focus:border-[#702BE8] focus:bg-white"
              />
              <button
                type="submit"
                disabled={sending || !messageText.trim()}
                aria-label="إرسال الرسالة"
                className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-l from-[#702BE8] to-[#5321CC] text-white shadow-md shadow-[#702BE8]/25 transition hover:brightness-105 active:scale-95 disabled:opacity-45"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 -scale-x-100" />
                )}
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Trigger Button */}
      {!open && (
        <motion.button
          type="button"
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setOpen(true)}
          aria-label="فتح الدعم المباشر"
          className="fixed bottom-[92px] left-4 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-l from-[#702BE8] via-[#5B21C8] to-[#4338CA] px-4 py-2.5 text-xs font-black text-white shadow-[0_14px_30px_-8px_rgba(112,43,232,0.65)] ring-1 ring-white/25 sm:bottom-6 sm:left-6 sm:px-5 sm:py-3 sm:text-[13px]"
        >
          <span className="relative flex h-5 w-5 items-center justify-center">
            <MessageCircle className="h-4 w-4 sm:h-5 sm:w-5" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#5B21C8]" />
          </span>
          <span className="whitespace-nowrap">دعم مباشر</span>
          {unreadCount > 0 && (
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-black text-white shadow-sm tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </motion.button>
      )}
    </div>
  );
}
