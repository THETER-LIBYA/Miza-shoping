'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  Globe,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import type { AppRole, OrderItemOnboardingSubmission, OrderStatus } from '@/types/zarnix';
import { formatArabicDate, formatLYD, getDeliveryTypeMeta, getOrderStatusLabel } from '@/lib/format';
import { getMyPayMethodLabel } from '@/lib/mypay-methods';
import { verifyBiometricStepUp } from '@/lib/biometrics-client';
import { adminHeaders, downloadCsv, ORDER_STATUS_AR, ROLE_META, type NotifyFn } from './admin-types';
import {
  AdminPageHeader,
  DrawerModal,
  EmptyState,
  FileUploadButton,
  StatusBadge,
  TableSkeleton,
} from './admin-ui';

interface AdminOrderItem {
  id: string;
  title_snapshot: string;
  delivery_type: 'full_source_package' | 'installed_hosted' | 'existing_live_project';
  unit_price_lyd: number;
  quantity: number;
  delivery_status: OrderStatus;
  delivery_url?: string | null;
  live_site_url?: string | null;
  storage_file_path?: string | null;
  hosting_started_at?: string | null;
  hosting_expires_at?: string | null;
  admin_access_notes?: string | null;
  delivery_duration_ar?: string | null;
  require_buyer_submission?: boolean;
  fulfillment_choice?: 'download_only' | 'full_setup' | null;
  setup_fee_lyd?: number | null;
  onboarding_submission?: OrderItemOnboardingSubmission | null;
}

interface AdminOrder {
  id: string;
  order_number: string;
  total_lyd: number;
  status: OrderStatus;
  created_at: string;
  internal_notes?: string | null;
  profiles?: { full_name?: string; phone?: string; email?: string } | null;
  order_items?: AdminOrderItem[];
}

