'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { WalletQrCode } from '@/components/ui/wallet-qr-code';
import { formatArabicDate, formatLYD } from '@/lib/format';
import {
  DEFAULT_USDT_CONFIG,
  USDT_NETWORK_META,
  isValidBep20Address,
  isValidTrc20Address,
  type UsdtTopupConfig,
  type UsdtTopupRequestRecord,
} from '@/lib/usdt-topup';
import { adminHeaders, type NotifyFn } from './admin-types';
import { AdminPageHeader, EmptyState, StatCard, StatusBadge } from './admin-ui';

interface AdminUsdtRequestRow extends UsdtTopupRequestRecord {
  profiles?: { full_name?: string; phone?: string } | null;
}

interface AdminUsdtStats {
  pendingCount: number;
  pendingUsdt: number;
  approvedCount: number;
  approvedUsdt: number;
  approvedLyd: number;
  rejectedCount: number;
}

export function AdminUsdtView({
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
  const [subTab, setSubTab] = useState<'requests' | 'settings'>('requests');
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [config, setConfig] = useState<UsdtTopupConfig>(DEFAULT_USDT_CONFIG);
  const [requests, setRequests] = useState<AdminUsdtRequestRow[]>([]);
  const [stats, setStats] = useState<AdminUsdtStats>({
    pendingCount: 0,
    pendingUsdt: 0,
    approvedCount: 0,
    approvedUsdt: 0,
    approvedLyd: 0,
    rejectedCount: 0,
  });
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<AdminUsdtRequestRow | null>(null);
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject'>('approve');
  const [creditLydInput, setCreditLydInput] = useState<string>('');
  const [adminNote, setAdminNote] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadData = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/usdt', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const json = (await res.json().catch(() => ({}))) as {
        config?: UsdtTopupConfig;
        requests?: AdminUsdtRequestRow[];
        stats?: AdminUsdtStats;
        error?: string;
      };
      if (!res.ok) {
        onNotify(json.error || 'تعذر تحميل بيانات شحن USDT', 'error');
        return;
      }
      if (json.config) setConfig(json.config);
      if (json.requests) setRequests(json.requests);
      if (json.stats) setStats(json.stats);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) return;
    setSavingConfig(true);
    try {
      const res = await fetch('/api/admin/usdt', {
        method: 'PUT',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          enabled: config.enabled,
          trc20_address: config.trc20_address.trim(),
          bep20_address: config.bep20_address.trim(),
          rate_lyd_per_usdt: Number(config.rate_lyd_per_usdt),
          min_usdt: Number(config.min_usdt),
          max_usdt: Number(config.max_usdt),
          instructions_ar: config.instructions_ar.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: UsdtTopupConfig;
        error?: string;
      };
      if (!res.ok) {
        onNotify(json.error || 'تعذر حفظ إعدادات USDT', 'error');
        return;
      }
      if (json.config) setConfig(json.config);
      onNotify('تم حفظ إعدادات USDT وتحديث الباركود التلقائي بنجاح.', 'success');
    } finally {
      setSavingConfig(false);
    }
  };

  const openReview = (row: AdminUsdtRequestRow, action: 'approve' | 'reject') => {
    setReviewTarget(row);
    setReviewAction(action);
    setCreditLydInput(String(row.estimated_lyd));
    setAdminNote('');
  };

  const handleSubmitReview = async () => {
    if (!reviewTarget || !isStaffReady) return;
    setSubmittingReview(true);
    try {
      const payload: Record<string, unknown> = {
        id: reviewTarget.id,
        action: reviewAction,
        admin_note: adminNote.trim() || null,
      };
      if (reviewAction === 'approve') {
        const parsedLyd = Number(creditLydInput);
        if (!Number.isFinite(parsedLyd) || parsedLyd <= 0) {
          onNotify('أدخل مبلغ الدينار الليبي الصحيح للشحن.', 'error');
          setSubmittingReview(false);
          return;
        }
        payload.credit_lyd = Number(parsedLyd.toFixed(2));
      } else if (adminNote.trim().length < 3) {
        onNotify('اكتب سبب واضح لرفض طلب الشحن.', 'error');
        setSubmittingReview(false);
        return;
      }

      const res = await fetch('/api/admin/usdt', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        onNotify(json.error || 'تعذر تنفيذ المراجعة', 'error');
        return;
      }
      onNotify(
        reviewAction === 'approve'
          ? 'تم اعتماد التحويل وشحن محفظة العميل وإرسال الإشعار بنجاح.'
          : 'تم رفض طلب الشحن وإبلاغ العميل بالسبب.',
        'success'
      );
      setReviewTarget(null);
      await loadData();
      onChanged?.();
    } finally {
      setSubmittingReview(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('تعذر النسخ التلقائي.', 'info');
    }
  };

  if (!isStaffReady) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          title="شحن USDT والمبالغ الكبيرة"
          subtitle="إدارة محافظ TRON (TRC20) و BNB (BEP20)، توليد الباركود التلقائي، ومراجعة طلبات الشحن."
        />
        <EmptyState
          icon={Coins}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير بعد ربط Supabase لإدارة شحن USDT والموافقة على الطلبات."
        />
      </div>
    );
  }

  const filteredRequests = requests.filter((r) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending') return r.status === 'pending' || r.status === 'processing';
    return r.status === statusFilter;
  });

  const trcValid = !config.trc20_address.trim() || isValidTrc20Address(config.trc20_address);
  const bepValid = !config.bep20_address.trim() || isValidBep20Address(config.bep20_address);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="شحن USDT والمبالغ الكبيرة"
        subtitle="إدارة عناوين محافظ TRON (TRC20) و BNB (BEP20) مع توليد باركود تلقائي فوري، ومراجعة الحوالات قبل شحن المحافظ."
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        }
      />

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="طلبات بانتظار المراجعة"
          value={String(stats.pendingCount)}
          sub={`بقيمة ${stats.pendingUsdt.toLocaleString('en-US')} USDT`}
          icon={Clock}
          accent="amber"
          loading={loading}
        />
        <StatCard
          label="USDT معتمد"
          value={`${stats.approvedUsdt.toLocaleString('en-US')} $`}
          sub={`${stats.approvedCount} طلب مكتمل`}
          icon={Coins}
          accent="emerald"
          loading={loading}
        />
        <StatCard
          label="إجمالي المشحون (LYD)"
          value={formatLYD(stats.approvedLyd)}
          sub={`سعر الصرف: ${config.rate_lyd_per_usdt} د.ل`}
          icon={CheckCircle2}
          accent="violet"
          loading={loading}
        />
        <StatCard
          label="حالة الخدمة"
          value={config.enabled ? 'مفعّلة' : 'متوقفة'}
          sub={`${config.trc20_address ? 'TRC20 ' : ''}${config.bep20_address ? 'BEP20' : ''}`.trim() || 'أضف عنوان محفظة'}
          icon={QrCode}
          accent={config.enabled ? 'emerald' : 'slate'}
          loading={loading}
        />
      </div>

      {/* Sub-navigation tabs */}
      <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1.5 gap-1">
        <button
          type="button"
          onClick={() => setSubTab('requests')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            subTab === 'requests'
              ? 'bg-[#702BE8] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>طلبات الشحن ({requests.length})</span>
          {stats.pendingCount > 0 && (
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
              subTab === 'requests' ? 'bg-white text-[#5B21B6]' : 'bg-rose-500 text-white'
            }`}>
              {stats.pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('settings')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            subTab === 'settings'
              ? 'bg-[#702BE8] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>إعدادات المحافظ والباركود</span>
        </button>
      </div>

      {subTab === 'settings' ? (
        <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-5">
          {/* Enable/Disable Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-black text-[#17183F]">تفعيل زر «شحن مبلغ كبير (USDT)» للعملاء</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  يظهر أسفل زر الشحن الإلكتروني مباشرة داخل صفحة محفظة العميل مع الباركود التلقائي.
                </p>
              </div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig((c) => ({ ...c, enabled: e.target.checked }))}
                className="peer sr-only"
              />
              <div className="h-7 w-12 rounded-full bg-slate-200 transition peer-checked:bg-emerald-600 after:absolute after:top-1 after:right-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:-translate-x-5" />
            </label>
          </div>

          {/* Wallets + Live Automatic QR Previews */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* TRON TRC20 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-[#17183F]">محفظة TRON (TRC20)</h3>
                  <p className="text-[11px] text-slate-500">يبدأ عادة بحرف T ويتكون من 34 خانة</p>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${USDT_NETWORK_META.TRC20.badgeCls}`}>
                  TRC20
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان محفظة الاستقبال TRC20
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.trc20_address}
                  onChange={(e) => setConfig((c) => ({ ...c, trc20_address: e.target.value }))}
                  placeholder="T..."
                  className={`w-full rounded-xl border bg-slate-50 px-3.5 py-2.5 font-mono text-xs font-bold outline-none focus:bg-white ${
                    trcValid ? 'border-slate-200 focus:border-[#702BE8]' : 'border-rose-400 bg-rose-50'
                  }`}
                />
                {!trcValid && (
                  <p className="mt-1 text-[11px] font-bold text-rose-600">
                    عنوان TRC20 غير صالح (يجب أن يبدأ بـ T ويتكون من 34 خانة).
                  </p>
                )}
              </div>

              <div className="flex justify-center rounded-2xl bg-slate-50 p-4 border border-slate-100">
                <WalletQrCode
                  value={trcValid ? config.trc20_address : ''}
                  size={168}
                  showDownload
                  downloadName="miza-trc20-qr.png"
                  label="معاينة الباركود التلقائي — TRC20"
                />
              </div>
            </div>

            {/* BNB BEP20 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-[#17183F]">محفظة BNB Smart Chain (BEP20)</h3>
                  <p className="text-[11px] text-slate-500">يبدأ بـ 0x ويتكون من 42 خانة</p>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${USDT_NETWORK_META.BEP20.badgeCls}`}>
                  BEP20
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان محفظة الاستقبال BEP20
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.bep20_address}
                  onChange={(e) => setConfig((c) => ({ ...c, bep20_address: e.target.value }))}
                  placeholder="0x..."
                  className={`w-full rounded-xl border bg-slate-50 px-3.5 py-2.5 font-mono text-xs font-bold outline-none focus:bg-white ${
                    bepValid ? 'border-slate-200 focus:border-[#702BE8]' : 'border-rose-400 bg-rose-50'
                  }`}
                />
                {!bepValid && (
                  <p className="mt-1 text-[11px] font-bold text-rose-600">
                    عنوان BEP20 غير صالح (يجب أن يبدأ بـ 0x ويتكون من 42 خانة).
                  </p>
                )}
              </div>

              <div className="flex justify-center rounded-2xl bg-slate-50 p-4 border border-slate-100">
                <WalletQrCode
                  value={bepValid ? config.bep20_address : ''}
                  size={168}
                  showDownload
                  downloadName="miza-bep20-qr.png"
                  label="معاينة الباركود التلقائي — BEP20"
                />
              </div>
            </div>
          </div>

          {/* Exchange Rate, Limits & Instructions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-black text-[#17183F]">سعر الصرف وحدود الشحن والتعليمات</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  سعر 1 USDT بالدينار الليبي
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0.1}
                  max={100}
                  required
                  value={config.rate_lyd_per_usdt}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, rate_lyd_per_usdt: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black tabular-nums outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الحد الأدنى (USDT)
                </label>
                <input
                  type="number"
                  step="1"
                  min={1}
                  max={50000}
                  required
                  value={config.min_usdt}
                  onChange={(e) => setConfig((c) => ({ ...c, min_usdt: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black tabular-nums outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الحد الأقصى (USDT)
                </label>
                <input
                  type="number"
                  step="1"
                  min={1}
                  max={500000}
                  required
                  value={config.max_usdt}
                  onChange={(e) => setConfig((c) => ({ ...c, max_usdt: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black tabular-nums outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                تعليمات الدفع التي تظهر للعميل
              </label>
              <textarea
                rows={3}
                required
                value={config.instructions_ar}
                onChange={(e) => setConfig((c) => ({ ...c, instructions_ar: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig || !trcValid || !bepValid}
                className="inline-flex items-center gap-2 rounded-xl bg-[#702BE8] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-55"
              >
                {savingConfig ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>حفظ الإعدادات وتحديث الباركود</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Status filter */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'pending', label: `قيد المراجعة (${stats.pendingCount})` },
                { id: 'approved', label: `تم الشحن (${stats.approvedCount})` },
                { id: 'rejected', label: `مرفوض (${stats.rejectedCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition border ${
                  statusFilter === f.id
                    ? 'border-[#702BE8] bg-[#F3EDFF] text-[#5B21B6]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              icon={Coins}
              title="لا توجد طلبات شحن USDT في هذه القائمة"
              description="عندما يرسل أي عميل حوالة USDT عبر شبكة TRON أو BNB ستظهر هنا فوراً للمراجعة وشحن المحفظة."
            />
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((row) => {
                const netMeta = USDT_NETWORK_META[row.network];
                const customerName = row.profiles?.full_name || 'عميل';
                const customerPhone = row.profiles?.phone || '';
                const isPending = row.status === 'pending' || row.status === 'processing';
                return (
                  <div
                    key={row.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-[#17183F]">{customerName}</span>
                          {customerPhone && (
                            <span dir="ltr" className="text-[11px] font-mono text-slate-500">
                              {customerPhone}
                            </span>
                          )}
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${netMeta.badgeCls}`}>
                            {row.network}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {formatArabicDate(row.created_at)}
                        </p>
                      </div>
                      <StatusBadge
                        tone={
                          row.status === 'approved'
                            ? 'green'
                            : row.status === 'rejected'
                            ? 'rose'
                            : 'amber'
                        }
                      >
                        {row.status === 'approved'
                          ? 'تم الشحن'
                          : row.status === 'rejected'
                          ? 'مرفوض'
                          : 'قيد المراجعة'}
                      </StatusBadge>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs tabular-nums">
                      <div>
                        <p className="text-[10px] text-slate-500">المبلغ المرسل</p>
                        <p className="font-black text-emerald-700">{row.amount_usdt} USDT</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">سعر الصرف وقت الطلب</p>
                        <p className="font-bold text-[#17183F]">{row.rate_lyd_per_usdt} د.ل</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">المعادل بالدينار</p>
                        <p className="font-black text-[#5B21B6]">
                          {formatLYD(row.credited_lyd ?? row.estimated_lyd)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">مرجع القيد</p>
                        <p className="font-mono text-[10px] font-bold text-slate-600 truncate">
                          {row.ledger_ref || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px]">
                      <div className="min-w-0 flex-1">
                        <span className="text-slate-400 font-bold ml-1.5">TxID:</span>
                        <span dir="ltr" className="font-mono font-bold text-[#17183F] break-all">
                          {row.tx_hash}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(row.id, row.tx_hash)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-200 shrink-0"
                      >
                        {copiedKey === row.id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedKey === row.id ? 'نُسخ' : 'نسخ'}</span>
                      </button>
                    </div>

                    {(row.sender_wallet || row.note || row.admin_note) && (
                      <div className="space-y-1 text-[11px] text-slate-600">
                        {row.sender_wallet && (
                          <p>
                            <span className="font-bold text-slate-500">محفظة المرسل: </span>
                            <span dir="ltr" className="font-mono">{row.sender_wallet}</span>
                          </p>
                        )}
                        {row.note && (
                          <p>
                            <span className="font-bold text-slate-500">ملاحظة العميل: </span>
                            {row.note}
                          </p>
                        )}
                        {row.admin_note && (
                          <p>
                            <span className="font-bold text-slate-500">ملاحظة الإدارة: </span>
                            {row.admin_note}
                          </p>
                        )}
                      </div>
                    )}

                    {isPending && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openReview(row, 'approve')}
                          className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>اعتماد وشحن المحفظة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openReview(row, 'reject')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>رفض</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Approve / Reject Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-sm"
          onClick={() => setReviewTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-black text-[#17183F]">
              {reviewAction === 'approve'
                ? 'اعتماد التحويل وشحن محفظة العميل'
                : 'رفض طلب شحن USDT'}
            </h3>

            <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1 tabular-nums">
              <p className="font-bold text-[#17183F]">
                العميل: {reviewTarget.profiles?.full_name || reviewTarget.profiles?.phone || 'عميل'}
              </p>
              <p className="text-slate-600">
                المبلغ المرسل: <strong>{reviewTarget.amount_usdt} USDT ({reviewTarget.network})</strong>
              </p>
              <p dir="ltr" className="font-mono text-[10px] text-slate-500 break-all text-right">
                TxID: {reviewTarget.tx_hash}
              </p>
            </div>

            {reviewAction === 'approve' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المبلغ النهائي المراد إضافته للمحفظة (د.ل)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  value={creditLydInput}
                  onChange={(e) => setCreditLydInput(e.target.value)}
                  className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3.5 py-2.5 text-base font-black text-emerald-900 tabular-nums outline-none focus:border-emerald-600"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  القيمة المحسوبة تلقائياً: {formatLYD(reviewTarget.estimated_lyd)} (يمكنك تعديلها عند الحاجة).
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {reviewAction === 'approve' ? 'ملاحظة للإيصال (اختياري)' : 'سبب الرفض (مطلوب) *'}
              </label>
              <textarea
                rows={2}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={
                  reviewAction === 'approve'
                    ? 'تم التحقق من وصول الحوالة...'
                    : 'مثال: لم يصل التحويل أو معرّف TxID غير صحيح'
                }
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-[#702BE8]"
              />
            </div>

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => void handleSubmitReview()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white disabled:opacity-55 ${
                  reviewAction === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {submittingReview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {reviewAction === 'approve' ? 'تأكيد وشحن المحفظة الآن' : 'تأكيد الرفض'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
