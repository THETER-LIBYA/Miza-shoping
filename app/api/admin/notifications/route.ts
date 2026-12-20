import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import { dispatchPushToUsers, isWebPushConfigured } from '@/lib/web-push';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const { data, error } = await auth.supabase
    .from('notifications')
    .select('id, user_id, title_ar, body_ar, category, action_href, is_read, created_at, profiles(full_name, phone)')
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: data ?? [], pushConfigured: isWebPushConfigured() });
}

const sendSchema = z.object({
  target_mode: z.enum(['single', 'all']),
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
  if (parsed.data.target_mode === 'single') {
    if (!parsed.data.user_id) {
      return NextResponse.json({ error: 'يجب اختيار المستخدم المستهدف.' }, { status: 400 });
    }
    recipientIds = [parsed.data.user_id];
  } else {
    const { data: users } = await auth.supabase
      .from('profiles')
      .select('id')
      .eq('is_blocked', false)
      .limit(1000);
    recipientIds = (users ?? []).map((u) => u.id);
  }

  if (recipientIds.length === 0) {
    return NextResponse.json({ error: 'لا يوجد مستخدمون مستهدفون للإرسال.' }, { status: 400 });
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
    action: parsed.data.target_mode === 'all' ? 'notification_broadcast' : 'notification_sent',
    target_table: 'notifications',
    after_state: { count: rows.length, title_ar: parsed.data.title_ar, push: pushResult },
  });

  return NextResponse.json({ ok: true, count: rows.length, push: pushResult }, { status: 201 });
}