export function AdminOrdersView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');

  const [editing, setEditing] = useState<{ order: AdminOrder; item: AdminOrderItem } | null>(null);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('preparing');
  const [deliveryStatus, setDeliveryStatus] = useState<OrderStatus>('preparing');
  const [refundToWallet, setRefundToWallet] = useState(false);
  const [liveSiteUrl, setLiveSiteUrl] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [storagePath, setStoragePath] = useState('');
  const [hostingStart, setHostingStart] = useState('');
  const [hostingExpiry, setHostingExpiry] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copySubmissionValue = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      onNotify('تم النسخ بنجاح', 'info');
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
    } catch {
      onNotify('تعذر النسخ التلقائي', 'error');
    }
  };

  const loadOrders = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: AdminOrder[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب الطلبات', 'error');
        return;
      }
      setOrders(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, statusFilter, q, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadOrders(), 0);
    return () => window.clearTimeout(t);
  }, [loadOrders]);

  const openFulfillment = (order: AdminOrder, item: AdminOrderItem) => {
    setEditing({ order, item });
    setOrderStatus(order.status);
    setDeliveryStatus(item.delivery_status);
    setRefundToWallet(false);
    setLiveSiteUrl(item.live_site_url ?? '');
    setDeliveryUrl(item.delivery_url ?? '');
    setStoragePath(item.storage_file_path ?? '');
    setHostingStart(item.hosting_started_at?.slice(0, 10) ?? '');
    setHostingExpiry(item.hosting_expires_at?.slice(0, 10) ?? '');
    setAccessNotes(item.admin_access_notes ?? '');
    setInternalNotes(order.internal_notes ?? '');
  };

  const handleSaveDelivery = async () => {
    if (!editing || !isStaffReady) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          order_id: editing.order.id,
          status: orderStatus,
          internal_notes: internalNotes || null,
          refund_to_wallet: orderStatus === 'refunded' ? refundToWallet : false,
          item_update: {
            order_item_id: editing.item.id,
            delivery_status: deliveryStatus,
            live_site_url: liveSiteUrl || null,
            delivery_url: deliveryUrl || null,
            storage_file_path: storagePath || null,
            hosting_started_at: hostingStart || null,
            hosting_expires_at: hostingExpiry || null,
            admin_access_notes: accessNotes || null,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; refunded_amount?: number };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تحديث بيانات التسليم', 'error');
        return;
      }
      const refundNote = data.refunded_amount && data.refunded_amount > 0
        ? ` وتم استرداد ${formatLYD(data.refunded_amount)} لمحفظة العميل`
        : '';
      onNotify(`تم تحديث حالة الطلب والتسليم وإرسال إشعار للعميل${refundNote}`, 'success');
      setEditing(null);
      await loadOrders();
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      'zarnix-orders.csv',
      ['رقم الطلب', 'العميل', 'الهاتف', 'الإجمالي LYD', 'الحالة', 'التاريخ'],
      orders.map((o) => [
        o.order_number,
        o.profiles?.full_name ?? '',
        o.profiles?.phone ?? '',
        o.total_lyd,
        ORDER_STATUS_AR[o.status] ?? o.status,
        o.created_at,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`إدارة الطلبات والتسليمات (${orders.length})`}
        subtitle="إدارة حالات الطلبات، رفع حزم الكود الخاصة، ربط مواقع الاستضافة وتواريخ الانتهاء، والاسترداد الذري للمحفظة."
        actions={
          <div className="flex items-center gap-2">
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void loadOrders()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            {orders.length > 0 && (
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير CSV</span>
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="بحث برقم الطلب..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'processing', label: 'معالجة' },
            { id: 'preparing', label: 'تجهيز' },
            { id: 'ready_for_delivery', label: 'جاهز' },
            { id: 'delivered', label: 'تم التسليم' },
            { id: 'cancelled', label: 'ملغي' },
            { id: 'refunded', label: 'مسترد' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                statusFilter === s.id ? 'bg-[#702BE8] text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {!isStaffReady ? (
        <EmptyState
          icon={ShoppingBag}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخولك بحساب إداري بعد ربط Supabase لإدارة الطلبات والتسليمات."
        />
      ) : loading ? (
        <TableSkeleton rows={5} cols={4} />
      ) : orders.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="لا توجد طلبات مطابقة" description="ستظهر الطلبات هنا فور إتمام أول عملية شراء من المتجر." />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const st = getOrderStatusLabel(order.status);
            return (
              <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-black text-[#17183F] tabular-nums">طلب #{order.order_number}</p>
                    <p className="text-[11px] text-slate-500">
                      {order.profiles?.full_name || 'عميل'} · <span dir="ltr">{order.profiles?.phone || '—'}</span> ·{' '}
                      {formatArabicDate(order.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-[#5B21B6] tabular-nums">
                      {formatLYD(Number(order.total_lyd))}
                    </span>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${st.tone}`}>
                      {st.label_ar}
                    </span>
                  </div>
                </div>
                <div className="space-y-2 border-t border-slate-100 pt-2.5">
                  {(order.order_items ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-extrabold text-[#17183F]">{item.title_snapshot}</p>
                          {item.fulfillment_choice === 'full_setup' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFE] px-2 py-0.5 text-[10px] font-extrabold text-[#4F20C7]">
                              <span>
                                تركيب كامل
                                {(item.setup_fee_lyd ?? 0) > 0
                                  ? ` (+${formatLYD(item.setup_fee_lyd ?? 0)})`
                                  : ''}
                              </span>
                            </span>
                          ) : item.fulfillment_choice === 'download_only' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                              <span>تحميل ملفات فقط</span>
                            </span>
                          ) : null}
                          {item.onboarding_submission ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>وصلت بيانات العميل</span>
                            </span>
                          ) : item.require_buyer_submission ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                              <ClipboardCheck className="h-3 w-3" />
                              <span>بانتظار بيانات العميل</span>
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {getDeliveryTypeMeta(item.delivery_type).short_ar} · {getOrderStatusLabel(item.delivery_status).label_ar}
                          {item.delivery_duration_ar ? (
                            <span className="inline-flex items-center gap-0.5 mr-1.5 font-bold text-[#5B21B6]">
                              <Clock className="h-3 w-3" />
                              {item.delivery_duration_ar}
                            </span>
                          ) : null}
                          {item.hosting_expires_at ? ` · ينتهي ${formatArabicDate(item.hosting_expires_at)}` : ''}
                        </p>
                        {item.onboarding_submission && (item.onboarding_submission.dedicated_email || item.onboarding_submission.desired_domain) && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px] font-bold text-emerald-800">
                            {item.onboarding_submission.dedicated_email && (
                              <span dir="ltr" className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5">
                                <Mail className="h-3 w-3" />
                                {item.onboarding_submission.dedicated_email}
                              </span>
                            )}
                            {item.onboarding_submission.desired_domain && (
                              <span dir="ltr" className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5">
                                <Globe className="h-3 w-3" />
                                {item.onboarding_submission.desired_domain}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openFulfillment(order, item)}
                        className="rounded-xl bg-[#F3EDFF] px-3.5 py-2 text-[11px] font-extrabold text-[#5B21B6] hover:bg-[#E9DDFF]"
                      >
                        إدارة التسليم
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DrawerModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `تسليم: ${editing.item.title_snapshot}` : ''}
        subtitle={editing ? `طلب #${editing.order.order_number}` : ''}
        width="max-w-lg"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDelivery()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>حفظ وإشعار العميل</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {editing?.item.onboarding_submission ? (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>بيانات التجهيز المُرسلة من العميل</span>
                </p>
                <span className="text-[10px] font-bold text-emerald-800">
                  {formatArabicDate(editing.item.onboarding_submission.submitted_at)}
                  {editing.item.onboarding_submission.ticket_number
                    ? ` · تذكرة #${editing.item.onboarding_submission.ticket_number}`
                    : ''}
                </span>
              </div>

              {editing.item.onboarding_submission.dedicated_email && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-500">البريد المخصص (Gmail)</p>
                    <p dir="ltr" className="font-extrabold text-[#17183F] break-all">
                      {editing.item.onboarding_submission.dedicated_email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copySubmissionValue(
                        'email',
                        editing.item.onboarding_submission!.dedicated_email!
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-900 hover:bg-emerald-200"
                  >
                    {copiedField === 'email' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>نسخ</span>
                  </button>
                </div>
              )}

              {editing.item.onboarding_submission.desired_domain && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-500">اسم الدومين / المشروع</p>
                    <p dir="ltr" className="font-extrabold text-[#17183F] break-all">
                      {editing.item.onboarding_submission.desired_domain}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copySubmissionValue(
                        'domain',
                        editing.item.onboarding_submission!.desired_domain!
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-900 hover:bg-emerald-200"
                  >
                    {copiedField === 'domain' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>نسخ</span>
                  </button>
                </div>
              )}

              <div className="rounded-xl border border-emerald-200 bg-white px-3 py-2">
                <p className="text-[10px] font-bold text-slate-500 mb-0.5">التفاصيل والملاحظات الكاملة</p>
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#17183F]">
                  {editing.item.onboarding_submission.notes_ar}
                </p>
              </div>
            </div>
          ) : editing?.item.require_buyer_submission ? (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-bold text-amber-900">
              <ClipboardCheck className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>لم يُرسل العميل بيانات التجهيز بعد (Gmail / الدومين / الملاحظات).</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              حالة الطلب العام
              <select
                value={orderStatus}
                onChange={(e) => {
                  const val = e.target.value as OrderStatus;
                  setOrderStatus(val);
                  if ((editing?.order.order_items?.length ?? 1) <= 1) {
                    setDeliveryStatus(val);
                  }
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="processing">قيد المعالجة</option>
                <option value="preparing">قيد التجهيز</option>
                <option value="ready_for_delivery">جاهز للتسليم</option>
                <option value="delivered">تم التسليم</option>
                <option value="cancelled">ملغي</option>
                <option value="refunded">مسترد</option>
              </select>
            </label>
            <label className="block font-bold text-slate-600">
              حالة تسليم هذا العنصر
              <select
                value={deliveryStatus}
                onChange={(e) => setDeliveryStatus(e.target.value as OrderStatus)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="processing">قيد المعالجة</option>
                <option value="preparing">قيد التجهيز</option>
                <option value="ready_for_delivery">جاهز للتسليم</option>
                <option value="delivered">تم التسليم</option>
                <option value="cancelled">ملغي</option>
                <option value="refunded">مسترد</option>
              </select>
            </label>
          </div>
          {orderStatus === 'refunded' && editing?.order.status !== 'refunded' && (
            <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 font-bold text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={refundToWallet}
                onChange={(e) => setRefundToWallet(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                استرداد قيمة الطلب ({formatLYD(Number(editing?.order.total_lyd ?? 0))}) تلقائياً إلى محفظة العميل (يُنفّذ مرة واحدة فقط)
              </span>
            </label>
          )}
          <label className="block font-bold text-slate-600">
            ملف الحزمة في Storage الخاص
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={storagePath}
                onChange={(e) => setStoragePath(e.target.value)}
                placeholder="packages/project.zip"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              <FileUploadButton
                accessToken={accessToken}
                kind="deliverable"
                accept=".zip,.rar,.7z,.tar,.gz,.pdf"
                label="رفع ZIP"
                onUploaded={({ path }) => {
                  setStoragePath(path);
                  onNotify('تم رفع ملف التسليم', 'success');
                }}
                onError={(msg) => onNotify(msg, 'error')}
              />
            </div>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              رابط الموقع الحي
              <input
                type="url"
                dir="ltr"
                value={liveSiteUrl}
                onChange={(e) => setLiveSiteUrl(e.target.value)}
                placeholder="https://client.ly"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
            <label className="block font-bold text-slate-600">
              رابط تسليم خارجي (اختياري)
              <input
                type="url"
                dir="ltr"
                value={deliveryUrl}
                onChange={(e) => setDeliveryUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              بداية الاستضافة
              <input
                type="date"
                value={hostingStart}
                onChange={(e) => setHostingStart(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
            <label className="block font-bold text-slate-600">
              انتهاء الاستضافة
              <input
                type="date"
                value={hostingExpiry}
                onChange={(e) => setHostingExpiry(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
          </div>
          <label className="block font-bold text-slate-600">
            بيانات التسليم الظاهرة للعميل
            <textarea
              rows={3}
              value={accessNotes}
              onChange={(e) => setAccessNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>
          <label className="block font-bold text-slate-600">
            ملاحظات داخلية للإدارة (لا يراها العميل)
            <textarea
              rows={2}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-amber-50/50 px-3 py-2"
            />
          </label>
        </div>
      </DrawerModal>
    </div>
  );
}

interface AdminUser {
  id: string;
  full_name: string;
  phone: string;
  email?: string;
  is_blocked: boolean;
  created_at: string;
  wallet_accounts?: { balance?: number; total_deposited?: number; total_spent?: number }[];
  user_roles?: { role: string }[];
}

interface Customer360 {
  customer: AdminUser;
  orders: Array<{ id: string; order_number: string; total_lyd: number; status: OrderStatus; created_at: string }>;
  ledger: Array<{ id: string; direction: string; amount: number; balance_after: number; description_ar: string; created_at: string }>;
  deposits: Array<{ id: string; amount_lyd: number; payment_method: string; status: string; created_at: string }>;
  tickets: Array<{ id: string; ticket_number: string; subject_ar: string; status: string; created_at: string }>;
}

export function AdminUsersView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<Customer360 | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [blockTarget, setBlockTarget] = useState<AdminUser | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyUuid = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      onNotify('تم نسخ معرّف المستخدم (UUID)', 'info');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify('تعذر النسخ التلقائي', 'error');
    }
  };

  const load = useCallback(async (search = '') => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(search)}`, {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: AdminUser[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب قائمة العملاء', 'error');
        return;
      }
      setUsers(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const open360 = async (userId: string) => {
    if (!isStaffReady) return;
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/admin/users?user_id=${encodeURIComponent(userId)}`, {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as Customer360 & { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر فتح ملف العميل', 'error');
        return;
      }
      setDetail(data);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!blockTarget || !isStaffReady) return;
    if (blockReason.trim().length < 3) {
      onNotify('يرجى كتابة سبب واضح (3 أحرف على الأقل)', 'error');
      return;
    }
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      credentials: 'include',
      headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        user_id: blockTarget.id,
        is_blocked: !blockTarget.is_blocked,
        reason: blockReason.trim(),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onNotify(data.error || 'تعذر تحديث حالة الحساب', 'error');
      return;
    }
    onNotify(blockTarget.is_blocked ? 'تم إعادة تفعيل الحساب' : 'تم حظر الحساب وتوثيق السبب', 'success');
    setBlockTarget(null);
    setBlockReason('');
    await load(q);
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`المستخدمون والعملاء (${users.length})`}
        subtitle="بحث شامل، ملف العميل 360° (الطلبات، المحفظة، الإيداعات، التذاكر)، نسخ المعرّف، والحظر الموثق بالسبب."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void load(q)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )
        }
      />

      <div className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void load(q);
              }
            }}
            placeholder="بحث بالاسم أو الهاتف أو البريد..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void load(q)}
          className="rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-bold text-white"
        >
          بحث
        </button>
      </div>

      {!isStaffReady ? (
        <EmptyState icon={Users} title="بانتظار ربط قاعدة البيانات" description="سجّل دخول المدير لعرض قاعدة بيانات العملاء." />
      ) : loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : users.length === 0 ? (
        <EmptyState icon={Users} title="لا يوجد مستخدمون مسجلون حالياً" />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">العميل</th>
                <th className="px-4 py-3 font-bold">الهاتف</th>
                <th className="px-4 py-3 font-bold">الرصيد</th>
                <th className="px-4 py-3 font-bold">الدور والحالة</th>
                <th className="px-4 py-3 font-bold text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-extrabold text-[#17183F]">{u.full_name || 'عميل'}</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span>{u.email || formatArabicDate(u.created_at)}</span>
                      <button
                        type="button"
                        onClick={() => void copyUuid(u.id)}
                        title={u.id}
                        className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 hover:bg-slate-200"
                      >
                        {copiedId === u.id ? <Check className="h-2.5 w-2.5 text-emerald-600" /> : <Copy className="h-2.5 w-2.5" />}
                        <span>{u.id.slice(0, 8)}</span>
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums" dir="ltr">{u.phone || '—'}</td>
                  <td className="px-4 py-3 font-black text-[#5B21B6] tabular-nums">
                    {formatLYD(Number(u.wallet_accounts?.[0]?.balance ?? 0))}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <StatusBadge tone={u.is_blocked ? 'rose' : 'green'}>
                        {u.is_blocked ? 'محظور' : 'نشط'}
                      </StatusBadge>
                      {(u.user_roles ?? []).map((r) => {
                        const meta = ROLE_META[r.role as AppRole];
                        return meta ? (
                          <StatusBadge key={r.role} tone={meta.tone}>
                            {meta.label}
                          </StatusBadge>
                        ) : null;
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => void open360(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F3EDFF] px-2.5 py-1.5 text-[11px] font-bold text-[#5B21B6]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>ملف 360°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBlockTarget(u);
                          setBlockReason(u.is_blocked ? 'إعادة تفعيل الحساب' : '');
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                          u.is_blocked ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {u.is_blocked ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                        <span>{u.is_blocked ? 'تفعيل' : 'حظر'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Customer 360 Drawer */}
      <DrawerModal
        open={Boolean(detail) || loadingDetail}
        onClose={() => setDetail(null)}
        title={detail ? `ملف العميل: ${detail.customer.full_name || 'عميل'}` : 'جارٍ التحميل...'}
        subtitle={detail?.customer.phone}
        width="max-w-2xl"
      >
        {loadingDetail && !detail ? (
          <TableSkeleton rows={4} cols={3} />
        ) : detail ? (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-mono text-[11px] text-slate-600" dir="ltr">
                {detail.customer.id}
              </span>
              <button
                type="button"
                onClick={() => void copyUuid(detail.customer.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700"
              >
                {copiedId === detail.customer.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                <span>نسخ UUID</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-[#F3EDFF] p-3">
                <p className="text-[11px] text-[#5B21B6]">الرصيد</p>
                <p className="mt-1 text-base font-black text-[#17183F] tabular-nums">
                  {formatLYD(Number(detail.customer.wallet_accounts?.[0]?.balance ?? 0))}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">الطلبات</p>
                <p className="mt-1 text-base font-black text-[#17183F] tabular-nums">{detail.orders.length}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">الإيداعات</p>
                <p className="mt-1 text-base font-black text-[#17183F] tabular-nums">{detail.deposits.length}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] text-slate-500">التذاكر</p>
                <p className="mt-1 text-base font-black text-[#17183F] tabular-nums">{detail.tickets.length}</p>
              </div>
            </div>
            <div>
              <h4 className="font-black text-[#17183F] mb-2">الطلبات ({detail.orders.length})</h4>
              {detail.orders.length === 0 ? (
                <p className="text-slate-400">لا توجد طلبات.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detail.orders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-bold tabular-nums">#{o.order_number}</span>
                        <span className="mx-2 text-[11px] text-slate-400">{ORDER_STATUS_AR[o.status] ?? o.status}</span>
                      </div>
                      <span className="font-black text-[#5B21B6] tabular-nums">{formatLYD(Number(o.total_lyd))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="font-black text-[#17183F] mb-2">إيداعات الشحن ({detail.deposits.length})</h4>
              {detail.deposits.length === 0 ? (
                <p className="text-slate-400">لا توجد عمليات شحن.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detail.deposits.slice(0, 8).map((dep) => (
                    <div key={dep.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-bold">{getMyPayMethodLabel(dep.payment_method)}</span>
                        <span className="mx-2 text-[10px] text-slate-400">{formatArabicDate(dep.created_at)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={dep.status === 'successful' ? 'green' : dep.status === 'pending' ? 'amber' : 'rose'}>
                          {dep.status}
                        </StatusBadge>
                        <span className="font-black tabular-nums">{formatLYD(Number(dep.amount_lyd))}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="font-black text-[#17183F] mb-2">آخر حركات المحفظة ({detail.ledger.length})</h4>
              {detail.ledger.length === 0 ? (
                <p className="text-slate-400">لا توجد حركات مالية.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detail.ledger.slice(0, 8).map((l) => (
                    <div key={l.id} className="flex items-center justify-between px-3 py-2">
                      <span className="truncate">{l.description_ar}</span>
                      <span className={`font-black tabular-nums ${l.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {l.direction === 'credit' ? '+' : '-'}{formatLYD(Number(l.amount))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="font-black text-[#17183F] mb-2">تذاكر الدعم ({detail.tickets.length})</h4>
              {detail.tickets.length === 0 ? (
                <p className="text-slate-400">لا توجد تذاكر دعم.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detail.tickets.slice(0, 8).map((t) => (
                    <div key={t.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <span className="font-bold">#{t.ticket_number}</span>
                        <span className="mx-1.5 text-slate-600 truncate">{t.subject_ar}</span>
                      </div>
                      <StatusBadge tone={t.status === 'resolved' || t.status === 'closed' ? 'green' : 'amber'}>
                        {t.status}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </DrawerModal>

      {/* Block Reason Modal */}
      <DrawerModal
        open={Boolean(blockTarget)}
        onClose={() => setBlockTarget(null)}
        title={blockTarget?.is_blocked ? 'تفعيل حساب العميل' : 'حظر حساب العميل'}
        subtitle={blockTarget?.full_name || blockTarget?.phone}
        width="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => void handleToggleBlock()}
            className={`w-full rounded-xl py-2.5 text-xs font-extrabold text-white ${
              blockTarget?.is_blocked ? 'bg-emerald-600' : 'bg-rose-600'
            }`}
          >
            {blockTarget?.is_blocked ? 'تأكيد إعادة التفعيل' : 'تأكيد الحظر'}
          </button>
        }
      >
        <label className="block text-xs font-bold text-slate-600">
          السبب الإلزامي (يُسجل في سجل التدقيق)
          <textarea
            rows={3}
            value={blockReason}
            onChange={(e) => setBlockReason(e.target.value)}
            placeholder="اكتب السبب الواضح..."
            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
          />
        </label>
      </DrawerModal>
    </div>
  );
}

interface AdminWallet {
  id: string;
  user_id: string;
  balance: number;
  total_deposited: number;
  total_spent: number;
  profiles?: { full_name?: string; phone?: string } | null;
}

interface AdminLedgerRow {
  id: string;
  tx_type: string;
  direction: string;
  amount: number;
  balance_after: number;
  description_ar: string;
  created_at: string;
  profiles?: { full_name?: string; phone?: string } | null;
}

export function AdminWalletsView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [wallets, setWallets] = useState<AdminWallet[]>([]);
  const [allUsers, setAllUsers] = useState<AdminUser[]>([]);
  const [ledger, setLedger] = useState<AdminLedgerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [targetUserId, setTargetUserId] = useState('');
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const [wRes, uRes] = await Promise.all([
        fetch('/api/admin/wallets', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
        fetch('/api/admin/users', {
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }),
      ]);
      const data = (await wRes.json().catch(() => ({}))) as {
        wallets?: AdminWallet[];
        ledger?: AdminLedgerRow[];
        error?: string;
      };
      if (!wRes.ok) {
        onNotify(data.error || 'تعذر جلب بيانات المحافظ', 'error');
        return;
      }
      setWallets(data.wallets ?? []);
      setLedger(data.ledger ?? []);
      if (uRes.ok) {
        const uData = (await uRes.json().catch(() => ({}))) as { items?: AdminUser[] };
        setAllUsers(uData.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const submitAdjustment = async () => {
    return fetch('/api/admin/wallets', {
      method: 'POST',
      credentials: 'include',
      headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        target_user_id: targetUserId,
        direction,
        amount: Number(amount),
        reason,
      }),
    });
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) return;
    setSaving(true);
    try {
      let res = await submitAdjustment();
      let data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };

      if (res.status === 428 || data.code === 'BIOMETRIC_STEP_UP_REQUIRED') {
        onNotify('مطلوب التحقق ببصمة المدير لإتمام التعديل المالي...', 'info');
        const step = await verifyBiometricStepUp('admin');
        if (!step.ok) {
          onNotify(step.error || 'تعذر التحقق بالبصمة الإدارية', 'error');
          return;
        }
        res = await submitAdjustment();
        data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      }

      if (!res.ok) {
        onNotify(data.error || 'تعذر تنفيذ التعديل المالي', 'error');
        return;
      }
      onNotify('تم تنفيذ التعديل المالي وتوثيقه في دفتر المحفظة', 'success');
      setAmount('');
      setReason('');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const totalBalance = wallets.reduce((s, w) => s + Number(w.balance ?? 0), 0);
  const totalDeposited = wallets.reduce((s, w) => s + Number(w.total_deposited ?? 0), 0);
  const totalSpent = wallets.reduce((s, w) => s + Number(w.total_spent ?? 0), 0);

  const selectableCustomers = (() => {
    const map = new Map<string, { user_id: string; name: string; phone: string; balance: number }>();
    for (const w of wallets) {
      map.set(w.user_id, {
        user_id: w.user_id,
        name: w.profiles?.full_name || 'عميل',
        phone: w.profiles?.phone || '—',
        balance: Number(w.balance ?? 0),
      });
    }
    for (const u of allUsers) {
      if (!map.has(u.id)) {
        map.set(u.id, {
          user_id: u.id,
          name: u.full_name || 'عميل',
          phone: u.phone || '—',
          balance: Number(u.wallet_accounts?.[0]?.balance ?? 0),
        });
      }
    }
    return Array.from(map.values());
  })();

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="إدارة المحافظ ودفتر القيود"
        subtitle="كافة التعديلات تمر عبر RPC ذري غير قابل للحذف أو التلاعب وتدعم التحقق بالبصمة الإدارية."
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
            {ledger.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'zarnix-wallet-ledger.csv',
                    ['العميل', 'النوع', 'الاتجاه', 'المبلغ LYD', 'الرصيد بعد', 'الوصف', 'التاريخ'],
                    ledger.map((l) => [l.profiles?.phone ?? '', l.tx_type, l.direction, l.amount, l.balance_after, l.description_ar, l.created_at])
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
        <EmptyState icon={Wallet} title="بانتظار ربط قاعدة البيانات" description="سجّل دخول admin أو super_admin بعد ربط Supabase." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold text-slate-500">إجمالي الأرصدة المتاحة</p>
              <p className="mt-1.5 text-2xl font-black text-[#17183F] tabular-nums">{formatLYD(totalBalance)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold text-slate-500">إجمالي الإيداعات</p>
              <p className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">{formatLYD(totalDeposited)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold text-slate-500">إجمالي الإنفاق</p>
              <p className="mt-1.5 text-2xl font-black text-[#5B21B6] tabular-nums">{formatLYD(totalSpent)}</p>
            </div>
          </div>

          <form onSubmit={handleAdjust} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-black text-[#17183F]">تعديل إداري موثّق لرصيد عميل</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <select
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="">اختر العميل</option>
                {selectableCustomers.map((c) => (
                  <option key={c.user_id} value={c.user_id}>
                    {c.name} ({c.phone}) — {formatLYD(c.balance)}
                  </option>
                ))}
              </select>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'credit' | 'debit')}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="credit">إضافة رصيد (+)</option>
                <option value="debit">خصم رصيد (-)</option>
              </select>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="المبلغ (LYD)"
                className="rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
              <input
                type="text"
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="السبب الإلزامي للتدقيق..."
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-5 py-2 text-xs font-extrabold text-white"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>تنفيذ وتوثيق القيد</span>
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-black text-[#17183F]">
              دفتر القيود المالية ({ledger.length})
            </div>
            {ledger.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">لا توجد قيود مالية مسجلة بعد.</p>
            ) : (
              <table className="w-full text-right text-xs tabular-nums">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">العميل</th>
                    <th className="px-4 py-2.5">الوصف</th>
                    <th className="px-4 py-2.5">المبلغ</th>
                    <th className="px-4 py-2.5">الرصيد بعد</th>
                    <th className="px-4 py-2.5">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-bold">{l.profiles?.full_name || l.profiles?.phone || '—'}</td>
                      <td className="px-4 py-2.5">{l.description_ar}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1 font-black ${l.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {l.direction === 'credit' ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                          {formatLYD(Number(l.amount))}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">{formatLYD(Number(l.balance_after))}</td>
                      <td className="px-4 py-2.5 text-slate-500">{formatArabicDate(l.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

interface AdminDeposit {
  id: string;
  amount_lyd: number;
  payment_method: string;
  status: string;
  provider_reference?: string | null;
  created_at: string;
  profiles?: { full_name?: string; phone?: string } | null;
}
interface AdminTx {
  id: string;
  provider_tx_id?: string | null;
  payment_method: string;
  amount_lyd: number;
  status: string;
  created_at: string;
}
interface AdminWebhook {
  id: string;
  event_id: string;
  provider: string;
  signature_valid: boolean;
  processed: boolean;
  processing_error?: string | null;
  received_at: string;
}

export function AdminPaymentsView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify?: NotifyFn;
}) {
  const [tab, setTab] = useState<'deposits' | 'tx' | 'webhooks'>('deposits');
  const [deposits, setDeposits] = useState<AdminDeposit[]>([]);
  const [txs, setTxs] = useState<AdminTx[]>([]);
  const [webhooks, setWebhooks] = useState<AdminWebhook[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/payments', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const d = (await res.json().catch(() => ({}))) as {
        deposits?: AdminDeposit[];
        transactions?: AdminTx[];
        webhooks?: AdminWebhook[];
        error?: string;
      };
      if (!res.ok) {
        onNotify?.(d.error || 'تعذر جلب سجلات المدفوعات', 'error');
        return;
      }
      setDeposits(d.deposits ?? []);
      setTxs(d.transactions ?? []);
      setWebhooks(d.webhooks ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadPayments(), 0);
    return () => window.clearTimeout(t);
  }, [loadPayments]);

  const handleSyncDeposit = async (depositId: string) => {
    if (!isStaffReady) return;
    setSyncingId(depositId);
    try {
      const res = await fetch('/api/payments/mypay/reconcile', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ deposit_id: depositId }),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
      if (!res.ok) {
        onNotify?.(data.error || 'تعذر مزامنة حالة العملية مع MyPay', 'error');
        return;
      }
      onNotify?.(`حالة العملية الحالية لدى MyPay: ${data.status ?? 'pending'}`, data.status === 'successful' ? 'success' : 'info');
      await loadPayments();
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="مدفوعات MyPay و Webhooks"
        subtitle="مراقبة طلبات الإيداع، معاملات الدفع، وصحة توقيع X-MyPay-Signature ومطابقة GET /payment/status."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void loadPayments()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )
        }
      />

      {!isStaffReady ? (
        <EmptyState icon={CreditCard} title="بانتظار ربط MyPay و Supabase" description="ستظهر كافة الإيداعات وتوقيعات Webhook الحقيقية بعد ربط المفاتيح." />
      ) : (
        <>
          <div className="flex gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 w-fit">
            {[
              { id: 'deposits', label: `الإيداعات (${deposits.length})` },
              { id: 'tx', label: `المعاملات (${txs.length})` },
              { id: 'webhooks', label: `Webhooks (${webhooks.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  tab === t.id ? 'bg-[#702BE8] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            {tab === 'deposits' &&
              (deposits.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">لا توجد إيداعات مسجلة بعد.</p>
              ) : (
                <table className="w-full text-right text-xs tabular-nums">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3">العميل</th>
                      <th className="px-4 py-3">الوسيلة</th>
                      <th className="px-4 py-3">المبلغ</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">المرجع</th>
                      <th className="px-4 py-3">التاريخ</th>
                      <th className="px-4 py-3 text-left">مزامنة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-2.5 font-bold" dir="ltr">{d.profiles?.phone || '—'}</td>
                        <td className="px-4 py-2.5">{getMyPayMethodLabel(d.payment_method)}</td>
                        <td className="px-4 py-2.5 font-black">{formatLYD(Number(d.amount_lyd))}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge tone={d.status === 'successful' ? 'green' : d.status === 'pending' ? 'amber' : 'rose'}>
                            {d.status}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{d.provider_reference || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatArabicDate(d.created_at)}</td>
                        <td className="px-4 py-2.5 text-left">
                          {d.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={syncingId === d.id}
                              onClick={() => void handleSyncDeposit(d.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#F3EDFF] px-2.5 py-1.5 text-[11px] font-bold text-[#5B21B6] hover:bg-[#E9DDFF] disabled:opacity-50"
                            >
                              <RefreshCw className={`h-3 w-3 ${syncingId === d.id ? 'animate-spin' : ''}`} />
                              <span>مزامنة MyPay</span>
                            </button>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'tx' &&
              (txs.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">لا توجد معاملات بوابة دفع مسجلة بعد.</p>
              ) : (
                <table className="w-full text-right text-xs tabular-nums">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Provider TX</th>
                      <th className="px-4 py-3">الوسيلة</th>
                      <th className="px-4 py-3">المبلغ</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {txs.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{t.provider_tx_id || '—'}</td>
                        <td className="px-4 py-2.5">{t.payment_method}</td>
                        <td className="px-4 py-2.5 font-black">{formatLYD(Number(t.amount_lyd))}</td>
                        <td className="px-4 py-2.5"><StatusBadge tone="blue">{t.status}</StatusBadge></td>
                        <td className="px-4 py-2.5 text-slate-500">{formatArabicDate(t.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'webhooks' &&
              (webhooks.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">لم تُستقبل أي إشعارات Webhook بعد.</p>
              ) : (
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Event ID</th>
                      <th className="px-4 py-3">التوقيع</th>
                      <th className="px-4 py-3">المعالجة</th>
                      <th className="px-4 py-3">الخطأ</th>
                      <th className="px-4 py-3">وقت الاستلام</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {webhooks.map((w) => (
                      <tr key={w.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{w.event_id}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge tone={w.signature_valid ? 'green' : 'rose'}>
                            <ShieldCheck className="h-3 w-3 ml-1" />
                            {w.signature_valid ? 'صحيح' : 'مرفوض'}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2.5">{w.processed ? 'مكتمل' : 'معلق'}</td>
                        <td className="px-4 py-2.5 text-rose-600">{w.processing_error || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatArabicDate(w.received_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
