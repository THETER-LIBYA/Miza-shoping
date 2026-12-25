import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const { data, error } = await auth.supabase
    .from('user_roles')
    .select('id, user_id, role, created_at, profiles!user_roles_user_id_fkey(full_name, phone, email, is_blocked)')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [], myRoles: auth.roles });
}

const assignSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(['customer', 'support', 'admin', 'super_admin']),
});

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = assignSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات الصلاحية غير صالحة.' }, { status: 400 });
  }

  // Only super_admin may grant admin or super_admin roles
  if (
    (parsed.data.role === 'super_admin' || parsed.data.role === 'admin') &&
    !auth.roles.includes('super_admin')
  ) {
    return NextResponse.json(
      { error: 'منح صلاحية مدير أو مدير عام مقتصر على super_admin فقط.' },
      { status: 403 }
    );
  }

  const { data, error } = await auth.supabase
    .from('user_roles')
    .upsert(
      { user_id: parsed.data.user_id, role: parsed.data.role, assigned_by: auth.userId },
      { onConflict: 'user_id,role' }
    )
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'role_assigned',
    target_table: 'user_roles',
    target_id: parsed.data.user_id,
    after_state: { role: parsed.data.role },
  });
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب.' }, { status: 400 });

  const { data: target } = await auth.supabase
    .from('user_roles')
    .select('id, user_id, role')
    .eq('id', id)
    .single();

  if (!target) return NextResponse.json({ error: 'الصلاحية غير موجودة.' }, { status: 404 });

  if (target.role === 'super_admin') {
    const { count } = await auth.supabase
      .from('user_roles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'super_admin');
    if ((count ?? 0) <= 1) {
      return NextResponse.json(
        { error: 'لا يمكن إزالة آخر مدير عام (super_admin) في النظام.' },
        { status: 400 }
      );
    }
  }

  const { error } = await auth.supabase.from('user_roles').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'role_revoked',
    target_table: 'user_roles',
    target_id: target.user_id,
    before_state: { role: target.role },
  });
  return NextResponse.json({ ok: true });
}
