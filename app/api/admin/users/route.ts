import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const userId = req.nextUrl.searchParams.get('user_id')?.trim();
  if (userId) {
    const [profileRes, ordersRes, ledgerRes, depositsRes, ticketsRes] = await Promise.all([
      auth.supabase
        .from('profiles')
        .select('id, full_name, phone, email, is_blocked, created_at, wallet_accounts(balance, total_deposited, total_spent), user_roles!user_roles_user_id_fkey(id, role)')
        .eq('id', userId)
        .single(),
      auth.supabase
        .from('orders')
        .select('id, order_number, total_lyd, status, created_at, order_items(title_snapshot, delivery_type, delivery_status)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
      auth.supabase
        .from('wallet_ledger')
        .select('id, tx_type, direction, amount, balance_after, description_ar, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
      auth.supabase
        .from('wallet_deposits')
        .select('id, amount_lyd, payment_method, status, provider_reference, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20),
      auth.supabase
        .from('support_tickets')
        .select('id, ticket_number, subject_ar, status, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    if (profileRes.error) return NextResponse.json({ error: profileRes.error.message }, { status: 404 });
    return NextResponse.json({
      customer: profileRes.data,
      orders: ordersRes.data ?? [],
      ledger: ledgerRes.data ?? [],
      deposits: depositsRes.data ?? [],
      tickets: ticketsRes.data ?? [],
    });
  }

  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  let query = auth.supabase
    .from('profiles')
    .select('id, full_name, phone, email, is_blocked, created_at, wallet_accounts(balance, total_deposited, total_spent), user_roles!user_roles_user_id_fkey(role)')
    .order('created_at', { ascending: false })
    .limit(150);

  if (q) {
    const safeQ = q.replace(/[,()%_\\*]/g, ' ').trim();
    if (safeQ) {
      query = query.or(`phone.ilike.%${safeQ}%,full_name.ilike.%${safeQ}%,email.ilike.%${safeQ}%`);
    }
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [] });
}

const blockSchema = z.object({
  user_id: z.string().uuid(),
  is_blocked: z.boolean(),
  reason: z.string().min(3).max(300),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = blockSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'يجب تحديد المستخدم والسبب.' }, { status: 400 });

  const { error } = await auth.supabase
    .from('profiles')
    .update({ is_blocked: parsed.data.is_blocked })
    .eq('id', parsed.data.user_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: parsed.data.is_blocked ? 'user_blocked' : 'user_unblocked',
    target_table: 'profiles',
    target_id: parsed.data.user_id,
    reason: parsed.data.reason,
  });
  return NextResponse.json({ ok: true });
}
