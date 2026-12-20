import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

const couponSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().min(2).max(40),
  discount_type: z.enum(['percent', 'fixed']),
  discount_value: z.number().positive(),
  min_order_lyd: z.number().nonnegative().default(0),
  max_discount_lyd: z.number().positive().nullable().optional(),
  usage_limit: z.number().int().positive().nullable().optional(),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  is_active: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase.from('coupons').select('*').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = couponSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات الكوبون غير صالحة.' }, { status: 400 });
  if (parsed.data.discount_type === 'percent' && parsed.data.discount_value > 100) {
    return NextResponse.json({ error: 'نسبة الخصم يجب ألا تتجاوز 100%.' }, { status: 400 });
  }
  const { id: _ignore, ...payload } = parsed.data;
  void _ignore;
  const { data, error } = await auth.supabase
    .from('coupons')
    .insert({ ...payload, code: payload.code.toUpperCase().trim() })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'coupon_created', target_table: 'coupons', target_id: data.id, after_state: data });
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof raw?.id === 'string' ? raw.id : '';
  if (!id) return NextResponse.json({ error: 'معرّف الكوبون مطلوب.' }, { status: 400 });
  const parsed = couponSchema.partial().safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'بيانات التعديل غير صالحة.' }, { status: 400 });
  if (parsed.data.discount_type === 'percent' && typeof parsed.data.discount_value === 'number' && parsed.data.discount_value > 100) {
    return NextResponse.json({ error: 'نسبة الخصم يجب ألا تتجاوز 100%.' }, { status: 400 });
  }
  const { id: _ignore, ...updates } = parsed.data;
  void _ignore;
  if (typeof updates.code === 'string') updates.code = updates.code.toUpperCase().trim();
  const { data, error } = await auth.supabase.from('coupons').update(updates).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'coupon_updated', target_table: 'coupons', target_id: id, after_state: updates });
  return NextResponse.json({ item: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'معرّف الكوبون مطلوب.' }, { status: 400 });
  const { error } = await auth.supabase.from('coupons').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      return NextResponse.json(
        { error: 'لا يمكن حذف كوبون مستخدم في طلبات سابقة؛ يمكنك إيقافه بدلاً من الحذف.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'coupon_deleted', target_table: 'coupons', target_id: id });
  return NextResponse.json({ ok: true });
}
