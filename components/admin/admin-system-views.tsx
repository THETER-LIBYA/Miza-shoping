'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  Database,
  Download,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AppRole, IntegrationStatus } from '@/types/zarnix';
import { formatArabicDate } from '@/lib/format';
import { DEFAULT_PUBLIC_SETTINGS } from '@/lib/public-settings';
import {
  adminHeaders,
  AUDIT_ACTION_AR,
  downloadCsv,
  ROLE_META,
  type AdminAuditLog,
  type AdminTab,
  type NotifyFn,
} from './admin-types';
import {
  AdminPageHeader,
  ConfirmModal,
  EmptyState,
  StatusBadge,
} from './admin-ui';

interface StaffRoleRow {
  id: string;
  user_id: string;
  role: AppRole;
  created_at: string;
  profiles?: { full_name?: string; phone?: string; email?: string } | null;
}

interface SelectableUser {
  id: string;
  full_name: string;
  phone: string;
}

const RBAC_MATRIX: { cap: string; super_admin: boolean; admin: boolean; support: boolean; customer: boolean }[] = [
  { cap: 'إدارة المنتجات والتصنيفات والبنرات', super_admin: true, admin: true, support: false, customer: false },
  { cap: 'تعديل الطلبات والتسليمات والملفات', super_admin: true, admin: true, support: false, customer: false },
  { cap: 'تعديل أرصدة المحافظ يدوياً', super_admin: true, admin: true, support: false, customer: false },
  { cap: 'الرد على تذاكر الدعم الفني', super_admin: true, admin: true, support: true, customer: false },
  { cap: 'منح/سحب صلاحية admin و super_admin', super_admin: true, admin: false, support: false, customer: false },
  { cap: 'تعديل إعدادات المتجر والسياسات', super_admin: true, admin: true, support: false, customer: false },
];

