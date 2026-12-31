'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Globe,
  Monitor,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatLYD } from '@/lib/format';
import { adminHeaders, downloadCsv, type NotifyFn } from './admin-types';
import { AdminPageHeader, ConfirmModal, EmptyState, StatCard } from './admin-ui';

interface NamedCount {
  key: string;
  label: string;
  count: number;
}

interface LiveSessionItem {
  sid: string;
  path: string;
  pageLabel: string;
  device: string;
  deviceLabel: string;
  os: string;
  browser: string;
  source: string;
  sourceLabel: string;
  country?: string;
  countryLabel?: string;
  countryFlag?: string;
  isReturning: boolean;
  views: number;
  durationSeconds: number;
  lastSeenAgoSeconds: number;
}

interface FunnelStep {
  step: string;
  label: string;
  count: number;
  pct: number;
}

interface TopViewedProduct {
  slug: string;
  title: string;
  priceLyd: number;
  thumbnailUrl: string;
  views: number;
  unitsSold: number;
  revenueLyd: number;
  conversionPct: number;
}

interface CountryCount {
  key: string;
  label: string;
  flag: string;
  count: number;
  pct: number;
}

interface AnalyticsPayload {
  days: number;
  activeNow: number;
  activePages: Array<{ path: string; label?: string; count: number }>;
  liveSessions?: LiveSessionItem[];
  summary: {
    totalPageviews: number;
    totalVisitors: number;
    todayPageviews: number;
    todayVisitors: number;
    returningVisitors?: number;
    newVisitors?: number;
    pagesPerVisitor: number;
    mobileSharePct: number;
    searchSharePct: number;
    internationalSharePct?: number;
    libyaSharePct?: number;
    viewsDeltaPct?: number | null;
    visitorsDeltaPct?: number | null;
    periodOrdersCount?: number;
    periodRevenueLyd?: number;
    conversionRatePct?: number;
  };
  funnel?: FunnelStep[];
  topViewedProducts?: TopViewedProduct[];
  dailySeries: Array<{ date: string; fullDate: string; pageviews: number; visitors: number }>;
  hourlySeries: Array<{ hour: string; views: number }>;
  sources: NamedCount[];
  countries?: CountryCount[];
  devices: NamedCount[];
  os: NamedCount[];
  browsers: NamedCount[];
  topPages: NamedCount[];
  campaigns: NamedCount[];
  health?: {
    timezone: string;
    dbLatencyMs: number;
    trackedDaysInRange: number;
    lastPresenceAt: string | null;
  };
}

interface TrackingProbeResult {
  ok: boolean;
  dbConnected: boolean;
  hasPresenceRow?: boolean;
  latencyMs?: number;
  error?: string | null;
}

const COLORS = ['#702BE8', '#3999F5', '#1DBB87', '#F59E0B', '#E04868', '#6366F1', '#0EA5E9', '#64748B'];

function formatSecondsAgo(sec: number): string {
  if (sec < 10) return 'الآن';
  if (sec < 60) return `منذ ${sec} ث`;
  const mins = Math.floor(sec / 60);
  return `منذ ${mins} د`;
}

