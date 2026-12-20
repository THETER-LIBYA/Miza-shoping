import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const [depositsRes, txRes, webhooksRes] = await Promise.all([
    auth.supabase
      .from('wallet_deposits')
      .select('*, profiles(full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(100),
    auth.supabase
      .from('payment_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    auth.supabase
      .from('payment_webhook_events')
      .select('id, provider, event_id, signature_valid, processed, processing_error, received_at, processed_at')
      .order('received_at', { ascending: false })
      .limit(100),
  ]);

  return NextResponse.json({
    deposits: depositsRes.data ?? [],
    transactions: txRes.data ?? [],
    webhooks: webhooksRes.data ?? [],
  });
}
