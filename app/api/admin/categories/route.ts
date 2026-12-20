import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

const categorySchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  name_ar: z.string().min(2).max(120),
  description_ar: z.string().max(300).optional(),
  icon_key: z.string().max(40).default('globe'),
  color_from: z.string().max(20).default('#702BE8'),
  color_to: z.string().max(20).default('#3999F5'),
  sort_order: z.number().int().default(0),
  is_active: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase.from('categories').select('*').order('sort_order');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = categorySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات التصنيف غير صالحة.' }, { status: 400 });
  const { id: _ignore, ...payload } = parsed.data;
  void _ignore;
  const { data, error } = await auth.supabase.from('categories').insert(payload).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'category_created', target_table: 'categories', target_id: data.id, after_state: data });
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof raw?.id === 'string' ? raw.id : '';
  if (!id) return NextResponse.json({ error: 'معرّف التصنيف مطلوب.' }, { status: 400 });
  const parsed = categorySchema.partial().safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'بيانات التعديل غير صالحة.' }, { status: 400 });
  const { id: _ignore, ...updates } = parsed.data;
  void _ignore;
  const { data, error } = await auth.supabase.from('categories').update(updates).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'category_updated', target_table: 'categories', target_id: id, after_state: updates });
  return NextResponse.json({ item: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'معرّف التصنيف مطلوب.' }, { status: 400 });
  const { error } = await auth.supabase.from('categories').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, { actor_id: auth.userId, action: 'category_deleted', target_table: 'categories', target_id: id });
  return NextResponse.json({ ok: true });
}
