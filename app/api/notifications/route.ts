import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/security/guards';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req, { requireSameOrigin: false });
  if (auth instanceof NextResponse) return auth;

  const category = req.nextUrl.searchParams.get('category');
  const unreadOnly = req.nextUrl.searchParams.get('unread') === '1';

  let query = auth.supabase
    .from('notifications')
    .select('*')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (category && category !== 'all') {
    query = query.eq('category', category);
  }
  if (unreadOnly) {
    query = query.eq('is_read', false);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: 'تعذر تحميل الإشعارات.' }, { status: 500 });
  }

  const rows = data ?? [];
  const unreadCount = rows.filter((r) => !r.is_read).length;
  return NextResponse.json({ notifications: rows, unreadCount });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    markAll?: boolean;
  } | null;

  if (body?.markAll) {
    const { error } = await auth.supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', auth.userId)
      .eq('is_read', false);
    if (error) {
      return NextResponse.json({ error: 'تعذر تحديث الإشعارات.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (!body?.id) {
    return NextResponse.json({ error: 'معرّف الإشعار مطلوب.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', body.id)
    .eq('user_id', auth.userId);

  if (error) {
    return NextResponse.json({ error: 'تعذر تحديث حالة الإشعار.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const id = req.nextUrl.searchParams.get('id');
  const clearRead = req.nextUrl.searchParams.get('clear_read') === '1';

  if (clearRead) {
    const { error } = await auth.supabase
      .from('notifications')
      .delete()
      .eq('user_id', auth.userId)
      .eq('is_read', true);
    if (error) {
      return NextResponse.json({ error: 'تعذر مسح الإشعارات المقروءة.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (!id) {
    return NextResponse.json({ error: 'معرّف الإشعار مطلوب.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('notifications')
    .delete()
    .eq('id', id)
    .eq('user_id', auth.userId);

  if (error) {
    return NextResponse.json({ error: 'تعذر حذف الإشعار.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
