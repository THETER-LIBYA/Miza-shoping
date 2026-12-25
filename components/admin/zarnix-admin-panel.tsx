'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  Coins,
  CreditCard,
  FolderKanban,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';
import { AuthModal } from '@/components/auth/auth-modal';
import { adminHeaders, type AdminOverviewData, type AdminTab, type NotifyFn } from './admin-types';
import { AdminGateScreen } from './admin-gate-screen';
import { AdminDashboardView } from './admin-dashboard-view';
import { AdminProductsView } from './admin-products-view';
import {
  AdminBannersView,
  AdminCategoriesView,
  AdminCouponsView,
} from './admin-catalog-content-views';
import {
  AdminOrdersView,
  AdminPaymentsView,
  AdminUsersView,
  AdminWalletsView,
} from './admin-operations-views';
import {
  AdminNotificationsView,
  AdminReviewsSupportView,
} from './admin-engagement-views';
import {
  AdminAuditView,
  AdminRolesView,
  AdminSettingsView,
} from './admin-system-views';
import { AdminSecurityView } from './admin-security-view';
import { AdminAnalyticsView } from './admin-analytics-view';
import { AdminSeoView } from './admin-seo-view';
import { AdminBellPopover } from './admin-bell-popover';
import { AdminUsdtView } from './admin-usdt-view';
import { AdminZarkonView } from './admin-zarkon-view';
import { AdminLiveChatView } from './admin-live-chat-view';

interface NavItem {
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  badgeKey?:
    | 'pendingOrdersCount'
    | 'pendingDeposits'
    | 'pendingUsdtCount'
    | 'openTicketsCount'
    | 'unreadLiveChatsCount';
}

const NAV_GROUPS: { key: string; title: string }[] = [
  { key: 'core', title: 'لوحة التحكم' },
  { key: 'catalog', title: 'إدارة المتجر' },
  { key: 'ops', title: 'العمليات والمالية' },
  { key: 'engage', title: 'التسويق والتفاعل' },
  { key: 'system', title: 'النظام والأمان' },
];

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'النظرة التنفيذية', icon: LayoutDashboard, group: 'core' },
  { id: 'analytics', label: 'الزوار والتحليلات', icon: Activity, group: 'core' },
  { id: 'products', label: 'المنتجات', icon: Package, group: 'catalog' },
  { id: 'categories', label: 'التصنيفات', icon: Layers, group: 'catalog' },
  { id: 'banners', label: 'البنرات والمحتوى', icon: FolderKanban, group: 'catalog' },
  { id: 'zarkon', label: 'صفحة شركة زاركون', icon: Building2, group: 'catalog' },
  { id: 'orders', label: 'الطلبات والتسليمات', icon: ShoppingBag, group: 'ops', badgeKey: 'pendingOrdersCount' },
  { id: 'users', label: 'العملاء (360°)', icon: Users, group: 'ops' },
  { id: 'wallets', label: 'المحافظ والقيود', icon: Wallet, group: 'ops' },
  { id: 'payments', label: 'مدفوعات MyPay', icon: CreditCard, group: 'ops', badgeKey: 'pendingDeposits' },
  { id: 'usdt', label: 'شحن USDT (كبير)', icon: Coins, group: 'ops', badgeKey: 'pendingUsdtCount' },
  { id: 'coupons', label: 'الكوبونات والعروض', icon: Tag, group: 'engage' },
  { id: 'live-chat', label: 'الدعم المباشر', icon: MessageCircle, group: 'engage', badgeKey: 'unreadLiveChatsCount' },
  { id: 'reviews', label: 'التقييمات والدعم', icon: Star, group: 'engage', badgeKey: 'openTicketsCount' },
  { id: 'notifications', label: 'مركز الإشعارات', icon: Bell, group: 'engage' },
  { id: 'seo', label: 'تحكم السيو (SEO)', icon: Globe, group: 'engage' },
  { id: 'security', label: 'الأمان والبصمة', icon: ShieldAlert, group: 'system' },
  { id: 'roles', label: 'الأدوار والصلاحيات', icon: ShieldCheck, group: 'system' },
  { id: 'audit', label: 'سجل التدقيق', icon: History, group: 'system' },
  { id: 'settings', label: 'الإعدادات والتكامل', icon: Settings, group: 'system' },
];

