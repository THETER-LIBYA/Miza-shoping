import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchMyPayPaymentStatus, isMyPayConfigured } from '@/lib/mypay';
import { checkRateLimit, requireAuthenticatedUser, verifySameOrigin } from '@/lib/security/guards';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { hasValidAdminGate } from '@/lib/security/admin-gate';
import { notifyStaff, notifyUsers } from '@/lib/notifications-hub';

const schema = z.object({
  deposit_id: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  if (!isMyPayConfigured()) {
    return NextResponse.json(
      { error: 'خدمة الشحن الإلكتروني غير متاحة حالياً.' },
      { status: 503 }
    );
  }

  let supabaseAdmin = null as ReturnType<typeof getSupabaseAdminClient>;
  let actorId: string = 'admin_gate';
  let isStaffSession = false;

  if (hasValidAdminGate(req)) {
    if (!verifySameOrigin(req)) {
      return NextResponse.json(
        { error: 'تم رفض الطلب لحماية الجلسة (تحقق المصدر غير صالح).' },
        { status: 403 }
      );
    }
    supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'قاعدة البيانات Supabase غير متصلة بعد.', configured: false },
        { status: 503 }
      );
    }
    isStaffSession = true;
  } else {
    const auth = await requireAuthenticatedUser(req);
    if (auth instanceof NextResponse) return auth;
    supabaseAdmin = auth.supabase;
    actorId = auth.userId;
  }

  const rl = await checkRateLimit(supabaseAdmin, `mypay_reconcile:${actorId}`, 15, 60, 120);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'يرجى الانتظار قبل إعادة فحص حالة الدفع.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'معرّف الإيداع غير صالح.' }, { status: 400 });
  }

  const { data: deposit, error: depErr } = await supabaseAdmin
    .from('wallet_deposits')
    .select('id, user_id, amount_lyd, currency, status, provider_reference')
    .eq('id', parsed.data.deposit_id)
    .maybeSingle();

  if (depErr || !deposit) {
    return NextResponse.json({ error: 'طلب الإيداع غير موجود.' }, { status: 404 });
  }

  if (!isStaffSession && deposit.user_id !== actorId) {
    const { data: roleRows } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', actorId);
    const roles = (roleRows ?? []).map((r) => r.role);
    const isStaff = roles.includes('super_admin') || roles.includes('admin');
    if (!isStaff) {
      return NextResponse.json({ error: 'غير مصرح بالوصول إلى طلب الإيداع.' }, { status: 403 });
    }
  }

  if (deposit.status !== 'pending') {
    return NextResponse.json({
      ok: true,
      deposit_id: deposit.id,
      status: deposit.status,
      already_final: true,
    });
  }

  const enquiry = await fetchMyPayPaymentStatus({
    token: deposit.provider_reference,
    custom: deposit.id,
  });

  if (!enquiry.ok || !enquiry.data) {
    return NextResponse.json(
      { error: 'تعذر التحقق من حالة الدفع حالياً. يرجى المحاولة بعد قليل.' },
      { status: enquiry.statusCode === 404 ? 404 : 502 }
    );
  }

  const remoteStatus = String(enquiry.data.status ?? '').toLowerCase();
  const providerTxId =
    String(enquiry.data.transaction_id ?? enquiry.data.token ?? enquiry.data.trx_ref ?? deposit.provider_reference ?? '').trim();

  if (remoteStatus === 'success') {
    const paidAmount = Number(enquiry.data.amount ?? deposit.amount_lyd);
    const currency = String(enquiry.data.currency ?? deposit.currency ?? 'LYD').toUpperCase();

    const { data: creditData, error: creditErr } = await supabaseAdmin.rpc('atomic_credit_deposit', {
      p_deposit_id: deposit.id,
      p_provider_tx_id: providerTxId,
      p_paid_amount: paidAmount,
      p_currency: currency,
    });

    if (creditErr) {
      return NextResponse.json({ error: 'تعذر اعتماد الإيداع بعد التحقق من المطابقة.' }, { status: 422 });
    }

    await supabaseAdmin
      .from('payment_transactions')
      .update({
        status: 'successful',
        ...(providerTxId ? { provider_tx_id: providerTxId } : {}),
        raw_response: enquiry.data,
      })
      .eq('deposit_id', deposit.id);

    const creditResult = (creditData ?? {}) as { status?: string; new_balance?: number };
    if (creditResult.status === 'credited') {
      const balText =
        creditResult.new_balance !== undefined
          ? ` (الرصيد الجديد: ${Number(creditResult.new_balance).toFixed(2)} د.ل)`
          : '';
      await Promise.allSettled([
        notifyUsers(supabaseAdmin, [deposit.user_id], {
          title: 'تم شحن محفظتك بنجاح',
          body: `تمت إضافة ${Number(deposit.amount_lyd).toFixed(2)} د.ل إلى رصيد محفظتك${balText}.`,
          category: 'wallet',
          actionHref: '/?tab=account&section=wallet',
          tag: `miza-deposit-ok-${deposit.id}`,
          insertInApp: false, // atomic_credit_deposit already inserts customer's in-app row
          sendPush: true,
        }),
        notifyStaff(supabaseAdmin, {
          title: `إيداع مؤكد بقيمة ${Number(deposit.amount_lyd).toFixed(2)} د.ل`,
          body: 'تم اعتماد شحن محفظة عميل عبر المطابقة وإضافة الرصيد بنجاح.',
          category: 'wallet',
          actionHref: '/admin?tab=payments',
          tag: `miza-staff-deposit-${deposit.id}`,
          insertInApp: true,
          sendPush: true,
        }),
      ]);
    }

    return NextResponse.json({
      ok: true,
      deposit_id: deposit.id,
      status: 'successful',
      credited: true,
    });
  }

  if (remoteStatus === 'cancelled' || remoteStatus === 'failed' || remoteStatus === 'expired') {
    await supabaseAdmin
      .from('wallet_deposits')
      .update({ status: remoteStatus })
      .eq('id', deposit.id)
      .eq('status', 'pending');

    await supabaseAdmin
      .from('payment_transactions')
      .update({
        status: remoteStatus,
        ...(providerTxId ? { provider_tx_id: providerTxId } : {}),
        raw_response: enquiry.data,
      })
      .eq('deposit_id', deposit.id);

    return NextResponse.json({
      ok: true,
      deposit_id: deposit.id,
      status: remoteStatus,
    });
  }

  return NextResponse.json({
    ok: true,
    deposit_id: deposit.id,
    status: 'pending',
    gateway_status: remoteStatus,
  });
}
