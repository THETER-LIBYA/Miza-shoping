'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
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
import {
  Activity,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
  TrendingUp,
  Users,
} from 'lucide-react';
import { adminHeaders, downloadCsv, type NotifyFn } from './admin-types';
import { AdminPageHeader, EmptyState, StatCard } from './admin-ui';

interface NamedCount {
  key: string;
  label: string;
  count: number;
}

interface AnalyticsPayload {
  days: number;
  activeNow: number;
  activePages: Array<{ path: string; count: number }>;
  summary: {
    totalPageviews: number;
    totalVisitors: number;
    todayPageviews: number;
    todayVisitors: number;
    pagesPerVisitor: number;
    mobileSharePct: number;
    searchSharePct: number;
  };
  dailySeries: Array<{ date: string; fullDate: string; pageviews: number; visitors: number }>;
  hourlySeries: Array<{ hour: string; views: number }>;
  sources: NamedCount[];
  devices: NamedCount[];
  os: NamedCount[];
  browsers: NamedCount[];
  topPages: NamedCount[];
  campaigns: NamedCount[];
}

const COLORS = ['#702BE8', '#3999F5', '#1DBB87', '#F59E0B', '#E04868', '#6366F1', '#0EA5E9', '#64748B'];

function formatPageLabel(path: string): string {
  if (path === '/') return 'الصفحة الرئيسية (/)';
  if (path === '/zarkon') return 'صفحة شركة زاركون (/zarkon)';
  if (path.startsWith('/products/')) return `منتج: ${path.replace('/products/', '')}`;
  return path;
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

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `zarkon-visitors-${days}d.csv`,
      ['التاريخ', 'المشاهدات', 'الزوار الفريدون'],
      data.dailySeries.map((r) => [r.fullDate, r.pageviews, r.visitors])
    );
  };

  if (!isStaffReady) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          title="لوحة الزوار والتحليلات الحية"
          subtitle="راقب عدد الزوار الآن، مصادر الزيارات، الأجهزة، أكثر الصفحات والمنتجات مشاهدة بدون أي أدوات خارجية."
        />
        <EmptyState
          icon={Activity}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير بعد ربط Supabase لبدء تتبع الزوار الفوري وعرض التحليلات."
        />
      </div>
    );
  }

  const totalViews = data?.summary.totalPageviews ?? 0;
  const hasDailyData = (data?.dailySeries ?? []).some((d) => d.pageviews > 0);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="لوحة الزوار والتحليلات الحية"
        subtitle="إحصائيات فورية تحترم الخصوصية (بدون حفظ عناوين IP) — تتحدث تلقائياً كل 15 ثانية."
        actions={
          <>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                    days === d ? 'bg-[#702BE8] text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {d} يوم
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAnalytics(days)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </>
        }
      />

      {/* Live Visitors Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-l from-emerald-600 via-emerald-700 to-teal-700 p-5 text-white shadow-lg shadow-emerald-900/15">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-300 animate-pulse" />
              <span>متصلون الآن (آخر 5 دقائق)</span>
            </div>
            <p className="text-4xl font-black tabular-nums leading-none pt-1">
              {data ? data.activeNow : '—'}
              <span className="mr-2 text-sm font-bold text-emerald-100">زائر نشط حالياً</span>
            </p>
            <p className="text-[11px] text-emerald-100/90">
              اليوم: <strong>{data?.summary.todayVisitors ?? 0}</strong> زائر ·{' '}
              <strong>{data?.summary.todayPageviews ?? 0}</strong> مشاهدة صفحة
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
                  <span className="truncate max-w-[160px]">{formatPageLabel(ap.path)}</span>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-black text-emerald-800 tabular-nums">
                    {ap.count}
                  </span>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="إجمالي المشاهدات"
          value={data ? String(data.summary.totalPageviews) : '—'}
          sub={`خلال آخر ${days} يوماً`}
          icon={Eye}
          accent="violet"
          loading={loading}
        />
        <StatCard
          label="الزوار الفريدون"
          value={data ? String(data.summary.totalVisitors) : '—'}
          sub={`معدل ${data?.summary.pagesPerVisitor ?? 0} صفحة لكل زائر`}
          icon={Users}
          accent="blue"
          loading={loading}
        />
        <StatCard
          label="زيارات محركات البحث"
          value={data ? `${data.summary.searchSharePct}%` : '—'}
          sub="Google و Bing"
          icon={Search}
          accent="emerald"
          loading={loading}
        />
        <StatCard
          label="نسبة الهواتف الذكية"
          value={data ? `${data.summary.mobileSharePct}%` : '—'}
          sub="مقارنة بالحاسوب واللوحي"
          icon={Smartphone}
          accent="amber"
          loading={loading}
        />
      </div>

      {/* Daily Trend & Sources */}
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
                بمجرد تصفح أي زائر لصفحات المتجر ستظهر المنحنيات والمصادر الحقيقية فوراً.
              </p>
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

      {/* Hourly Peaks & Devices/OS/Browser */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-black text-[#17183F]">أوقات الذروة بالساعات (UTC)</h2>
          <p className="text-[11px] text-slate-500 mb-3">توزيع المشاهدات على مدار 24 ساعة</p>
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
            أكثر الصفحات والمنتجات زيارة
          </div>
          {(data?.topPages ?? []).length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">لا توجد زيارات مسجلة بعد.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data!.topPages.map((pg, idx) => {
                const pct = totalViews > 0 ? Math.round((pg.count / totalViews) * 100) : 0;
                return (
                  <div key={pg.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F3EDFF] text-[10px] font-black text-[#5B21B6] tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-extrabold text-[#17183F] truncate">{formatPageLabel(pg.key)}</p>
                        <p className="font-mono text-[10px] text-slate-400 truncate" dir="ltr">
                          {pg.key}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-black text-[#5B21B6] tabular-nums">
                        {pg.count} ({pct}%)
                      </span>
                      <Link
                        href={pg.key}
                        target="_blank"
                        aria-label="معاينة الصفحة"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-[#702BE8]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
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
              <p>أضف معاملات مثل:</p>
              <p dir="ltr" className="rounded-lg bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-[#5B21B6] break-all">
                ?utm_source=facebook&utm_campaign=ramadan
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
    </div>
  );
}
