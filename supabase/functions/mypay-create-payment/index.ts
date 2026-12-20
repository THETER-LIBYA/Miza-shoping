// ============================================================================
// MIZA - ميزا شوب — Supabase Edge Function: mypay-create-payment
// Creates a pending deposit record and initializes a MyPay payment session
// strictly in LYD using official MyPay v1 API contracts.
// ============================================================================

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function normalizeGatewayAlias(raw: string): string {
  return raw.trim().toLowerCase().replace(/_/g, '-');
}

function formatOptionalMyPayPhone(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, '');
  if (/^2189[1-5]\d{7}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^09[1-5]\d{7}$/.test(digits)) return digits;
  return undefined;
}

/**
 * Official MyPay rule: request a fresh single-session access_token per order.
 * Do not cache or reuse across different orders.
 */
async function createMyPayAccessToken(
  baseUrl: string,
  clientId: string,
  secretId: string
): Promise<string> {
  const res = await fetch(`${baseUrl}/authentication/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: clientId, secret_id: secretId }),
  });
  if (!res.ok) {
    throw new Error('MYPAY_AUTH_FAILED');
  }
  const json = await res.json();
  const token = json?.data?.access_token ?? json?.access_token ?? json?.token;
  if (!token) throw new Error('MYPAY_TOKEN_MISSING');
  return token;
}

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const mypayBaseUrl = Deno.env.get('MYPAY_BASE_URL')?.replace(/\/+$/, '');
  const clientId = Deno.env.get('MYPAY_CLIENT_ID');
  const secretId = Deno.env.get('MYPAY_CLIENT_SECRET');
  const enabledMethods = (Deno.env.get('MYPAY_ENABLED_METHODS') ?? '')
    .split(',')
    .map((m) => normalizeGatewayAlias(m))
    .filter(Boolean);
  const appBaseUrl = Deno.env.get('APP_BASE_URL')?.replace(/\/+$/, '') ?? '';

  if (!supabaseUrl || !serviceKey || !mypayBaseUrl || !clientId || !secretId || !appBaseUrl) {
    return new Response(JSON.stringify({ error: 'MYPAY_NOT_CONFIGURED' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), { status: 401 });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey);
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(
    authHeader.replace('Bearer ', '')
  );
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), { status: 401 });
  }

  const body = await req.json();
  const amount = Number(body.amount_lyd);
  const gatewayAlias = normalizeGatewayAlias(String(body.payment_method ?? ''));
  const idempotencyKey = String(body.idempotency_key ?? crypto.randomUUID());

  if (!Number.isFinite(amount) || amount < 10 || amount > 5000) {
    return new Response(JSON.stringify({ error: 'INVALID_AMOUNT' }), { status: 400 });
  }
  if (!enabledMethods.includes(gatewayAlias)) {
    return new Response(JSON.stringify({ error: 'PAYMENT_METHOD_DISABLED' }), { status: 400 });
  }

  const normalizedAmount = Number(amount.toFixed(2));

  const { data: deposit, error: depErr } = await supabaseAdmin
    .from('wallet_deposits')
    .insert({
      user_id: userData.user.id,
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
    return new Response(JSON.stringify({ error: 'DEPOSIT_CREATE_FAILED' }), { status: 500 });
  }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('full_name, email, phone')
    .eq('id', userData.user.id)
    .maybeSingle();

  const fullName = profile?.full_name?.trim();
  const email = profile?.email?.trim();
  const customerPhone = formatOptionalMyPayPhone(profile?.phone ?? userData.user.phone);

  try {
    const token = await createMyPayAccessToken(mypayBaseUrl, clientId, secretId);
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
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(createPayload),
    });

    const payData = await payRes.json().catch(() => ({}));
    const sessionToken = payData?.data?.token ?? payData?.transaction_id ?? payData?.id ?? null;
    const checkoutUrl = payData?.data?.payment_url ?? payData?.payment_url ?? payData?.checkout_url ?? null;

    if (!payRes.ok || !checkoutUrl) {
      await supabaseAdmin
        .from('wallet_deposits')
        .update({ status: 'failed' })
        .eq('id', deposit.id);
      return new Response(JSON.stringify({ error: 'MYPAY_CREATE_FAILED' }), { status: 502 });
    }

    await supabaseAdmin
      .from('wallet_deposits')
      .update({ provider_reference: sessionToken, checkout_url: checkoutUrl })
      .eq('id', deposit.id);

    await supabaseAdmin.from('payment_transactions').insert({
      deposit_id: deposit.id,
      user_id: userData.user.id,
      provider: 'mypay',
      provider_tx_id: sessionToken,
      payment_method: gatewayAlias,
      amount_lyd: normalizedAmount,
      currency: 'LYD',
      status: 'pending',
      raw_response: payData,
    });

    return new Response(
      JSON.stringify({
        deposit_id: deposit.id,
        checkout_url: checkoutUrl,
        provider_reference: sessionToken,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch {
    await supabaseAdmin
      .from('wallet_deposits')
      .update({ status: 'failed' })
      .eq('id', deposit.id);
    return new Response(JSON.stringify({ error: 'MYPAY_GATEWAY_ERROR' }), { status: 502 });
  }
});
