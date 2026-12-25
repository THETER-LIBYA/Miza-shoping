'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import {
  isIosNonStandaloneBrowser,
  playNotificationChime,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from '@/lib/biometrics-client';
import { formatArabicDate } from '@/lib/format';
import { adminHeaders, type NotifyFn } from './admin-types';
import {
  AdminPageHeader,
  ConfirmModal,
  EmptyState,
  StatCard,
  StatusBadge,
} from './admin-ui';

interface AdminReview {
  id: string;
  rating: number;
  comment_ar: string;
  is_visible: boolean;
  is_verified_purchase?: boolean;
  created_at: string;
  products?: { title_ar?: string } | null;
  profiles?: { full_name?: string } | null;
}

interface AdminTicket {
  id: string;
  ticket_number: string;
  subject_ar: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority?: string;
  created_at: string;
  profiles?: { full_name?: string; phone?: string } | null;
  support_messages?: { id: string; message_body: string; is_staff_reply: boolean; created_at: string }[];
}

export function AdminReviewsSupportView({
  accessToken,
  isStaffReady,
  onNotify,
  onSettingsChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
  onSettingsChanged?: () => void;
}) {
  const { storeSettings } = useStore();
  const [subTab, setSubTab] = useState<'tickets' | 'reviews'>('tickets');
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [reviewsEnabled, setReviewsEnabled] = useState<boolean>(storeSettings.features.reviews_enabled);
  const [togglingGlobal, setTogglingGlobal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [ticketFilter, setTicketFilter] = useState('all');
  const [delReview, setDelReview] = useState<AdminReview | null>(null);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const [res, settingsRes] = await Promise.all([
        fetch('/api/admin/reviews-support', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
        fetch('/api/admin/settings', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
      ]);
      const data = (await res.json().catch(() => ({}))) as {
        reviews?: AdminReview[];
        tickets?: AdminTicket[];
        error?: string;
      };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب التذاكر والتقييمات', 'error');
        return;
      }
      setReviews(data.reviews ?? []);
      setTickets(data.tickets ?? []);
      if (settingsRes.ok) {
        const sData = (await settingsRes.json().catch(() => ({}))) as {
          settings?: Array<{ key: string; value?: { reviews_enabled?: boolean } }>;
        };
        const feat = sData.settings?.find((s) => s.key === 'features_public')?.value;
        if (typeof feat?.reviews_enabled === 'boolean') {
          setReviewsEnabled(feat.reviews_enabled);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  const handleToggleGlobalReviews = async () => {
    if (!isStaffReady || togglingGlobal) return;
    const next = !reviewsEnabled;
    setTogglingGlobal(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          key: 'features_public',
          value: { reviews_enabled: next },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تحديث إعداد التقييمات.', 'error');
        return;
      }
      setReviewsEnabled(next);
      onSettingsChanged?.();
      onNotify(
        next
          ? 'تم إظهار قسم التقييمات والتعليقات في المتجر بالكامل.'
          : 'تم إخفاء قسم التقييمات والتعليقات من المتجر بالكامل (البيانات محفوظة).',
        'success'
      );
    } finally {
      setTogglingGlobal(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const filteredTickets =
    ticketFilter === 'all' ? tickets : tickets.filter((t) => t.status === ticketFilter);

  const handleUpdateTicketStatus = async (ticketId: string, status: string) => {
    if (!isStaffReady) return;
    setBusyId(ticketId);
    try {
      const res = await fetch('/api/admin/reviews-support', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ kind: 'ticket_status', ticket_id: ticketId, status }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تحديث حالة التذكرة', 'error');
        return;
      }
      onNotify('تم تحديث حالة التذكرة', 'success');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReply = async (ticketId: string) => {
    const body = replyText[ticketId]?.trim();
    if (!body || !isStaffReady) return;
    setBusyId(ticketId);
    try {
      const res = await fetch('/api/admin/reviews-support', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          kind: 'ticket_reply',
          ticket_id: ticketId,
          message_body: body,
          status: 'in_progress',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر إرسال الرد', 'error');
        return;
      }
      setReplyText((p) => ({ ...p, [ticketId]: '' }));
      onNotify('تم إرسال الرد وإشعار العميل', 'success');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleReviewVisibility = async (r: AdminReview) => {
    if (!isStaffReady) return;
    setBusyId(r.id);
    try {
      const res = await fetch('/api/admin/reviews-support', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          kind: 'review_visibility',
          review_id: r.id,
          is_visible: !r.is_visible,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تحديث ظهور التقييم', 'error');
        return;
      }
      onNotify(r.is_visible ? 'تم إخفاء التقييم' : 'تم إظهار التقييم', 'success');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const deleteReview = async () => {
    if (!delReview || !isStaffReady) return;
    setBusyId(delReview.id);
    try {
      const res = await fetch(`/api/admin/reviews-support?review_id=${encodeURIComponent(delReview.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حذف التقييم', 'error');
        return;
      }
      onNotify('تم حذف التقييم نهائياً', 'success');
      setDelReview(null);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="التقييمات ومركز الدعم الفني"
        subtitle="الرد على تذاكر العملاء وإدارة حالاتها مع إشعارات فورية، وإشراف كامل على التقييمات الموثقة."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )
        }
      />

      {!isStaffReady ? (
        <EmptyState icon={MessageSquare} title="بانتظار ربط قاعدة البيانات" description="سجّل دخول فريق الدعم أو الإدارة بعد ربط Supabase." />
      ) : (
        <>
          {/* Global Show/Hide Reviews Switch */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  reviewsEnabled
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {reviewsEnabled ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs sm:text-sm font-black text-[#17183F]">
                    ظهور التقييمات والتعليقات في المتجر
                  </p>
                  <StatusBadge tone={reviewsEnabled ? 'green' : 'slate'}>
                    {reviewsEnabled ? 'مفعّل وظاهر للعملاء' : 'مخفي حالياً'}
                  </StatusBadge>
                </div>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500 leading-relaxed">
                  {reviewsEnabled
                    ? 'قسم «آراء العملاء» ونجوم التقييم ظاهرة الآن في بطاقات وصفحات المنتجات مع إمكانية إضافة تقييم للمشترين.'
                    : 'القسم ونجوم التقييم وخيار «الأعلى تقييماً» مخفية تماماً عن الزوار حالياً دون حذف أي بيانات. يمكنك تفعيلها بنقرة واحدة متى شئت.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingGlobal}
              onClick={() => void handleToggleGlobalReviews()}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition disabled:opacity-60 ${
                reviewsEnabled
                  ? 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  : 'bg-[#702BE8] text-white shadow-sm hover:bg-[#5B21B6]'
              }`}
            >
              {togglingGlobal ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : reviewsEnabled ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span>
                {reviewsEnabled ? 'إخفاء التقييمات مؤقتاً' : 'إظهار التقييمات في المتجر'}
              </span>
            </button>
          </div>

          <div className="flex gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 w-fit">
            <button
              type="button"
              onClick={() => setSubTab('tickets')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                subTab === 'tickets' ? 'bg-[#702BE8] text-white' : 'text-slate-600'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>تذاكر الدعم ({tickets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reviews')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                subTab === 'reviews' ? 'bg-[#702BE8] text-white' : 'text-slate-600'
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              <span>التقييمات ({reviews.length})</span>
            </button>
          </div>

          {subTab === 'tickets' && (
            <div className="space-y-3">
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'open', label: 'مفتوحة' },
                  { id: 'in_progress', label: 'قيد المتابعة' },
                  { id: 'resolved', label: 'محلولة' },
                  { id: 'closed', label: 'مغلقة' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTicketFilter(f.id)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                      ticketFilter === f.id ? 'bg-[#17183F] text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {filteredTickets.length === 0 ? (
                <EmptyState icon={MessageSquare} title="لا توجد تذاكر دعم في هذه الحالة" />
              ) : (
                filteredTickets.map((t) => (
                  <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-black text-[#17183F]">#{t.ticket_number} — {t.subject_ar}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.profiles?.full_name || 'عميل'} · <span dir="ltr">{t.profiles?.phone || '—'}</span> · {formatArabicDate(t.created_at)}
                        </p>
                      </div>
                      <select
                        disabled={busyId === t.id}
                        value={t.status}
                        onChange={(e) => void handleUpdateTicketStatus(t.id, e.target.value)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                      >
                        <option value="open">مفتوحة</option>
                        <option value="in_progress">قيد المتابعة</option>
                        <option value="resolved">محلولة</option>
                        <option value="closed">مغلقة</option>
                      </select>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto rounded-xl bg-slate-50 p-2.5">
                      {(t.support_messages ?? []).map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl px-3 py-2 ${
                            m.is_staff_reply ? 'bg-[#F3EDFF] text-[#4C1D95]' : 'bg-white border border-slate-200 text-slate-700'
                          }`}
                        >
                          <p className="font-semibold">{m.message_body}</p>
                          <p className="mt-0.5 text-[10px] opacity-70">{m.is_staff_reply ? 'فريق الدعم' : 'العميل'} · {formatArabicDate(m.created_at)}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyText[t.id] ?? ''}
                        onChange={(e) => setReplyText((p) => ({ ...p, [t.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendReply(t.id);
                          }
                        }}
                        placeholder="اكتب رد فريق الدعم..."
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                      />
                      <button
                        type="button"
                        disabled={busyId === t.id || !replyText[t.id]?.trim()}
                        onClick={() => void handleSendReply(t.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 font-bold text-white disabled:opacity-50"
                      >
                        {busyId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        <span>إرسال</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'reviews' &&
            (reviews.length === 0 ? (
              <EmptyState icon={Star} title="لا توجد تقييمات مرسلة بعد" />
            ) : (
              <div className="space-y-2.5">
                {reviews.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-[#17183F]">{r.products?.title_ar}</span>
                        <StatusBadge tone="amber">{r.rating} / 5</StatusBadge>
                        <StatusBadge tone={r.is_visible ? 'green' : 'slate'}>
                          {r.is_visible ? 'ظاهر' : 'مخفي'}
                        </StatusBadge>
                      </div>
                      <p className="mt-1.5 text-slate-600">{r.comment_ar}</p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {r.profiles?.full_name || 'عميل'} · {formatArabicDate(r.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleToggleReviewVisibility(r)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-bold disabled:opacity-50"
                      >
                        {r.is_visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{r.is_visible ? 'إخفاء' : 'إظهار'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => setDelReview(r)}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
        </>
      )}

      <ConfirmModal
        open={Boolean(delReview)}
        title="حذف التقييم؟"
        description="سيتم حذف هذا التقييم نهائياً وإعادة حساب متوسط تقييم المنتج تلقائياً."
        confirmLabel="حذف"
        loading={Boolean(delReview && busyId === delReview.id)}
        onConfirm={() => void deleteReview()}
        onCancel={() => setDelReview(null)}
      />
    </div>
  );
}

interface NotificationLog {
  id: string;
  title_ar: string;
  body_ar: string;
  category: string;
  action_href?: string | null;
  is_read: boolean;
  created_at: string;
  profiles?: { full_name?: string; phone?: string } | null;
}

interface SelectableUser {
  id: string;
  full_name: string;
  phone: string;
}

interface NotificationStats {
  totalSent: number;
  readCount: number;
  unreadCount: number;
  activePushDevices: number;
  pushUsersCount: number;
}

const NOTIF_CATEGORY_META: Record<
  string,
  { label: string; tone: 'purple' | 'blue' | 'amber' | 'green' | 'rose' | 'slate' }
> = {
  promo: { label: 'عرض / تسويق', tone: 'purple' },
  general: { label: 'عام', tone: 'slate' },
  order: { label: 'طلب', tone: 'blue' },
  wallet: { label: 'محفظة', tone: 'green' },
  security: { label: 'أمان', tone: 'rose' },
  support: { label: 'دعم فني', tone: 'amber' },
};

const QUICK_TEMPLATES: Array<{
  label: string;
  category: 'general' | 'promo' | 'order' | 'wallet' | 'security' | 'support';
  title: string;
  body: string;
  href: string;
}> = [
  {
    label: 'عرض جديد',
    category: 'promo',
    title: 'عرض حصري لفترة محدودة في ميزا شوب',
    body: 'اكتشف أحدث التخفيضات على التطبيقات والمتاجر الإلكترونية الجاهزة من زاركون اليوم.',
    href: '/?tab=categories',
  },
  {
    label: 'تذكير شحن المحفظة',
    category: 'wallet',
    title: 'اشحن محفظتك في ميزا شوب بسهولة',
    body: 'أصبح شحن رصيد المحفظة متاحاً فوراً لتسريع طلباتك واستلام مشاريعك الرقمية.',
    href: '/?tab=account',
  },
  {
    label: 'تحديث المتجر',
    category: 'general',
    title: 'إطلاق تحديث جديد لمنصة MIZA',
    body: 'أضفنا تحسينات جديدة على السرعة وتجربة الطلب ومركز الإشعارات الفورية لخدمتكم بشكل أفضل.',
    href: '/',
  },
  {
    label: 'إشعار صيانة',
    category: 'security',
    title: 'تنبيه صيانة مجدولة قصيرة',
    body: 'سنقوم بصيانة فنية سريعة لتحسين الأداء خلال الساعة القادمة. جميع الطلبات والبيانات محفوظة بأمان.',
    href: '/',
  },
];

export function AdminNotificationsView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const { status } = useStore();
  const [items, setItems] = useState<NotificationLog[]>([]);
  const [stats, setStats] = useState<NotificationStats>({
    totalSent: 0,
    readCount: 0,
    unreadCount: 0,
    activePushDevices: 0,
    pushUsersCount: 0,
  });
  const [pushConfigured, setPushConfigured] = useState(false);
  const [devicePushActive, setDevicePushActive] = useState(false);
  const [devicePushBusy, setDevicePushBusy] = useState(false);
  const [devicePerm, setDevicePerm] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const [devicePushHint, setDevicePushHint] = useState<string | null>(null);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'all' | 'buyers' | 'staff' | 'single'>('all');
  const [userId, setUserId] = useState('');
  const [manualUuid, setManualUuid] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [actionHref, setActionHref] = useState('');
  const [category, setCategory] = useState<
    'general' | 'promo' | 'order' | 'wallet' | 'security' | 'support'
  >('promo');
  const [sendPush, setSendPush] = useState(true);
  const [sending, setSending] = useState(false);
  const [testingSelf, setTestingSelf] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [readFilter, setReadFilter] = useState<'all' | 'read' | 'unread'>('all');
  const [delItem, setDelItem] = useState<NotificationLog | null>(null);
  const [deleting, setDeleting] = useState(false);

  const syncDevicePushState = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setDevicePerm('unsupported');
      setDevicePushActive(false);
      return;
    }
    setDevicePerm(Notification.permission);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (!sub?.endpoint || !isStaffReady) {
        setDevicePushActive(false);
        return;
      }
      const res = await fetch(
        `/api/admin/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`,
        {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }
      );
      if (!res.ok) {
        setDevicePushActive(false);
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { registered?: boolean };
      setDevicePushActive(Boolean(json.registered));
    } catch {
      setDevicePushActive(false);
    }
  }, [accessToken, isStaffReady]);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const [nRes, uRes] = await Promise.all([
        fetch('/api/admin/notifications', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
        fetch('/api/admin/users', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
      ]);
      const data = (await nRes.json().catch(() => ({}))) as {
        items?: NotificationLog[];
        pushConfigured?: boolean;
        stats?: NotificationStats;
        error?: string;
      };
      if (!nRes.ok) {
        onNotify(data.error || 'تعذر جلب سجل الإشعارات', 'error');
        return;
      }
      setItems(data.items ?? []);
      setPushConfigured(Boolean(data.pushConfigured));
      if (data.stats) setStats(data.stats);
      if (uRes.ok) {
        const uData = (await uRes.json().catch(() => ({}))) as { items?: SelectableUser[] };
        setUsers(uData.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
      void syncDevicePushState();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load, syncDevicePushState]);

  const handleEnableDevicePush = async () => {
    setDevicePushHint(null);
    if (!status.vapidPublicKey) {
      const msg = 'مفاتيح Web Push (VAPID) غير مضبوطة على الخادم بعد.';
      setDevicePushHint(msg);
      onNotify(msg, 'error');
      return;
    }
    setDevicePushBusy(true);
    try {
      const result = await subscribeBrowserToPush(
        status.vapidPublicKey,
        accessToken,
        '/api/admin/push/subscribe'
      );
      await syncDevicePushState();
      if (result.ok) {
        setDevicePushHint(null);
        setDevicePushActive(true);
        playNotificationChime();
        onNotify(
          'تم ربط هذا الجهاز بإشعارات الإدارة الخارجية بنجاح! ستصلك حتى لو سجّلت دخول بحساب عميل أو أغلقت المتصفح.',
          'success'
        );
        await load();
      } else {
        const msg = result.error || 'تعذر تفعيل الإشعارات الخارجية على هذا الجهاز.';
        setDevicePushHint(msg);
        onNotify(msg, 'error');
      }
    } finally {
      setDevicePushBusy(false);
    }
  };

  const handleDisableDevicePush = async () => {
    setDevicePushBusy(true);
    try {
      await unsubscribeBrowserFromPush(accessToken, '/api/admin/push/subscribe', {
        skipBrowserUnsubscribe: true,
      });
      await syncDevicePushState();
      setDevicePushHint(null);
      onNotify('تم فصل هذا الجهاز عن إشعارات الإدارة الخارجية', 'info');
      await load();
    } finally {
      setDevicePushBusy(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          target_mode: mode,
          ...(mode === 'single' ? { user_id: userId.trim() } : {}),
          title_ar: title,
          body_ar: body,
          category,
          action_href: actionHref.trim() || null,
          send_push: sendPush,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        count?: number;
        push?: { sent?: number; failed?: number; totalDevices?: number; configured?: boolean };
        error?: string;
      };
      if (!res.ok) {
        onNotify(data.error || 'تعذر إرسال الإشعار', 'error');
        return;
      }
      const p = data.push;
      const pushNote = !sendPush
        ? ''
        : !p?.configured
          ? ' (Web Push غير مضبوط على الخادم)'
          : (p.totalDevices ?? 0) === 0
            ? ' (لا توجد أجهزة Push نشطة للمستلمين حالياً)'
            : ` (Push: وصل إلى ${p.sent ?? 0} من أصل ${p.totalDevices}${p.failed ? ` · فشل ${p.failed}` : ''})`;
      onNotify(`تم إرسال الإشعار إلى ${data.count ?? 1} مستلم${pushNote}`, 'success');
      setTitle('');
      setBody('');
      setActionHref('');
      await load();
    } finally {
      setSending(false);
    }
  };

  const handleSelfTest = async () => {
    if (!isStaffReady) return;
    setTestingSelf(true);
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          target_mode: 'self_test',
          title_ar: title.trim() || 'تأكيد وصول إشعارات MIZA Control',
          body_ar: body.trim() || 'رسالة تأكيد مباشرة للتحقق من وصول تنبيهات لوحة التحكم والإشعارات الخارجية حتى في الخلفية.',
          category,
          action_href: actionHref.trim() || '/admin?tab=notifications',
          send_push: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        push?: { sent?: number; failed?: number; totalDevices?: number; configured?: boolean };
        error?: string;
      };
      if (!res.ok) {
        onNotify(data.error || 'تعذر إرسال تنبيه التحقق', 'error');
        return;
      }
      const p = data.push;
      const sentPush = p?.sent ?? 0;
      playNotificationChime();
      if (sentPush > 0) {
        onNotify(
          `تم الإرسال بنجاح: وصل للجرس ولـ ${sentPush} جهاز عبر الإشعارات الخارجية (Push)!`,
          'success'
        );
      } else if (!p?.configured) {
        onNotify('وصل التنبيه للجرس الداخلي، لكن مفاتيح VAPID غير مضافة على الخادم.', 'info');
      } else if ((p.totalDevices ?? 0) === 0) {
        onNotify('وصل للجرس الداخلي. اضغط "تفعيل إشعارات هذا الجهاز" بالأعلى لتفعيل Push الخارجي.', 'info');
      } else {
        onNotify(`وصل للجرس، لكن فشل الإرسال الخارجي (${p.failed ?? 0} جهاز). أعد تفعيل إشعارات الجهاز.`, 'error');
      }
      await load();
    } finally {
      setTestingSelf(false);
    }
  };

  const confirmDeleteLog = async () => {
    if (!delItem || !isStaffReady) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/notifications?id=${encodeURIComponent(delItem.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حذف السجل', 'error');
        return;
      }
      onNotify('تم حذف الإشعار من السجل', 'success');
      setDelItem(null);
      await load();
    } finally {
      setDeleting(false);
    }
  };

  const readRate =
    stats.totalSent > 0 ? Math.round((stats.readCount / stats.totalSent) * 100) : 0;

  const filteredItems = items.filter((n) => {
    if (catFilter !== 'all' && n.category !== catFilter) return false;
    if (readFilter === 'read' && !n.is_read) return false;
    if (readFilter === 'unread' && n.is_read) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      n.title_ar.toLowerCase().includes(q) ||
      n.body_ar.toLowerCase().includes(q) ||
      (n.profiles?.full_name || '').toLowerCase().includes(q) ||
      (n.profiles?.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="مركز الإشعارات الاحترافي"
        subtitle="بث فوري وموجّه عبر Supabase Realtime وWeb Push مع قوالب جاهزة ومعاينة شاشة القفل وإحصائيات الوصول."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )
        }
      />

      {!isStaffReady ? (
        <EmptyState
          icon={Bell}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير لإدارة الإشعارات الفورية ومراقبة الأجهزة المفعّلة."
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="إجمالي الإرسالات"
              value={stats.totalSent.toLocaleString('en-US')}
              sub={`${stats.unreadCount.toLocaleString('en-US')} غير مقروءة`}
              icon={Send}
              accent="violet"
              loading={loading && items.length === 0}
            />
            <StatCard
              label="نسبة القراءة"
              value={`${readRate}%`}
              sub={`${stats.readCount.toLocaleString('en-US')} إشعار مقروء`}
              icon={CheckCircle2}
              accent="emerald"
              loading={loading && items.length === 0}
            />
            <StatCard
              label="أجهزة Web Push النشطة"
              value={stats.activePushDevices.toLocaleString('en-US')}
              sub={`${stats.pushUsersCount.toLocaleString('en-US')} مستخدم مشترك`}
              icon={Smartphone}
              accent="blue"
              loading={loading && items.length === 0}
            />
            <StatCard
              label="حالة مفاتيح VAPID"
              value={pushConfigured ? 'مفعّلة وجاهزة' : 'غير مضبوطة'}
              sub={pushConfigured ? 'إرسال خارجي للخلفية نشط' : 'أضف VAPID_PUBLIC/PRIVATE_KEY'}
              icon={ShieldCheck}
              accent={pushConfigured ? 'emerald' : 'amber'}
            />
          </div>

          {/* Direct Admin Device Web Push Activation Card */}
          <div className="rounded-2xl border border-[#702BE8]/20 bg-gradient-to-l from-[#F7F3FF] to-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    devicePushActive
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-[#702BE8]/10 text-[#702BE8]'
                  }`}
                >
                  {devicePushActive ? (
                    <BellRing className="h-5 w-5" />
                  ) : (
                    <BellOff className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-[#17183F]">
                    {devicePushActive
                      ? 'إشعارات هذا الجهاز الخارجية مفعّلة'
                      : 'فعّل إشعارات لوحة التحكم الخارجية على هذا الجهاز'}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                    {devicePushActive
                      ? 'ستصلك إشعارات الطلبات الجديدة، الإيداعات، وتذاكر الدعم من أعلى الشاشة حتى عند إغلاق المتصفح.'
                      : 'مطلوب مرة واحدة فقط على كل هاتف أو كمبيوتر لاستلام تنبيهات الطلبات والشحن والدعم في الخلفية.'}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-slate-400">
                    ملاحظة: اشتراك الإشعارات يرتبط بالرابط المفتوح حالياً (zarkon.ly يختلف عن www.zarkon.ly)؛ فعّله على نفس الرابط الذي تتصفح منه لوحة التحكم.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {devicePushActive ? (
                  <button
                    type="button"
                    disabled={devicePushBusy}
                    onClick={() => void handleDisableDevicePush()}
                    className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                  >
                    {devicePushBusy ? '...' : 'إيقاف على هذا الجهاز'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={devicePushBusy}
                    onClick={() => void handleEnableDevicePush()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-60"
                  >
                    {devicePushBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <BellRing className="h-3.5 w-3.5" />
                    )}
                    <span>{devicePushBusy ? 'جارٍ التفعيل...' : 'تفعيل إشعارات هذا الجهاز'}</span>
                  </button>
                )}
              </div>
            </div>
            {(devicePushHint ||
              devicePerm === 'denied' ||
              (isIosNonStandaloneBrowser() && !devicePushActive)) && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                {devicePushHint ||
                  (devicePerm === 'denied'
                    ? 'إذن الإشعارات محظور لهذا الموقع في المتصفح. افتح أيقونة القفل/الإعدادات بجانب رابط zarkon.ly واسمح بالإشعارات ثم أعد المحاولة.'
                    : 'على iPhone/iPad: اضغط زر المشاركة ثم "إضافة إلى الشاشة الرئيسية" وافتح لوحة الإدارة من التطبيق لتفعيل إشعارات الخلفية.')}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Composer Form */}
            <form
              onSubmit={handleSend}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 text-xs lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-sm font-black text-[#17183F]">إنشاء وبث إشعار جديد</h2>
                <button
                  type="button"
                  disabled={testingSelf}
                  onClick={() => void handleSelfTest()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#702BE8]/25 bg-[#F3EDFF] px-3 py-1.5 text-[11px] font-extrabold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-60"
                >
                  {testingSelf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>فحص إرسال لجهازي</span>
                </button>
              </div>

              {/* Ready-made Arabic Templates */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold text-slate-500">قوالب عربية جاهزة:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setCategory(tpl.category);
                        setTitle(tpl.title);
                        setBody(tpl.body);
                        setActionHref(tpl.href);
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-[#702BE8]/40 hover:bg-[#F3EDFF] hover:text-[#5B21B6]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Audience Targeting */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">الفئة المستهدفة</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as typeof mode)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none focus:border-[#702BE8]"
                  >
                    <option value="all">جميع العملاء النشطين</option>
                    <option value="buyers">المشترون فقط (لديهم طلبات)</option>
                    <option value="staff">فريق الإدارة والدعم</option>
                    <option value="single">عميل محدد</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">تصنيف الإشعار</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as typeof category)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none focus:border-[#702BE8]"
                  >
                    <option value="promo">عرض / تسويق</option>
                    <option value="general">إشعار عام</option>
                    <option value="order">طلب</option>
                    <option value="wallet">محفظة</option>
                    <option value="security">تنبيه أمان</option>
                    <option value="support">دعم فني</option>
                  </select>
                </div>
              </div>

              {mode === 'single' && (
                <div className="space-y-1">
                  {!manualUuid && users.length > 0 ? (
                    <select
                      required
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none focus:border-[#702BE8]"
                    >
                      <option value="">اختر العميل المستهدف</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name || 'عميل'} ({u.phone || u.id.slice(0, 8)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder="User UUID"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                    />
                  )}
                  {users.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setManualUuid((v) => !v)}
                      className="text-[10px] font-bold text-[#702BE8] hover:underline"
                    >
                      {manualUuid ? 'الاختيار من القائمة' : 'أو إدخال UUID يدوياً'}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="عنوان الإشعار..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-bold outline-none focus:border-[#702BE8]"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={actionHref}
                  onChange={(e) => setActionHref(e.target.value)}
                  placeholder="رابط التوجيه (اختياري) مثال: /?tab=categories"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                />
              </div>

              <textarea
                rows={3}
                required
                maxLength={600}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="نص الإشعار الذي سيصل للعميل..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 leading-relaxed outline-none focus:border-[#702BE8]"
              />

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendPush}
                  onChange={(e) => setSendPush(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#702BE8]"
                />
                <span>إرسال إشعار خارجي فوري (Web Push) لأجهزة المستلمين المفعّلة</span>
              </label>

              <button
                type="submit"
                disabled={sending}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#702BE8] px-6 py-2.5 font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-60"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>إرسال الإشعار الآن</span>
              </button>
            </form>

            {/* Live Lock-Screen Push Preview */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#17183F]">
                    <Smartphone className="h-4 w-4 text-[#702BE8]" />
                    <span>معاينة الإشعار على شاشة قفل الهاتف</span>
                  </div>
                  <StatusBadge tone={NOTIF_CATEGORY_META[category]?.tone ?? 'slate'}>
                    {NOTIF_CATEGORY_META[category]?.label ?? category}
                  </StatusBadge>
                </div>

                <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-b from-[#17183F] via-[#2C1B66] to-[#4F20C7] p-4 text-white shadow-lg">
                  <div className="text-center mb-5 mt-1">
                    <p className="text-[10px] font-semibold text-white/70">الأحد · معاينة حيّة</p>
                    <p className="text-3xl font-black tracking-tight tabular-nums leading-none mt-1">
                      09:41
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white/95 p-3.5 text-[#17183F] shadow-xl backdrop-blur-md">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#702BE8] to-[#5B21B6] text-xs font-black text-white shadow-sm">
                        M
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-[#5B21B6]">MIZA - ميزا شوب</span>
                          <span className="text-[10px] font-semibold text-slate-400">الآن</span>
                        </div>
                        <p className="mt-0.5 text-xs font-black leading-snug line-clamp-1">
                          {title.trim() || 'عنوان الإشعار يظهر هنا'}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-600 leading-relaxed line-clamp-3">
                          {body.trim() || 'اكتب نص الإشعار لمشاهدة شكله الفعلي كما سيصل على أجهزة أندرويد وiOS وسطح المكتب.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] font-semibold text-slate-600">
                <Users className="h-4 w-4 shrink-0 text-[#702BE8]" />
                <span>
                  الاستهداف الحالي:{' '}
                  <strong className="text-[#17183F]">
                    {mode === 'all'
                      ? 'جميع العملاء غير المحظورين'
                      : mode === 'buyers'
                        ? 'العملاء أصحاب الطلبات الفعّالة فقط'
                        : mode === 'staff'
                          ? 'فريق الإدارة والدعم الفني'
                          : 'عميل محدد بالمعرّف'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Searchable & Filterable Sent Log */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-col gap-2.5 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm font-black text-[#17183F]">
                سجل الإشعارات المرسلة ({filteredItems.length})
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative flex-1 sm:w-52 sm:flex-initial">
                  <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث بالعنوان أو العميل..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
                  />
                </div>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
                >
                  <option value="all">كل التصنيفات</option>
                  <option value="promo">عروض</option>
                  <option value="general">عام</option>
                  <option value="order">طلبات</option>
                  <option value="wallet">محفظة</option>
                  <option value="security">أمان</option>
                  <option value="support">دعم فني</option>
                </select>
                <select
                  value={readFilter}
                  onChange={(e) => setReadFilter(e.target.value as typeof readFilter)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
                >
                  <option value="all">الكل</option>
                  <option value="unread">غير مقروءة</option>
                  <option value="read">مقروءة</option>
                </select>
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">لا توجد إشعارات مطابقة للبحث.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((n) => {
                  const meta = NOTIF_CATEGORY_META[n.category] ?? { label: n.category, tone: 'slate' as const };
                  return (
                    <div
                      key={n.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-extrabold text-[#17183F]">{n.title_ar}</p>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                          <StatusBadge tone={n.is_read ? 'green' : 'amber'}>
                            {n.is_read ? 'مقروء' : 'غير مقروء'}
                          </StatusBadge>
                        </div>
                        <p className="text-slate-600 mt-1 leading-relaxed">{n.body_ar}</p>
                        <p className="text-[10px] text-slate-400 mt-1">
                          إلى: {n.profiles?.full_name || n.profiles?.phone || 'مستخدم'} · {formatArabicDate(n.created_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDelItem(n)}
                        title="حذف من السجل"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(delItem)}
        title="حذف الإشعار من السجل؟"
        description="سيتم حذف هذا الإشعار نهائياً من قاعدة البيانات."
        confirmLabel="حذف نهائياً"
        loading={deleting}
        onConfirm={() => void confirmDeleteLog()}
        onCancel={() => setDelItem(null)}
      />
    </div>
  );
}

