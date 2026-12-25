'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { formatArabicDate } from '@/lib/format';
import { playNotificationChime } from '@/lib/biometrics-client';
import type { LiveChatThread, LiveChatThreadSummary } from '@/lib/live-chat';
import { adminHeaders, type NotifyFn } from './admin-types';
import { AdminPageHeader, ConfirmModal, EmptyState } from './admin-ui';

const QUICK_REPLIES = [
  'أهلاً بك! كيف يمكننا مساعدتك اليوم؟',
  'جارٍ مراجعة طلبك الآن وسنرد عليك خلال دقائق.',
  'تم حل استفسارك بنجاح، هل تحتاج أي مساعدة أخرى؟',
];

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-LY', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function AdminLiveChatView({
  accessToken,
  isStaffReady,
  onNotify,
  onChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
  onChanged?: () => void;
}) {
  const [threads, setThreads] = useState<LiveChatThreadSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<LiveChatThread | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'open' | 'closed'>('all');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LiveChatThreadSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const prevUnreadTotalRef = useRef<number | null>(null);

  const loadThreads = useCallback(
    async (silent = false) => {
      if (!isStaffReady) return;
      if (!silent) setLoadingList(true);
      try {
        const res = await fetch('/api/admin/live-chat', {
          credentials: 'include',
          cache: 'no-store',
          headers: adminHeaders(accessToken),
        });
        if (!res.ok) return;
        const json = (await res.json().catch(() => ({}))) as {
          threads?: LiveChatThreadSummary[];
          unreadThreadsCount?: number;
        };
        const nextList = json.threads ?? [];
        const totalUnread = nextList.reduce((sum, t) => sum + t.unread_for_admin, 0);
        if (prevUnreadTotalRef.current !== null && totalUnread > prevUnreadTotalRef.current) {
          playNotificationChime();
        }
        prevUnreadTotalRef.current = totalUnread;
        setThreads(nextList);
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [accessToken, isStaffReady]
  );

  const loadThread = useCallback(
    async (threadId: string, markRead = true, silent = false) => {
      if (!isStaffReady) return;
      if (!silent) setLoadingThread(true);
      try {
        const res = await fetch(
          `/api/admin/live-chat?threadId=${encodeURIComponent(threadId)}${markRead ? '&markRead=1' : ''}`,
          {
            credentials: 'include',
            cache: 'no-store',
            headers: adminHeaders(accessToken),
          }
        );
        if (!res.ok) return;
        const json = (await res.json().catch(() => ({}))) as { thread?: LiveChatThread };
        if (json.thread) {
          setActiveThread(json.thread);
          if (markRead) {
            setThreads((prev) =>
              prev.map((t) => (t.id === threadId ? { ...t, unread_for_admin: 0 } : t))
            );
          }
        }
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [accessToken, isStaffReady]
  );

  useEffect(() => {
    const t = window.setTimeout(() => void loadThreads(false), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadThreads(true);
        if (selectedId) {
          void loadThread(selectedId, true, true);
        }
      }
    }, 4500);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [loadThreads, loadThread, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const t = window.setTimeout(() => void loadThread(selectedId, true, false), 0);
    return () => window.clearTimeout(t);
  }, [selectedId, loadThread]);

  useEffect(() => {
    if (activeThread?.messages.length) {
      window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [activeThread?.id, activeThread?.messages.length]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (filter === 'unread' && t.unread_for_admin === 0) return false;
      if (filter === 'open' && t.status !== 'open') return false;
      if (filter === 'closed' && t.status !== 'closed') return false;
      if (!q) return true;
      return (
        t.visitor_name.toLowerCase().includes(q) ||
        (t.visitor_phone || '').toLowerCase().includes(q) ||
        t.last_message_preview.toLowerCase().includes(q)
      );
    });
  }, [threads, filter, search]);

  const unreadCount = threads.filter((t) => t.unread_for_admin > 0).length;

  const handleSendReply = async (textOverride?: string) => {
    const clean = (textOverride ?? replyText).trim();
    if (!clean || !selectedId || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/live-chat', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          thread_id: selectedId,
          message: clean,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        thread?: LiveChatThread;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        onNotify(json.error || 'تعذر إرسال الرد.', 'error');
        return;
      }
      if (json.thread) setActiveThread(json.thread);
      setReplyText('');
      void loadThreads(true);
      onChanged?.();
      onNotify('تم إرسال الرد للعميل مباشرة.', 'success');
    } finally {
      setSending(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!activeThread) return;
    const nextStatus = activeThread.status === 'open' ? 'closed' : 'open';
    const res = await fetch('/api/admin/live-chat', {
      method: 'PATCH',
      credentials: 'include',
      headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ thread_id: activeThread.id, status: nextStatus }),
    });
    if (!res.ok) {
      onNotify('تعذر تحديث حالة المحادثة.', 'error');
      return;
    }
    setActiveThread((prev) => (prev ? { ...prev, status: nextStatus } : prev));
    void loadThreads(true);
    onNotify(nextStatus === 'closed' ? 'تم إغلاق المحادثة.' : 'تمت إعادة فتح المحادثة.', 'info');
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/admin/live-chat?id=${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }
      );
      if (!res.ok) {
        onNotify('تعذر حذف المحادثة.', 'error');
        return;
      }
      if (selectedId === deleteTarget.id) {
        setSelectedId(null);
        setActiveThread(null);
      }
      setDeleteTarget(null);
      void loadThreads(true);
      onChanged?.();
      onNotify('تم حذف المحادثة.', 'success');
    } finally {
      setDeleting(false);
    }
  };

  if (!isStaffReady) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          title="الدعم المباشر"
          subtitle="استقبل رسائل الزوار والعملاء من الزر العائم ورد عليها لحظياً من لوحة التحكم."
        />
        <EmptyState
          icon={MessageCircle}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير بعد ربط Supabase لاستعراض محادثات الدعم المباشر."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="الدعم المباشر"
        subtitle="محادثات فورية من زر «دعم مباشر» العائم في المتجر — تصل مع إشعار خارجي وردود مباشرة."
        actions={
          <button
            type="button"
            onClick={() => {
              void loadThreads(false);
              if (selectedId) void loadThread(selectedId, true, true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Threads List Pane */}
        <div
          className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-4 lg:h-[620px] ${
            selectedId ? 'hidden lg:flex' : 'flex min-h-[420px]'
          }`}
        >
          <div className="space-y-2.5 border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو الهاتف أو الرسالة..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${threads.length})` },
                  { id: 'unread', label: `غير مقروء (${unreadCount})` },
                  { id: 'open', label: 'مفتوح' },
                  { id: 'closed', label: 'مغلق' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                    filter === chip.id
                      ? 'bg-[#702BE8] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {loadingList && threads.length === 0 ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#702BE8]" />
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-xs font-semibold text-slate-400">
                لا توجد محادثات مطابقة حالياً.
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isActive = t.id === selectedId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`flex w-full items-start gap-2.5 p-3.5 text-right transition ${
                      isActive
                        ? 'bg-[#F3EDFF]'
                        : t.unread_for_admin > 0
                          ? 'bg-[#FAF7FF] hover:bg-[#F3EDFF]/60'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        t.user_id
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {t.user_id ? (
                        <UserCheck className="h-4 w-4" />
                      ) : (
                        <UserRound className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-black text-[#17183F]">
                          {t.visitor_name}
                        </p>
                        {t.unread_for_admin > 0 && (
                          <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white tabular-nums">
                            {t.unread_for_admin}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                        {t.last_sender === 'staff' ? 'أنت: ' : ''}
                        {t.last_message_preview}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] font-semibold text-slate-400">
                        <span>{formatArabicDate(t.last_message_at)}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            t.status === 'open'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {t.status === 'open' ? 'مفتوحة' : 'مغلقة'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Conversation Pane */}
        <div
          className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8 lg:h-[620px] ${
            selectedId ? 'flex min-h-[540px]' : 'hidden lg:flex'
          }`}
        >
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-slate-400">
              <MessageCircle className="h-10 w-10 text-slate-300" />
              <p className="text-sm font-black text-slate-700">اختر محادثة لعرضها والرد عليها</p>
              <p className="max-w-xs text-xs font-medium">
                عندما يرسل أي زائر أو عميل رسالة من زر «دعم مباشر»، ستظهر هنا فوراً مع تنبيه على الجرس وهاتفك.
              </p>
            </div>
          ) : loadingThread && !activeThread ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#702BE8]" />
            </div>
          ) : activeThread ? (
            <>
              {/* Conversation Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      setActiveThread(null);
                    }}
                    aria-label="العودة للقائمة"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 lg:hidden"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-black text-[#17183F]">
                        {activeThread.visitor_name}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          activeThread.user_id
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {activeThread.user_id ? 'عضو مسجّل' : 'زائر'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10.5px] font-semibold text-slate-500">
                      {activeThread.visitor_phone ? (
                        <span dir="ltr" className="tabular-nums">
                          {activeThread.visitor_phone}
                        </span>
                      ) : (
                        'بدون رقم هاتف'
                      )}
                      {activeThread.page_path ? ` · الصفحة: ${activeThread.page_path}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {activeThread.visitor_phone && (
                    <a
                      href={`tel:${activeThread.visitor_phone.replace(/[^\d+]/g, '')}`}
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Phone className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="hidden sm:inline">اتصال</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleToggleStatus()}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#702BE8]" />
                    <span>{activeThread.status === 'open' ? 'إغلاق' : 'إعادة فتح'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({
                        ...activeThread,
                        messages_count: activeThread.messages.length,
                      })
                    }
                    aria-label="حذف المحادثة"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-100 bg-white text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8F7FC] p-4">
                {activeThread.messages.map((msg) => {
                  const isStaff = msg.sender === 'staff';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isStaff ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed shadow-sm ${
                          isStaff
                            ? 'rounded-br-md bg-[#702BE8] text-white'
                            : 'rounded-bl-md border border-slate-200 bg-white text-[#17183F]'
                        }`}
                      >
                        <p
                          className={`mb-0.5 text-[10px] font-black ${
                            isStaff ? 'text-white/80' : 'text-[#702BE8]'
                          }`}
                        >
                          {isStaff ? 'أنت (الدعم)' : activeThread.visitor_name}
                        </p>
                        <p className="whitespace-pre-wrap break-words font-medium">{msg.body}</p>
                      </div>
                      <span className="mt-1 px-1 text-[9.5px] font-semibold text-slate-400 tabular-nums">
                        {formatTime(msg.created_at)}
                      </span>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick replies */}
              <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 pt-2.5 pb-1">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setReplyText(qr)}
                    className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-bold text-slate-600 transition hover:border-[#702BE8]/40 hover:bg-[#F3EDFF] hover:text-[#5B21B6]"
                  >
                    {qr}
                  </button>
                ))}
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendReply();
                }}
                className="flex items-end gap-2 bg-white p-3"
              >
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendReply();
                    }
                  }}
                  placeholder="اكتب ردك هنا... (سيظهر للعميل فوراً)"
                  className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-[#17183F] outline-none focus:border-[#702BE8] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-[#702BE8] px-4 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-45"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 -scale-x-100" />
                  )}
                  <span className="hidden sm:inline">إرسال</span>
                </button>
              </form>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف محادثة الدعم المباشر"
        description={`سيتم حذف المحادثة مع "${deleteTarget?.visitor_name ?? ''}" نهائياً.`}
        confirmLabel="حذف المحادثة"
        tone="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
