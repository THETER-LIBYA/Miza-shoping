'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, Plus, Send, UserCheck } from 'lucide-react';
import { useStore } from '@/context/store-context';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { formatArabicDate } from '@/lib/format';
import { buildSafeMailHref } from '@/lib/public-settings';

interface SupportMessage {
  id: string;
  sender_id: string;
  is_staff_reply: boolean;
  message_body: string;
  created_at: string;
}

interface TicketRow {
  id: string;
  ticket_number: string;
  subject_ar: string;
  status: string;
  priority: string;
  created_at: string;
  support_messages?: SupportMessage[];
}

export function EditProfilePanel() {
  const { user, accessToken, refreshUserData, setAuthModalOpen, showToast, status } = useStore();
  const [fullName, setFullName] = useState(
    user?.profile_incomplete ? '' : (user?.full_name ?? '')
  );
  const [email, setEmail] = useState(user?.email ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setFullName(user?.profile_incomplete ? '' : (user?.full_name ?? ''));
      setEmail(user?.email ?? '');
    }, 0);
    return () => window.clearTimeout(t);
  }, [user]);

  if (!user) {
    return (
      <div className="z-glass-card rounded-[24px] p-8 text-center">
        <p className="text-sm font-bold text-[#17183F]">سجّل دخولك لتعديل بيانات حسابك</p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="mt-4 rounded-full z-btn-primary px-6 py-2.5 text-xs font-bold text-white"
        >
          تسجيل الدخول
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status.supabaseConfigured) {
      showToast('تحديث البيانات يتطلب ربط قاعدة البيانات Supabase أولاً.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'تعذر حفظ البيانات حالياً.', 'error');
        return;
      }
      await refreshUserData();
      showToast('تم حفظ بياناتك بنجاح', 'success');
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="z-glass-card rounded-[24px] p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-black text-[#17183F] flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-[#702BE8]" />
          <span>تعديل البيانات الشخصية</span>
        </h2>
        <p className="text-xs text-[#656583]">
          جميع البيانات التالية اختيارية، ولكن يُفضّل إضافتها لتظهر بياناتك الصحيحة في الطلبات
          والفواتير.
        </p>
      </div>
      <label className="block text-xs font-bold text-[#656583]">
        الاسم الكامل (اختياري)
        <input
          type="text"
          maxLength={100}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="مثال: محمد علي سالم"
          className="mt-1.5 w-full rounded-2xl border border-[#702BE8]/20 bg-white px-4 py-3 text-sm font-bold text-[#17183F] outline-none placeholder:text-[#A4A4BD] focus:border-[#702BE8]"
        />
      </label>
      <label className="block text-xs font-bold text-[#656583]">
        رقم الهاتف (مرتبط بالتسجيل)
        <input
          type="text"
          dir="ltr"
          disabled
          value={user.phone}
          className="mt-1.5 w-full rounded-2xl border border-[#702BE8]/10 bg-[#F4F0FC] px-4 py-3 text-sm font-bold text-[#656583]"
        />
      </label>
      <label className="block text-xs font-bold text-[#656583]">
        البريد الإلكتروني (اختياري)
        <input
          type="email"
          dir="ltr"
          maxLength={160}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          className="mt-1.5 w-full rounded-2xl border border-[#702BE8]/20 bg-white px-4 py-3 text-sm font-bold text-[#17183F] outline-none placeholder:text-[#A4A4BD] focus:border-[#702BE8]"
        />
      </label>
      <button
        type="submit"
        disabled={saving}
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        <span>حفظ التغييرات</span>
      </button>
    </form>
  );
}

