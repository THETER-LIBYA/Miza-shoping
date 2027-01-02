'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Clock, Crown, Download, Loader2, Minus, Plus, ShoppingCart, Tag, Trash2, Wallet, Wrench, X } from 'lucide-react';
import { useStore } from '@/context/store-context';
import {
  resolveEffectiveDeliveryDuration,
  resolveProductSetupChoiceMeta,
} from '@/lib/delivery-onboarding';
import { getDeliveryShortLabel } from '@/lib/i18n';
import { verifyBiometricStepUp } from '@/lib/biometrics-client';

export function CartTab() {
  const {
    cart,
    cartSubtotal,
    removeFromCart,
    updateCartQty,
    clearCart,
    user,
    accessToken,
    wallet,
    setAuthModalOpen,
    setActiveTab,
    setAccountSection,
    refreshUserData,
    deliveryMeta,
    showToast,
    formatPrice,
    isInternational,
    lang,
    t,
  } = useStore();

  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const baseProductsSubtotal = cart.reduce(
    (sum, item) => sum + item.product.price_lyd * item.quantity,
    0
  );
  const total = Math.max(0, cartSubtotal - couponDiscount);

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    setCheckoutError(null);
    try {
      const res = await fetch('/api/orders/validate-coupon', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ZarnixStore' },
        body: JSON.stringify({ code: couponCode.trim(), subtotal_lyd: baseProductsSubtotal }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        discount_lyd?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'تعذر تطبيق الكوبون', 'error');
        return;
      }
      setCouponDiscount(data.discount_lyd ?? 0);
      setAppliedCode(data.code ?? couponCode.trim());
      showToast('تم تطبيق كوبون الخصم', 'success');
    } catch {
      showToast('تعذر التحقق من الكوبون حالياً', 'error');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleCheckout = async (retryAfterStepUp = false) => {
    setCheckoutError(null);
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    setCheckoutLoading(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/orders/purchase', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          items: cart.map((c) => ({
            product_id: c.product.id,
            quantity: c.quantity,
            ...(c.fulfillmentChoice ? { fulfillment_choice: c.fulfillmentChoice } : {}),
          })),
          coupon_code: appliedCode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
        result?: {
          order_number?: string;
          requires_setup?: boolean;
          all_downloads?: boolean;
        };
      };
      if (res.status === 428 && data.code === 'BIOMETRIC_STEP_UP_REQUIRED' && !retryAfterStepUp) {
        const stepUp = await verifyBiometricStepUp('wallet', accessToken);
        if (!stepUp.ok) {
          setCheckoutError(stepUp.error || 'مطلوب تأكيد الهوية بالبصمة لإتمام الشراء.');
          return;
        }
        await handleCheckout(true);
        return;
      }
      if (!res.ok) {
        setCheckoutError(data.error || 'تعذر إتمام عملية الشراء.');
        if (data.code === 'INSUFFICIENT_BALANCE') {
          showToast('الرصيد غير كافٍ، يمكنك شحن المحفظة الآن.', 'error');
        }
        return;
      }
      const needsOnboarding = Boolean(data.result?.requires_setup);
      const goDownloads = Boolean(data.result?.all_downloads) && !needsOnboarding;
      clearCart();
      setAppliedCode(null);
      setCouponDiscount(0);
      await refreshUserData();
      showToast(
        needsOnboarding
          ? `تم الطلب ${data.result?.order_number ?? ''} بنجاح — أكمل تعليمات التجهيز بالأسفل للبدء.`
          : `تم الطلب ${data.result?.order_number ?? ''} بنجاح — مشروعك جاهز الآن في صفحة التحميلات.`,
        'success'
      );
      setAccountSection(goDownloads ? 'downloads' : 'orders');
      setActiveTab('account');
    } catch {
      setCheckoutError('تعذر الاتصال بالخادم لإتمام الطلب.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="px-4 pb-8">
        <h1 className="text-[22px] font-black text-[#17183F] mb-4">{t.cartTitle}</h1>
        <div className="z-glass-card rounded-[26px] p-10 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-[#EFEAFE] text-[#702BE8]">
            <ShoppingCart className="h-8 w-8" />
          </div>
          <h2 className="text-base font-black text-[#17183F]">{t.cartEmptyTitle}</h2>
          <p className="mt-1 text-xs text-[#656583]">
            {t.cartEmptySub}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className="mt-5 rounded-full z-btn-primary px-6 py-3 text-xs font-extrabold text-white"
          >
            {t.browseStoreNow}
          </button>
        </div>
      </div>
    );
  }

  const walletInsufficient = user && (wallet?.balance ?? 0) < total;

  return (
    <div className="space-y-4 px-4 pb-10">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-black text-[#17183F]">
          {t.cartTitle} <span className="text-sm font-bold text-[#702BE8]">({cart.length})</span>
        </h1>
        <button
          type="button"
          onClick={clearCart}
          className="text-xs font-bold text-[#E04868]"
        >
          {t.clearCart}
        </button>
      </div>

      {/* Cart Items */}
      <div className="space-y-3">
        {cart.map(({ product, quantity, fulfillmentChoice, setupPriceLyd }) => {
          const choiceMeta = resolveProductSetupChoiceMeta(product, deliveryMeta);
          const isExistingLive = product.delivery_type === 'existing_live_project';
          const isSetup = !isExistingLive && fulfillmentChoice === 'full_setup';
          const isDownloadOnly = !isExistingLive && fulfillmentChoice === 'download_only';
          const lineExtra = isSetup ? Math.max(0, Number(setupPriceLyd ?? 0)) : 0;
          const lineDuration = isExistingLive
            ? resolveEffectiveDeliveryDuration(product, deliveryMeta)
            : isSetup
              ? choiceMeta.setupDurationAr
              : isDownloadOnly
                ? choiceMeta.downloadDurationAr
                : resolveEffectiveDeliveryDuration(product, deliveryMeta);
          return (
          <div
            key={product.id}
            className="z-glass-card flex items-center gap-3 rounded-[22px] p-3"
          >
            <Link href={`/products/${product.slug}`} className="shrink-0">
              <img
                src={product.thumbnail_url}
                alt={product.title_ar}
                referrerPolicy="no-referrer"
                className="h-20 w-24 rounded-2xl object-cover bg-[#EFEAFE]"
              />
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/products/${product.slug}`}>
                <h3 className="text-sm font-extrabold text-[#17183F] truncate">
                  {product.title_ar}
                </h3>
              </Link>
              <p className="text-[11px] text-[#656583] mt-0.5">
                {getDeliveryShortLabel(product.delivery_type, lang)}
              </p>
              {(product.is_unique_asset || isExistingLive) && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/30 bg-[#FFF7E0] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                  <Crown className="h-3 w-3 shrink-0 text-[#D97706]" />
                  <span>{t.exclusiveCardLine}</span>
                </p>
              )}
              {(isSetup || isDownloadOnly) && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold bg-[#EFEAFE] text-[#4F20C7]">
                  {isSetup ? (
                    <>
                      <Wrench className="h-3 w-3 shrink-0" />
                      <span>
                        {t.fullSetupChoice}
                        {lineExtra > 0 ? ` (+${formatPrice(lineExtra)})` : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3 w-3 shrink-0 text-[#0E7A58]" />
                      <span className="text-[#065F46]">{t.downloadOnlyChoice}</span>
                    </>
                  )}
                </p>
              )}
              <p className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-[#5B24DC]">
                <Clock className="h-3 w-3 shrink-0" />
                <span>{t.deliveryTime}: {lineDuration}</span>
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-sm font-black text-[#5B24DC] tabular-nums">
                  {formatPrice((product.price_lyd + lineExtra) * quantity)}
                </span>
                <div className="flex items-center gap-1.5">
                  {product.allow_multiple_qty && !product.is_unique_asset && (
                    <div className="flex items-center rounded-xl bg-[#F4F0FC] p-0.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(product.id, quantity - 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#17183F]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-black tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(product.id, quantity + 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#17183F]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label={t.remove}
                    onClick={() => removeFromCart(product.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEE2E2]/80 text-[#B91C1C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          );
        })}
      </div>

      {/* Coupon */}
      <div className="z-glass-card rounded-[22px] p-3.5 space-y-2">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-[#702BE8] shrink-0" />
          <input
            type="text"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            placeholder={t.couponPlaceholder}
            className="w-full bg-transparent text-xs font-bold text-[#17183F] outline-none placeholder:text-[#8A8AA6]"
          />
          <button
            type="button"
            disabled={couponLoading}
            onClick={handleApplyCoupon}
            className="shrink-0 rounded-xl bg-[#EFEAFE] px-3.5 py-2 text-xs font-extrabold text-[#4F20C7]"
          >
            {couponLoading ? '...' : t.apply}
          </button>
        </div>
        {appliedCode && (
          <div className="flex items-center justify-between rounded-xl bg-[#E5F8F1] px-3 py-1.5 text-[11px] font-bold text-[#0E7A58]">
            <span>{t.couponApplied}: {appliedCode}</span>
            <button
              type="button"
              onClick={() => {
                setAppliedCode(null);
                setCouponDiscount(0);
                setCouponCode('');
              }}
              aria-label={t.removeCoupon}
              className="rounded-full p-0.5 hover:bg-[#0E7A58]/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Summary & Wallet Checkout */}
      <div className="z-glass-card rounded-[24px] p-4 space-y-2.5 text-sm">
        <div className="flex justify-between text-[#656583] text-xs font-semibold">
          <span>{t.subtotal}</span>
          <span className="tabular-nums">{formatPrice(cartSubtotal)}</span>
        </div>
        {couponDiscount > 0 && (
          <div className="flex justify-between text-[#0E7A58] text-xs font-bold">
            <span>{t.couponDiscount} ({appliedCode})</span>
            <span className="tabular-nums">-{formatPrice(couponDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-[#702BE8]/10 pt-2.5 font-black text-[#17183F]">
          <span>{t.totalDue}</span>
          <span className="text-lg text-[#5B24DC] tabular-nums">{formatPrice(total)}</span>
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-[#F4F0FC] px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-[#17183F]">
            <Wallet className="h-4 w-4 text-[#702BE8]" />
            {t.walletBalanceLabel}
          </span>
          <span className="font-black text-[#4F20C7] tabular-nums">
            {user ? formatPrice(wallet?.balance ?? 0) : t.notSignedIn}
          </span>
        </div>

        {user?.profile_incomplete && (
          <button
            type="button"
            onClick={() => {
              setAccountSection('profile');
              setActiveTab('account');
            }}
            className="w-full rounded-2xl border border-[#702BE8]/20 bg-[#F7F3FF] px-3.5 py-2.5 text-start text-[11px] leading-relaxed text-[#4F20C7] transition hover:bg-[#EFEAFE]"
          >
            <strong className="font-extrabold">{t.profileIncompleteHint}</strong>{' '}
            <span className="text-[#656583]">
              {t.profileIncompleteSub}
            </span>{' '}
            <span className="underline font-extrabold">{t.addNow}</span>
          </button>
        )}

        {checkoutError && (
          <p className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
            {checkoutError}
          </p>
        )}

        {walletInsufficient ? (
          <button
            type="button"
            onClick={() => {
              setAccountSection('wallet');
              setActiveTab('account');
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#F59E0B] to-[#FFBD35] text-sm font-black text-[#17183F] shadow-md"
          >
            <Wallet className="h-4 w-4" />
            <span>
              {isInternational ? t.insufficientUsdt : t.insufficientLocal}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={checkoutLoading}
            onClick={() => void handleCheckout()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-buy text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {checkoutLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{user ? t.checkoutWallet : t.signInToCheckout}</span>
          </button>
        )}
      </div>
    </div>
  );
}
