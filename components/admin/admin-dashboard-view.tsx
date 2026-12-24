'use client';

import React, { useCallback, useEffect, useState } from 'react';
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
  ArrowUpLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  EyeOff,
  Loader2,
  MessageSquare,
  Package,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { IntegrationStatus } from '@/types/zarnix';
import { formatArabicDate, formatLYD, getDeliveryTypeMeta, getOrderStatusLabel } from '@/lib/format';
import {
  adminHeaders,
  AUDIT_ACTION_AR,
  ORDER_STATUS_AR,
  type AdminOverviewData,
  type AdminTab,
  type NotifyFn,
} from './admin-types';
import { AdminPageHeader, StatCard, StatusBadge } from './admin-ui';

const PIE_COLORS = ['#702BE8', '#3999F5', '#F59E0B', '#1DBB87', '#E04868', '#64748B'];

interface DashboardHealthSnapshot {
  checkedAt: string;
  totalDurationMs: number;
  overallStatus: 'healthy' | 'warning' | 'critical';
  summary: {
    passed: number;
    warnings: number;
    failed: number;
    total: number;
  };
}

export function AdminDashboardView({
  overview,
  loading,
  days,
  onDaysChange,
  onRefresh,
  onNavigate,
  status,
  localProductsCount,
  localCategoriesCount,
  localBannersCount,
  accessToken,
  isStaffReady,
  onNotify,
}: {
  overview: AdminOverviewData | null;
  loading: boolean;
  days: number;
  onDaysChange: (d: 7 | 14 | 30) => void;
  onRefresh: () => void;
  onNavigate: (tab: AdminTab) => void;
  status: IntegrationStatus;
  localProductsCount: number;
  localCategoriesCount: number;
  localBannersCount: number;
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [healthSnapshot, setHealthSnapshot] = useState<DashboardHealthSnapshot | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const runQuickHealth = useCallback(
    async (activeWrite: boolean) => {
      if (!isStaffReady) return;
      setCheckingHealth(true);
      try {
        const res = await fetch('/api/admin/health', {
          method: activeWrite ? 'POST' : 'GET',
          credentials: 'include',
          headers: adminHeaders(accessToken),
        });
        const data = (await res.json().catch(() => ({}))) as DashboardHealthSnapshot & { error?: string };
        if (!res.ok) {
          if (activeWrite) onNotify(data.error || 'تعذر تشغيل فحص الجاهزية', 'error');
          return;
        }
        setHealthSnapshot(data);
        if (activeWrite) {
          onNotify(
            `نتيجة الفحص الإنتاجي: ${data.summary?.passed ?? 0}/${data.summary?.total ?? 0} سليم (${data.totalDurationMs}ms)`,
            data.overallStatus === 'critical' ? 'error' : 'success'
          );
        }
      } finally {
        setCheckingHealth(false);
      }
    },
    [accessToken, isStaffReady, onNotify]
  );

  useEffect(() => {
    const t = window.setTimeout(() => void runQuickHealth(false), 0);
    return () => window.clearTimeout(t);
  }, [runQuickHealth]);
  const stats = overview?.stats;
  const salesSeries = overview?.salesSeries ?? [];
  const hasSalesData = salesSeries.some((s) => s.sales > 0 || s.orders > 0);
  const statusPie = (overview?.ordersByStatus ?? []).map((s) => ({
    name: ORDER_STATUS_AR[s.status] ?? s.status,
    value: s.count,
  }));
  const deliveryBars = (overview?.deliveryBreakdown ?? []).map((d) => ({
    name: getDeliveryTypeMeta(d.delivery_type).short_ar,
    count: d.count,
  }));

  const attentionItems = [
    {
      label: 'طلبات بانتظار التجهيز',
      count: stats?.pendingOrdersCount ?? 0,
      tab: 'orders' as AdminTab,
      icon: ShoppingBag,
      tone: 'bg-sky-50 text-sky-700 border-sky-200/80',
    },
    {
      label: 'إيداعات MyPay معلقة',
      count: stats?.pendingDeposits ?? 0,
      tab: 'payments' as AdminTab,
      icon: CreditCard,
      tone: 'bg-amber-50 text-amber-800 border-amber-200/80',
    },
    {
      label: 'تذاكر دعم مفتوحة',
      count: stats?.openTicketsCount ?? 0,
      tab: 'reviews' as AdminTab,
      icon: MessageSquare,
      tone: 'bg-[#F3EDFF] text-[#5B21B6] border-[#702BE8]/20',
    },
    {
      label: 'تقييمات مخفية للمراجعة',
      count: stats?.hiddenReviewsCount ?? 0,
      tab: 'reviews' as AdminTab,
      icon: EyeOff,
      tone: 'bg-rose-50 text-rose-700 border-rose-200/80',
    },
  ];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="النظرة التنفيذية"
        subtitle="مركز القيادة الشامل لمتجر MIZA - ميزا شوب — كافة المؤشرات مستخرجة مباشرة من قاعدة البيانات بدون أرقام تقديرية."
        actions={
          <>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDaysChange(d)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                    days === d
                      ? 'bg-[#702BE8] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {d} يوم
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </>
        }
      />

      {/* Setup readiness banner when Supabase isn't linked */}
      {!status.supabaseConfigured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-950">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-black text-sm">بوابة MIZA Control بانتظار ربط قاعدة البيانات</p>
              <p className="leading-relaxed text-amber-900/90">
                اللوحة معزولة كلياً عن واجهة العميل على المسار <span className="font-mono font-bold">/admin</span>.
                بمجرد إضافة مفاتيح البيئة وتشغيل ترحيلات <span className="font-mono">supabase/migrations/</span>
                ستظهر جميع المبيعات والأرصدة والرسوم البيانية وتتفعل كل عمليات الإضافة والتعديل والحذف والتدقيق.
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <StatusBadge tone={status.supabaseConfigured ? 'green' : 'amber'}>
                  Supabase: {status.supabaseConfigured ? 'متصل' : 'بانتظار الربط'}
                </StatusBadge>
                <StatusBadge tone={status.resalaConfigured ? 'green' : 'amber'}>
                  Resala SMS: {status.resalaConfigured ? 'مفعّل' : 'بانتظار المفاتيح'}
                </StatusBadge>
                <StatusBadge tone={status.mypayConfigured ? 'green' : 'amber'}>
                  MyPay: {status.mypayConfigured ? 'مفعّل' : 'بانتظار بيانات التاجر'}
                </StatusBadge>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-900 px-3 py-0.5 text-[11px] font-bold text-white"
                >
                  <span>عرض الإعدادات</span>
                  <ArrowUpLeft className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Production Readiness Quick Bar */}
      {isStaffReady && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3EDFF] text-[#702BE8]">
              <Activity className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-[#17183F]">فحص الجاهزية الإنتاجية والمراقبة الحية</span>
                {healthSnapshot ? (
                  <StatusBadge
                    tone={
                      healthSnapshot.overallStatus === 'healthy'
                        ? 'green'
                        : healthSnapshot.overallStatus === 'warning'
                        ? 'amber'
                        : 'rose'
                    }
                  >
                    {healthSnapshot.summary.passed}/{healthSnapshot.summary.total} سليم
                  </StatusBadge>
                ) : (
                  <span className="text-[11px] text-slate-400">جاري القياس...</span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                {healthSnapshot
                  ? `الاستجابة: ${healthSnapshot.totalDurationMs}ms · آخر تحقق: ${formatArabicDate(healthSnapshot.checkedAt)}`
                  : 'التحقق من PostgreSQL، مسار الزوار الحي، MyPay، Resala وسلامة الكتالوج'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runQuickHealth(true)}
              disabled={checkingHealth}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#5B21B6] disabled:opacity-60"
            >
              {checkingHealth ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              <span>فحص حي الآن</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <span>الزوار الآن</span>
              <ArrowUpLeft className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-[#5B21B6] hover:bg-[#F3EDFF]"
            >
              <span>التفاصيل الكاملة</span>
            </button>
          </div>
        </div>
      )}

      {/* Action Required Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {attentionItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-right transition hover:shadow-sm active:scale-[0.99] ${item.tone}`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold truncate opacity-90">{item.label}</p>
                <p className="mt-0.5 text-lg font-black tabular-nums">{stats ? item.count : '—'}</p>
              </div>
              <Icon className="h-5 w-5 shrink-0 opacity-80" />
            </button>
          );
        })}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="إجمالي المبيعات"
          value={stats ? formatLYD(stats.totalSales) : '—'}
          sub={stats ? `متوسط الطلب: ${formatLYD(stats.avgOrderValue)}` : 'طلبات مؤكدة فقط'}
          icon={TrendingUp}
          accent="violet"
          loading={loading}
          onClick={() => onNavigate('orders')}
        />
        <StatCard
          label="مبيعات اليوم"
          value={stats ? formatLYD(stats.todaySales) : '—'}
          sub={stats ? `هذا الشهر: ${formatLYD(stats.monthSales)}` : 'مبيعات اليوم الحالية'}
          icon={ShoppingBag}
          accent="blue"
          loading={loading}
          onClick={() => onNavigate('orders')}
        />
        <StatCard
          label="أرصدة المحافظ"
          value={stats ? formatLYD(stats.totalWalletBalance) : '—'}
          sub={stats ? `إيداعات مكتملة: ${formatLYD(stats.successfulDeposits)}` : 'LYD محفوظة للعملاء'}
          icon={Wallet}
          accent="emerald"
          loading={loading}
          onClick={() => onNavigate('wallets')}
        />
        <StatCard
          label="إجمالي العملاء"
          value={stats ? String(stats.usersCount) : '—'}
          sub={stats ? `محظورون: ${stats.blockedUsersCount}` : 'حسابات مسجلة'}
          icon={Users}
          accent="amber"
          loading={loading}
          onClick={() => onNavigate('users')}
        />
        <StatCard
          label="إجمالي الطلبات"
          value={stats ? String(stats.ordersCount) : '—'}
          sub={stats ? `قيد المعالجة: ${stats.pendingOrdersCount}` : 'جميع الحالات'}
          icon={Clock}
          accent="blue"
          loading={loading}
          onClick={() => onNavigate('orders')}
        />
        <StatCard
          label="المنتجات النشطة"
          value={stats ? String(stats.productsCount) : String(localProductsCount)}
          sub={stats ? `منشور: ${stats.publishedProductsCount}` : `المنتجات المنشورة: ${localProductsCount}`}
          icon={Package}
          accent="violet"
          loading={loading}
          onClick={() => onNavigate('products')}
        />
        <StatCard
          label="التصنيفات والبنرات"
          value={
            stats
              ? `${stats.categoriesCount ?? localCategoriesCount} تصنيف · ${stats.activeBannersCount} بانر`
              : `${localCategoriesCount} تصنيف`
          }
          sub={stats ? `كوبونات فعالة: ${stats.activeCouponsCount}` : `بنرات: ${localBannersCount}`}
          icon={CreditCard}
          accent="slate"
          loading={loading}
          onClick={() => onNavigate('categories')}
        />
        <StatCard
          label="الإيداعات الناجحة"
          value={stats ? formatLYD(stats.successfulDeposits) : '—'}
          sub={stats ? `معلقة: ${stats.pendingDeposits}` : 'عبر بوابة MyPay'}
          icon={TrendingUp}
          accent="emerald"
          loading={loading}
          onClick={() => onNavigate('payments')}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Daily Sales Area Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-black text-[#17183F]">تحليل المبيعات اليومية</h2>
              <p className="text-[11px] text-slate-500">آخر {days} يوماً بالدينار الليبي (LYD)</p>
            </div>
            <StatusBadge tone="purple">{days} يوم</StatusBadge>
          </div>
          {hasSalesData ? (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="zSalesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#702BE8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#702BE8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="المبيعات (LYD)"
                    stroke="#702BE8"
                    strokeWidth={2.5}
                    fill="url(#zSalesGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl bg-slate-50 text-center px-4">
              <TrendingUp className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-bold text-slate-600">لا توجد مبيعات فعلية في هذه الفترة بعد</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                سيظهر المنحنى الحقيقي تلقائياً فور إتمام أول طلب من قاعدة البيانات.
              </p>
            </div>
          )}
        </div>

        {/* Orders by Status Donut */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-black text-[#17183F]">توزيع حالات الطلبات</h2>
          <p className="text-[11px] text-slate-500 mb-3">حسب الحالة الفعلية</p>
          {statusPie.length > 0 ? (
            <>
              <div className="h-44 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusPie}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={46}
                      outerRadius={70}
                      paddingAngle={3}
                    >
                      {statusPie.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                {statusPie.map((entry, idx) => (
                  <div key={entry.name} className="flex items-center justify-between gap-1 rounded-lg bg-slate-50 px-2 py-1">
                    <span className="flex items-center gap-1.5 truncate font-semibold text-slate-700">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-black text-[#17183F] tabular-nums">{entry.value}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex h-52 flex-col items-center justify-center rounded-xl bg-slate-50 text-center px-4">
              <ShoppingBag className="h-7 w-7 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-500">لا توجد طلبات لتوزيعها بعد.</p>
            </div>
          )}
        </div>
      </div>

      {/* Middle Row: Delivery Breakdown + Best Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-black text-[#17183F]">المنتجات حسب نموذج التسليم</h2>
          <p className="text-[11px] text-slate-500 mb-3">كود مصدري / مركب على استضافة / مشروع قائم</p>
          {deliveryBars.some((d) => d.count > 0) ? (
            <div className="h-52 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deliveryBars} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="عدد المنتجات" fill="#3999F5" radius={[8, 8, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-44 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
              ستظهر الإحصائيات فور إضافة منتجات في قاعدة البيانات.
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-black text-[#17183F]">المنتجات الأكثر مبيعاً</h2>
              <p className="text-[11px] text-slate-500">مرتبة حسب الإيراد الفعلي</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-bold text-[#702BE8] hover:underline"
            >
              إدارة المنتجات
            </button>
          </div>
          {overview?.topProducts && overview.topProducts.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {overview.topProducts.map((tp, idx) => (
                <div key={tp.title} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F3EDFF] text-[11px] font-black text-[#5B21B6] tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-[#17183F] truncate">{tp.title}</p>
                      <p className="text-[10px] text-slate-500 tabular-nums">{tp.units} عملية بيع</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-black text-[#5B21B6] tabular-nums">
                    {formatLYD(tp.revenue)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-44 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
              لا توجد مبيعات منتجات مسجلة بعد.
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Orders + Recent Users & Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-black text-[#17183F]">أحدث الطلبات</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-bold text-[#702BE8] hover:underline"
            >
              عرض الكل
            </button>
          </div>
          {overview?.recentOrders && overview.recentOrders.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {overview.recentOrders.map((ord) => {
                const st = getOrderStatusLabel(ord.status);
                return (
                  <div key={ord.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-black text-[#17183F] tabular-nums">#{ord.order_number}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {ord.profiles?.full_name || ord.profiles?.phone || 'عميل'} · {formatArabicDate(ord.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-[#17183F] tabular-nums">
                        {formatLYD(Number(ord.total_lyd))}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.tone}`}>
                        {st.label_ar}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="p-8 text-center text-xs text-slate-500">لا توجد طلبات حديثة.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-black text-[#17183F]">آخر العمليات الإدارية (Audit)</h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-bold text-[#702BE8] hover:underline"
            >
              السجل الكامل
            </button>
          </div>
          {overview?.auditLogs && overview.auditLogs.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {overview.auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-2 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#17183F] truncate">
                      {AUDIT_ACTION_AR[log.action] ?? log.action}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {log.profiles?.full_name || log.target_table}
                      {log.reason ? ` — ${log.reason}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                    {formatArabicDate(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-8 text-center text-xs text-slate-500">لا توجد عمليات مسجلة في سجل التدقيق بعد.</p>
          )}
        </div>
      </div>
    </div>
  );
}