function formatDeltaLabel(delta: number | null | undefined, baseSub: string): string {
  if (delta === null || delta === undefined) return baseSub;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta}% عن الفترة السابقة · ${baseSub}`;
}

export function AdminAnalyticsView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<TrackingProbeResult | null>(null);
  const [excludeSelf, setExcludeSelf] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('miza_ignore_analytics') !== '0';
    } catch {
      return true;
    }
  });
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const toggleExcludeSelf = () => {
    const next = !excludeSelf;
    setExcludeSelf(next);
    try {
      window.localStorage.setItem('miza_ignore_analytics', next ? '1' : '0');
      document.cookie = next
        ? 'miza_ignore_analytics=1; path=/; max-age=31536000; SameSite=Lax'
        : 'miza_ignore_analytics=0; path=/; max-age=31536000; SameSite=Lax';
    } catch {
      // Ignore storage errors
    }
    onNotify(
      next
        ? 'تم استبعاد هذا الجهاز من إحصائيات الزوار.'
        : 'تم تفعيل حساب زيارات هذا الجهاز مؤقتاً.',
      'success'
    );
  };

  const handleResetAnalytics = async () => {
    setResetting(true);
    try {
      const res = await fetch('/api/admin/analytics', {
        method: 'DELETE',
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(json.error || 'تعذر تصفير الإحصائيات', 'error');
        return;
      }
      setResetOpen(false);
      onNotify('تم تصفير سجل الزوار والتحليلات بالكامل لبدء قياس نظيف.', 'success');
      await loadAnalytics(days);
    } finally {
      setResetting(false);
    }
  };

  const loadAnalytics = useCallback(
    async (rangeDays: number, silent = false) => {
      if (!isStaffReady) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/admin/analytics?days=${rangeDays}`, {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        });
        const payload = (await res.json().catch(() => ({}))) as AnalyticsPayload & { error?: string };
        if (!res.ok) {
          if (!silent) onNotify(payload.error || 'تعذر جلب إحصائيات الزوار', 'error');
          return;
        }
        setData(payload);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [accessToken, isStaffReady, onNotify]
  );

  useEffect(() => {
    const t = window.setTimeout(() => void loadAnalytics(days), 0);
    const liveTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAnalytics(days, true);
      }
    }, 15_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(liveTimer);
    };
  }, [days, loadAnalytics]);

  const handleProbeTracking = async () => {
    setProbing(true);
    try {
      const res = await fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: '/',
          sid: 'admin-health-probe',
          diagnostic: true,
        }),
      });
      const json = (await res.json().catch(() => ({
        ok: false,
        dbConnected: false,
        error: 'استجابة غير متوقعة من نقطة التتبع',
      }))) as TrackingProbeResult;
      setProbeResult(json);
      if (json.ok) {
        onNotify(`مسار التتبع متصل وسليم (${json.latencyMs ?? 0}ms)`, 'success');
      } else {
        onNotify(json.error || 'تعذر التحقق من اتصال نظام التتبع', 'error');
      }
    } finally {
      setProbing(false);
    }
  };

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `miza-visitors-${days}d.csv`,
      ['التاريخ', 'المشاهدات', 'الزوار الفريدون'],
      data.dailySeries.map((r) => [r.fullDate, r.pageviews, r.visitors])
    );
  };

  if (!isStaffReady) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          title="لوحة الزوار والتحليلات الحية"
          subtitle="مراقبة الزوار المتصلين لحظياً، مسار التحويل للشراء، مصادر الزيارات، وأداء صفحات المنتجات."
        />
        <EmptyState
          icon={Activity}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير بعد ربط Supabase لبدء عرض تحليلات الزوار الحقيقية."
        />
      </div>
    );
  }

  const totalViews = data?.summary.totalPageviews ?? 0;
  const hasDailyData = (data?.dailySeries ?? []).some((d) => d.pageviews > 0);
  const liveSessions = data?.liveSessions ?? [];
  const funnel = data?.funnel ?? [];
  const topViewedProducts = data?.topViewedProducts ?? [];
  const countries = data?.countries ?? [];
  const topCountry = countries.find((c) => c.key !== 'UN') ?? countries[0] ?? null;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="لوحة الزوار والتحليلات الحية"
        subtitle={`تحليلات فورية تحترم الخصوصية بتوقيت ليبيا (${data?.health?.timezone ?? 'UTC+2'}) — تحديث حي كل 15 ثانية${data?.health?.dbLatencyMs !== undefined ? ` · زمن الاستجابة ${data.health.dbLatencyMs}ms` : ''}`}
        actions={
          <>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition whitespace-nowrap ${
                    days === d ? 'bg-[#702BE8] text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {d} يوم
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleExcludeSelf}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold whitespace-nowrap transition ${
                excludeSelf
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{excludeSelf ? 'استبعاد جهازي: مفعّل' : 'استبعاد جهازي: متوقف'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleProbeTracking()}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#702BE8]/25 bg-[#F3EDFF] px-3 py-2 text-xs font-bold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-60 whitespace-nowrap"
            >
              <Activity className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              <span>فحص التتبع الحي</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>تصفير</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAnalytics(days)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </>
        }
      />

      {probeResult && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            probeResult.ok
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {probeResult.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>
              {probeResult.ok
                ? `فحص نقطة التتبع نجح — قاعدة البيانات متصلة (${probeResult.latencyMs ?? 0}ms) وحالة سجل الحضور: ${probeResult.hasPresenceRow ? 'نشط ومخزّن' : 'جاهز لأول زيارة'}`
                : `تعذر التحقق من التتبع: ${probeResult.error || 'غير متصل'}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setProbeResult(null)}
            className="text-[11px] font-bold underline opacity-75 hover:opacity-100"
          >
            إخفاء
          </button>
        </div>
      )}

      {/* Live Visitors Banner + Active Pages */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-l from-emerald-600 via-emerald-700 to-teal-700 p-5 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-extrabold text-emerald-100">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-300 animate-pulse" />
              <span>متصلون الآن (آخر 5 دقائق)</span>
            </div>
            <p className="text-4xl font-black tabular-nums leading-none pt-1">
              {data ? data.activeNow : '—'}
              <span className="mr-2 text-sm font-bold text-emerald-100">زائر نشط حالياً</span>
            </p>
            <p className="text-[11px] text-emerald-100/90 tabular-nums">
              اليوم: <strong>{data?.summary.todayVisitors ?? 0}</strong> زائر ·{' '}
              <strong>{data?.summary.todayPageviews ?? 0}</strong> مشاهدة ·{' '}
              {data?.health?.trackedDaysInRange ?? 0} يوم مسجّل من أصل {days}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 max-w-md">
            {(data?.activePages ?? []).length === 0 ? (
              <span className="rounded-xl bg-white/10 px-3 py-2 text-[11px] font-semibold text-emerald-50">
                بانتظار دخول زوار نشطين للمتجر الآن...
              </span>
            ) : (
              data!.activePages.map((ap) => (
                <span
                  key={ap.path}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-bold backdrop-blur-sm"
                >
                  <Eye className="h-3.5 w-3.5 text-emerald-200" />
                  <span className="truncate max-w-[170px]">{ap.label || ap.path}</span>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-black text-emerald-800 tabular-nums">
                    {ap.count}
                  </span>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* KPI Strip (6 Real Metrics with Comparison Deltas) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          label="إجمالي المشاهدات"
          value={data ? data.summary.totalPageviews.toLocaleString('en-US') : '—'}
          sub={formatDeltaLabel(data?.summary.viewsDeltaPct, `خلال ${days} يوماً`)}
          icon={Eye}
          accent="violet"
          loading={loading}
        />
        <StatCard
          label="الزوار الفريدون"
          value={data ? data.summary.totalVisitors.toLocaleString('en-US') : '—'}
          sub={formatDeltaLabel(
            data?.summary.visitorsDeltaPct,
            `عائدون: ${data?.summary.returningVisitors ?? 0}`
          )}
          icon={Users}
          accent="blue"
          loading={loading}
        />
        <StatCard
          label="الطلبات المؤكدة"
          value={data ? String(data.summary.periodOrdersCount ?? 0) : '—'}
          sub={`نسبة التحويل: ${data?.summary.conversionRatePct ?? 0}%`}
          icon={ShoppingBag}
          accent="emerald"
          loading={loading}
        />
        <StatCard
          label="إيراد الفترة"
          value={data ? formatLYD(data.summary.periodRevenueLyd ?? 0) : '—'}
          sub={`معدل ${data?.summary.pagesPerVisitor ?? 0} صفحة/زائر`}
          icon={Wallet}
          accent="violet"
          loading={loading}
        />
        <StatCard
          label="محركات البحث"
          value={data ? `${data.summary.searchSharePct}%` : '—'}
          sub="Google و Bing"
          icon={Search}
          accent="emerald"
          loading={loading}
        />
        <StatCard
          label="زيارات الهاتف"
          value={data ? `${data.summary.mobileSharePct}%` : '—'}
          sub="من إجمالي التصفح"
          icon={Smartphone}
          accent="amber"
          loading={loading}
        />
      </div>

      {/* Live Sessions Feed Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-black text-[#17183F] flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600" />
              <span>سجل الجلسات المتصلة حالياً ({liveSessions.length})</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              يعرض كل زائر متواجد حالياً في المتجر بدون حفظ أي بيانات شخصية أو عناوين IP.
            </p>
          </div>
          {data?.health?.lastPresenceAt && (
            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
              آخر نبضة تتبع: {new Date(data.health.lastPresenceAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>
        {liveSessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            لا توجد جلسات نشطة في المتجر خلال آخر 5 دقائق. بمجرد فتح المتجر من أي هاتف أو متصفح سيظهر الزائر هنا فوراً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">الصفحة الحالية</th>
                  <th className="px-4 py-2.5">الدولة</th>
                  <th className="px-4 py-2.5">المصدر</th>
                  <th className="px-4 py-2.5">الجهاز والنظام</th>
                  <th className="px-4 py-2.5">نوع الزائر</th>
                  <th className="px-4 py-2.5">الصفحات</th>
                  <th className="px-4 py-2.5">آخر نشاط</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {liveSessions.map((sess) => (
                  <tr key={sess.sid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <p className="font-bold text-[#17183F] max-w-[220px] truncate">{sess.pageLabel}</p>
                      <p className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {sess.path}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-[#17183F] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true">{sess.countryFlag || '🌐'}</span>
                        <span>{sess.countryLabel || 'غير محدد'}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-700 whitespace-nowrap">
                      {sess.sourceLabel}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                      {sess.deviceLabel} · {sess.os} / {sess.browser}
                    </td>
                    <td className="px-4 py-2.5 font-bold whitespace-nowrap">
                      <span className={sess.isReturning ? 'text-[#5B21B6]' : 'text-emerald-700'}>
                        {sess.isReturning ? 'زائر عائد' : 'زائر جديد'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-black text-[#17183F] tabular-nums">
                      {sess.views}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatSecondsAgo(sess.lastSeenAgoSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Daily Trend & Conversion Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-black text-[#17183F]">حركة الزوار والمشاهدات اليومية</h2>
              <p className="text-[11px] text-slate-500">مقارنة الزيارات والمشاهدات خلال {days} يوماً</p>
            </div>
            <TrendingUp className="h-4 w-4 text-[#702BE8]" />
          </div>
          {hasDailyData ? (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data!.dailySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mizaViewsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#702BE8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#702BE8" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="mizaVisitorsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1DBB87" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#1DBB87" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="pageviews" name="المشاهدات" stroke="#702BE8" strokeWidth={2.5} fill="url(#mizaViewsGrad)" />
                  <Area type="monotone" dataKey="visitors" name="الزوار الفريدون" stroke="#1DBB87" strokeWidth={2.5} fill="url(#mizaVisitorsGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl bg-slate-50 text-center px-4">
              <Activity className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-bold text-slate-600">لا توجد زيارات مسجلة في هذه الفترة بعد</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                اضغط «فحص التتبع الحي» بالأعلى للتحقق من الجاهزية، وستظهر البيانات مع أول زيارة للمتجر.
              </p>
            </div>
          )}
        </div>

        {/* Real E-Commerce Conversion Funnel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-black text-[#17183F]">قمع التحويل للمبيعات</h2>
                <p className="text-[11px] text-slate-500">من التصفح حتى الطلب المؤكد</p>
              </div>
              <Filter className="h-4 w-4 text-[#702BE8]" />
            </div>
            <div className="space-y-3">
              {funnel.map((st, idx) => (
                <div key={st.step} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#17183F]">
                      {idx + 1}. {st.label}
                    </span>
                    <span className="font-black text-[#5B21B6] tabular-nums">
                      {st.count.toLocaleString('en-US')} ({st.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(st.count > 0 ? 6 : 0, Math.min(100, st.pct))}%`,
                        backgroundColor: COLORS[idx % COLORS.length],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-[11px] flex items-center justify-between">
            <span className="font-bold text-slate-600">زوار جدد مقابل عائدين</span>
            <span className="font-black text-[#17183F] tabular-nums">
              {data?.summary.newVisitors ?? 0} جديد · {data?.summary.returningVisitors ?? 0} عائد
            </span>
          </div>
        </div>
      </div>

      {/* Top Viewed Products + Traffic Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#702BE8]" />
              <h2 className="text-sm font-black text-[#17183F]">أداء المنتجات (المشاهدات مقابل المبيعات)</h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">بيانات الكتالوج والطلبات الحية</span>
          </div>
          {topViewedProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              ستظهر مقارنة المشاهدات والمبيعات لكل منتج فور تصفح صفحات المنتجات.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">المنتج</th>
                    <th className="px-4 py-2.5">السعر</th>
                    <th className="px-4 py-2.5">المشاهدات</th>
                    <th className="px-4 py-2.5">المبيعات</th>
                    <th className="px-4 py-2.5">التحويل</th>
                    <th className="px-4 py-2.5">الإيراد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topViewedProducts.map((tp) => (
                    <tr key={tp.slug} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/products/${tp.slug}`}
                          target="_blank"
                          className="font-bold text-[#17183F] hover:text-[#702BE8] flex items-center gap-1.5"
                        >
                          <span className="truncate max-w-[200px]">{tp.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-40" />
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                        {formatLYD(tp.priceLyd)}
                      </td>
                      <td className="px-4 py-2.5 font-black text-[#17183F] tabular-nums">
                        {tp.views}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-emerald-700 tabular-nums">
                        {tp.unitsSold}
                      </td>
                      <td className="px-4 py-2.5 font-bold tabular-nums">
                        <span className="inline-flex items-center gap-0.5 text-[#5B21B6]">
                          {tp.conversionPct > 0 ? (
                            <ArrowUpRight className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <ArrowDownRight className="h-3 w-3 text-slate-300" />
                          )}
                          {tp.conversionPct}%
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-black text-[#17183F] tabular-nums whitespace-nowrap">
                        {formatLYD(tp.revenueLyd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Traffic Sources Donut */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="text-sm font-black text-[#17183F]">مصادر الزيارات</h2>
              <p className="text-[11px] text-slate-500">من أين يصل إليك الزوار؟</p>
            </div>
            <Globe className="h-4 w-4 text-[#3999F5]" />
          </div>
          {(data?.sources ?? []).length > 0 ? (
            <>
              <div className="h-40 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data!.sources} dataKey="count" nameKey="label" innerRadius={42} outerRadius={66} paddingAngle={3}>
                      {data!.sources.map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5 text-[11px]">
                {data!.sources.slice(0, 6).map((s, idx) => {
                  const pct = totalViews > 0 ? Math.round((s.count / totalViews) * 100) : 0;
                  return (
                    <div key={s.key} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="flex items-center gap-2 font-bold text-slate-700 truncate">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                        <span className="truncate">{s.label}</span>
                      </span>
                      <span className="font-black text-[#17183F] tabular-nums">
                        {s.count} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex h-52 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
              ستظهر المصادر تلقائياً مع أول زيارة.
            </div>
          )}
        </div>
      </div>

      {/* Countries Breakdown (Most Visited Countries & Libya vs International) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-[#17183F] flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#702BE8]" />
              <span>دول الزيارات والدول الأكثر زيارة</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              يُحدَّد بلد الزائر تلقائياً عبر شبكة الاستضافة (دون حفظ عنوان IP).
            </p>
          </div>
          {topCountry && (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#F3EDFF] border border-[#702BE8]/20 px-3 py-1.5 text-xs font-extrabold text-[#4F20C7]">
              <span>الأكثر زيارة:</span>
              <span aria-hidden="true">{topCountry.flag}</span>
              <span>{topCountry.label}</span>
              <span className="tabular-nums">({topCountry.pct}%)</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 flex flex-col justify-between gap-3">
            <p className="text-xs font-black text-[#17183F]">داخل ليبيا مقابل خارج ليبيا</p>
            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-700">
                  <span>🇱🇾 داخل ليبيا (د.ل + دفع محلي)</span>
                  <span className="font-black text-[#5B21B6] tabular-nums">
                    {data?.summary.libyaSharePct ?? 0}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#702BE8] transition-all"
                    style={{ width: `${Math.min(100, data?.summary.libyaSharePct ?? 0)}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-700">
                  <span>🌍 خارج ليبيا ($ + USDT فقط)</span>
                  <span className="font-black text-emerald-700 tabular-nums">
                    {data?.summary.internationalSharePct ?? 0}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1DBB87] transition-all"
                    style={{ width: `${Math.min(100, data?.summary.internationalSharePct ?? 0)}%` }}
                  />
                </div>
              </div>
            </div>
            <p className="text-[10.5px] text-slate-500">
              النِّسَب محسوبة من الزيارات التي تم التعرف على دولتها خلال آخر {days} يوماً.
            </p>
          </div>

          <div className="lg:col-span-2">
            {countries.length === 0 ? (
              <div className="flex h-full min-h-[140px] items-center justify-center rounded-xl bg-slate-50 text-center px-4 text-xs text-slate-500">
                سيبدأ تسجيل دول الزوار وترتيب الدول الأكثر زيارة تلقائياً مع الزيارات الجديدة.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {countries.slice(0, 10).map((c, idx) => (
                  <div
                    key={c.key}
                    className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-extrabold text-[#17183F] min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white text-[10px] font-black text-[#5B21B6] border border-slate-200 tabular-nums">
                          {idx + 1}
                        </span>
                        <span aria-hidden="true" className="text-sm shrink-0">
                          {c.flag}
                        </span>
                        <span className="truncate">{c.label}</span>
                      </span>
                      <span className="font-black text-[#5B21B6] tabular-nums shrink-0">
                        {c.count.toLocaleString('en-US')} ({c.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(c.count > 0 ? 4 : 0, Math.min(100, c.pct))}%`,
                          backgroundColor: COLORS[idx % COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hourly Peaks (Libya Time) & Devices/OS/Browser */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-black text-[#17183F]">أوقات الذروة بالساعات (توقيت ليبيا)</h2>
          <p className="text-[11px] text-slate-500 mb-3">توزيع المشاهدات على مدار 24 ساعة ({data?.health?.timezone ?? 'UTC+2'})</p>
          <div className="h-52 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.hourlySeries ?? []} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" />
                <XAxis dataKey="hour" tick={{ fontSize: 10, fill: '#64748B' }} interval={2} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="views" name="مشاهدات" fill="#3999F5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[#17183F]">الأجهزة والأنظمة والمتصفحات</h2>
            <Monitor className="h-4 w-4 text-[#702BE8]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { title: 'الأجهزة', rows: data?.devices ?? [] },
              { title: 'أنظمة التشغيل', rows: data?.os ?? [] },
              { title: 'المتصفحات', rows: data?.browsers ?? [] },
            ].map((grp) => (
              <div key={grp.title} className="rounded-xl bg-slate-50 p-3 space-y-2">
                <p className="font-black text-[#17183F]">{grp.title}</p>
                {grp.rows.length === 0 ? (
                  <p className="text-[11px] text-slate-400">لا توجد بيانات</p>
                ) : (
                  grp.rows.slice(0, 5).map((r) => {
                    const pct = totalViews > 0 ? Math.round((r.count / totalViews) * 100) : 0;
                    return (
                      <div key={r.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                          <span className="truncate">{r.label}</span>
                          <span className="tabular-nums">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-[#702BE8]" style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Pages & Campaigns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-black text-[#17183F]">
            أكثر الصفحات والمنتجات والأقسام زيارة
          </div>
          {(data?.topPages ?? []).length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">لا توجد زيارات مسجلة بعد.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data!.topPages.map((pg, idx) => {
                const pct = totalViews > 0 ? Math.round((pg.count / totalViews) * 100) : 0;
                const isRealRoute = !pg.key.startsWith('/tab/');
                return (
                  <div key={pg.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F3EDFF] text-[10px] font-black text-[#5B21B6] tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-extrabold text-[#17183F] truncate">{pg.label}</p>
                        <p className="font-mono text-[10px] text-slate-400 truncate" dir="ltr">
                          {pg.key}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-black text-[#5B21B6] tabular-nums">
                        {pg.count} ({pct}%)
                      </span>
                      {isRealRoute && (
                        <Link
                          href={pg.key}
                          target="_blank"
                          aria-label="معاينة الصفحة"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-[#702BE8]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-black text-[#17183F]">
            حملات UTM التسويقية
          </div>
          {(data?.campaigns ?? []).length === 0 ? (
            <div className="p-6 text-center text-[11px] leading-relaxed text-slate-500 space-y-2">
              <p>أضف معاملات تتبع الحملة مثل:</p>
              <p dir="ltr" className="rounded-lg bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-[#5B21B6] break-all">
                ?utm_source=facebook&utm_campaign=offer
              </p>
              <p>لتظهر نتائج كل حملة إعلانية هنا بدقة.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data!.campaigns.map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span className="font-bold text-[#17183F] truncate">{c.key}</span>
                  <span className="font-black text-emerald-700 tabular-nums">{c.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={resetOpen}
        title="تصفير سجل الزوار والتحليلات؟"
        description="سيتم حذف جميع بيانات المشاهدات والزوار والجلسات القديمة (بما فيها زيارات التجربة والمنتجات المحذوفة) لبدء قياس نظيف وحقيقي من الصفر."
        confirmLabel="نعم، تصفير الإحصائيات"
        loading={resetting}
        onConfirm={() => void handleResetAnalytics()}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
