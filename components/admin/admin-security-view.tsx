'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Download,
  Fingerprint,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { SecurityEvent } from '@/types/zarnix';
import { formatArabicDate } from '@/lib/format';
import { registerBiometricPasskey } from '@/lib/biometrics-client';
import { adminHeaders, downloadCsv, type NotifyFn } from './admin-types';
import { AdminPageHeader, EmptyState, StatusBadge } from './admin-ui';

interface ChecklistItem {
  id: string;
  label: string;
  ok: boolean;
}

interface SecurityResponse {
  securityScore: number;
  checklist: ChecklistItem[];
  stats: {
    activePasskeys: number;
    activePushSubs: number;
    blockedRateLimits: number;
    criticalEvents24h: number;
    adminHasPasskey: boolean;
    adminStepUpEnabled: boolean;
  };
  events: SecurityEvent[];
  needsMigration: boolean;
}

export function AdminSecurityView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [data, setData] = useState<SecurityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [enrolling, setEnrolling] = useState(false);
  const [togglingStepUp, setTogglingStepUp] = useState(false);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/security', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      if (res.ok) {
        const json = (await res.json()) as SecurityResponse;
        setData(json);
      } else {
        onNotify('تعذر تحميل بيانات مركز الأمان (تأكد من صلاحية المدير).', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const handleEnrollAdminPasskey = async () => {
    setEnrolling(true);
    try {
      const res = await registerBiometricPasskey('جهاز الإدارة الموثوق', accessToken);
      if (!res.ok) {
        onNotify(res.error || 'تعذر تسجيل بصمة المدير.', 'error');
        return;
      }
      onNotify('تم تفعيل بصمة المدير بنجاح', 'success');
      await load();
    } finally {
      setEnrolling(false);
    }
  };

  const handleToggleAdminStepUp = async () => {
    if (!data) return;
    if (!data.stats.adminStepUpEnabled && !data.stats.adminHasPasskey) {
      onNotify('سجّل بصمة لحسابك الإداري أولاً قبل تفعيل الإلزام.', 'error');
      return;
    }
    setTogglingStepUp(true);
    try {
      const nextVal = !data.stats.adminStepUpEnabled;
      const res = await fetch('/api/notifications/preferences', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ require_biometric_for_admin: nextVal }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(
          res.status === 401
            ? 'يرجى تسجيل الدخول بحساب المدير برقم الهاتف أولاً لتفعيل إعداد البصمة.'
            : json.error || 'تعذر تغيير إعداد البصمة الإدارية.',
          'error'
        );
        return;
      }
      onNotify(
        nextVal ? 'تم إلزام البصمة للعمليات المالية الإدارية' : 'تم إيقاف إلزام البصمة الإدارية',
        'success'
      );
      await load();
    } finally {
      setTogglingStepUp(false);
    }
  };

  const events = (data?.events ?? []).filter((e) =>
    severityFilter === 'all' ? true : e.severity === severityFilter
  );

  const exportCsv = () => {
    downloadCsv(
      `zarnix-security-events-${new Date().toISOString().slice(0, 10)}.csv`,
      ['التاريخ', 'نوع الحدث', 'الخطورة', 'بصمة المصدر', 'المتصفح'],
      events.map((e) => [
        e.created_at,
        e.event_type,
        e.severity,
        e.ip_hash ?? '',
        e.user_agent ?? '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="مركز الأمان والحماية"
        subtitle="مراقبة جاهزية الحماية، البصمات المسجلة (Passkeys)، سجل الأحداث الأمنية غير القابل للتعديل، وحظر المحاولات المشبوهة."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
            {events.length > 0 && (
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#17183F] px-3 py-2 text-xs font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير CSV</span>
              </button>
            )}
          </div>
        }
      />

      {!isStaffReady ? (
        <EmptyState
          icon={ShieldCheck}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير العام بعد ربط Supabase وتنفيذ الترحيل 0005 لعرض مركز الأمان."
        />
      ) : (
        <>
          {data?.needsMigration && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-900">
              يرجى تنفيذ ملف SQL Migration <span dir="ltr">0005_security_pwa_notifications.sql</span> لتفعيل جداول الأمان وسجل الأحداث ومفاتيح البصمة.
            </div>
          )}

          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>درجة الجاهزية الأمنية</span>
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-[#17183F] tabular-nums">
                {data?.securityScore ?? 0}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>بصمات نشطة (Passkeys)</span>
                <Fingerprint className="h-4 w-4 text-[#702BE8]" />
              </div>
              <p className="mt-2 text-2xl font-black text-[#17183F] tabular-nums">
                {data?.stats.activePasskeys ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>اشتراكات Web Push</span>
                <BellRing className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-[#17183F] tabular-nums">
                {data?.stats.activePushSubs ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>تنبيهات حرجة (24 ساعة)</span>
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-rose-700 tabular-nums">
                {data?.stats.criticalEvents24h ?? 0}
              </p>
            </div>
          </div>

          {/* Admin biometric actions + checklist */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-black text-[#17183F] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#702BE8]" />
                <span>حماية حساب المدير بالبصمة</span>
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                عند تفعيل الإلزام، يطلب الخادم التحقق بالبصمة قبل تنفيذ أي تعديل مالي على محافظ
                العملاء عبر لوحة التحكم.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={enrolling}
                  onClick={() => void handleEnrollAdminPasskey()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#702BE8] px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
                >
                  {enrolling ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Fingerprint className="h-4 w-4" />
                  )}
                  <span>{data?.stats.adminHasPasskey ? 'إضافة جهاز بصمة آخر' : 'تفعيل بصمة المدير'}</span>
                </button>
                <button
                  type="button"
                  disabled={togglingStepUp}
                  onClick={() => void handleToggleAdminStepUp()}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold ${
                    data?.stats.adminStepUpEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {data?.stats.adminStepUpEnabled
                      ? 'إلزام البصمة الإدارية: مفعّل'
                      : 'تفعيل إلزام البصمة للعمليات المالية'}
                  </span>
                </button>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600">
                القيود المؤقتة النشطة (Rate Limit):{' '}
                <span className="text-[#17183F] tabular-nums">{data?.stats.blockedRateLimits ?? 0}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-black text-[#17183F] mb-2">قائمة التحقق الأمني</h3>
              {(data?.checklist ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-700">{item.label}</span>
                  {item.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-amber-500" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Immutable security events log */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-black text-[#17183F] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span>سجل الأحداث الأمنية غير القابل للتعديل ({events.length})</span>
              </h3>
              <div className="flex gap-1">
                {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      severityFilter === sev ? 'bg-[#17183F] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sev === 'all' ? 'الكل' : sev === 'info' ? 'معلومة' : sev === 'warning' ? 'تحذير' : 'حرج'}
                  </button>
                ))}
              </div>
            </div>

            {events.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">لا توجد أحداث أمنية مسجلة ضمن هذا التصنيف.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">الوقت</th>
                      <th className="px-4 py-2.5">الحدث</th>
                      <th className="px-4 py-2.5">الخطورة</th>
                      <th className="px-4 py-2.5">المصدر</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {events.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                          {formatArabicDate(ev.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-[#17183F]" dir="ltr">
                          {ev.event_type}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            tone={
                              ev.severity === 'critical'
                                ? 'rose'
                                : ev.severity === 'warning'
                                ? 'amber'
                                : 'blue'
                            }
                          >
                            {ev.severity === 'critical'
                              ? 'حرج'
                              : ev.severity === 'warning'
                              ? 'تحذير'
                              : 'معلومة'}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400" dir="ltr">
                          {ev.ip_hash || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
