import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifyMyPaySignature } from '@/lib/mypay';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveTerminalStatus(event: string, status: string): 'cancelled' | 'expired' | 'failed' | null {
  if (event === 'payment.cancelled' || status === 'cancelled') return 'cancelled';
  if (event === 'payment.expired' || status === 'expired') return 'expired';
  if (event === 'payment.failed' || status === 'failed') return 'failed';
  return null;
}

export async function POST(req: NextRequest) {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin || !process.env.MYPAY_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'WEBHOOK_NOT_CONFIGURED' }, { status: 503 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('X-MyPay-Signature') ?? req.headers.get('x-mypay-signature') ?? '';
  const signatureValid = verifyMyPaySignature(rawBody, signature);

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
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

  // Audit incoming webhook idempotently (handle retries without 500 on duplicate event_id)
  const { error: insertErr } = await supabaseAdmin.from('payment_webhook_events').insert({
    provider: 'mypay',
    event_id: eventId,
    signature_valid: signatureValid,
    payload,
    processed: false,
  });

  if (insertErr && insertErr.code === '23505') {
    const { data: existingEvent } = await supabaseAdmin
      .from('payment_webhook_events')
      .select('processed, signature_valid')
      .eq('event_id', eventId)
      .maybeSingle();

    if (!signatureValid) {
      return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });
    }
    if (existingEvent?.processed) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }
  }

  if (!signatureValid) {
    return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });
  }

  // Official MyPay webhook sends order reference in `custom` (and session token in `token`)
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

  const amount = Number(payload.amount ?? 0);
  const currency = String(payload.currency ?? '').trim().toUpperCase();

  if (!UUID_REGEX.test(depositId) || currency !== 'LYD') {
    await supabaseAdmin
      .from('payment_webhook_events')
      .update({ processing_error: 'INVALID_CUSTOM_OR_CURRENCY' })
      .eq('event_id', eventId);
    return NextResponse.json({ error: 'INVALID_PAYLOAD' }, { status: 400 });
  }

  const isSuccess =
    event === 'payment.success' || ['paid', 'success', 'successful', 'completed'].includes(status);

  if (isSuccess) {
    if (!Number.isFinite(amount) || amount <= 0) {
      await supabaseAdmin
        .from('payment_webhook_events')
        .update({ processing_error: 'INVALID_AMOUNT' })
        .eq('event_id', eventId);
      return NextResponse.json({ error: 'INVALID_AMOUNT' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin.rpc('atomic_credit_deposit', {
      p_deposit_id: depositId,
      p_provider_tx_id: providerTxId,
      p_paid_amount: amount,
      p_currency: currency,
    });

    if (error) {
      await supabaseAdmin
        .from('payment_webhook_events')
        .update({ processing_error: error.message })
        .eq('event_id', eventId);
      return NextResponse.json({ error: 'CREDIT_FAILED' }, { status: 422 });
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

    return NextResponse.json({ ok: true, result: data });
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

  return NextResponse.json({ ok: true });
}
