import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { hasValidStepUp } from '@/lib/security/step-up';
import { notifyStaff, notifyUsers } from '@/lib/notifications-hub';

const purchaseSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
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

  // Prices, coupons, uniqueness, and balance are validated atomically inside PostgreSQL
  const { data, error } = await auth.supabase.rpc('atomic_wallet_purchase', {
    p_user_id: auth.userId,
    p_items: parsed.data.items,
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
  const totalLyd = Number(resultObj.total_lyd ?? 0);
  const newBalance = resultObj.new_balance;
  const orderId = resultObj.order_id || crypto.randomUUID();
  const itemsCount = parsed.data.items.reduce((acc, i) => acc + i.quantity, 0);

  await Promise.all([
    logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'wallet_purchase_completed',
      severity: 'info',
      metadata: { itemsCount: parsed.data.items.length, order_id: orderId, order_number: orderNumber },
    }),
    ...(isNewOrder
      ? [
          notifyUsers(auth.supabase, [auth.userId], {
            title: orderNumber ? `تم تأكيد طلبك #${orderNumber}` : 'تم تأكيد طلبك بنجاح',
            body: `تم خصم ${totalLyd.toFixed(2)} د.ل من محفظتك${newBalance !== undefined ? ` (الرصيد المتبقي: ${Number(newBalance).toFixed(2)} د.ل)` : ''}. يمكنك متابعة التسليم من مشترياتي.`,
            category: 'order',
            actionHref: '/?tab=account&section=orders',
            tag: `miza-order-confirm-${orderId}`,
            insertInApp: false, // atomic_wallet_purchase already inserts customer's in-app row
            sendPush: true,
          }),
          notifyStaff(auth.supabase, {
            title: orderNumber ? `طلب جديد مدفوع #${orderNumber}` : 'طلب جديد مدفوع',
            body: `تم شراء (${itemsCount}) منتج بقيمة ${totalLyd.toFixed(2)} د.ل من المحفظة وجاهز للمراجعة والتسليم.`,
            category: 'order',
            actionHref: '/admin?tab=orders',
            tag: `miza-staff-order-${orderId}`,
            insertInApp: true,
            sendPush: true,
          }),
        ]
      : []),
  ]);

  return NextResponse.json({ ok: true, result: data });
}
