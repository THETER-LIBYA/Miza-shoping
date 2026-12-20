// ============================================================================
// MIZA - ميزا شوب — Supabase Edge Function: mypay-webhook
// Verifies X-MyPay-Signature (HMAC-SHA256) with MYPAY_WEBHOOK_SECRET,
// parses official custom/event/transaction_id/token payload, logs idempotently,
// and credits wallet atomically.
// ============================================================================

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function timingSafeHexEqual(a: string, b: string): boolean {
  const na = a.toLowerCase().trim();
  const nb = b.toLowerCase().trim();
  if (na.length !== nb.length) return false;
  let diff = 0;
  for (let i = 0; i < na.length; i++) {
    diff |= na.charCodeAt(i) ^ nb.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(rawBody: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function resolveTerminalStatus(event: string, status: string): 'cancelled' | 'expired' | 'failed' | null {
  if (event === 'payment.cancelled' || status === 'cancelled') return 'cancelled';
  if (event === 'payment.expired' || status === 'expired') return 'expired';
  if (event === 'payment.failed' || status === 'failed') return 'failed';
  return null;
}

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const webhookSecret = Deno.env.get('MYPAY_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!webhookSecret || !supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'WEBHOOK_NOT_CONFIGURED' }), { status: 503 });
  }

  const rawBody = await req.text();
  const receivedSig = req.headers.get('X-MyPay-Signature') ?? req.headers.get('x-mypay-signature') ?? '';
  const expectedSig = await computeHmacSha256Hex(rawBody, webhookSecret);
  const sigValid = Boolean(receivedSig) && timingSafeHexEqual(receivedSig, expectedSig);

  const supabaseAdmin = createClient(supabaseUrl, serviceKey);

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: 'INVALID_JSON' }), { status: 400 });
  }

  const event = String(payload.event ?? '').trim().toLowerCase();
  const status = String(payload.status ?? '').trim().toLowerCase();
  const sessionToken = typeof payload.token === 'string' ? payload.token.trim() : '';
  const transactionId =
    typeof payload.transaction_id === 'string' || typeof payload.transaction_id === 'number'
      ? String(payload.transaction_id).trim()
      : '';
  const trxRef = typeof payload.trx_ref === 'string' ? payload.trx_ref.trim() : '';
  const providerTxId = transactionId || sessionToken || trxRef || String(payload.id ?? '').trim();

  const eventId =
    typeof payload.event_id === 'string' && payload.event_id.trim()
      ? payload.event_id.trim()
      : `${event || status || 'event'}:${providerTxId || crypto.randomUUID()}`;

  const { error: insertErr } = await supabaseAdmin.from('payment_webhook_events').insert({
    provider: 'mypay',
    event_id: eventId,
    signature_valid: sigValid,
    payload,
    processed: false,
  });

  if (insertErr && insertErr.code === '23505') {
    const { data: existingEvent } = await supabaseAdmin
      .from('payment_webhook_events')
      .select('processed')
      .eq('event_id', eventId)
      .maybeSingle();

    if (!sigValid) {
      return new Response(JSON.stringify({ error: 'INVALID_SIGNATURE' }), { status: 401 });
    }
    if (existingEvent?.processed) {
      return new Response(JSON.stringify({ ok: true, deduplicated: true }), { status: 200 });
    }
  }

  if (!sigValid) {
    return new Response(JSON.stringify({ error: 'INVALID_SIGNATURE' }), { status: 401 });
  }

  let depositId = String(payload.custom ?? payload.reference ?? payload.deposit_id ?? '').trim();
  if (!UUID_REGEX.test(depositId) && sessionToken) {
    const { data: matchedDeposit } = await supabaseAdmin
      .from('wallet_deposits')
      .select('id')
      .eq('provider_reference', sessionToken)
      .maybeSingle();
    if (matchedDeposit?.id) {
      depositId = matchedDeposit.id;
    }
  }

  const paidAmount = Number(payload.amount ?? 0);
  const currency = String(payload.currency ?? '').trim().toUpperCase();

  if (!UUID_REGEX.test(depositId) || currency !== 'LYD') {
    await supabaseAdmin
      .from('payment_webhook_events')
      .update({ processing_error: 'INVALID_CUSTOM_OR_CURRENCY' })
      .eq('event_id', eventId);
    return new Response(JSON.stringify({ error: 'INVALID_PAYLOAD' }), { status: 400 });
  }

  const isSuccess =
    event === 'payment.success' ||
    status === 'paid' ||
    status === 'success' ||
    status === 'successful' ||
    status === 'completed';

  if (isSuccess) {
    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      await supabaseAdmin
        .from('payment_webhook_events')
        .update({ processing_error: 'INVALID_AMOUNT' })
        .eq('event_id', eventId);
      return new Response(JSON.stringify({ error: 'INVALID_AMOUNT' }), { status: 400 });
    }

    const { data, error } = await supabaseAdmin.rpc('atomic_credit_deposit', {
      p_deposit_id: depositId,
      p_provider_tx_id: providerTxId,
      p_paid_amount: paidAmount,
      p_currency: currency,
    });

    if (error) {
      await supabaseAdmin
        .from('payment_webhook_events')
        .update({ processing_error: error.message })
        .eq('event_id', eventId);
      return new Response(JSON.stringify({ error: 'CREDIT_FAILED' }), { status: 422 });
    }

    await supabaseAdmin
      .from('payment_transactions')
      .update({
        status: 'successful',
        ...(providerTxId ? { provider_tx_id: providerTxId } : {}),
        raw_response: payload,
      })
      .eq('deposit_id', depositId);

    await supabaseAdmin
      .from('payment_webhook_events')
      .update({ processed: true, processing_error: null, processed_at: new Date().toISOString() })
      .eq('event_id', eventId);

    return new Response(JSON.stringify({ ok: true, result: data }), { status: 200 });
  }

  const terminalStatus = resolveTerminalStatus(event, status);
  if (terminalStatus) {
    await supabaseAdmin
      .from('wallet_deposits')
      .update({ status: terminalStatus })
      .eq('id', depositId)
      .eq('status', 'pending');

    await supabaseAdmin
      .from('payment_transactions')
      .update({
        status: terminalStatus,
        ...(providerTxId ? { provider_tx_id: providerTxId } : {}),
        raw_response: payload,
      })
      .eq('deposit_id', depositId);
  }

  await supabaseAdmin
    .from('payment_webhook_events')
    .update({ processed: true, processing_error: null, processed_at: new Date().toISOString() })
    .eq('event_id', eventId);

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
