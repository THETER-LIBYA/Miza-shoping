import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';

const safeUrl = z
  .string()
  .max(500)
  .refine((v) => !v.trim() || isSafeRelativeOrHttpUrl(v), { message: 'الرابط غير صالح' });

const bannerSchema = z.object({
  id: z.string().uuid().optional(),
  placement: z.enum(['hero', 'promo_mid']),
  kicker_ar: z.string().max(80).nullable().optional(),
  title_ar: z.string().min(2).max(160),
  subtitle_ar: z.string().max(300).nullable().optional(),
  cta_label_ar: z.string().max(60).nullable().optional(),
  cta_href: safeUrl.nullable().optional(),
  image_url: safeUrl.nullable().optional(),
  sort_order: z.number().int().default(0),
  is_active: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase.from('banners').select('*').order('sort_order');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = bannerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات البانر غير صالحة.' }, { status: 400 });
  const { id: _ignore, ...payload } = parsed.data;
  void _ignore;
  const { data, error } = await auth.supabase.from('banners').insert(payload).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'banner_created', target_table: 'banners', target_id: data.id, after_state: data });
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof raw?.id === 'string' ? raw.id : '';
  if (!id) return NextResponse.json({ error: 'معرّف البانر مطلوب.' }, { status: 400 });
  const parsed = bannerSchema.partial().safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'بيانات التعديل غير صالحة.' }, { status: 400 });
  const { id: _ignore, ...updates } = parsed.data;
  void _ignore;
  const { data, error } = await auth.supabase.from('banners').update(updates).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'banner_updated', target_table: 'banners', target_id: id, after_state: updates });
  return NextResponse.json({ item: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'معرّف البانر مطلوب.' }, { status: 400 });
  const { error } = await auth.supabase.from('banners').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'banner_deleted', target_table: 'banners', target_id: id });
  return NextResponse.json({ ok: true });
}
