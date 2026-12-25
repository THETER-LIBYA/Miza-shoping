import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

  return NextResponse.json(
    {
      settings: settingsRes.data ?? [],
      auditLogs: auditRes.data ?? [],
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

const storePublicSchema = z.object({
  key: z.literal('store_public'),
  value: z.object({
    name: z.string().trim().min(1).max(80),
    tagline: z.string().trim().max(140).optional(),
    tagline_ar: z.string().trim().max(140),
    support_email: z.string().trim().email().max(160),
    support_phone: z.string().trim().regex(/^[+\d][\d\s-]{5,24}$/).max(32),
  }),
});

const paymentsPublicSchema = z.object({
  key: z.literal('payments_public'),
  value: z
    .object({
      topup_min_lyd: z.number().finite().min(10).max(4999),
      topup_max_lyd: z.number().finite().min(11).max(5000),
      mypay_notice_ar: z.string().trim().max(500),
    })
    .refine((v) => v.topup_min_lyd < v.topup_max_lyd, {
      message: 'الحد الأدنى يجب أن يكون أقل من الحد الأقصى.',
    }),
});

const policiesPublicSchema = z.object({
  key: z.literal('policies_public'),
  value: z.object({
    privacy_ar: z.string().trim().max(6000),
    terms_ar: z.string().trim().max(6000),
    delivery_notice: z.string().trim().max(3000),
  }),
});

const featuresPublicSchema = z.object({
  key: z.literal('features_public'),
  value: z.object({
    reviews_enabled: z.boolean(),
  }),
});

const settingSchema = z.discriminatedUnion('key', [
  storePublicSchema,
  paymentsPublicSchema,
  policiesPublicSchema,
  featuresPublicSchema,
]);

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = settingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'بيانات الإعدادات غير صالحة. تحقق من صحة البريد، رقم الهاتف، وحدود الشحن.' },
      { status: 400 }
    );
  }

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

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
