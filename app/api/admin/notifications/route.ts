import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import { dispatchPushToUsers, isWebPushConfigured } from '@/lib/web-push';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const scope = req.nextUrl.searchParams.get('scope');

  // Top-bar bell scope: current staff user's own notifications
  if (scope === 'mine') {
    if (!auth.userId) {
      return NextResponse.json(
        { items: [], unreadCount: 0 },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const [{ data: mine, error }, { count: unreadCount }] = await Promise.all([
      auth.supabase
        .from('notifications')
        .select('id, title_ar, body_ar, category, action_href, is_read, created_at')
        .eq('user_id', auth.userId)
        .order('created_at', { ascending: false })
        .limit(20),
      auth.supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', auth.userId)
        .eq('is_read', false),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(
      { items: mine ?? [], unreadCount: unreadCount ?? 0 },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Full Admin Notifications Hub data
  const [
    listRes,
    totalRes,
    readRes,
    pushDevicesRes,
  ] = await Promise.all([
    auth.supabase
      .from('notifications')
      .select('id, user_id, title_ar, body_ar, category, action_href, is_read, created_at, profiles(full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(100),
    auth.supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true }),
    auth.supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', true),
    auth.supabase
      .from('push_subscriptions')
      .select('user_id')
      .eq('is_active', true)
      .limit(5000),
  ]);

  if (listRes.error) {
    return NextResponse.json({ error: listRes.error.message }, { status: 500 });
  }

  const pushRows = pushDevicesRes.data ?? [];
  const uniquePushUsers = new Set(
    pushRows.map((r) => (r as { user_id?: string }).user_id).filter(Boolean)
  ).size;

  const totalSent = totalRes.count ?? (listRes.data ?? []).length;
  const readCount = readRes.count ?? 0;

  return NextResponse.json(
    {
      items: listRes.data ?? [],
      pushConfigured: isWebPushConfigured(),
      stats: {
        totalSent,
        readCount,
        unreadCount: Math.max(0, totalSent - readCount),
        activePushDevices: pushRows.length,
        pushUsersCount: uniquePushUsers,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const sendSchema = z.object({
  target_mode: z.enum(['single', 'all', 'buyers', 'staff', 'self_test']),
  user_id: z.string().uuid().optional(),
  title_ar: z.string().min(2).max(120),
  body_ar: z.string().min(3).max(600),
  category: z.enum(['general', 'order', 'wallet', 'security', 'promo', 'support']).default('general'),
  action_href: z.string().max(200).nullable().optional(),
  send_push: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = sendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات الإشعار غير صالحة.' }, { status: 400 });
  }

  const safeHref =
    parsed.data.action_href && isSafeRelativeOrHttpUrl(parsed.data.action_href)
      ? parsed.data.action_href.trim()
      : null;

  let recipientIds: string[] = [];

  if (parsed.data.target_mode === 'self_test') {
    if (!auth.userId) {
      return NextResponse.json(
        { error: 'اربط حسابك الشخصي أولاً للتحقق من وصول الإشعارات إلى جهازك.' },
        { status: 400 }
      );
    }
    recipientIds = [auth.userId];
  } else if (parsed.data.target_mode === 'single') {
    if (!parsed.data.user_id) {
      return NextResponse.json({ error: 'يجب اختيار المستخدم المستهدف.' }, { status: 400 });
    }
    recipientIds = [parsed.data.user_id];
  } else if (parsed.data.target_mode === 'buyers') {
    const { data: orderRows } = await auth.supabase
      .from('orders')
      .select('user_id, status')
      .not('status', 'in', '("cancelled","refunded")')
      .limit(2000);
    recipientIds = Array.from(
      new Set(
        (orderRows ?? [])
          .map((o) => (o as { user_id?: string }).user_id)
          .filter((id): id is string => Boolean(id))
      )
    );
  } else if (parsed.data.target_mode === 'staff') {
    const { data: roleRows } = await auth.supabase
      .from('user_roles')
      .select('user_id, role')
      .in('role', ['super_admin', 'admin', 'support'])
      .limit(200);
    recipientIds = Array.from(
      new Set(
        (roleRows ?? [])
          .map((r) => (r as { user_id?: string }).user_id)
          .filter((id): id is string => Boolean(id))
      )
    );
  } else {
    const { data: users } = await auth.supabase
      .from('profiles')
      .select('id')
      .eq('is_blocked', false)
      .limit(1000);
    recipientIds = (users ?? []).map((u) => u.id);
  }

  if (recipientIds.length === 0) {
    return NextResponse.json(
      { error: 'لا يوجد مستخدمون مستهدفون ضمن هذه الفئة حالياً.' },
      { status: 400 }
    );
  }

  const rows = recipientIds.map((uid) => ({
    user_id: uid,
    title_ar: parsed.data.title_ar.trim(),
    body_ar: parsed.data.body_ar.trim(),
    category: parsed.data.category,
    action_href: safeHref,
  }));

  const { error } = await auth.supabase.from('notifications').insert(rows);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const pushResult = parsed.data.send_push
    ? await dispatchPushToUsers(auth.supabase, recipientIds, {
        title: parsed.data.title_ar.trim(),
        body: parsed.data.body_ar.trim(),
        category: parsed.data.category,
        action_href: safeHref,
      })
    : { sent: 0, failed: 0, skipped: recipientIds.length };

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action:
      parsed.data.target_mode === 'single' || parsed.data.target_mode === 'self_test'
        ? 'notification_sent'
        : 'notification_broadcast',
    target_table: 'notifications',
    after_state: {
      target_mode: parsed.data.target_mode,
      count: rows.length,
      title_ar: parsed.data.title_ar,
      push: pushResult,
    },
  });

  return NextResponse.json({ ok: true, count: rows.length, push: pushResult }, { status: 201 });
}

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.id && !parsed.data.markAll)) {
    return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 400 });
  }

  if (!auth.userId) {
    return NextResponse.json({ ok: true });
  }

  let query = auth.supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', auth.userId);

  if (parsed.data.id) {
    query = query.eq('id', parsed.data.id);
  } else {
    query = query.eq('is_read', false);
  }

  const { error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const id = req.nextUrl.searchParams.get('id')?.trim();
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: 'معرف الإشعار غير صالح.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('notifications')
    .delete()
    .eq('id', parsedId.data);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
