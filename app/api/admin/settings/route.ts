import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const tableFilter = req.nextUrl.searchParams.get('table')?.trim() ?? '';
  const actionFilter = req.nextUrl.searchParams.get('action')?.trim() ?? '';

  let auditQuery = auth.supabase
    .from('admin_audit_logs')
    .select('*, profiles(full_name, phone)')
    .order('created_at', { ascending: false })
    .limit(120);

  if (tableFilter && tableFilter !== 'all') {
    auditQuery = auditQuery.eq('target_table', tableFilter);
  }
  if (actionFilter) {
    const safeAction = actionFilter.replace(/[%_\\*]/g, '').trim();
    if (safeAction) {
      auditQuery = auditQuery.ilike('action', `%${safeAction}%`);
    }
  }

  const [settingsRes, auditRes] = await Promise.all([
    auth.supabase.from('app_settings').select('*'),
    auditQuery,
  ]);

  return NextResponse.json({
    settings: settingsRes.data ?? [],
    auditLogs: auditRes.data ?? [],
  });
}

const settingSchema = z.object({
  key: z.enum(['store_public', 'payments_public', 'policies_public']),
  value: z.record(z.string(), z.unknown()),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = settingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات الإعدادات غير صالحة.' }, { status: 400 });

  const { error } = await auth.supabase
    .from('app_settings')
    .upsert({
      key: parsed.data.key,
      value: parsed.data.value,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'settings_updated',
    target_table: 'app_settings',
    target_id: parsed.data.key,
    after_state: parsed.data.value,
  });

  return NextResponse.json({ ok: true });
}
