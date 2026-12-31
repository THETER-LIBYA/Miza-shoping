'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Coins,
  CreditCard,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { UsdtTopupModal } from '@/components/account/usdt-topup-modal';
import {
  DEFAULT_USDT_CONFIG,
  USDT_NETWORK_META,
  type UsdtTopupConfig,
  type UsdtTopupRequestRecord,
} from '@/lib/usdt-topup';
import { useStore } from '@/context/store-context';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { formatArabicDate, formatLYD, isSafeHttpUrl } from '@/lib/format';
import {
  ALL_MYPAY_METHODS,
  getMyPayMethodLabel,
  normalizeMyPayGatewayAlias,
} from '@/lib/mypay-methods';

interface DepositRow {
  id: string;
  amount_lyd: number;
  payment_method: string;
  status: 'pending' | 'successful' | 'failed' | 'expired' | 'cancelled';
  provider_reference?: string | null;
  created_at: string;
}

const DEPOSIT_STATUS_META: Record<DepositRow['status'], { label: string; cls: string }> = {
  pending: { label: 'قيد الانتظار', cls: 'bg-[#FEF3C7] text-[#92400E]' },
  successful: { label: 'مكتمل', cls: 'bg-[#E5F8F1] text-[#0E7A58]' },
  failed: { label: 'فشل', cls: 'bg-[#FEE2E2] text-[#B91C1C]' },
  expired: { label: 'منتهي', cls: 'bg-[#F1F5F9] text-[#475569]' },
  cancelled: { label: 'ملغي', cls: 'bg-[#F1F5F9] text-[#475569]' },
};

const SUGGESTED_AMOUNTS = [20, 50, 100, 200, 250];