export function SupportPanel() {
  const { user, accessToken, orders, setAuthModalOpen, showToast, status, storeSettings } = useStore();
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState('');
  const [creating, setCreating] = useState(false);
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const loadTickets = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user?.id) return;
    const { data } = await supabase
      .from('support_tickets')
      .select('*, support_messages(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setTickets(data as TicketRow[]);
  }, [user]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadTickets(), 0);
    return () => window.clearTimeout(t);
  }, [loadTickets]);

  if (!user) {
    return (
      <div className="z-glass-card rounded-[24px] p-8 text-center space-y-3">
        <MessageSquare className="mx-auto h-10 w-10 text-[#702BE8]" />
        <h2 className="text-base font-black text-[#17183F]">الدعم الفني</h2>
        <p className="text-xs text-[#656583] leading-relaxed">
          سجّل دخولك لفتح تذكرة دعم ومتابعة الردود مباشرة، أو راسلنا عبر{' '}
          <a
            href={buildSafeMailHref(storeSettings.store.support_email)}
            dir="ltr"
            className="font-bold text-[#4F20C7] hover:underline"
          >
            {storeSettings.store.support_email}
          </a>
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="rounded-full z-btn-primary px-6 py-2.5 text-xs font-bold text-white"
        >
          تسجيل الدخول
        </button>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status.supabaseConfigured) {
      showToast('خدمة تذاكر الدعم تتطلب ربط Supabase.', 'error');
      return;
    }
    setCreating(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          subject_ar: subject.trim(),
          message_body: message.trim(),
          order_id: orderId || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        ticket?: { ticket_number?: string };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'تعذر فتح التذكرة حالياً.', 'error');
        return;
      }
      setSubject('');
      setMessage('');
      setOrderId('');
      showToast(
        data.ticket?.ticket_number
          ? `تم فتح التذكرة رقم ${data.ticket.ticket_number}`
          : 'تم فتح التذكرة بنجاح',
        'success'
      );
      await loadTickets();
    } catch {
      showToast('حدث خطأ في الاتصال بالخادم.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="z-glass-card rounded-[24px] p-4 space-y-3">
        <h2 className="text-base font-black text-[#17183F] flex items-center gap-1.5">
          <Plus className="h-4 w-4 text-[#702BE8]" />
          <span>فتح تذكرة دعم جديدة</span>
        </h2>
        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="عنوان الطلب أو الاستفسار"
          className="w-full rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 text-xs font-bold outline-none"
        />
        {orders.length > 0 && (
          <select
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="w-full rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 text-xs font-bold outline-none"
          >
            <option value="">ربط بطلب معين (اختياري)</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                طلب #{o.order_number}
              </option>
            ))}
          </select>
        )}
        <textarea
          rows={3}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="اشرح تفاصيل طلبك أو استفسارك..."
          className="w-full rounded-2xl border border-[#702BE8]/20 bg-white px-3.5 py-2.5 text-xs outline-none"
        />
        <button
          type="submit"
          disabled={creating}
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl z-btn-primary text-xs font-extrabold text-white"
        >
          {creating && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>إرسال التذكرة</span>
        </button>
      </form>

      <div className="space-y-3">
        {tickets.length === 0 ? (
          <p className="text-center text-xs text-[#656583] py-6">لا توجد تذاكر دعم مفتوحة حالياً.</p>
        ) : (
          tickets.map((t) => (
            <div key={t.id} className="z-glass-card rounded-[22px] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-black text-[#17183F]">#{t.ticket_number} — {t.subject_ar}</p>
                <span className="text-[11px] font-bold text-[#702BE8]">{formatArabicDate(t.created_at)}</span>
              </div>
              <div className="space-y-1.5">
                {(t.support_messages ?? []).map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 ${
                      m.is_staff_reply
                        ? 'bg-[#EFEAFE] text-[#4F20C7]'
                        : 'bg-[#F4F0FC] text-[#17183F]'
                    }`}
                  >
                    <p className="font-semibold">{m.message_body}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyText[t.id] ?? ''}
                  onChange={(e) => setReplyText((p) => ({ ...p, [t.id]: e.target.value }))}
                  placeholder="إضافة رد..."
                  className="flex-1 rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const body = replyText[t.id]?.trim();
                    if (!body) return;
                    const headers: Record<string, string> = {
                      'Content-Type': 'application/json',
                      'X-Requested-With': 'ZarnixStore',
                    };
                    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
                    const res = await fetch('/api/support/tickets', {
                      method: 'PATCH',
                      credentials: 'include',
                      headers,
                      body: JSON.stringify({
                        ticket_id: t.id,
                        message_body: body,
                      }),
                    });
                    const data = (await res.json().catch(() => ({}))) as { error?: string };
                    if (!res.ok) {
                      showToast(data.error || 'تعذر إرسال الرد حالياً. حاول مجدداً.', 'error');
                      return;
                    }
                    setReplyText((p) => ({ ...p, [t.id]: '' }));
                    showToast('تم إرسال ردك بنجاح', 'success');
                    await loadTickets();
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#702BE8] text-white"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
