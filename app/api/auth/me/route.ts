import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/security/guards';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req, { requireSameOrigin: false });
  if (auth instanceof NextResponse) return auth;

  const { supabase, userId, phone, email } = auth;

  // Ensure profile exists for newly signed-in phone accounts even if trigger was bypassed
  let { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, phone, email')
    .eq('id', userId)
    .maybeSingle();

  if (!profile) {
    const { data: createdProfile } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: '',
          phone: phone || null,
          email: email || null,
        },
        { onConflict: 'id' }
      )
      .select('id, full_name, phone, email')
      .maybeSingle();
    profile = createdProfile ?? {
      id: userId,
      full_name: '',
      phone: phone || null,
      email: email || null,
    };

    await supabase
      .from('user_roles')
      .upsert({ user_id: userId, role: 'customer' }, { onConflict: 'user_id,role' });
  }

  const [rolesRes, walletRes, ledgerRes, ordersRes, notifRes] = await Promise.all([
    supabase.from('user_roles').select('role').eq('user_id', userId),
    supabase.from('wallet_accounts').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('wallet_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  // Ensure wallet account exists for newly created accounts
  let walletData = walletRes.data;
  if (!walletData) {
    const { data: createdWallet } = await supabase
      .from('wallet_accounts')
      .upsert(
        { user_id: userId, currency: 'LYD', balance: 0, total_deposited: 0, total_spent: 0 },
        { onConflict: 'user_id' }
      )
      .select('*')
      .maybeSingle();
    walletData = createdWallet ?? null;
  }

  const displayPhone = profile.phone || phone || '';
  const displayEmail =
    profile.email && !profile.email.endsWith('@phone.miza.local')
      ? profile.email
      : email && !email.endsWith('@phone.miza.local')
        ? email
        : undefined;

  const rawFullName = profile.full_name?.trim() || '';
  const profileIncomplete = !rawFullName || rawFullName === 'عميل ميزا شوب';

  return NextResponse.json({
    user: {
      id: userId,
      full_name: profileIncomplete ? 'عميل ميزا شوب' : rawFullName,
      phone: displayPhone,
      email: displayEmail,
      roles: (rolesRes.data ?? []).map((r) => r.role),
      profile_incomplete: profileIncomplete,
    },
    wallet: walletData
      ? {
          id: walletData.id,
          user_id: walletData.user_id,
          currency: 'LYD',
          balance: Number(walletData.balance ?? 0),
          total_deposited: Number(walletData.total_deposited ?? 0),
          total_spent: Number(walletData.total_spent ?? 0),
        }
      : null,
    ledger: ledgerRes.data ?? [],
    orders: (ordersRes.data ?? []).map((o) => ({
      ...o,
      items: (o as unknown as { order_items?: unknown[] }).order_items ?? [],
    })),
    notifications: notifRes.data ?? [],
  });
}
