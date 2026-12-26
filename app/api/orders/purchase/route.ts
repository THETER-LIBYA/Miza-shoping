import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { DeliveryType, FulfillmentChoice } from '@/types/zarnix';
import {
  DEFAULT_DOWNLOAD_DURATION_AR,
  DEFAULT_SETUP_DURATION_AR,
  DEFAULT_SETUP_TITLE_AR,
  isOnboardingRequiredByDefault,
  loadProductDeliveryConfigMap,
  saveOrderChoiceMap,
  type OrderItemFulfillmentRecord,
} from '@/lib/delivery-onboarding';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { hasValidStepUp } from '@/lib/security/step-up';
import { notifyStaff, notifyUsers } from '@/lib/notifications-hub';

const purchaseSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
        fulfillment_choice: z.enum(['download_only', 'full_setup']).optional(),
      })
    )
    .min(1),
  coupon_code: z.string().max(40).optional().nullable(),
  idempotency_key: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `purchase:${auth.userId}`, 10, 60, 180);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز الحد المسموح به لطلبات الشراء مؤقتاً. انتظر قليلاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const { data: prefs } = await auth.supabase
    .from('notification_preferences')
    .select('require_biometric_for_wallet')
    .eq('user_id', auth.userId)
    .maybeSingle();

  if (prefs?.require_biometric_for_wallet && !hasValidStepUp(req, auth.userId, 'wallet')) {
    return NextResponse.json(
      {
        error: 'يرجى تأكيد هويتك بالبصمة لإتمام الشراء من المحفظة.',
        code: 'BIOMETRIC_STEP_UP_REQUIRED',
        purpose: 'wallet',
      },
      { status: 428 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const parsed = purchaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات السلة غير صالحة.' }, { status: 400 });
  }

  // Load authoritative products & delivery configs on the server (never trust client pricing/choices)
  const uniqueProductIds = Array.from(new Set(parsed.data.items.map((i) => i.product_id)));
  const [productsRes, deliveryConfigMap, walletRes] = await Promise.all([
    auth.supabase
      .from('products')
      .select('id, price_lyd, delivery_type, instant_delivery, allow_multiple_qty, is_unique_asset, is_sold, private_storage_path')
      .in('id', uniqueProductIds),
    loadProductDeliveryConfigMap(auth.supabase),
    auth.supabase
      .from('wallet_accounts')
      .select('id, balance, total_spent')
      .eq('user_id', auth.userId)
      .maybeSingle(),
  ]);

  const productById = new Map<
    string,
    {
      id: string;
      price_lyd: number;
      delivery_type: DeliveryType;
      instant_delivery: boolean;
      allow_multiple_qty: boolean;
      is_unique_asset: boolean;
      is_sold: boolean;
      private_storage_path: string | null;
    }
  >();
  for (const row of productsRes.data ?? []) {
    productById.set(row.id, {
      id: row.id,
      price_lyd: Number(row.price_lyd ?? 0),
      delivery_type: row.delivery_type as DeliveryType,
      instant_delivery: Boolean(row.instant_delivery),
      allow_multiple_qty: Boolean(row.allow_multiple_qty),
      is_unique_asset: Boolean(row.is_unique_asset),
      is_sold: Boolean(row.is_sold),
      private_storage_path: row.private_storage_path ?? null,
    });
  }

  // Resolve validated choice & extra setup fee per requested cart line
  interface PlannedChoice {
    product_id: string;
    quantity: number;
    choice: FulfillmentChoice;
    unit_setup_fee: number;
    total_setup_fee: number;
    allow_setup_choice: boolean;
    download_duration_ar: string;
    setup_duration_ar: string;
    setup_title_ar: string;
  }

  const plannedLines: PlannedChoice[] = parsed.data.items.map((item) => {
    const prod = productById.get(item.product_id);
    const cfg = deliveryConfigMap[item.product_id];
    const effectiveQty = prod?.allow_multiple_qty ? item.quantity : 1;
    const allowChoice =
      prod?.delivery_type !== 'existing_live_project' && Boolean(cfg?.allow_setup_choice);
    const defaultRequiresOnboarding = prod
      ? prod.delivery_type === 'existing_live_project'
        ? true
        : (cfg?.require_buyer_submission ?? isOnboardingRequiredByDefault(prod.delivery_type))
      : false;

    let choice: FulfillmentChoice;
    if (prod?.delivery_type === 'existing_live_project') {
      choice = 'full_setup';
    } else if (allowChoice) {
      choice = item.fulfillment_choice === 'full_setup' ? 'full_setup' : 'download_only';
    } else {
      choice = defaultRequiresOnboarding ? 'full_setup' : 'download_only';
    }

    const unitSetupFee =
      allowChoice && choice === 'full_setup' ? Math.max(0, Number(cfg?.setup_price_lyd ?? 0)) : 0;

    return {
      product_id: item.product_id,
      quantity: effectiveQty,
      choice,
      unit_setup_fee: unitSetupFee,
      total_setup_fee: Number((unitSetupFee * effectiveQty).toFixed(2)),
      allow_setup_choice: allowChoice,
      download_duration_ar: cfg?.download_duration_ar?.trim() || DEFAULT_DOWNLOAD_DURATION_AR,
      setup_duration_ar:
        cfg?.setup_duration_ar?.trim() || cfg?.delivery_duration_ar?.trim() || DEFAULT_SETUP_DURATION_AR,
      setup_title_ar: cfg?.setup_title_ar?.trim() || DEFAULT_SETUP_TITLE_AR,
    };
  });

  // Pre-verify balance covers BOTH base products (after optional coupon) AND any extra setup fees
  const totalSetupFeeRequested = Number(
    plannedLines.reduce((sum, l) => sum + l.total_setup_fee, 0).toFixed(2)
  );
  if (totalSetupFeeRequested > 0 && walletRes.data) {
    const baseSubtotal = plannedLines.reduce((sum, l) => {
      const prod = productById.get(l.product_id);
      return sum + (prod ? prod.price_lyd * l.quantity : 0);
    }, 0);
    let estDiscount = 0;
    const cleanCoupon = parsed.data.coupon_code?.trim();
    if (cleanCoupon) {
      const { data: couponRow } = await auth.supabase
        .from('coupons')
        .select('discount_type, discount_value, max_discount_lyd, min_order_lyd, is_active, starts_at, ends_at, usage_limit, usage_count')
        .ilike('code', cleanCoupon)
        .eq('is_active', true)
        .maybeSingle();
      if (couponRow) {
        const now = Date.now();
        const validWindow =
          (!couponRow.starts_at || new Date(couponRow.starts_at).getTime() <= now) &&
          (!couponRow.ends_at || new Date(couponRow.ends_at).getTime() >= now) &&
          (!couponRow.usage_limit || Number(couponRow.usage_count) < Number(couponRow.usage_limit)) &&
          baseSubtotal >= Number(couponRow.min_order_lyd ?? 0);
        if (validWindow) {
          estDiscount =
            couponRow.discount_type === 'percent'
              ? Math.round((baseSubtotal * Number(couponRow.discount_value)) / 100 * 100) / 100
              : Number(couponRow.discount_value);
          if (couponRow.max_discount_lyd !== null && couponRow.max_discount_lyd !== undefined) {
            estDiscount = Math.min(estDiscount, Number(couponRow.max_discount_lyd));
          }
          estDiscount = Math.min(baseSubtotal, estDiscount);
        }
      }
    }
    const requiredTotal = Number((Math.max(0, baseSubtotal - estDiscount) + totalSetupFeeRequested).toFixed(2));
    if (Number(walletRes.data.balance ?? 0) < requiredTotal) {
      return NextResponse.json(
        {
          error: `رصيد محفظتك غير كافٍ لإتمام الشراء مع خدمة التركيب الكامل (المطلوب تقريباً: ${requiredTotal.toFixed(2)} د.ل). يرجى شحن المحفظة أولاً.`,
          code: 'INSUFFICIENT_BALANCE',
        },
        { status: 402 }
      );
    }
  }

  // Prices, coupons, uniqueness, and base balance are validated atomically inside PostgreSQL
  const rpcItems = parsed.data.items.map(({ product_id, quantity }) => ({ product_id, quantity }));
  const { data, error } = await auth.supabase.rpc('atomic_wallet_purchase', {
    p_user_id: auth.userId,
    p_items: rpcItems,
    p_coupon_code: parsed.data.coupon_code ?? null,
    p_idempotency_key: parsed.data.idempotency_key ?? crypto.randomUUID(),
  });

  if (error) {
    const map: Record<string, { status: number; msg: string }> = {
      INSUFFICIENT_BALANCE: {
        status: 402,
        msg: 'رصيد محفظتك غير كافٍ لإتمام الشراء. يرجى شحن المحفظة أولاً.',
      },
      UNIQUE_ASSET_ALREADY_SOLD: {
        status: 409,
        msg: 'هذا المشروع القائم فريد وقد تم بيعه بالفعل.',
      },
      PRODUCT_UNAVAILABLE: {
        status: 404,
        msg: 'أحد المنتجات في سلتك لم يعد متاحاً.',
      },
      ACCOUNT_BLOCKED: {
        status: 403,
        msg: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.',
      },
    };
    const matched = Object.entries(map).find(([key]) => error.message.includes(key));
    if (matched) {
      await logSecurityEvent(auth.supabase, req, {
        user_id: auth.userId,
        event_type: 'wallet_purchase_rejected',
        severity: 'warning',
        metadata: { code: matched[0] },
      });
      return NextResponse.json(
        { error: matched[1].msg, code: matched[0] },
        { status: matched[1].status }
      );
    }
    return NextResponse.json({ error: 'تعذر إتمام عملية الشراء حالياً.' }, { status: 500 });
  }

  const resultObj = (data ?? {}) as {
    status?: string;
    order_id?: string;
    order_number?: string;
    total_lyd?: number;
    new_balance?: number;
  };
  const isNewOrder = resultObj.status !== 'already_processed';
  const orderNumber = resultObj.order_number || '';
  let totalLyd = Number(resultObj.total_lyd ?? 0);
  let newBalance = resultObj.new_balance;
  const orderId = resultObj.order_id || crypto.randomUUID();
  const itemsCount = parsed.data.items.reduce((acc, i) => acc + i.quantity, 0);

  let anyRequiresSetup = false;
  let allInstantDownloads = true;
  let setupFeeCharged = 0;

  if (isNewOrder && resultObj.order_id) {
    // Charge any optional full-setup add-on fee with race-safe balance guard & idempotent ledger ref
    let setupFeeSucceeded = totalSetupFeeRequested === 0;
    if (totalSetupFeeRequested > 0) {
      const setupRef = `setup_${orderId}`;
      const { data: currentWallet } = await auth.supabase
        .from('wallet_accounts')
        .select('id, balance, total_spent')
        .eq('user_id', auth.userId)
        .maybeSingle();

      if (currentWallet && Number(currentWallet.balance ?? 0) >= totalSetupFeeRequested) {
        const nextBal = Number((Number(currentWallet.balance) - totalSetupFeeRequested).toFixed(2));
        const nextSpent = Number((Number(currentWallet.total_spent ?? 0) + totalSetupFeeRequested).toFixed(2));
        const { data: debitedRows, error: debitErr } = await auth.supabase
          .from('wallet_accounts')
          .update({
            balance: nextBal,
            total_spent: nextSpent,
            updated_at: new Date().toISOString(),
          })
          .eq('id', currentWallet.id)
          .gte('balance', totalSetupFeeRequested)
          .select('id, balance');

        if (!debitErr && (debitedRows?.length ?? 0) > 0) {
          const { error: ledgerErr } = await auth.supabase.from('wallet_ledger').insert({
            wallet_id: currentWallet.id,
            user_id: auth.userId,
            tx_type: 'purchase',
            amount: totalSetupFeeRequested,
            direction: 'debit',
            balance_after: nextBal,
            reference_key: setupRef,
            source: 'wallet_setup_addon',
            description_ar: `رسوم خدمة التركيب والتشغيل الكامل للطلب #${orderNumber}`,
            metadata: { order_id: orderId },
          });
          if (!ledgerErr) {
            setupFeeSucceeded = true;
            setupFeeCharged = totalSetupFeeRequested;
            totalLyd = Number((totalLyd + totalSetupFeeRequested).toFixed(2));
            newBalance = nextBal;
            await auth.supabase
              .from('orders')
              .update({ total_lyd: totalLyd })
              .eq('id', orderId);
          }
        }
      }
    }

    // Fetch created order_items and persist each buyer-selected fulfillment choice
    const { data: createdItems } = await auth.supabase
      .from('order_items')
      .select('id, product_id, unit_price_lyd, quantity, storage_file_path, delivery_status')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    const queue = [...plannedLines];
    const choiceMap: Record<string, OrderItemFulfillmentRecord> = {};
    const nowIso = new Date().toISOString();

    for (const oi of createdItems ?? []) {
      const idx = queue.findIndex((q) => q.product_id === oi.product_id);
      const matched = idx >= 0 ? queue.splice(idx, 1)[0] : undefined;
      const prod = productById.get(oi.product_id);

      let finalChoice: FulfillmentChoice = matched?.choice ?? 'download_only';
      let appliedSetupFee = 0;

      if (finalChoice === 'full_setup' && (matched?.total_setup_fee ?? 0) > 0) {
        if (setupFeeSucceeded) {
          appliedSetupFee = matched!.total_setup_fee;
          // Reflect setup fee on item unit price snapshot
          const nextUnitPrice = Number(
            (Number(oi.unit_price_lyd) + matched!.unit_setup_fee).toFixed(2)
          );
          await auth.supabase
            .from('order_items')
            .update({ unit_price_lyd: nextUnitPrice })
            .eq('id', oi.id);
        } else {
          // Concurrent balance race prevented charging the add-on fee; NEVER grant free setup
          finalChoice = 'download_only';
        }
      }

      if (finalChoice === 'full_setup') {
        anyRequiresSetup = true;
        allInstantDownloads = false;
        await auth.supabase
          .from('order_items')
          .update({ delivery_status: 'processing' })
          .eq('id', oi.id);
      } else {
        const nextStoragePath = oi.storage_file_path || prod?.private_storage_path || null;
        await auth.supabase
          .from('order_items')
          .update({
            delivery_status: 'ready_for_delivery',
            ...(nextStoragePath ? { storage_file_path: nextStoragePath } : {}),
          })
          .eq('id', oi.id);
      }

      choiceMap[oi.id] = {
        choice: finalChoice,
        setup_fee_lyd: appliedSetupFee,
        chosen_at: nowIso,
        download_duration_ar: matched?.download_duration_ar,
        setup_duration_ar: matched?.setup_duration_ar,
        setup_title_ar: matched?.setup_title_ar,
      };
    }

    await saveOrderChoiceMap(auth.supabase, orderId, choiceMap, auth.userId);

    // If all items are direct download only, mark order ready for immediate download
    if (allInstantDownloads && !anyRequiresSetup && (createdItems?.length ?? 0) > 0) {
      await auth.supabase
        .from('orders')
        .update({ status: 'ready_for_delivery' })
        .eq('id', orderId);
    }
  }

  const customerHref = anyRequiresSetup
    ? '/?tab=account&section=orders'
    : '/?tab=account&section=downloads';
  const customerBody = anyRequiresSetup
    ? `تم خصم ${totalLyd.toFixed(2)} د.ل من محفظتك${newBalance !== undefined ? ` (المتبقي: ${Number(newBalance).toFixed(2)} د.ل)` : ''}. افتح مشترياتي لإرسال بيانات التجهيز والبدء في التركيب.`
    : `تم خصم ${totalLyd.toFixed(2)} د.ل من محفظتك${newBalance !== undefined ? ` (المتبقي: ${Number(newBalance).toFixed(2)} د.ل)` : ''}. مشروعك جاهز الآن في صفحة التحميلات بحسابك.`;

  await Promise.all([
    logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'wallet_purchase_completed',
      severity: 'info',
      metadata: {
        itemsCount: parsed.data.items.length,
        order_id: orderId,
        order_number: orderNumber,
        setup_fee_charged: setupFeeCharged,
        requires_setup: anyRequiresSetup,
      },
    }),
    ...(isNewOrder
      ? [
          notifyUsers(auth.supabase, [auth.userId], {
            title: orderNumber ? `تم تأكيد طلبك #${orderNumber}` : 'تم تأكيد طلبك بنجاح',
            body: customerBody,
            category: 'order',
            actionHref: customerHref,
            tag: `miza-order-confirm-${orderId}`,
            insertInApp: false, // atomic_wallet_purchase already inserts customer's in-app row
            sendPush: true,
          }),
          notifyStaff(auth.supabase, {
            title: orderNumber ? `طلب جديد مدفوع #${orderNumber}` : 'طلب جديد مدفوع',
            body: `تم شراء (${itemsCount}) منتج بقيمة ${totalLyd.toFixed(2)} د.ل${anyRequiresSetup ? ' (يشمل طلب تركيب كامل)' : ' (تحميل ملفات فقط)'}.`,
            category: 'order',
            actionHref: '/admin?tab=orders',
            tag: `miza-staff-order-${orderId}`,
            insertInApp: true,
            sendPush: true,
          }),
        ]
      : []),
  ]);

  return NextResponse.json({
    ok: true,
    result: {
      ...resultObj,
      total_lyd: totalLyd,
      new_balance: newBalance,
      setup_fee_charged: setupFeeCharged,
      requires_setup: anyRequiresSetup,
      all_downloads: allInstantDownloads && !anyRequiresSetup,
    },
  });
}
