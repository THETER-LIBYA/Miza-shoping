import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import {
  getDefaultDeliveryDuration,
  isOnboardingRequiredByDefault,
  loadOrderChoiceMaps,
  loadOrderOnboardingMaps,
  loadProductDeliveryConfigMap,
} from '@/lib/delivery-onboarding';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import { notifyUsers } from '@/lib/notifications-hub';
import type { DeliveryType } from '@/types/zarnix';

const safeOptionalUrl = z
  .string()
  .max(500)
  .refine((v) => !v.trim() || isSafeRelativeOrHttpUrl(v), { message: 'الرابط غير صالح' })
  .nullable()
  .optional();

const updateOrderSchema = z.object({
  order_id: z.string().uuid(),
  status: z.enum(['processing', 'preparing', 'ready_for_delivery', 'delivered', 'cancelled', 'refunded']).optional(),
  internal_notes: z.string().max(1000).nullable().optional(),
  refund_to_wallet: z.boolean().optional(),
  item_update: z
    .object({
      order_item_id: z.string().uuid(),
      delivery_status: z.enum(['processing', 'preparing', 'ready_for_delivery', 'delivered', 'cancelled', 'refunded']),
      delivery_url: safeOptionalUrl,
      live_site_url: safeOptionalUrl,
      storage_file_path: z.string().max(500).nullable().optional(),
      hosting_started_at: z.string().nullable().optional(),
      hosting_expires_at: z.string().nullable().optional(),
      admin_access_notes: z.string().max(2000).nullable().optional(),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const statusFilter = req.nextUrl.searchParams.get('status')?.trim() ?? '';
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';

  let query = auth.supabase
    .from('orders')
    .select('*, profiles(full_name, phone, email), order_items(*)')
    .order('created_at', { ascending: false })
    .limit(150);

  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }
  if (q) {
    const safeQ = q.replace(/[%_\\*]/g, '').trim();
    if (safeQ) {
      query = query.ilike('order_number', `%${safeQ}%`);
    }
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const orderRows = (data ?? []) as Array<{
    id: string;
    order_items?: Array<{ id: string; product_id: string; delivery_type: DeliveryType; [k: string]: unknown }>;
    [k: string]: unknown;
  }>;
  const orderIds = orderRows.map((o) => o.id);
  const [deliveryConfigMap, onboardingByOrder, choicesByOrder] = await Promise.all([
    loadProductDeliveryConfigMap(auth.supabase),
    loadOrderOnboardingMaps(auth.supabase, orderIds),
    loadOrderChoiceMaps(auth.supabase, orderIds),
  ]);

  const enriched = orderRows.map((o) => {
    const subMap = onboardingByOrder[o.id] ?? {};
    const choiceMap = choicesByOrder[o.id] ?? {};
    return {
      ...o,
      order_items: (o.order_items ?? []).map((item) => {
        const cfg = deliveryConfigMap[item.product_id];
        const choiceRec = choiceMap[item.id];
        const isExistingLive = item.delivery_type === 'existing_live_project';
        const isDownloadOnly = !isExistingLive && choiceRec?.choice === 'download_only';
        const isFullSetup = isExistingLive || choiceRec?.choice === 'full_setup';
        const requireSub = isExistingLive
          ? true
          : isDownloadOnly
            ? false
            : isFullSetup
              ? true
              : (cfg?.require_buyer_submission ?? isOnboardingRequiredByDefault(item.delivery_type));

        const rawCfgDuration = cfg?.delivery_duration_ar?.trim() || '';
        const safeLiveDuration =
          rawCfgDuration && !rawCfgDuration.includes('فوري')
            ? rawCfgDuration
            : getDefaultDeliveryDuration(item.delivery_type, false);

        return {
          ...item,
          delivery_duration_ar: isExistingLive
            ? safeLiveDuration
            : isDownloadOnly
              ? choiceRec?.download_duration_ar || cfg?.download_duration_ar || 'تسليم فوري بعد الدفع'
              : isFullSetup
                ? choiceRec?.setup_duration_ar || cfg?.setup_duration_ar || cfg?.delivery_duration_ar || getDefaultDeliveryDuration(item.delivery_type, false)
                : cfg?.delivery_duration_ar || getDefaultDeliveryDuration(item.delivery_type, false),
          require_buyer_submission: requireSub,
          fulfillment_choice: isExistingLive ? 'full_setup' : (choiceRec?.choice ?? (requireSub ? 'full_setup' : 'download_only')),
          setup_fee_lyd: isExistingLive ? 0 : (choiceRec?.setup_fee_lyd ?? 0),
          onboarding_submission: subMap[item.id] ?? null,
        };
      }),
    };
  });

  return NextResponse.json({ items: enriched });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = updateOrderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات تحديث الطلب غير صالحة.' }, { status: 400 });

  const { order_id, status, internal_notes, refund_to_wallet, item_update } = parsed.data;
  const { data: orderRow, error: fetchErr } = await auth.supabase
    .from('orders')
    .select('id, user_id, order_number, total_lyd, status')
    .eq('id', order_id)
    .single();

  if (fetchErr || !orderRow) {
    return NextResponse.json({ error: 'الطلب غير موجود.' }, { status: 404 });
  }

  if (status || internal_notes !== undefined) {
    const { error: ordErr } = await auth.supabase
      .from('orders')
      .update({
        ...(status ? { status } : {}),
        ...(internal_notes !== undefined ? { internal_notes } : {}),
      })
      .eq('id', order_id);
    if (ordErr) {
      return NextResponse.json({ error: ordErr.message }, { status: 400 });
    }
  }

  if (item_update) {
    const { order_item_id, ...itemFields } = item_update;
    const { error: itemErr } = await auth.supabase
      .from('order_items')
      .update({
        ...itemFields,
        ...(itemFields.delivery_status === 'delivered' ? { delivered_at: new Date().toISOString() } : {}),
      })
      .eq('id', order_item_id)
      .eq('order_id', order_id);
    if (itemErr) {
      return NextResponse.json({ error: itemErr.message }, { status: 400 });
    }
  }

  let refundedAmount = 0;
  if (refund_to_wallet && status === 'refunded' && orderRow.status !== 'refunded' && Number(orderRow.total_lyd) > 0) {
    const refundRef = `ref_${orderRow.id}`;
    const { data: existingRef } = await auth.supabase
      .from('wallet_ledger')
      .select('id')
      .eq('reference_key', refundRef)
      .maybeSingle();

    if (!existingRef) {
      const { data: wallet } = await auth.supabase
        .from('wallet_accounts')
        .select('id, balance')
        .eq('user_id', orderRow.user_id)
        .maybeSingle();

      if (wallet) {
        const amountNum = Number(orderRow.total_lyd);
        const newBalance = Number((Number(wallet.balance) + amountNum).toFixed(2));
        const { error: ledgerErr } = await auth.supabase.from('wallet_ledger').insert({
          wallet_id: wallet.id,
          user_id: orderRow.user_id,
          tx_type: 'refund',
          amount: amountNum,
          direction: 'credit',
          balance_after: newBalance,
          reference_key: refundRef,
          source: 'admin_refund',
          description_ar: `استرداد قيمة الطلب رقم ${orderRow.order_number}`,
          metadata: { order_id: orderRow.id },
          created_by: auth.userId,
        });
        if (!ledgerErr) {
          await auth.supabase
            .from('wallet_accounts')
            .update({ balance: newBalance, updated_at: new Date().toISOString() })
            .eq('id', wallet.id);
          refundedAmount = amountNum;
        }
      }
    }
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'order_updated',
    target_table: 'orders',
    target_id: order_id,
    before_state: { status: orderRow.status },
    after_state: { ...parsed.data, refunded_amount: refundedAmount },
  });

  const effectiveStatus = item_update?.delivery_status || (status !== orderRow.status ? status : undefined);
  if (effectiveStatus) {
    const titleMap: Record<string, string> = {
      processing: `جاري معالجة طلبك #${orderRow.order_number}`,
      preparing: `بدأ تجهيز طلبك #${orderRow.order_number}`,
      ready_for_delivery: `أصبح طلبك #${orderRow.order_number} جاهزاً للتسليم`,
      delivered: `تم تسليم طلبك #${orderRow.order_number}`,
      cancelled: `تم إلغاء الطلب #${orderRow.order_number}`,
      refunded:
        refundedAmount > 0
          ? `تم استرداد ${refundedAmount.toFixed(2)} د.ل لمحفظتك`
          : `تم استرداد الطلب #${orderRow.order_number}`,
    };
    const bodyMap: Record<string, string> = {
      processing: `تم تحديث حالة الطلب رقم ${orderRow.order_number} إلى قيد المعالجة.`,
      preparing: `يعمل فريقنا الآن على تجهيز طلبك رقم ${orderRow.order_number}.`,
      ready_for_delivery: `طلبك رقم ${orderRow.order_number} جاهز الآن للاستلام والتفعيل من قسم مشترياتي.`,
      delivered: `اكتمل تسليم طلبك رقم ${orderRow.order_number}. يمكنك الاطلاع على الروابط والبيانات في مشترياتي.`,
      cancelled: `تم إلغاء الطلب رقم ${orderRow.order_number}. تواصل مع الدعم الفني لأي استفسار.`,
      refunded:
        refundedAmount > 0
          ? `تمت إعادة مبلغ ${refundedAmount.toFixed(2)} د.ل للطلب رقم ${orderRow.order_number} إلى محفظتك.`
          : `تم تحديث حالة الطلب رقم ${orderRow.order_number} إلى مسترد.`,
    };
    const title = titleMap[effectiveStatus] ?? `تحديث جديد للطلب #${orderRow.order_number}`;
    const bodyText =
      bodyMap[effectiveStatus] ??
      `تم تحديث حالة الطلب رقم ${orderRow.order_number}. يمكنك مراجعة التفاصيل في قسم مشترياتي.`;

    await notifyUsers(auth.supabase, [orderRow.user_id], {
      title,
      body: bodyText,
      category: effectiveStatus === 'refunded' && refundedAmount > 0 ? 'wallet' : 'order',
      actionHref:
        effectiveStatus === 'refunded' && refundedAmount > 0
          ? '/?tab=account&section=wallet'
          : '/?tab=account&section=orders',
      tag: `miza-order-${orderRow.id}-${effectiveStatus}-${Date.now()}`,
      insertInApp: true,
      sendPush: true,
    });
  }

  return NextResponse.json({ ok: true, refunded_amount: refundedAmount });
}
