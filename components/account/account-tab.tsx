'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  ChevronLeft,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  Headphones,
  Heart,
  LogOut,
  MessageSquare,
  Package,
  User,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useStore } from '@/context/store-context';
import { WalletPanel } from './wallet-panel';
import { NotificationsCenter } from './notifications-center';
import { SecurityCenterPanel } from './security-center-panel';
import { EditProfilePanel, SupportPanel } from './profile-support-panels';
import { OrderOnboardingCard } from './order-onboarding-card';
import { PWAInstallButton } from '@/components/pwa/pwa-install-button';
import {
  formatArabicDate,
  getOrderStatusLabel,
  isSafeHttpUrl,
} from '@/lib/format';

export function AccountTab() {
  const {
    user,
    accessToken,
    wallet,
    orders,
    unreadNotifications,
    accountSection,
    setAccountSection,
    setAuthModalOpen,
    setActiveTab,
    signOut,
    refreshUserData,
    showToast,
    storeSettings,
    formatPrice,
    isInternational,
    lang,
    isRtl,
    t,
  } = useStore();

  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const downloadableItems = orders.flatMap((order) => {
    if (order.status === 'cancelled' || order.status === 'refunded') return [];
    return (order.items ?? [])
      .filter(
        (item) =>
          item.fulfillment_choice === 'download_only' ||
          Boolean(item.storage_file_path) ||
          Boolean(item.delivery_url)
      )
      .map((item) => ({ order, item }));
  });

  const handleDownload = async (orderItemId: string) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setDownloadingId(orderItemId);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/deliveries/signed-url', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ order_item_id: orderItemId }),
      });
      const data = (await res.json().catch(() => ({}))) as { signed_url?: string; error?: string };
      if (!res.ok || !data.signed_url) {
        showToast(data.error || 'تعذر تجهيز رابط التنزيل', 'error');
        return;
      }
      if (isSafeHttpUrl(data.signed_url)) {
        window.location.assign(data.signed_url);
      }
    } catch {
      showToast('حدث خطأ أثناء جلب الملف', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  if (accountSection !== 'overview') {
    return (
      <div className="space-y-4 px-4 pb-10">
        <button
          type="button"
          onClick={() => setAccountSection('overview')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-extrabold text-[#17183F] shadow-sm border border-[#702BE8]/15"
        >
          <ArrowRight className="h-4 w-4 text-[#702BE8]" />
          <span>العودة إلى حسابي</span>
        </button>

        {accountSection === 'wallet' && <WalletPanel />}

        {accountSection === 'orders' && (
          <div className="space-y-3">
            <h2 className="text-lg font-black text-[#17183F]">مشترياتي وطلباتي</h2>
            {!user ? (
              <div className="z-glass-card rounded-[24px] p-8 text-center">
                <p className="text-sm font-bold text-[#17183F]">سجّل دخولك لعرض طلباتك ومشترياتك</p>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="mt-4 rounded-full z-btn-primary px-6 py-2.5 text-xs font-bold text-white"
                >
                  تسجيل الدخول
                </button>
              </div>
            ) : orders.length === 0 ? (
              <div className="z-glass-card rounded-[24px] p-8 text-center">
                <Package className="mx-auto h-10 w-10 text-[#9D8CE0]" />
                <p className="mt-2 text-sm font-bold text-[#17183F]">لا توجد طلبات حتى الآن</p>
              </div>
            ) : (
              orders.map((order) => {
                const st = getOrderStatusLabel(order.status);
                return (
                  <div key={order.id} className="z-glass-card rounded-[24px] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#17183F] tabular-nums">
                          طلب #{order.order_number}
                        </p>
                        <p className="text-[10px] text-[#656583]">{formatArabicDate(order.created_at)}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${st.tone}`}>
                        {st.label_ar}
                      </span>
                    </div>
                    <div className="space-y-2 border-t border-[#702BE8]/10 pt-2.5">
                      {(order.items ?? []).map((item) => (
                        <div key={item.id} className="rounded-2xl bg-[#F7F4FE] p-3 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-extrabold text-[#17183F] flex-1 min-w-[140px]">
                              {item.title_snapshot}
                            </span>
                            {item.fulfillment_choice === 'full_setup' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFE] px-2 py-0.5 text-[10px] font-extrabold text-[#4F20C7]">
                                <Wrench className="h-3 w-3" />
                                <span>
                                  تركيب كامل
                                  {(item.setup_fee_lyd ?? 0) > 0
                                    ? ` (+${formatPrice(item.setup_fee_lyd ?? 0)})`
                                    : ''}
                                </span>
                              </span>
                            ) : item.fulfillment_choice === 'download_only' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F8F1] px-2 py-0.5 text-[10px] font-extrabold text-[#065F46]">
                                <Download className="h-3 w-3" />
                                <span>تحميل ملفات فقط</span>
                              </span>
                            ) : null}
                            <span className="font-black text-[#5B24DC] tabular-nums">
                              {formatPrice(item.unit_price_lyd * item.quantity)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#656583]">
                            <span>
                              حالة التسليم: <strong>{getOrderStatusLabel(item.delivery_status).label_ar}</strong>
                            </span>
                            {item.delivery_duration_ar && (
                              <span className="inline-flex items-center gap-1 font-bold text-[#5B24DC]">
                                <Clock className="h-3 w-3 shrink-0" />
                                <span>مدة التسليم: {item.delivery_duration_ar}</span>
                              </span>
                            )}
                          </div>
                          {item.hosting_expires_at && (
                            <p className="text-[11px] font-bold text-[#1D5BB8]">
                              تاريخ انتهاء الاستضافة: {formatArabicDate(item.hosting_expires_at)}
                            </p>
                          )}
                          {item.admin_access_notes && (
                            <p className="whitespace-pre-line rounded-xl bg-white p-2 text-[11px] text-[#17183F] border border-[#702BE8]/10">
                              بيانات التسليم: {item.admin_access_notes}
                            </p>
                          )}
                          {order.status !== 'cancelled' &&
                            order.status !== 'refunded' &&
                            item.fulfillment_choice !== 'download_only' &&
                            (item.require_buyer_submission || item.onboarding_submission) && (
                              <OrderOnboardingCard
                                orderId={order.id}
                                item={item}
                                onSubmitted={() => void refreshUserData()}
                              />
                            )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {item.storage_file_path && (
                              <button
                                type="button"
                                disabled={downloadingId === item.id}
                                onClick={() => handleDownload(item.id)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#702BE8] px-3 py-1.5 text-[11px] font-bold text-white"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>{downloadingId === item.id ? 'جارٍ التجهيز...' : 'تنزيل الملفات'}</span>
                              </button>
                            )}
                            {item.live_site_url && isSafeHttpUrl(item.live_site_url) && (
                              <a
                                href={item.live_site_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl bg-white border border-[#702BE8]/20 px-3 py-1.5 text-[11px] font-bold text-[#4F20C7]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>فتح الموقع</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setAccountSection('support')}
                              className="inline-flex items-center gap-1 rounded-xl bg-white border border-[#702BE8]/15 px-3 py-1.5 text-[11px] font-bold text-[#656583]"
                            >
                              <MessageSquare className="h-3.5 w-3.5 text-[#702BE8]" />
                              <span>مساعدة بخصوص الطلب</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {accountSection === 'downloads' && (
          <div className="space-y-3">
            <div>
              <h2 className="text-lg font-black text-[#17183F]">التحميلات والملفات</h2>
              <p className="text-xs text-[#656583] mt-0.5">
                جميع المشاريع والملفات التي اشتريتها جاهزة للتنزيل المباشر هنا بدون خطوات إضافية.
              </p>
            </div>
            {!user ? (
              <div className="z-glass-card rounded-[24px] p-8 text-center">
                <p className="text-sm font-bold text-[#17183F]">سجّل دخولك للوصول إلى تحميلاتك</p>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="mt-4 rounded-full z-btn-primary px-6 py-2.5 text-xs font-bold text-white"
                >
                  تسجيل الدخول
                </button>
              </div>
            ) : downloadableItems.length === 0 ? (
              <div className="z-glass-card rounded-[24px] p-8 text-center space-y-2">
                <Download className="mx-auto h-10 w-10 text-[#9D8CE0]" />
                <p className="text-sm font-bold text-[#17183F]">لا توجد ملفات قابلة للتحميل حالياً</p>
                <p className="text-[11px] text-[#656583]">
                  عند شراء أي مشروع بخيار «تحميل ملفات المشروع فقط» سيظهر هنا مباشرةً.
                </p>
              </div>
            ) : (
              downloadableItems.map(({ order, item }) => {
                const st = getOrderStatusLabel(item.delivery_status);
                const hasStorageFile = Boolean(item.storage_file_path?.trim());
                const hasExternalLink = Boolean(item.delivery_url && isSafeHttpUrl(item.delivery_url));
                const canDownloadStorage =
                  hasStorageFile &&
                  ['ready_for_delivery', 'delivered'].includes(item.delivery_status);

                return (
                  <div key={item.id} className="z-glass-card rounded-[24px] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-[#17183F] leading-snug">
                          {item.title_snapshot}
                        </h3>
                        <p className="text-[10.5px] text-[#656583] mt-0.5 tabular-nums">
                          طلب #{order.order_number} · {formatArabicDate(order.created_at)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${st.tone}`}>
                        {canDownloadStorage || hasExternalLink ? 'جاهز للتحميل' : st.label_ar}
                      </span>
                    </div>

                    {canDownloadStorage ? (
                      <button
                        type="button"
                        disabled={downloadingId === item.id}
                        onClick={() => handleDownload(item.id)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#5B24DC] to-[#702BE8] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition active:scale-[0.99] disabled:opacity-60"
                      >
                        <Download className="h-4 w-4" />
                        <span>
                          {downloadingId === item.id ? 'جارٍ تجهيز رابط التحميل...' : 'تنزيل ملفات المشروع'}
                        </span>
                      </button>
                    ) : hasExternalLink ? (
                      <a
                        href={item.delivery_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#5B24DC] to-[#702BE8] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition active:scale-[0.99]"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>فتح رابط تحميل المشروع</span>
                      </a>
                    ) : (
                      <div className="rounded-xl bg-[#F7F4FE] border border-[#702BE8]/15 px-3 py-2.5 text-[11px] font-bold text-[#4F20C7]">
                        جارٍ تجهيز رابط تحميل الملف لهذا الطلب — إذا تأخر يمكنك مراسلتنا من قسم الدعم الفني.
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {item.live_site_url && isSafeHttpUrl(item.live_site_url) && (
                        <a
                          href={item.live_site_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-white border border-[#702BE8]/20 px-3 py-1.5 text-[11px] font-bold text-[#4F20C7]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>معاينة المشروع</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setAccountSection('support')}
                        className="inline-flex items-center gap-1 rounded-xl bg-white border border-[#702BE8]/15 px-3 py-1.5 text-[11px] font-bold text-[#656583]"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-[#702BE8]" />
                        <span>الدعم الفني</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {accountSection === 'notifications' && <NotificationsCenter />}

        {accountSection === 'security' && <SecurityCenterPanel />}

        {accountSection === 'profile' && <EditProfilePanel />}

        {accountSection === 'support' && <SupportPanel />}

        {accountSection === 'policies' && (
          <div className="z-glass-card rounded-[24px] p-5 space-y-4 text-xs text-[#4B4B6B] leading-relaxed">
            <h2 className="text-lg font-black text-[#17183F]">سياسة الخصوصية والشروط</h2>
            <div className="space-y-1.5">
              <h3 className="text-sm font-extrabold text-[#17183F]">سياسة الخصوصية</h3>
              <p className="whitespace-pre-line">{storeSettings.policies.privacy_ar}</p>
            </div>
            <div className="space-y-1.5 border-t border-[#702BE8]/10 pt-3">
              <h3 className="text-sm font-extrabold text-[#17183F]">الشروط والأحكام</h3>
              <p className="whitespace-pre-line">{storeSettings.policies.terms_ar}</p>
            </div>
            {storeSettings.policies.delivery_notice &&
              storeSettings.policies.delivery_notice.trim() !==
                storeSettings.policies.terms_ar.trim() && (
                <div className="space-y-1.5 border-t border-[#702BE8]/10 pt-3">
                  <h3 className="text-sm font-extrabold text-[#17183F]">ضوابط التسليم والملكية</h3>
                  <p className="whitespace-pre-line">{storeSettings.policies.delivery_notice}</p>
                </div>
              )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 px-4 pb-10">
      {/* Profile Hero Card */}
      <div className="z-glass-card rounded-[26px] p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#702BE8] to-[#3999F5] text-white z-clay-icon">
            <User className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-black text-[#17183F] truncate">
              {user ? user.full_name : t.visitorTitle}
            </h1>
            <p dir={user?.phone ? 'ltr' : isRtl ? 'rtl' : 'ltr'} className="text-xs text-[#656583] truncate mt-0.5">
              {user?.phone ? user.phone : t.visitorSub}
            </p>
          </div>
        </div>
        {!user ? (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="shrink-0 rounded-full z-btn-primary px-4 py-2.5 text-xs font-extrabold text-white"
          >
            {t.signIn}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FEE2E2] text-[#B91C1C]"
            aria-label={t.signOut}
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Subtle non-blocking profile completion prompt */}
      {user?.profile_incomplete && (
        <button
          type="button"
          onClick={() => setAccountSection('profile')}
          className="w-full flex items-center justify-between gap-3 rounded-[22px] border border-[#702BE8]/20 bg-[#F7F3FF] px-4 py-3 text-start transition hover:bg-[#EFEAFE]"
        >
          <span className="min-w-0">
            <span className="block text-xs font-extrabold text-[#4F20C7]">
              {t.completeProfileTitle}
            </span>
            <span className="block text-[11px] text-[#656583] mt-0.5">
              {t.completeProfileSub}
            </span>
          </span>
          <ChevronLeft className={`h-4 w-4 shrink-0 text-[#702BE8] ${isRtl ? '' : 'rotate-180'}`} />
        </button>
      )}

      {/* Quick Wallet Strip */}
      <button
        type="button"
        onClick={() => setAccountSection('wallet')}
        className="w-full rounded-[24px] bg-gradient-to-l from-[#702BE8] via-[#5B24DC] to-[#3999F5] p-4 text-white shadow-lg shadow-[#702BE8]/25 flex items-center justify-between transition active:scale-[0.99]"
      >
        <span className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
            <Wallet className="h-5 w-5" />
          </span>
          <span className="block text-start">
            <span className="block text-[11px] font-semibold text-white/80">
              {lang === 'en' ? `${storeSettings.store.name} ${t.walletOf}` : `${t.walletOf} ${storeSettings.store.name}`}
            </span>
            <span className="block text-lg font-black tabular-nums">{formatPrice(wallet?.balance ?? 0)}</span>
          </span>
        </span>
        <span className="rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#4F20C7]">
          {t.topUpBalance}
        </span>
      </button>

      {/* PWA Install Card */}
      <div className="empty:hidden">
        <PWAInstallButton />
      </div>

      {/* Mobile App Settings Menu */}
      <div className="z-glass-card rounded-[26px] divide-y divide-[#702BE8]/10 overflow-hidden">
        {[
          {
            label: t.menuOrders,
            sub: `${orders.length} ${t.ordersSuffix}`,
            icon: Package,
            action: () => setAccountSection('orders'),
          },
          {
            label: t.menuDownloads,
            sub:
              downloadableItems.length > 0
                ? `${downloadableItems.length} ${t.readyToDownloadSuffix}`
                : t.menuDownloadsEmpty,
            icon: Download,
            action: () => setAccountSection('downloads'),
          },
          {
            label: t.menuWallet,
            sub: isInternational ? t.menuWalletSubUsdt : t.menuWalletSubLocal,
            icon: Wallet,
            action: () => setAccountSection('wallet'),
          },
          {
            label: t.menuFavorites,
            sub: t.menuFavoritesSub,
            icon: Heart,
            action: () => setActiveTab('favorites'),
          },
          {
            label: t.menuNotifications,
            sub: unreadNotifications > 0 ? `${unreadNotifications} ${t.unreadSuffix}` : t.menuNotificationsEmpty,
            icon: Bell,
            action: () => setAccountSection('notifications'),
          },
          {
            label: t.menuSecurity,
            sub: t.menuSecuritySub,
            icon: Fingerprint,
            action: () => setAccountSection('security'),
          },
          {
            label: t.menuSupport,
            sub: t.menuSupportSub,
            icon: Headphones,
            action: () => setAccountSection('support'),
          },
          {
            label: t.menuProfile,
            sub: t.menuProfileSub,
            icon: User,
            action: () => setAccountSection('profile'),
          },
          {
            label: t.menuPolicies,
            sub: t.menuPoliciesSub,
            icon: FileText,
            action: () => setAccountSection('policies'),
          },
        ].map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.label}
              type="button"
              onClick={row.action}
              className="flex w-full items-center justify-between px-4 py-3.5 text-start transition hover:bg-[#F7F3FD]/70 active:bg-[#EFEAFE]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EFEAFE] text-[#702BE8]">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="block">
                  <span className="block text-sm font-extrabold text-[#17183F]">{row.label}</span>
                  <span className="block text-[11px] text-[#656583]">{row.sub}</span>
                </span>
              </span>
              <ChevronLeft className={`h-4 w-4 text-[#8A8AA6] ${isRtl ? '' : 'rotate-180'}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
