import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createMyPayAccessToken,
  getEnabledMyPayMethods,
  getMyPayBaseUrl,
  isMyPayConfigured,
  normalizeMyPayGatewayAlias,
} from '@/lib/mypay';
import { isVisitorInLibya, resolveVisitorCountryCode } from '@/lib/geo';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { HARD_MAX_TOPUP_LYD, HARD_MIN_TOPUP_LYD, sanitizeTopupLimits } from '@/lib/public-settings';

const schema = z.object({
  amount_lyd: z.number().min(10).max(5000),
  payment_method: z.string().min(2).max(40),
  idempotency_key: z.string().min(8).max(100).optional(),
});

function formatOptionalMyPayPhone(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, '');
  if (/^2189[1-5]\d{7}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^09[1-5]\d{7}$/.test(digits)) return digits;
  return undefined;
}

export async function POST(req: NextRequest) {
  const countryCode = resolveVisitorCountryCode(req.headers);
  if (!isVisitorInLibya(countryCode)) {
    return NextResponse.json(
      {
        error: 'وسائل الدفع المحلية متاحة داخل ليبيا فقط. يرجى شحن محفظتك عبر USDT.',
        code: 'LOCAL_PAYMENT_REGION_RESTRICTED',
      },
      { status: 403 }
    );
  }

  if (!isMyPayConfigured()) {
    return NextResponse.json(
      {
        error: 'خدمة الشحن الإلكتروني غير متاحة حالياً. يرجى المحاولة لاحقاً.',
        code: 'PAYMENT_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `mypay_create:${auth.userId}`, 10, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد طلبات الشحن المؤقتة. حاول لاحقاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const supabaseAdmin = auth.supabase;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: `المبلغ يجب أن يكون بين ${HARD_MIN_TOPUP_LYD} و${HARD_MAX_TOPUP_LYD} د.ل مع اختيار وسيلة دفع صحيحة.`,
      },
      { status: 400 }
    );
  }

  // Enforce admin-configured top-up limits stored in app_settings (bounded within hard safety limits)
  const { data: settingRow } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', 'payments_public')
    .maybeSingle();
  const pp =
    settingRow?.value && typeof settingRow.value === 'object' && !Array.isArray(settingRow.value)
      ? (settingRow.value as Record<string, unknown>)
      : {};
  const { min: configuredMin, max: configuredMax } = sanitizeTopupLimits(
    pp.topup_min_lyd,
    pp.topup_max_lyd
  );
  if (parsed.data.amount_lyd < configuredMin || parsed.data.amount_lyd > configuredMax) {
    return NextResponse.json(
      {
        error:
          parsed.data.amount_lyd > configuredMax
            ? `الحد الأقصى للعملية الواحدة هو ${configuredMax} د.ل (ولا يمكنك شحن أكثر من ${configuredMax} د.ل في دفعة واحدة). لشحن مبلغ أكبر حتى 10,000 د.ل يمكنك إجراء عمليتي شحن أو أكثر.`
            : `مبلغ الشحن للعملية الواحدة يجب أن يكون بين ${configuredMin} و${configuredMax} د.ل.`,
      },
      { status: 400 }
    );
  }

  const gatewayAlias = normalizeMyPayGatewayAlias(parsed.data.payment_method);
  const enabled = getEnabledMyPayMethods();
  if (!enabled.includes(gatewayAlias)) {
    return NextResponse.json(
      { error: 'وسيلة الدفع المختارة غير مفعلة حالياً لدى حساب التاجر.' },
      { status: 400 }
    );
  }

  const normalizedAmount = Number(parsed.data.amount_lyd.toFixed(2));
  const idempotencyKey = parsed.data.idempotency_key ?? crypto.randomUUID();

  const { data: deposit, error: depErr } = await supabaseAdmin
    .from('wallet_deposits')
    .insert({
      user_id: auth.userId,
      amount_lyd: normalizedAmount,
      currency: 'LYD',
      payment_method: gatewayAlias,
      status: 'pending',
      provider: 'mypay',
      idempotency_key: idempotencyKey,
    })
    .select()
    .single();

  if (depErr || !deposit) {
    return NextResponse.json({ error: 'تعذر إنشاء طلب الإيداع.' }, { status: 500 });
  }

  await logSecurityEvent(supabaseAdmin, req, {
    user_id: auth.userId,
    event_type: 'wallet_deposit_initiated',
    severity: 'info',
    metadata: {
      deposit_id: deposit.id,
      amount_lyd: normalizedAmount,
      gateway: gatewayAlias,
    },
  });

  // Fetch optional customer profile details to support MyPay Auto-Submit UX
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('full_name, email, phone')
    .eq('id', auth.userId)
    .maybeSingle();

  const fullName = profile?.full_name?.trim();
  const email = profile?.email?.trim();
  const customerPhone = formatOptionalMyPayPhone(profile?.phone ?? auth.phone);

  try {
    // Official MyPay flow: request a fresh single-session access_token per order
    const accessToken = await createMyPayAccessToken();
    const mypayBaseUrl = getMyPayBaseUrl()!;
    const rawAppBase = (process.env.APP_BASE_URL || process.env.APP_URL || '').trim();
    const appBaseUrl = (rawAppBase && rawAppBase.startsWith('http') ? rawAppBase : req.nextUrl.origin).replace(
      /\/+$/,
      ''
    );

    const createPayload: Record<string, unknown> = {
      amount: normalizedAmount.toFixed(2),
      currency: 'LYD',
      return_url: `${appBaseUrl}/?tab=account&section=wallet&mypay_status=success&deposit=${deposit.id}`,
      cancel_url: `${appBaseUrl}/?tab=account&section=wallet&mypay_status=cancel&deposit=${deposit.id}`,
      custom: deposit.id,
      payment_gateway: gatewayAlias,
    };

    if (fullName && fullName.length >= 2) createPayload.full_name = fullName.slice(0, 100);
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) createPayload.email = email;
    if (customerPhone) createPayload.phone = customerPhone;

    const payRes = await fetch(`${mypayBaseUrl}/payment/create`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(createPayload),
      cache: 'no-store',
    });

    const payData = (await payRes.json().catch(() => ({}))) as {
      type?: string;
      message?: { code?: number; error?: string[]; success?: string[] };
      data?: { token?: string; payment_url?: string };
      transaction_id?: string;
      id?: string;
      payment_url?: string;
      checkout_url?: string;
    };

    const sessionToken = payData.data?.token ?? payData.transaction_id ?? payData.id ?? null;
    const checkoutUrl = payData.data?.payment_url ?? payData.payment_url ?? payData.checkout_url ?? null;

    if (!payRes.ok || !checkoutUrl) {
      await supabaseAdmin.from('wallet_deposits').update({ status: 'failed' }).eq('id', deposit.id);
      return NextResponse.json(
        { error: 'تعذر بدء عملية الدفع الإلكتروني حالياً. يرجى المحاولة مرة أخرى.' },
        { status: 502 }
      );
    }

    await supabaseAdmin
      .from('wallet_deposits')
      .update({ provider_reference: sessionToken, checkout_url: checkoutUrl })
      .eq('id', deposit.id);

    await supabaseAdmin.from('payment_transactions').insert({
      deposit_id: deposit.id,
      user_id: auth.userId,
      provider: 'mypay',
      provider_tx_id: sessionToken,
      payment_method: gatewayAlias,
      amount_lyd: normalizedAmount,
      currency: 'LYD',
      status: 'pending',
      raw_response: payData,
    });

    return NextResponse.json({
      deposit_id: deposit.id,
      checkout_url: checkoutUrl,
      provider_reference: sessionToken,
    });
  } catch {
    await supabaseAdmin.from('wallet_deposits').update({ status: 'failed' }).eq('id', deposit.id);
    return NextResponse.json({ error: 'حدث خطأ أثناء الاتصال ببوابة الدفع الإلكتروني.' }, { status: 502 });
  }
}
