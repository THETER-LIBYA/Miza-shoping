import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff } from '@/lib/admin-auth';
import { logSecurityEvent } from '@/lib/security/guards';
import { notifyUsers } from '@/lib/notifications-hub';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const [walletsRes, ledgerRes] = await Promise.all([
    auth.supabase
      .from('wallet_accounts')
      .select('*, profiles(full_name, phone)')
      .order('updated_at', { ascending: false })
      .limit(100),
    auth.supabase
      .from('wallet_ledger')
      .select('*, profiles!wallet_ledger_user_id_fkey(full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (walletsRes.error || ledgerRes.error) {
    return NextResponse.json(
      { error: walletsRes.error?.message || ledgerRes.error?.message || 'تعذر تحميل بيانات المحافظ.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    wallets: walletsRes.data ?? [],
    ledger: ledgerRes.data ?? [],
  });
}

const adjustSchema = z.object({
  target_user_id: z.string().uuid(),
  direction: z.enum(['credit', 'debit']),
  amount: z.number().positive().max(50000),
  reason: z.string().min(5, 'يجب كتابة سبب واضح للتعديل المالي').max(400),
});

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin'], {
    requireBiometricIfEnabled: true,
  });
  if (auth instanceof NextResponse) return auth;
  const parsed = adjustSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'تأكد من تحديد المستخدم والمبلغ وسبب التعديل (5 أحرف على الأقل).' },
      { status: 400 }
    );
  }

  if (!auth.userId) {
    return NextResponse.json(
      {
        error:
          'يتطلب تعديل رصيد المحافظ وجود مدير واحد على الأقل في قائمة الأدوار والصلاحيات لتوثيق العملية مالياً.',
      },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase.rpc('atomic_admin_wallet_adjust', {
    p_actor_id: auth.userId,
    p_target_user_id: parsed.data.target_user_id,
    p_direction: parsed.data.direction,
    p_amount: parsed.data.amount,
    p_reason: parsed.data.reason,
  });

  if (error) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'admin_wallet_adjust_failed',
      severity: 'warning',
      metadata: { target_user_id: parsed.data.target_user_id, error: error.message },
    });
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const adjustResult = (data ?? {}) as { new_balance?: number; reference?: string };
  const isCredit = parsed.data.direction === 'credit';
  const amountText = Number(parsed.data.amount).toFixed(2);
  const newBalanceText =
    adjustResult.new_balance !== undefined
      ? ` الرصيد الحالي: ${Number(adjustResult.new_balance).toFixed(2)} د.ل.`
      : '';

  await Promise.allSettled([
    logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'admin_wallet_adjusted',
      severity: 'warning',
      metadata: {
        target_user_id: parsed.data.target_user_id,
        direction: parsed.data.direction,
        amount: parsed.data.amount,
      },
    }),
    notifyUsers(auth.supabase, [parsed.data.target_user_id], {
      title: isCredit
        ? `تمت إضافة ${amountText} د.ل إلى محفظتك`
        : `تم خصم ${amountText} د.ل من محفظتك`,
      body: `السبب: ${parsed.data.reason}.${newBalanceText}`,
      category: 'wallet',
      actionHref: '/?tab=account&section=wallet',
      tag: `miza-wallet-adj-${adjustResult.reference || Date.now()}`,
      insertInApp: true,
      sendPush: true,
    }),
  ]);

  return NextResponse.json({ ok: true, result: data });
}