export function AdminRolesView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [items, setItems] = useState<StaffRoleRow[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [targetUserId, setTargetUserId] = useState('');
  const [manualUuid, setManualUuid] = useState(false);
  const [role, setRole] = useState<AppRole>('support');
  const [saving, setSaving] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<StaffRoleRow | null>(null);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [rRes, uRes] = await Promise.all([
        fetch('/api/admin/roles', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
        fetch('/api/admin/users', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
      ]);
      const data = (await rRes.json().catch(() => ({}))) as {
        items?: StaffRoleRow[];
        error?: string;
      };
      if (!rRes.ok) {
        setLoadError(data.error || 'تعذر تحميل الأدوار والصلاحيات');
        return;
      }
      setItems(data.items ?? []);
      if (uRes.ok) {
        const uData = (await uRes.json().catch(() => ({}))) as { items?: SelectableUser[] };
        setUsers(uData.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ user_id: targetUserId.trim(), role }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر منح الصلاحية', 'error');
        return;
      }
      onNotify('تم منح الصلاحية وتوثيقها في سجل التدقيق', 'success');
      setTargetUserId('');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget || !isStaffReady) return;
    setRevoking(true);
    try {
      const res = await fetch(`/api/admin/roles?id=${encodeURIComponent(revokeTarget.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذرت إزالة الصلاحية (سحب الصلاحيات حصري للمدير العام)', 'error');
        setRevokeTarget(null);
        return;
      }
      onNotify('تمت إزالة الصلاحية', 'success');
      setRevokeTarget(null);
      await load();
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="الأدوار والصلاحيات (RBAC)"
        subtitle="إدارة فريق العمل وضبط حدود الوصول المحمية على مستوى الخادم وRLS."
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

      {/* Permission Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-black text-[#17183F]">
          مصفوفة الصلاحيات الأمنية
        </div>
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5">الصلاحية</th>
              <th className="px-3 py-2.5 text-center">super_admin</th>
              <th className="px-3 py-2.5 text-center">admin</th>
              <th className="px-3 py-2.5 text-center">support</th>
              <th className="px-3 py-2.5 text-center">customer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {RBAC_MATRIX.map((row) => (
              <tr key={row.cap}>
                <td className="px-4 py-2.5 font-bold text-[#17183F]">{row.cap}</td>
                {(['super_admin', 'admin', 'support', 'customer'] as const).map((r) => (
                  <td key={r} className="px-3 py-2.5 text-center font-black">
                    {row[r] ? <span className="text-emerald-600">✓</span> : <span className="text-slate-300">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!isStaffReady ? (
        <EmptyState icon={ShieldCheck} title="بانتظار ربط Supabase" description="سجّل دخول super_admin لإدارة أدوار الفريق." />
      ) : loadError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800">
          {loadError}
        </div>
      ) : (
        <>
          <form onSubmit={handleAssign} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
            <div className="flex flex-wrap gap-2.5">
              {!manualUuid && users.length > 0 ? (
                <select
                  required
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3 py-2 font-bold"
                >
                  <option value="">اختر المستخدم المراد ترقيته</option>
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
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  placeholder="User UUID (من قسم المستخدمين)"
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              )}
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AppRole)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="support">دعم فني (support)</option>
                <option value="admin">مدير (admin)</option>
                <option value="super_admin">مدير عام (super_admin)</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 font-bold text-white disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>منح الصلاحية</span>
              </button>
            </div>
            {users.length > 0 && (
              <button
                type="button"
                onClick={() => setManualUuid((v) => !v)}
                className="text-[10px] font-bold text-[#702BE8] hover:underline"
              >
                {manualUuid ? 'الاختيار من قائمة العملاء' : 'أو إدخال User UUID يدوياً'}
              </button>
            )}
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3">المستخدم</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3">الدور</th>
                  <th className="px-4 py-3 text-left">إزالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const meta = ROLE_META[item.role] ?? ROLE_META.customer;
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5 font-bold text-[#17183F]">{item.profiles?.full_name || '—'}</td>
                      <td className="px-4 py-2.5 tabular-nums" dir="ltr">{item.profiles?.phone || '—'}</td>
                      <td className="px-4 py-2.5"><StatusBadge tone={meta.tone}>{meta.label}</StatusBadge></td>
                      <td className="px-4 py-2.5 text-left">
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(item)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                          aria-label="سحب الصلاحية"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(revokeTarget)}
        title="إزالة الصلاحية؟"
        description={`سيتم سحب دور "${revokeTarget ? ROLE_META[revokeTarget.role]?.label : ''}" من "${revokeTarget?.profiles?.full_name || revokeTarget?.profiles?.phone || 'المستخدم'}".`}
        confirmLabel="سحب الصلاحية"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}

export function AdminAuditView({
  accessToken,
  isStaffReady,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
}) {
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (tableFilter !== 'all') params.set('table', tableFilter);
      const res = await fetch(`/api/admin/settings?${params.toString()}`, {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as {
        auditLogs?: AdminAuditLog[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر جلب سجل التدقيق');
        return;
      }
      setLogs(data.auditLogs ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, tableFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`سجل التدقيق الأمني (${logs.length})`}
        subtitle="سجل غير قابل للتعديل يوثّق كل عملية إدارية ومالية مع الفاعل والسبب والتفاصيل."
        actions={
          <div className="flex items-center gap-2">
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            {logs.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'zarnix-audit-log.csv',
                    ['العملية', 'الجدول', 'المعرّف', 'الفاعل', 'السبب', 'التاريخ'],
                    logs.map((l) => [l.action, l.target_table, l.target_id ?? '', l.profiles?.full_name ?? '', l.reason ?? '', l.created_at])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير CSV</span>
              </button>
            )}
          </div>
        }
      />

      {!isStaffReady ? (
        <EmptyState icon={History} title="بانتظار ربط قاعدة البيانات" description="سيظهر سجل التدقيق الكامل فور ربط Supabase." />
      ) : errorMsg ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800">
          {errorMsg}
        </div>
      ) : (
        <>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {['all', 'products', 'orders', 'profiles', 'wallet_ledger', 'coupons', 'banners', 'user_roles', 'app_settings'].map((tbl) => (
              <button
                key={tbl}
                type="button"
                onClick={() => setTableFilter(tbl)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                  tableFilter === tbl ? 'bg-[#702BE8] text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {tbl === 'all' ? 'الكل' : tbl}
              </button>
            ))}
          </div>
          {logs.length === 0 ? (
            <EmptyState icon={History} title="لا توجد عمليات مطابقة" />
          ) : (
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white text-xs">
              {logs.map((l) => (
                <div key={l.id} className="p-3.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => (prev === l.id ? null : l.id))}
                    className="flex w-full items-center justify-between gap-2 text-right"
                  >
                    <div className="min-w-0">
                      <span className="font-black text-[#17183F]">{AUDIT_ACTION_AR[l.action] ?? l.action}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-mono text-[11px] text-[#5B21B6]">{l.target_table}</span>
                      {l.reason && <p className="text-slate-500 mt-0.5">{l.reason}</p>}
                    </div>
                    <div className="shrink-0 text-left">
                      <p className="font-bold text-slate-600">{l.profiles?.full_name || 'إدارة'}</p>
                      <p className="text-[10px] text-slate-400">{formatArabicDate(l.created_at)}</p>
                    </div>
                  </button>
                  {expanded === l.id && (l.before_state || l.after_state) ? (
                    <pre
                      dir="ltr"
                      className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 text-[10px] text-emerald-300"
                    >
                      {JSON.stringify({ before: l.before_state, after: l.after_state }, null, 2)}
                    </pre>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface HealthCheckItem {
  id: string;
  category: 'database' | 'analytics' | 'integrations' | 'catalog' | 'security';
  title: string;
  status: 'pass' | 'warn' | 'fail';
  latencyMs: number;
  detail: string;
  actionTab?: string;
  actionLabel?: string;
}

interface HealthCheckResult {
  checkedAt: string;
  totalDurationMs: number;
  overallStatus: 'healthy' | 'warning' | 'critical';
  activeWriteTest: boolean;
  summary: {
    passed: number;
    warnings: number;
    failed: number;
    total: number;
  };
  checks: HealthCheckItem[];
  tableCounts: Record<string, { ok: boolean; count: number; error?: string }>;
}

const VALID_ADMIN_TABS: ReadonlySet<string> = new Set([
  'dashboard',
  'analytics',
  'products',
  'categories',
  'banners',
  'orders',
  'users',
  'wallets',
  'payments',
  'coupons',
  'reviews',
  'notifications',
  'seo',
  'security',
  'roles',
  'audit',
  'settings',
]);

export function AdminSettingsView({
  accessToken,
  isStaffReady,
  status,
  onNotify,
  onSettingsChanged,
  onNavigate,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  status: IntegrationStatus;
  onNotify: NotifyFn;
  onSettingsChanged?: () => void;
  onNavigate?: (tab: AdminTab) => void;
}) {
  const [storeName, setStoreName] = useState(DEFAULT_PUBLIC_SETTINGS.store.name);
  const [tagline, setTagline] = useState(DEFAULT_PUBLIC_SETTINGS.store.tagline_ar);
  const [supportEmail, setSupportEmail] = useState(DEFAULT_PUBLIC_SETTINGS.store.support_email);
  const [supportPhone, setSupportPhone] = useState(DEFAULT_PUBLIC_SETTINGS.store.support_phone);
  const [topupMin, setTopupMin] = useState(String(DEFAULT_PUBLIC_SETTINGS.payments.topup_min_lyd));
  const [topupMax, setTopupMax] = useState(String(DEFAULT_PUBLIC_SETTINGS.payments.topup_max_lyd));
  const [mypayNotice, setMypayNotice] = useState(DEFAULT_PUBLIC_SETTINGS.payments.mypay_notice_ar);
  const [privacyPolicy, setPrivacyPolicy] = useState(DEFAULT_PUBLIC_SETTINGS.policies.privacy_ar);
  const [termsPolicy, setTermsPolicy] = useState(DEFAULT_PUBLIC_SETTINGS.policies.terms_ar);
  const [deliveryNotice, setDeliveryNotice] = useState(DEFAULT_PUBLIC_SETTINGS.policies.delivery_notice);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthProbing, setHealthProbing] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/settings', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as {
        settings?: Array<{ key: string; value: Record<string, unknown> }>;
        error?: string;
      };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب الإعدادات', 'error');
        return;
      }
      const sp = data.settings?.find((s) => s.key === 'store_public')?.value;
      const pp = data.settings?.find((s) => s.key === 'payments_public')?.value;
      const pol = data.settings?.find((s) => s.key === 'policies_public')?.value;

      if (sp) {
        if (typeof sp.name === 'string') setStoreName(sp.name);
        if (typeof sp.tagline_ar === 'string') setTagline(sp.tagline_ar);
        else if (typeof sp.tagline === 'string') setTagline(sp.tagline);
        if (typeof sp.support_email === 'string') setSupportEmail(sp.support_email);
        if (typeof sp.support_phone === 'string') setSupportPhone(sp.support_phone);
      }
      if (pp || sp) {
        const minVal = pp?.topup_min_lyd ?? sp?.min_deposit_lyd;
        const maxVal = pp?.topup_max_lyd ?? sp?.max_deposit_lyd;
        if (typeof minVal === 'number') setTopupMin(String(minVal));
        if (typeof maxVal === 'number') setTopupMax(String(maxVal));
        if (typeof pp?.mypay_notice_ar === 'string') setMypayNotice(pp.mypay_notice_ar);
      }
      if (pol) {
        if (typeof pol.privacy_ar === 'string' && pol.privacy_ar.trim()) {
          setPrivacyPolicy(pol.privacy_ar);
        }
        if (typeof pol.terms_ar === 'string' && pol.terms_ar.trim()) {
          setTermsPolicy(pol.terms_ar);
        }
        if (typeof pol.delivery_notice === 'string' && pol.delivery_notice.trim()) {
          setDeliveryNotice(pol.delivery_notice);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  const runHealthCheck = useCallback(
    async (activeWriteTest: boolean) => {
      if (!isStaffReady) return;
      if (activeWriteTest) setHealthProbing(true);
      else setHealthLoading(true);
      try {
        const res = await fetch('/api/admin/health', {
          method: activeWriteTest ? 'POST' : 'GET',
          credentials: 'include',
          headers: adminHeaders(accessToken),
        });
        const data = (await res.json().catch(() => ({}))) as HealthCheckResult & { error?: string };
        if (!res.ok) {
          if (activeWriteTest) onNotify(data.error || 'تعذر تنفيذ فحص النظام الحي', 'error');
          return;
        }
        setHealthResult(data);
        if (activeWriteTest) {
          const okCount = data.summary?.passed ?? 0;
          const totCount = data.summary?.total ?? 0;
          onNotify(
            data.overallStatus === 'healthy'
              ? `اكتمل الفحص الشامل: جميع المؤشرات سليمة (${okCount}/${totCount})`
              : `اكتمل الفحص الشامل (${okCount}/${totCount} ناجح · ${data.summary?.warnings ?? 0} تنبيه)`,
            data.overallStatus === 'critical' ? 'error' : 'success'
          );
        }
      } finally {
        setHealthLoading(false);
        setHealthProbing(false);
      }
    },
    [accessToken, isStaffReady, onNotify]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadSettings();
      void runHealthCheck(false);
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadSettings, runHealthCheck]);

  const saveKey = async (key: 'store_public' | 'payments_public' | 'policies_public', value: Record<string, unknown>) => {
    if (!isStaffReady) {
      onNotify('حفظ الإعدادات يتطلب ربط Supabase وفتح بوابة الإدارة.', 'error');
      return;
    }
    if (key === 'payments_public') {
      const minNum = Number(topupMin);
      const maxNum = Number(topupMax);
      if (!Number.isFinite(minNum) || !Number.isFinite(maxNum) || minNum < 10 || maxNum > 5000 || minNum >= maxNum) {
        onNotify('حدود الشحن يجب أن تكون بين 10 و 5000 د.ل مع كون الأدنى أقل من الأقصى.', 'error');
        return;
      }
    }
    setSavingKey(key);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ key, value }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ الإعدادات', 'error');
        return;
      }
      onNotify('تم حفظ الإعدادات وتحديث المتجر مباشرة', 'success');
      onSettingsChanged?.();
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="إعدادات المتجر والتكاملات"
        subtitle="مراقبة جاهزية Supabase و Resala و MyPay، وتخصيص بيانات المتجر والسياسات وحدود الشحن."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void loadSettings()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )
        }
      />

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { name: 'Supabase PostgreSQL & Auth', ok: status.supabaseConfigured, desc: 'قاعدة البيانات والمصادقة والتخزين' },
          { name: 'Resala SMS API (مباشر)', ok: status.resalaConfigured, desc: 'رسائل التحقق OTP مباشرة من الخادم' },
          { name: 'MyPay Gateway & Webhook', ok: status.mypayConfigured, desc: `${status.enabledPaymentMethods.length} وسائل دفع مفعلة` },
        ].map((srv) => (
          <div key={srv.name} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Settings className="h-4 w-4 text-[#702BE8]" />
              <StatusBadge tone={srv.ok ? 'green' : 'amber'}>{srv.ok ? 'متصل' : 'بانتظار المفاتيح'}</StatusBadge>
            </div>
            <p className="text-sm font-black text-[#17183F]">{srv.name}</p>
            <p className="text-[11px] text-slate-500">{srv.desc}</p>
          </div>
        ))}
      </div>

      {/* Production Diagnostics & Health Check Center */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFF] text-[#702BE8]">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[#17183F]">مركز الفحص الحي وجاهزية الإنتاج</h2>
              <p className="text-[11px] text-slate-500">
                فحص فعلي لجداول PostgreSQL ومسار التحليلات وبوابات الدفع وسلامة الكتالوج والأمان.
              </p>
            </div>
          </div>
          {isStaffReady && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runHealthCheck(false)}
                disabled={healthLoading || healthProbing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                <span>فحص سريع</span>
              </button>
              <button
                type="button"
                onClick={() => void runHealthCheck(true)}
                disabled={healthLoading || healthProbing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#5B21B6] disabled:opacity-60"
              >
                {healthProbing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                <span>فحص حي شامل (قراءة + كتابة)</span>
              </button>
            </div>
          )}
        </div>

        {!isStaffReady ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-slate-600">
            تعمل الفحوصات الحية مباشرة على الخادم فور ربط متغيرات Supabase وتسجيل دخول مدير النظام.
          </div>
        ) : healthLoading && !healthResult ? (
          <div className="flex items-center justify-center gap-2 py-8 text-slate-500 font-bold">
            <Loader2 className="h-4 w-4 animate-spin text-[#702BE8]" />
            <span>جاري فحص الجداول والخدمات...</span>
          </div>
        ) : healthResult ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={
                    healthResult.overallStatus === 'healthy'
                      ? 'green'
                      : healthResult.overallStatus === 'warning'
                      ? 'amber'
                      : 'rose'
                  }
                >
                  {healthResult.overallStatus === 'healthy'
                    ? 'جميع الأنظمة سليمة'
                    : healthResult.overallStatus === 'warning'
                    ? 'يتطلب مراجعة'
                    : 'تنبيه حرج'}
                </StatusBadge>
                <span className="font-bold text-[#17183F] tabular-nums">
                  {healthResult.summary.passed}/{healthResult.summary.total} فحوصات ناجحة
                </span>
                {healthResult.activeWriteTest && (
                  <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    تم التحقق من الكتابة الفعلية والاتصال
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                <span>زمن الفحص: {healthResult.totalDurationMs}ms</span>
                <span>{formatArabicDate(healthResult.checkedAt)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {healthResult.checks.map((chk) => {
                const Icon =
                  chk.status === 'pass'
                    ? CheckCircle2
                    : chk.status === 'warn'
                    ? AlertTriangle
                    : XCircle;
                const iconClass =
                  chk.status === 'pass'
                    ? 'text-emerald-600'
                    : chk.status === 'warn'
                    ? 'text-amber-600'
                    : 'text-rose-600';
                const targetTab =
                  chk.actionTab && VALID_ADMIN_TABS.has(chk.actionTab)
                    ? (chk.actionTab as AdminTab)
                    : null;
                return (
                  <div
                    key={chk.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconClass}`} />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="font-black text-[#17183F]">{chk.title}</p>
                          {chk.latencyMs > 0 && (
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {chk.latencyMs}ms
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-600">{chk.detail}</p>
                      </div>
                    </div>
                    {targetTab && chk.actionLabel && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(targetTab)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-bold text-[#5B21B6] hover:bg-[#F3EDFF]"
                      >
                        <span>{chk.actionLabel}</span>
                        <ArrowUpLeft className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-2 text-[11px] font-black text-slate-600">
                <Database className="h-3.5 w-3.5 text-[#702BE8]" />
                <span>أحجام وسلامة جداول قاعدة البيانات المباشرة</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {Object.entries(healthResult.tableCounts).map(([tbl, info]) => (
                  <div
                    key={tbl}
                    className={`rounded-xl border px-3 py-2 ${
                      info.ok ? 'border-slate-200 bg-slate-50/70' : 'border-rose-200 bg-rose-50'
                    }`}
                  >
                    <p className="font-mono text-[10px] font-bold text-slate-500 truncate" dir="ltr">
                      {tbl}
                    </p>
                    <p className="mt-0.5 text-sm font-black text-[#17183F] tabular-nums">
                      {info.ok ? info.count.toLocaleString('en-US') : 'خطأ'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Store General Settings */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-black text-[#17183F]">بيانات المتجر العامة</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block font-bold text-slate-600">
            اسم المتجر
            <input type="text" value={storeName} onChange={(e) => setStoreName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
          <label className="block font-bold text-slate-600">
            الشعار الفرعي
            <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
          <label className="block font-bold text-slate-600">
            بريد الدعم
            <input type="email" dir="ltr" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
          <label className="block font-bold text-slate-600">
            رقم الدعم
            <input type="text" dir="ltr" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
        </div>
        <button
          type="button"
          disabled={savingKey === 'store_public'}
          onClick={() =>
            void saveKey('store_public', {
              name: storeName.trim(),
              tagline: tagline.trim(),
              tagline_ar: tagline.trim(),
              support_email: supportEmail.trim(),
              support_phone: supportPhone.trim(),
            })
          }
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-5 py-2 font-extrabold text-white"
        >
          {savingKey === 'store_public' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>حفظ بيانات المتجر</span>
        </button>
      </div>

      {/* Payments Public Limits */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-black text-[#17183F]">إعدادات شحن المحفظة (الظاهرة للعملاء)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block font-bold text-slate-600">
            الحد الأدنى للشحن (LYD)
            <input type="number" min={10} max={5000} value={topupMin} onChange={(e) => setTopupMin(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums" />
          </label>
          <label className="block font-bold text-slate-600">
            الحد الأقصى للشحن (LYD)
            <input type="number" min={10} max={5000} value={topupMax} onChange={(e) => setTopupMax(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums" />
          </label>
        </div>
        <label className="block font-bold text-slate-600">
          ملاحظة الدفع للعميل
          <input type="text" value={mypayNotice} onChange={(e) => setMypayNotice(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
        </label>
        <button
          type="button"
          disabled={savingKey === 'payments_public'}
          onClick={() => void saveKey('payments_public', { topup_min_lyd: Number(topupMin), topup_max_lyd: Number(topupMax), mypay_notice_ar: mypayNotice })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-5 py-2 font-extrabold text-white"
        >
          {savingKey === 'payments_public' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>حفظ إعدادات الدفع</span>
        </button>
      </div>

      {/* Policies */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-black text-[#17183F]">السياسات والشروط القانونية</h2>
        <label className="block font-bold text-slate-600">
          سياسة الخصوصية
          <textarea rows={3} value={privacyPolicy} onChange={(e) => setPrivacyPolicy(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
        </label>
        <label className="block font-bold text-slate-600">
          الشروط والأحكام
          <textarea rows={3} value={termsPolicy} onChange={(e) => setTermsPolicy(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
        </label>
        <label className="block font-bold text-slate-600">
          ضوابط التسليم والملكية
          <textarea rows={3} value={deliveryNotice} onChange={(e) => setDeliveryNotice(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" />
        </label>
        <button
          type="button"
          disabled={savingKey === 'policies_public'}
          onClick={() =>
            void saveKey('policies_public', {
              privacy_ar: privacyPolicy.trim(),
              terms_ar: termsPolicy.trim(),
              delivery_notice: deliveryNotice.trim(),
            })
          }
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-5 py-2 font-extrabold text-white"
        >
          {savingKey === 'policies_public' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>حفظ السياسات</span>
        </button>
      </div>
    </div>
  );
}