export function ZarnixAdminPanel() {
  const {
    products,
    categories,
    banners,
    user,
    accessToken,
    status,
    setAuthModalOpen,
    signOut,
    showToast,
    refreshCatalog,
    refreshSettings,
  } = useStore();

  const [activeNav, setActiveNav] = useState<AdminTab>(() => {
    if (typeof window !== 'undefined') {
      const requested = new URLSearchParams(window.location.search).get('tab') as AdminTab | null;
      if (requested && NAV_ITEMS.some((n) => n.id === requested)) {
        return requested;
      }
    }
    return 'dashboard';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [gateChecking, setGateChecking] = useState(true);
  const [gateUnlocked, setGateUnlocked] = useState(false);
  const [passcodeConfigured, setPasscodeConfigured] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; href?: string } | null;
      if (data?.type === 'NOTIFICATION_CLICKED' && data.href) {
        try {
          const parsedUrl = new URL(data.href, window.location.origin);
          if (parsedUrl.pathname.startsWith('/admin')) {
            const tab = parsedUrl.searchParams.get('tab') as AdminTab | null;
            if (tab && NAV_ITEMS.some((n) => n.id === tab)) {
              setActiveNav(tab);
            }
          }
        } catch {
          // ignore invalid URLs
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/gate', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'ZarnixStore' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { unlocked?: boolean; passcodeConfigured?: boolean } | null) => {
        if (cancelled) return;
        setPasscodeConfigured(Boolean(data?.passcodeConfigured));
        setGateUnlocked(Boolean(data?.unlocked));
      })
      .catch(() => {
        if (!cancelled) setGateUnlocked(false);
      })
      .finally(() => {
        if (!cancelled) setGateChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!gateUnlocked || typeof window === 'undefined') return;
    try {
      const pref = window.localStorage.getItem('miza_ignore_analytics');
      // Auto-enable and keep cookie synced unless the admin explicitly opted out ('0')
      if (pref !== '0') {
        window.localStorage.setItem('miza_ignore_analytics', '1');
        document.cookie = 'miza_ignore_analytics=1; path=/; max-age=31536000; SameSite=Lax';
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [gateUnlocked]);

  const loadOverview = useCallback(async (rangeDays: number, silent = false) => {
    if (!status.supabaseConfigured || !gateUnlocked) {
      setOverview(null);
      return;
    }
    if (!silent) {
      setLoadingOverview(true);
    }
    try {
      const res = await fetch(`/api/admin/overview?days=${rangeDays}`, {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as AdminOverviewData & { code?: string };
      if (res.status === 401 && data.code === 'ADMIN_GATE_LOCKED') {
        setGateUnlocked(false);
        setOverview(null);
        return;
      }
      if (res.status === 401 || res.status === 403) {
        setOverview({
          configured: status.supabaseConfigured,
          error: data.error || 'تعذر التحقق من الصلاحيات الإدارية.',
        });
        return;
      }
      if (!res.ok) {
        // Keep previously verified overview on transient 5xx responses
        setOverview((prev) =>
          prev && !prev.error
            ? prev
            : {
                configured: status.supabaseConfigured,
                error: data.error || 'تعذر التحقق من الصلاحيات الإدارية.',
              }
        );
        return;
      }
      setOverview(data);
    } catch {
      // Keep previously verified overview intact on transient network blips (mobile 4G/VPN)
      setOverview((prev) =>
        prev && !prev.error
          ? prev
          : { configured: status.supabaseConfigured, error: 'تعذر جلب بيانات لوحة الإدارة مؤقتاً.' }
      );
    } finally {
      if (!silent) {
        setLoadingOverview(false);
      }
    }
  }, [status.supabaseConfigured, gateUnlocked, accessToken]);

  useEffect(() => {
    if (!gateUnlocked) return;
    const t = window.setTimeout(() => void loadOverview(days, false), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadOverview(days, true);
      }
    }, 30000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [gateUnlocked, loadOverview, days]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleNotify: NotifyFn = useCallback(
    (msg, tone = 'success') => showToast(msg, tone),
    [showToast]
  );

  const handleLockGate = useCallback(async () => {
    try {
      await fetch('/api/admin/gate', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Requested-With': 'ZarnixStore' },
      });
    } catch {
      // ignore network errors while locking locally
    }
    setGateUnlocked(false);
    setOverview(null);
    showToast('تم قفل بوابة الإدارة بنجاح', 'info');
  }, [showToast]);

  const isStaffReady = Boolean(
    status.supabaseConfigured && gateUnlocked && overview && !overview.error
  );

  const SUPPORT_TABS: AdminTab[] = useMemo(
    () => [
      'dashboard',
      'products',
      'categories',
      'orders',
      'users',
      'live-chat',
      'reviews',
      'notifications',
    ],
    []
  );

  const allowedNavItems = useMemo(() => {
    const roles = overview?.roles ?? [];
    const isAdmin = roles.includes('super_admin') || roles.includes('admin');
    if (roles.length > 0 && !isAdmin && roles.includes('support')) {
      return NAV_ITEMS.filter((n) => SUPPORT_TABS.includes(n.id));
    }
    return NAV_ITEMS;
  }, [overview?.roles, SUPPORT_TABS]);

  const effectiveNav: AdminTab = allowedNavItems.some((n) => n.id === activeNav)
    ? activeNav
    : 'dashboard';

  const activeItem = allowedNavItems.find((n) => n.id === effectiveNav) ?? allowedNavItems[0];
  const stats = overview?.stats;

  const handleCatalogChanged = useCallback(() => {
    void loadOverview(days, true);
    void refreshCatalog();
    void refreshSettings();
  }, [days, loadOverview, refreshCatalog, refreshSettings]);

  const handleNewAlert = useCallback(
    (msg: string) => {
      showToast(msg, 'info');
      void loadOverview(days, true);
    },
    [showToast, loadOverview, days]
  );

  const filteredCmdItems = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return allowedNavItems;
    return allowedNavItems.filter((n) => n.label.toLowerCase().includes(q) || n.id.includes(q));
  }, [cmdQuery, allowedNavItems]);

  const navigateTo = (tab: AdminTab) => {
    if (!allowedNavItems.some((n) => n.id === tab)) return;
    setActiveNav(tab);
    setMobileMenuOpen(false);
    setCmdOpen(false);
    setCmdQuery('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <ZarnixLogo size="sm" showTagline={false} />
          <div className="min-w-0">
            <p className="text-xs font-black text-[#17183F] leading-none">MIZA Control</p>
            <p className="text-[10px] font-semibold text-slate-400 mt-1">لوحة الإدارة</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_GROUPS.map((group) => {
          const groupItems = allowedNavItems.filter((i) => i.group === group.key);
          if (groupItems.length === 0) return null;
          return (
            <div key={group.key}>
              <p className="px-3 mb-1.5 text-[10px] font-extrabold tracking-wide text-slate-400">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = effectiveNav === item.id;
                  const badge = item.badgeKey && stats ? (stats[item.badgeKey] ?? 0) : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-bold transition ${
                        active
                          ? 'bg-[#F3EDFF] text-[#5B21B6]'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-[#17183F]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#702BE8]' : 'text-slate-400'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {badge > 0 && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-black text-white tabular-nums">
                          {badge > 99 ? '99+' : badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-100 p-3 space-y-2">
        <Link
          href="/"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          <span>العودة لواجهة المتجر</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleLockGate()}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>قفل بوابة الإدارة</span>
        </button>
        {user && (
          <button
            type="button"
            onClick={async () => {
              await signOut();
              setGateUnlocked(false);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-50 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        )}
      </div>
    </div>
  );

  if (gateChecking) {
    return (
      <div
        dir="rtl"
        className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-gradient-to-b from-[#062417] via-[#041910] to-[#020D08] text-white"
      >
        <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
        <p className="text-xs font-bold text-emerald-200/80">جارٍ التحقق من بوابة الإدارة...</p>
      </div>
    );
  }

  if (!gateUnlocked) {
    return (
      <AdminGateScreen
        passcodeConfigured={passcodeConfigured}
        onUnlocked={() => {
          setGateUnlocked(true);
          showToast('تم فتح بوابة إدارة MIZA Control', 'success');
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#F5F6FA] text-[#17183F]">
      {/* Desktop Fixed Sidebar */}
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-64 border-l border-slate-200 bg-white lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="absolute inset-y-0 right-0 w-72 max-w-[84vw] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="lg:pr-64 flex min-h-dvh flex-col">
        {/* Sticky Enterprise Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-3.5 backdrop-blur-md sm:px-6 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-[#17183F] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <span className="hidden sm:inline">MIZA Control</span>
                <span className="hidden sm:inline">/</span>
                <span className="truncate font-bold text-[#17183F]">{activeItem.label}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500 transition hover:bg-slate-100"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">انتقال سريع...</span>
              <kbd className="hidden md:inline rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 border border-slate-200">
                ⌘K
              </kbd>
            </button>

            <AdminBellPopover
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              vapidPublicKey={status.vapidPublicKey}
              onNavigate={navigateTo}
              onNewAlert={handleNewAlert}
              onNotify={handleNotify}
            />

            <button
              type="button"
              aria-label="تحديث البيانات"
              onClick={() => void loadOverview(days)}
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loadingOverview ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => void handleLockGate()}
              title="قفل بوابة الإدارة"
              className="flex h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden md:inline">قفل</span>
            </button>

            {!user ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="whitespace-nowrap rounded-xl border border-[#702BE8]/25 bg-[#F3EDFF] px-3 py-2 text-xs font-extrabold text-[#5B21B6] hover:bg-[#EAE0FF]"
              >
                ربط حساب موظف
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#702BE8] text-[10px] font-black text-white">
                  {(user.full_name || 'A').slice(0, 1)}
                </span>
                <span className="text-xs font-bold text-[#17183F] max-w-[110px] truncate">
                  {user.full_name}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-3.5 pb-24 sm:p-6 lg:pb-10">
          {status.supabaseConfigured && overview?.error && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
                <div>
                  <p className="font-black text-sm">صلاحيات الحساب الحالي لا تسمح بإدارة اللوحة</p>
                  <p className="mt-0.5 font-semibold text-rose-800/90">{overview.error}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleLockGate()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700"
                >
                  إعادة فتح البوابة
                </button>
              </div>
            </div>
          )}

          {status.supabaseConfigured && !overview ? (
            <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-[#702BE8]" />
              <p className="text-xs font-bold">جارٍ تحميل بيانات لوحة الإدارة...</p>
            </div>
          ) : (
          <>
          {effectiveNav === 'dashboard' && (
            <AdminDashboardView
              overview={overview}
              loading={loadingOverview}
              days={days}
              onDaysChange={(d) => setDays(d)}
              onRefresh={() => void loadOverview(days)}
              onNavigate={navigateTo}
              status={status}
              localProductsCount={products.length}
              localCategoriesCount={categories.length}
              localBannersCount={banners.length}
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'analytics' && (
            <AdminAnalyticsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'products' && (
            <AdminProductsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              categories={categories}
              fallbackProducts={products}
              onNotify={handleNotify}
              onCatalogChanged={handleCatalogChanged}
            />
          )}

          {effectiveNav === 'categories' && (
            <AdminCategoriesView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              fallbackCategories={categories}
              onNotify={handleNotify}
              onCatalogChanged={handleCatalogChanged}
            />
          )}

          {effectiveNav === 'banners' && (
            <AdminBannersView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              fallbackBanners={banners}
              onNotify={handleNotify}
              onCatalogChanged={handleCatalogChanged}
            />
          )}

          {effectiveNav === 'zarkon' && (
            <AdminZarkonView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
              onSettingsChanged={() => void refreshSettings()}
            />
          )}

          {effectiveNav === 'orders' && (
            <AdminOrdersView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'users' && (
            <AdminUsersView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'wallets' && (
            <AdminWalletsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'payments' && (
            <AdminPaymentsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'usdt' && (
            <AdminUsdtView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
              onChanged={() => void loadOverview(days, true)}
            />
          )}

          {effectiveNav === 'coupons' && (
            <AdminCouponsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'live-chat' && (
            <AdminLiveChatView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
              onChanged={() => void loadOverview(days, true)}
            />
          )}

          {effectiveNav === 'reviews' && (
            <AdminReviewsSupportView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
              onSettingsChanged={() => void refreshSettings()}
            />
          )}

          {effectiveNav === 'notifications' && (
            <AdminNotificationsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'seo' && (
            <AdminSeoView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'security' && (
            <AdminSecurityView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'roles' && (
            <AdminRolesView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              onNotify={handleNotify}
            />
          )}

          {effectiveNav === 'audit' && (
            <AdminAuditView accessToken={accessToken} isStaffReady={isStaffReady} />
          )}

          {effectiveNav === 'settings' && (
            <AdminSettingsView
              accessToken={accessToken}
              isStaffReady={isStaffReady}
              status={status}
              onNotify={handleNotify}
              onSettingsChanged={() => void refreshSettings()}
              onNavigate={navigateTo}
            />
          )}
          </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Dock */}
      <nav
        aria-label="اختصارات لوحة الإدارة"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5 px-1 py-1.5">
          {[
            { id: 'dashboard' as AdminTab, label: 'الرئيسية', icon: LayoutDashboard },
            { id: 'orders' as AdminTab, label: 'الطلبات', icon: ShoppingBag },
            { id: 'products' as AdminTab, label: 'المنتجات', icon: Package },
            { id: 'wallets' as AdminTab, label: 'المحافظ', icon: Wallet },
            { id: 'more' as const, label: 'المزيد', icon: Menu },
          ].map((item) => {
            const Icon = item.icon;
            const active = item.id !== 'more' && effectiveNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'more') setMobileMenuOpen(true);
                  else navigateTo(item.id);
                }}
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-bold transition ${
                  active ? 'text-[#702BE8]' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="mt-0.5 whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Command Palette Quick Jump Modal */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-[#0F172A]/45 p-4 pt-20 backdrop-blur-[2px]"
          onClick={() => setCmdOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="ابحث عن أي قسم في لوحة التحكم..."
                className="w-full text-sm font-semibold outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2">
              {filteredCmdItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-right text-xs font-bold text-[#17183F] hover:bg-[#F3EDFF] hover:text-[#5B21B6]"
                  >
                    <Icon className="h-4 w-4 text-[#702BE8]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <AuthModal />
    </div>
  );
}
