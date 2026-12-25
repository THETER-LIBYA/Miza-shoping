import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff } from '@/lib/admin-auth';
import { logSecurityEvent } from '@/lib/security/guards';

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

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'admin_wallet_adjusted',
    severity: 'warning',
    metadata: {
      target_user_id: parsed.data.target_user_id,
      direction: parsed.data.direction,
      amount: parsed.data.amount,
    },
  });

  return NextResponse.json({ ok: true, result: data });
}
