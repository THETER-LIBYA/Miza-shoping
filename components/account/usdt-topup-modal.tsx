'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { WalletQrCode } from '@/components/ui/wallet-qr-code';
import { formatLYD } from '@/lib/format';
import { useStore } from '@/context/store-context';
import {
  USDT_NETWORK_META,
  type UsdtNetwork,
  type UsdtTopupConfig,
  type UsdtTopupRequestRecord,
} from '@/lib/usdt-topup';

interface UsdtTopupModalProps {
  open: boolean;
  config: UsdtTopupConfig;
  accessToken: string | null;
  isInternational?: boolean;
  onClose: () => void;
  onSubmitted: (req: UsdtTopupRequestRecord) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const SUGGESTED_USDT = [50, 100, 250, 500, 1000];

export function UsdtTopupModal({
  open,
  config,
  accessToken,
  isInternational = false,
  onClose,
  onSubmitted,
  onNotify,
}: UsdtTopupModalProps) {
  const { lang, isRtl, t } = useStore();
  const availableNetworks = useMemo<UsdtNetwork[]>(() => {
    const list: UsdtNetwork[] = [];
    if (config.trc20_address.trim()) list.push('TRC20');
    if (config.bep20_address.trim()) list.push('BEP20');
    return list;
  }, [config.trc20_address, config.bep20_address]);

  const [step, setStep] = useState<'pay' | 'confirm' | 'done'>('pay');
  const [selectedNet, setSelectedNet] = useState<UsdtNetwork>('TRC20');
  const [amountUsdt, setAmountUsdt] = useState<string>(() =>
    String(Math.max(50, config.min_usdt || 50))
  );
  const [txHash, setTxHash] = useState('');
  const [senderWallet, setSenderWallet] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdReq, setCreatedReq] = useState<UsdtTopupRequestRecord | null>(null);

  if (!open) return null;

  const activeNetwork: UsdtNetwork = availableNetworks.includes(selectedNet)
    ? selectedNet
    : (availableNetworks[0] ?? 'TRC20');
  const networkMeta = USDT_NETWORK_META[activeNetwork];
  const activeAddress =
    activeNetwork === 'TRC20' ? config.trc20_address.trim() : config.bep20_address.trim();

  const numericUsdt = Number(amountUsdt);
  const estimatedLyd =
    Number.isFinite(numericUsdt) && numericUsdt > 0
      ? Number((numericUsdt * config.rate_lyd_per_usdt).toFixed(2))
      : 0;

  const handleClose = () => {
    setStep('pay');
    setTxHash('');
    setSenderWallet('');
    setNote('');
    setErrorMsg(null);
    setCreatedReq(null);
    onClose();
  };

