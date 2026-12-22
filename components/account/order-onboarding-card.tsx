'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Globe,
  Loader2,
  Mail,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { OrderItem } from '@/types/zarnix';
import { useStore } from '@/context/store-context';
import { getDefaultPostPurchaseInstructions } from '@/lib/delivery-onboarding';
import { formatArabicDate } from '@/lib/format';

export function OrderOnboardingCard({
  orderId,
  item,
  onSubmitted,
}: {
  orderId: string;
  item: OrderItem;
  onSubmitted?: () => void;
}) {
  const { accessToken, showToast, refreshUserData } = useStore();
  const submission = item.onboarding_submission ?? null;

  const [editing, setEditing] = useState(!submission);
  const [dedicatedEmail, setDedicatedEmail] = useState(submission?.dedicated_email ?? '');
  const [desiredDomain, setDesiredDomain] = useState(submission?.desired_domain ?? '');
  const [notesAr, setNotesAr] = useState(submission?.notes_ar ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const instructionsText =
    item.post_purchase_instructions_ar?.trim() ||
    getDefaultPostPurchaseInstructions(item.delivery_type);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = dedicatedEmail.trim();
    const trimmedDomain = desiredDomain.trim();
    const trimmedNotes = notesAr.trim();

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('يرجى إدخال بريد إلكتروني صحيح أو ترك الحقل فارغاً.');
      return;
    }
    if (trimmedNotes.length < 5) {
      setError('يرجى كتابة التفاصيل والملاحظات المطلوبة (5 أحرف على الأقل).');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const res = await fetch('/api/orders/onboarding', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          order_id: orderId,
          order_item_id: item.id,
          dedicated_email: trimmedEmail || undefined,
          desired_domain: trimmedDomain || undefined,
          notes_ar: trimmedNotes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'تعذر إرسال بيانات التجهيز حالياً.');
        return;
      }

      setEditing(false);
      showToast('تم إرسال بيانات التجهيز إلى الإدارة بنجاح، وسيبدأ الفريق العمل فوراً.', 'success');
      if (onSubmitted) {
        onSubmitted();
      } else {
        await refreshUserData();
      }
    } catch {
      setError('تعذر الاتصال بالخادم، يرجى المحاولة مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`mt-2 rounded-2xl border p-3 space-y-2.5 ${
        submission
          ? 'border-[#1DBB87]/35 bg-[#EBFBF5]'
          : 'border-[#F59E0B]/40 bg-[#FFFBEB]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-black text-[#17183F]">
          {submission ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E7A58]" />
          ) : (
            <ClipboardCheck className="h-4 w-4 shrink-0 text-[#B45309]" />
          )}
          <span>تعليمات التجهيز وما بعد الدفع</span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
            submission
              ? 'bg-[#D1FAE5] text-[#065F46]'
              : 'bg-[#FEF3C7] text-[#92400E]'
          }`}
        >
          {submission ? 'تم إرسال بيانات التجهيز' : 'مطلوب إرسال بيانات التجهيز'}
        </span>
      </div>

      {instructionsText && (
        <div className="rounded-xl border border-[#702BE8]/15 bg-white/95 p-2.5 text-[11px] leading-relaxed text-[#334155]">
          <p className="font-extrabold text-[#4F20C7] mb-1">الخطوات المطلوبة منك:</p>
          <p className="whitespace-pre-line">{instructionsText}</p>
        </div>
      )}

      {submission && !editing ? (
        <div className="space-y-2 rounded-xl border border-[#1DBB87]/25 bg-white p-2.5 text-[11px]">
          {submission.dedicated_email && (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-[#656583]">
                <Mail className="h-3.5 w-3.5 text-[#0E7A58]" />
                البريد المخصص:
              </span>
              <span dir="ltr" className="font-extrabold text-[#17183F] break-all">
                {submission.dedicated_email}
              </span>
            </div>
          )}
          {submission.desired_domain && (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-[#656583]">
                <Globe className="h-3.5 w-3.5 text-[#0E7A58]" />
                الدومين / المشروع:
              </span>
              <span dir="ltr" className="font-extrabold text-[#17183F] break-all">
                {submission.desired_domain}
              </span>
            </div>
          )}
          <div className="border-t border-slate-100 pt-1.5">
            <p className="font-bold text-[#656583] mb-0.5">التفاصيل المرسلة:</p>
            <p className="whitespace-pre-line text-[#17183F] leading-relaxed">
              {submission.notes_ar}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-[#656583]">
            <span>
              آخر إرسال: {formatArabicDate(submission.submitted_at)}
              {submission.ticket_number ? ` · تذكرة #${submission.ticket_number}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setDedicatedEmail(submission.dedicated_email ?? '');
                setDesiredDomain(submission.desired_domain ?? '');
                setNotesAr(submission.notes_ar ?? '');
                setError(null);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#F4F0FC] px-2.5 py-1 font-extrabold text-[#4F20C7] hover:bg-[#E9DDFF]"
            >
              <Edit3 className="h-3 w-3" />
              <span>تحديث البيانات المرسلة</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <label className="block text-[11px] font-bold text-[#17183F]">
            البريد الإلكتروني المخصص (مثل Gmail جديد للمشروع)
            <input
              type="email"
              dir="ltr"
              value={dedicatedEmail}
              onChange={(e) => setDedicatedEmail(e.target.value)}
              placeholder="myproject.store@gmail.com"
              className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#702BE8]"
            />
          </label>
          <label className="block text-[11px] font-bold text-[#17183F]">
            اسم الدومين أو المشروع المطلوب
            <input
              type="text"
              dir="ltr"
              value={desiredDomain}
              onChange={(e) => setDesiredDomain(e.target.value)}
              placeholder="mystore.ly"
              className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#702BE8]"
            />
          </label>
          <label className="block text-[11px] font-bold text-[#17183F]">
            التفاصيل والملاحظات المطلوبة للتجهيز *
            <textarea
              required
              rows={3}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="اكتب اسم المتجر أو التطبيق وأي تفاصيل مذكورة في التعليمات أعلاه..."
              className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 text-xs outline-none focus:border-[#702BE8]"
            />
          </label>

          <div className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-900">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              لأمانك، لا ترسل كلمة مرور بريدك الشخصي الأساسي. استخدم حساباً مخصّصاً للمشروع فقط.
            </span>
          </div>

          {error && (
            <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-[11px] font-bold text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-l from-[#5B24DC] to-[#702BE8] px-4 py-2 text-[11.5px] font-extrabold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{submission ? 'حفظ التحديث وإرساله للإدارة' : 'إرسال بيانات التجهيز للإدارة'}</span>
            </button>
            {submission && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setEditing(false);
                }}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-600"
              >
                إلغاء
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