export function WalletPanel() {
  const {
    user,
    accessToken,
    wallet,
    ledger,
    status,
    setAuthModalOpen,
    refreshUserData,
    showToast,
    storeSettings,
    isInternational,
    lydPerUsd,
    formatPrice,
  } = useStore();
  const minTopup = storeSettings.payments.topup_min_lyd;
  const maxTopup = storeSettings.payments.topup_max_lyd;
  const [topupOpen, setTopupOpen] = useState(false);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [amount, setAmount] = useState<number>(50);
  const [customAmount, setCustomAmount] = useState<string>('50');
  const [selectedMethod, setSelectedMethod] = useState<string>(
    status.enabledPaymentMethods[0] ?? ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [gatewayMsg, setGatewayMsg] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [usdtOpen, setUsdtOpen] = useState(false);
  const [usdtConfig, setUsdtConfig] = useState<UsdtTopupConfig>(DEFAULT_USDT_CONFIG);
  const [usdtRequests, setUsdtRequests] = useState<UsdtTopupRequestRecord[]>([]);
  const handledRedirectRef = useRef<string | null>(null);

  const loadDeposits = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user || !status.supabaseConfigured) return;
    const { data } = await supabase
      .from('wallet_deposits')
      .select('id, amount_lyd, payment_method, status, provider_reference, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setDeposits(data as DepositRow[]);
  }, [user, status.supabaseConfigured]);

  const loadUsdtData = useCallback(async () => {
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'ZarnixStore' };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/payments/usdt', {
        credentials: 'include',
        headers,
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json().catch(() => ({}))) as {
        config?: UsdtTopupConfig;
        requests?: UsdtTopupRequestRecord[];
      };
      if (json.config) setUsdtConfig(json.config);
      if (Array.isArray(json.requests)) setUsdtRequests(json.requests);
    } catch {
      // ignore transient network error
    }
  }, [accessToken]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadDeposits();
      void loadUsdtData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadDeposits, loadUsdtData]);

  const activeMethod = selectedMethod || status.enabledPaymentMethods[0] || '';

  const handleReconcileDeposit = useCallback(
    async (depositId: string, silentPending = false) => {
      if (!user) return;
      setReconcilingId(depositId);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
        };
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const res = await fetch('/api/payments/mypay/reconcile', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({ deposit_id: depositId }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          error?: string;
        };
        if (!res.ok) {
          showToast(data.error || 'تعذر التحقق من حالة الدفع حالياً.', 'error');
          return;
        }
        await Promise.all([loadDeposits(), refreshUserData()]);
        if (data.status === 'successful') {
          showToast('تم تأكيد عملية الدفع وشحن المحفظة بنجاح.', 'success');
        } else if (data.status === 'cancelled') {
          showToast('تم إلغاء عملية الدفع.', 'info');
        } else if (data.status === 'expired' || data.status === 'failed') {
          showToast('لم تكتمل عملية الدفع.', 'error');
        } else if (!silentPending) {
          showToast('العملية لا تزال قيد الانتظار لدى بوابة الدفع.', 'info');
        }
      } catch {
        showToast('تعذر الاتصال بالخادم للتحقق من الحالة.', 'error');
      } finally {
        setReconcilingId(null);
      }
    },
    [user, accessToken, loadDeposits, refreshUserData, showToast]
  );

  // When returning from MyPay checkout (return_url / cancel_url), reconcile official GET /payment/status
  useEffect(() => {
    if (!user || !accessToken || !status.mypayConfigured) return;
    const params = new URLSearchParams(window.location.search);
    const mypayStatus = params.get('mypay_status');
    const depositId = params.get('deposit');
    if (!depositId || handledRedirectRef.current === depositId) return;

    handledRedirectRef.current = depositId;
    if (mypayStatus === 'cancel') {
      showToast('تم إلغاء عملية الدفع، جارٍ تحديث حالة الطلب...', 'info');
    }
    void handleReconcileDeposit(depositId, true);

    params.delete('mypay_status');
    params.delete('deposit');
    const nextSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);
  }, [user, accessToken, status.mypayConfigured, handleReconcileDeposit, showToast]);

  const normalizedEnabledSet = new Set(
    status.enabledPaymentMethods.map((m) => normalizeMyPayGatewayAlias(m))
  );
  const enabledMethodObjects = ALL_MYPAY_METHODS.filter((m) =>
    normalizedEnabledSet.has(m.id)
  );

  const handleStartTopup = async () => {
    if (!user) {
      setTopupOpen(false);
      setAuthModalOpen(true);
      return;
    }
    setGatewayMsg(null);
    const numericAmount = Number(customAmount || amount);
    if (!Number.isFinite(numericAmount) || numericAmount < minTopup || numericAmount > maxTopup) {
      if (Number.isFinite(numericAmount) && numericAmount > maxTopup) {
        const splitCount = Math.ceil(numericAmount / maxTopup);
        setGatewayMsg(
          `الحد الأقصى للعملية الواحدة ${maxTopup} د.ل. لشحن ${numericAmount} د.ل يمكنك إتمامها على ${splitCount} عمليات شحن متتالية (مثلاً ${maxTopup} د.ل لكل عملية)، ويمكنك شحن محفظتك حتى 10,000 د.ل.`
        );
      } else {
        setGatewayMsg(`يجب أن يكون مبلغ الشحن للعملية الواحدة بين ${minTopup} و ${maxTopup} د.ل.`);
      }
      return;
    }
    if (!activeMethod) {
      setGatewayMsg('لا توجد وسيلة دفع إلكتروني مفعّلة حالياً.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/payments/mypay/create', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          amount_lyd: Number(numericAmount.toFixed(2)),
          payment_method: normalizeMyPayGatewayAlias(activeMethod),
        }),
      });
      const data = (await res.json()) as {
        checkout_url?: string;
        error?: string;
      };
      if (!res.ok) {
        setGatewayMsg(data.error || 'تعذر بدء عملية الدفع.');
        return;
      }
      if (data.checkout_url && isSafeHttpUrl(data.checkout_url)) {
        showToast('جارٍ نقلك إلى صفحة الدفع الآمنة...', 'info');
        window.location.assign(data.checkout_url);
      } else {
        setGatewayMsg(
          'تم إنشاء طلب الشحن بنجاح وهو قيد التأكيد. سيتم إضافة الرصيد إلى محفظتك تلقائياً فور تأكيد الدفع.'
        );
        void loadDeposits();
      }
    } catch {
      setGatewayMsg('تعذر الاتصال بالخادم حالياً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Main Balance Card */}
      <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#702BE8] via-[#5321CC] to-[#3999F5] p-5 text-white shadow-[0_18px_36px_-14px_rgba(79,32,199,0.5)]">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-white/80">
              {isInternational ? 'الرصيد المتاح (USD)' : 'الرصيد المتاح (LYD)'}
            </p>
            <h2 className="mt-1 text-3xl font-black tabular-nums">
              {formatPrice(wallet?.balance ?? 0)}
            </h2>
            {isInternational && (
              <p className="mt-0.5 text-[10.5px] font-semibold text-white/75 tabular-nums">
                يعادل {formatLYD(wallet?.balance ?? 0)} · سعر الصرف 1$ = {lydPerUsd} د.ل
              </p>
            )}
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/18 backdrop-blur-md">
            <Wallet className="h-6 w-6 text-white" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3.5 text-xs">
          <div>
            <p className="text-white/75">إجمالي الإيداعات</p>
            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
              {formatPrice(wallet?.total_deposited ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-white/75">إجمالي المشتريات</p>
            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
              {formatPrice(wallet?.total_spent ?? 0)}
            </p>
          </div>
        </div>

        {isInternational ? (
          usdtConfig.enabled ? (
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthModalOpen(true);
                  return;
                }
                setUsdtOpen(true);
              }}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-extrabold text-[#4F20C7] shadow-md transition active:scale-[0.98]"
            >
              <Coins className="h-4 w-4" />
              <span>شحن المحفظة عبر USDT (TRC20 / BEP20)</span>
            </button>
          ) : (
            <p className="mt-4 rounded-2xl bg-white/15 px-3 py-2.5 text-center text-xs font-bold text-white/95">
              خدمة الشحن عبر USDT غير متاحة مؤقتاً. تواصل مع الدعم المباشر.
            </p>
          )
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthModalOpen(true);
                  return;
                }
                setGatewayMsg(null);
                setTopupOpen(true);
              }}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-extrabold text-[#4F20C7] shadow-md transition active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              <span>شحن المحفظة إلكترونياً</span>
            </button>

            {usdtConfig.enabled && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    setAuthModalOpen(true);
                    return;
                  }
                  setUsdtOpen(true);
                }}
                className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border border-white/35 bg-white/15 text-xs font-extrabold text-white backdrop-blur-sm transition hover:bg-white/25 active:scale-[0.98]"
              >
                <Coins className="h-4 w-4" />
                <span>شحن مبلغ كبير (USDT · TRON / BNB)</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Electronic Top-Up Availability Notice (Libya only) */}
      {!isInternational && !status.mypayConfigured && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/30 p-3.5 text-xs text-[#78350F]">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
          <div>
            <p className="font-extrabold">الشحن الإلكتروني قيد التهيئة حالياً</p>
            <p className="mt-0.5 leading-relaxed">
              تُفعّل وسائل الدفع الإلكتروني المحلية فور استكمال الربط التشغيلي للحساب.
            </p>
          </div>
        </div>
      )}

      {/* Deposit Attempts */}
      {user && deposits.length > 0 && (
        <div className="z-glass-card rounded-[24px] p-4 space-y-2.5">
          <h3 className="text-sm font-black text-[#17183F] flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-[#702BE8]" />
            <span>طلبات شحن المحفظة</span>
          </h3>
          <div className="divide-y divide-[#702BE8]/10">
            {deposits.map((d) => {
              const meta = DEPOSIT_STATUS_META[d.status] ?? DEPOSIT_STATUS_META.pending;
              const isChecking = reconcilingId === d.id;
              return (
                <div key={d.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#17183F] tabular-nums">
                      {formatLYD(Number(d.amount_lyd))} · {getMyPayMethodLabel(d.payment_method)}
                    </p>
                    <p className="text-[10px] text-[#656583] mt-0.5 truncate">
                      {formatArabicDate(d.created_at)}
                      {d.provider_reference ? ` · ${d.provider_reference}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {d.status === 'pending' && status.mypayConfigured && (
                      <button
                        type="button"
                        disabled={isChecking}
                        onClick={() => void handleReconcileDeposit(d.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#702BE8]/25 bg-white px-2.5 py-1 text-[10px] font-bold text-[#4F20C7] hover:bg-[#F7F3FD] disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3 w-3 ${isChecking ? 'animate-spin' : ''}`} />
                        <span>تحقق</span>
                      </button>
                    )}
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${meta.cls}`}>
                      {meta.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* USDT Large Top-Up Requests */}
      {user && usdtRequests.length > 0 && (
        <div className="z-glass-card rounded-[24px] p-4 space-y-2.5">
          <h3 className="text-sm font-black text-[#17183F] flex items-center gap-1.5">
            <Coins className="h-4 w-4 text-emerald-600" />
            <span>طلبات شحن المبالغ الكبيرة (USDT)</span>
          </h3>
          <div className="divide-y divide-[#702BE8]/10">
            {usdtRequests.map((req) => {
              const statusMeta =
                req.status === 'approved'
                  ? { label: 'تم الشحن', cls: 'bg-[#E5F8F1] text-[#0E7A58]' }
                  : req.status === 'rejected'
                  ? { label: 'مرفوض', cls: 'bg-[#FEE2E2] text-[#B91C1C]' }
                  : { label: 'قيد المراجعة', cls: 'bg-[#FEF3C7] text-[#92400E]' };
              return (
                <div key={req.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#17183F] tabular-nums">
                      {req.amount_usdt} USDT · {USDT_NETWORK_META[req.network].shortLabel}
                    </p>
                    <p className="text-[10px] font-bold text-[#4F20C7] tabular-nums mt-0.5">
                      {req.status === 'approved' ? 'المُضاف: ' : 'التقديري: '}
                      {formatPrice(req.credited_lyd ?? req.estimated_lyd)}
                    </p>
                    <p className="text-[10px] text-[#656583] mt-0.5 truncate" dir="ltr">
                      Tx: {req.tx_hash}
                    </p>
                    {req.admin_note && (
                      <p className="text-[10px] text-[#656583] mt-0.5">
                        الإدارة: {req.admin_note}
                      </p>
                    )}
                    <p className="text-[10px] text-[#8E8EA9] mt-0.5">
                      {formatArabicDate(req.created_at)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Immutable Ledger History */}
      <div className="z-glass-card rounded-[24px] p-4">
        <h3 className="text-sm font-black text-[#17183F] mb-3">سجل الحركات المالية</h3>
        {!user ? (
          <p className="text-xs text-[#656583] py-4 text-center">
            سجّل دخولك لعرض رصيدك وسجل معاملاتك المالية الحقيقية.
          </p>
        ) : ledger.length === 0 ? (
          <p className="text-xs text-[#656583] py-6 text-center">
            لا توجد حركات مالية مسجلة حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-[#702BE8]/10">
            {ledger.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => setSelectedTxId(tx.id)}
                className="flex w-full items-center justify-between py-3 gap-2 text-right transition hover:bg-[#F7F3FD]/60 rounded-xl px-1"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      tx.direction === 'credit'
                        ? 'bg-[#E5F8F1] text-[#0E7A58]'
                        : 'bg-[#FEE2E2] text-[#B91C1C]'
                    }`}
                  >
                    {tx.direction === 'credit' ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : (
                      <ArrowUpRight className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#17183F] truncate">
                      {tx.description_ar}
                    </p>
                    <p className="text-[10px] text-[#656583] mt-0.5">
                      {formatArabicDate(tx.created_at)}
                    </p>
                  </div>
                </div>
                <div className="text-left shrink-0 tabular-nums">
                  <p
                    className={`text-xs font-black ${
                      tx.direction === 'credit' ? 'text-[#0E7A58]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {tx.direction === 'credit' ? '+' : '-'}
                    {formatPrice(tx.amount)}
                  </p>
                  <p className="text-[10px] text-[#656583]">
                    بعد الحركة: {formatPrice(tx.balance_after)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Transaction Details Sheet */}
      {selectedTxId && (() => {
        const tx = ledger.find((t) => t.id === selectedTxId);
        if (!tx) return null;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#17183F]/45 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setSelectedTxId(null)}
          >
            <div
              className="w-full max-w-sm rounded-t-[28px] sm:rounded-[28px] bg-white p-5 shadow-2xl space-y-3 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-base font-black text-[#17183F]">تفاصيل المعاملة</h4>
                <button
                  type="button"
                  onClick={() => setSelectedTxId(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F0FC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 rounded-2xl bg-[#F7F3FD] p-3.5 tabular-nums">
                <div className="flex justify-between"><span className="text-[#656583]">النوع</span><span className="font-bold">{tx.tx_type}</span></div>
                <div className="flex justify-between"><span className="text-[#656583]">المبلغ</span><span className="font-black text-[#4F20C7]">{formatPrice(tx.amount)}{isInternational ? ` (${formatLYD(tx.amount)})` : ''}</span></div>
                <div className="flex justify-between"><span className="text-[#656583]">الرصيد بعد الحركة</span><span className="font-bold">{formatPrice(tx.balance_after)}</span></div>
                <div className="flex justify-between"><span className="text-[#656583]">المرجع</span><span className="font-mono text-[11px]">{tx.reference_key}</span></div>
                <div className="flex justify-between"><span className="text-[#656583]">المصدر</span><span className="font-bold">{tx.source}</span></div>
                <div className="flex justify-between"><span className="text-[#656583]">التاريخ</span><span className="font-bold">{formatArabicDate(tx.created_at)}</span></div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top-Up Bottom Sheet (Libya local methods only) */}
      {!isInternational && topupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#17183F]/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setTopupOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-white p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-black text-[#17183F]">شحن المحفظة (LYD)</h3>
              <button
                type="button"
                onClick={() => setTopupOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F0FC] text-[#656583]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs font-bold text-[#656583] mb-2">اختر مبلغ الشحن</p>
            <div className="grid grid-cols-5 gap-2 mb-3">
              {SUGGESTED_AMOUNTS.filter((val) => val <= maxTopup).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setAmount(val);
                    setCustomAmount(String(val));
                  }}
                  className={`rounded-xl py-2.5 text-xs font-black transition tabular-nums ${
                    Number(customAmount) === val
                      ? 'bg-[#702BE8] text-white shadow-md'
                      : 'bg-[#F4F0FC] text-[#17183F]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-[#702BE8]/20 bg-[#F9F7FE] px-3 py-2.5 mb-2.5">
              <input
                type="number"
                min={minTopup}
                max={maxTopup}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="w-full bg-transparent text-lg font-black text-[#17183F] outline-none tabular-nums"
              />
              <span className="text-xs font-black text-[#702BE8] shrink-0">د.ل (LYD)</span>
            </div>

            <div className="mb-3.5 rounded-2xl border border-[#702BE8]/15 bg-[#F8F5FE] p-3 text-[11px] leading-relaxed text-[#4C4C6D] space-y-1">
              <p className="font-extrabold text-[#17183F]">
                حد العملية الواحدة: {minTopup} – {maxTopup} د.ل · سقف المحفظة: حتى 10,000 د.ل
              </p>
              <p>
                يمكنك شحن محفظتك برصيد يصل إلى <span className="font-bold text-[#17183F]">10,000 د.ل</span>،
                ولا تتجاوز العملية الواحدة <span className="font-bold text-[#4F20C7]">{maxTopup} د.ل</span>.
                لشحن مبلغ أكبر (مثل 500 د.ل) أجرِ عمليتي شحن بقيمة 250 د.ل لكل عملية، ويُضاف الرصيد تلقائياً فور تأكيد الدفع.
              </p>
              {Number(customAmount) > maxTopup && (
                <p className="mt-1 rounded-xl bg-[#FEF3C7] px-2.5 py-1.5 font-bold text-[#92400E]">
                  المبلغ المدخل يتجاوز حد الدفعة الواحدة ({maxTopup} د.ل) — يمكنك شحنه على{' '}
                  {Math.ceil(Number(customAmount) / maxTopup)} عمليات متتالية.
                </p>
              )}
              {storeSettings.payments.mypay_notice_ar ? (
                <p className="text-[#656583]">{storeSettings.payments.mypay_notice_ar}</p>
              ) : null}
            </div>

            <p className="text-xs font-bold text-[#656583] mb-2">وسيلة الدفع المتاحة</p>
            {enabledMethodObjects.length === 0 ? (
              <div className="rounded-2xl bg-[#F4F0FC] p-3.5 text-xs text-[#656583] mb-4 leading-relaxed">
                <p className="font-bold text-[#17183F] mb-1">
                  لا توجد وسائل دفع إلكترونية مفعّلة حالياً
                </p>
                تدعم المحفظة وسائل الدفع المحلية: يسر باي، سداد، إدفع لي، صحارى باي، مصرفي باي، معاملات، وموبي كاش فور تفعيلها.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 mb-4">
                {enabledMethodObjects.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethod(m.id)}
                    className={`flex items-center gap-2 rounded-2xl border p-3 text-right transition ${
                      normalizeMyPayGatewayAlias(activeMethod) === m.id
                        ? 'border-[#702BE8] bg-[#EFEAFE] text-[#4F20C7]'
                        : 'border-[#702BE8]/15 bg-white text-[#17183F]'
                    }`}
                  >
                    <CreditCard className="h-4 w-4 shrink-0" style={{ color: m.color }} />
                    <span className="text-xs font-bold truncate">{m.short_ar}</span>
                  </button>
                ))}
              </div>
            )}

            {gatewayMsg && (
              <p className="mb-3 rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                {gatewayMsg}
              </p>
            )}

            <button
              type="button"
              disabled={submitting || enabledMethodObjects.length === 0}
              onClick={handleStartTopup}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-55"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>المتابعة إلى الدفع الآمن</span>
            </button>
          </div>
        </div>
      )}

      <UsdtTopupModal
        open={usdtOpen}
        config={usdtConfig}
        accessToken={accessToken}
        isInternational={isInternational}
        onClose={() => setUsdtOpen(false)}
        onSubmitted={(req) => {
          setUsdtRequests((prev) => [req, ...prev]);
        }}
        onNotify={showToast}
      />
    </div>
  );
}