  const handleCopyAddress = async () => {
    if (!activeAddress) return;
    try {
      await navigator.clipboard.writeText(activeAddress);
      setCopied(true);
      onNotify('تم نسخ عنوان المحفظة بنجاح.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('تعذر النسخ التلقائي، يمكنك تحديد العنوان ونسخه يدوياً.', 'info');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!activeAddress) {
      setErrorMsg('هذه الشبكة غير مفعّلة حالياً.');
      return;
    }
    if (
      !Number.isFinite(numericUsdt) ||
      numericUsdt < config.min_usdt ||
      numericUsdt > config.max_usdt
    ) {
      setErrorMsg(`مبلغ الشحن يجب أن يكون بين ${config.min_usdt} و ${config.max_usdt} USDT.`);
      return;
    }
    const cleanTx = txHash.trim();
    if (cleanTx.length < 12) {
      setErrorMsg('أدخل معرّف التحويل (TxID) الصحيح لإتمام المراجعة.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const res = await fetch('/api/payments/usdt', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          network: activeNetwork,
          amount_usdt: Number(numericUsdt.toFixed(2)),
          tx_hash: cleanTx,
          sender_wallet: senderWallet.trim() || null,
          note: note.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        request?: UsdtTopupRequestRecord;
        error?: string;
      };
      if (!res.ok || !data.request) {
        setErrorMsg(data.error || 'تعذر إرسال طلب الشحن حالياً.');
        return;
      }
      setCreatedReq(data.request);
      setStep('done');
      onSubmitted(data.request);
      onNotify('تم إرسال طلب شحن USDT بنجاح وهو الآن قيد المراجعة.', 'success');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم. يرجى المحاولة مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  const chips = SUGGESTED_USDT.filter((v) => v >= config.min_usdt && v <= config.max_usdt);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#17183F]/55 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200/70">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#17183F]">
                {isInternational ? t.usdtModalTitleIntl : t.usdtModalTitleLocal}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500">
                TRON (TRC20) / BNB (BEP20)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t.close}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F0FC] text-[#656583] hover:bg-[#EAE2FA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {availableNetworks.length === 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-2">
              <AlertTriangle className="h-8 w-8 text-amber-600 mx-auto" />
              <p className="text-sm font-black text-amber-950">{t.usdtModalNotReady}</p>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                {t.usdtModalNotReadySub}
              </p>
            </div>
          ) : step === 'done' && createdReq ? (
            <div className="py-4 text-center space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-black text-[#17183F]">{t.usdtSuccessTitle}</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isInternational ? t.usdtSuccessSubIntl : t.usdtSuccessSubLocal}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-start text-xs space-y-2 tabular-nums">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t.networkLabel}</span>
                  <span className="font-black text-[#17183F]">{USDT_NETWORK_META[createdReq.network].name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t.sentAmountLabel}</span>
                  <span className="font-black text-emerald-700">{createdReq.amount_usdt} USDT</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t.estimatedCreditLabel}</span>
                  <span className="font-black text-[#4F20C7]">
                    {isInternational
                      ? `$${Number(createdReq.amount_usdt).toFixed(2)} USD`
                      : formatLYD(createdReq.estimated_lyd)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t.txHashLabel}</span>
                  <span className="font-mono text-[10px] font-bold text-slate-700 truncate max-w-[180px]" dir="ltr">
                    {createdReq.tx_hash}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="flex min-h-[46px] w-full items-center justify-center rounded-2xl z-btn-primary text-sm font-extrabold text-white"
              >
                {t.backToWallet}
              </button>
            </div>
          ) : step === 'pay' ? (
            <>
              {/* Network Selector */}
              <div>
                <p className="text-xs font-extrabold text-[#17183F] mb-2">{t.step1Network}</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['TRC20', 'BEP20'] as UsdtNetwork[]).map((net) => {
                    const enabled = availableNetworks.includes(net);
                    const active = activeNetwork === net;
                    const meta = USDT_NETWORK_META[net];
                    return (
                      <button
                        key={net}
                        type="button"
                        disabled={!enabled}
                        onClick={() => {
                          setSelectedNet(net);
                          setCopied(false);
                        }}
                        className={`rounded-2xl border p-3 text-start transition ${
                          !enabled
                            ? 'border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed'
                            : active
                            ? 'border-[#702BE8] bg-[#F3EDFF] shadow-sm'
                            : 'border-slate-200 bg-white hover:border-[#702BE8]/40'
                        }`}
                      >
                        <p className={`text-xs font-black ${active ? 'text-[#5B21B6]' : 'text-[#17183F]'}`}>
                          {meta.shortLabel}
                        </p>
                        <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                          {enabled ? (net === 'TRC20' ? t.lowFeesFast : t.bscLabel) : t.disabledLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rate & Limits Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-[11px]">
                {isInternational ? (
                  <span className="font-bold text-emerald-900 tabular-nums">
                    {t.creditRateUsd}
                  </span>
                ) : (
                  <span className="font-bold text-emerald-900">
                    {t.rateLabel}: <strong className="tabular-nums">1 USDT = {config.rate_lyd_per_usdt} د.ل</strong>
                  </span>
                )}
                <span className="font-semibold text-emerald-800 tabular-nums">
                  {t.limitLabel}: {config.min_usdt} – {config.max_usdt} USDT
                </span>
              </div>

              {/* Auto-generated QR Code & Wallet Address */}
              <div className="rounded-3xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-4 text-center space-y-3">
                <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-black ${networkMeta.badgeCls}`}>
                  {networkMeta.chainLabel}
                </span>

                <div className="flex justify-center">
                  <WalletQrCode
                    value={activeAddress}
                    size={176}
                    showDownload
                    downloadName={`miza-usdt-${activeNetwork.toLowerCase()}-qr.png`}
                    label={t.scanQrLabel}
                  />
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3 text-start space-y-2">
                  <p className="text-[10px] font-bold text-slate-500">{t.receiveAddressLabel} ({activeNetwork})</p>
                  <p
                    dir="ltr"
                    className="break-all font-mono text-[11px] font-extrabold text-[#17183F] leading-relaxed select-all"
                  >
                    {activeAddress}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyAddress()}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#F3EDFF] text-xs font-extrabold text-[#5B21B6] transition hover:bg-[#EAE0FF] active:scale-[0.99]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-600" />
                        <span className="text-emerald-700">{t.addressCopied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>{t.copyAddress}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Network Safety Warning */}
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950 leading-relaxed">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold">
                    {lang === 'en'
                      ? `Send USDT only via ${networkMeta.chainLabel}. Transfers on another network may be permanently lost.`
                      : networkMeta.warningAr}
                  </p>
                  {lang === 'ar' && config.instructions_ar && (
                    <p className="mt-1 text-amber-900/85">{config.instructions_ar}</p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStep('confirm');
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98]"
              >
                <span>{t.sentConfirmBtn}</span>
                <ArrowLeft className={`h-4 w-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-slate-600">{t.selectedNetwork}</span>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${networkMeta.badgeCls}`}>
                  {networkMeta.name}
                </span>
              </div>

              {/* Amount in USDT */}
              <div>
                <label className="block text-xs font-extrabold text-[#17183F] mb-2">
                  {t.transferredAmountUsdt}
                </label>
                {chips.length > 0 && (
                  <div className="grid grid-cols-5 gap-1.5 mb-2.5">
                    {chips.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setAmountUsdt(String(v))}
                        className={`rounded-xl py-2 text-[11px] font-black tabular-nums transition ${
                          Number(amountUsdt) === v
                            ? 'bg-[#702BE8] text-white'
                            : 'bg-[#F4F0FC] text-[#17183F]'
                        }`}
                      >
                        ${v}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2 rounded-2xl border border-[#702BE8]/25 bg-[#F9F7FE] px-3.5 py-2.5">
                  <input
                    type="number"
                    step="0.01"
                    min={config.min_usdt}
                    max={config.max_usdt}
                    required
                    value={amountUsdt}
                    onChange={(e) => setAmountUsdt(e.target.value)}
                    placeholder={String(config.min_usdt)}
                    className="w-full bg-transparent text-lg font-black text-[#17183F] outline-none tabular-nums"
                  />
                  <span className="text-xs font-black text-emerald-700 shrink-0">USDT</span>
                </div>
                <div className="mt-2 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-emerald-900">{t.estimatedWalletCredit}</span>
                  <span className="font-black text-emerald-700 tabular-nums">
                    {isInternational
                      ? `$${Number.isFinite(numericUsdt) && numericUsdt > 0 ? numericUsdt.toFixed(2) : '0.00'} USD`
                      : formatLYD(estimatedLyd)}
                  </span>
                </div>
              </div>

              {/* TxHash */}
              <div>
                <label className="block text-xs font-extrabold text-[#17183F] mb-1.5">
                  {t.txIdInputLabel}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder={activeNetwork === 'BEP20' ? '0x...' : t.txIdPlaceholder}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-3 font-mono text-xs font-bold text-[#17183F] outline-none focus:border-[#702BE8]"
                />
              </div>

              {/* Optional sender wallet */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  {t.senderWalletLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={senderWallet}
                  onChange={(e) => setSenderWallet(e.target.value)}
                  placeholder={t.senderWalletPlaceholder}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-[#17183F] outline-none focus:border-[#702BE8]"
                />
              </div>

              {/* Optional note */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  {t.extraNoteLabel}
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={lang === 'en' ? 'Any details to help us verify faster...' : 'أي تفاصيل تساعد الإدارة في مراجعة الحوالة بسرعة...'}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-[#17183F] outline-none focus:border-[#702BE8]"
                />
              </div>

              <div className="flex items-start gap-2 rounded-2xl bg-[#F8F5FE] border border-[#702BE8]/15 p-3 text-[11px] text-[#4C4C6D]">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#702BE8]" />
                <p>
                  {lang === 'en'
                    ? 'Every transfer is manually verified on-chain before crediting your wallet balance.'
                    : 'تتم مراجعة كل حوالة يدوياً والتأكد من وصولها على الشبكة قبل شحن المحفظة مباشرة.'}
                </p>
              </div>

              {errorMsg && (
                <p className="rounded-xl bg-[#FEE2E2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                  {errorMsg}
                </p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('pay');
                  }}
                  className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
                >
                  {lang === 'en' ? 'Back' : 'رجوع'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl z-btn-primary text-sm font-extrabold text-white transition active:scale-[0.98] disabled:opacity-55"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{t.submitUsdtRequest}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
