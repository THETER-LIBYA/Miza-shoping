import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import { isWebPushConfigured } from '@/lib/web-push';
import { notifyUsers } from '@/lib/notifications-hub';
import { dispatchPushToAdminDevices, loadAdminPushDevices } from '@/lib/admin-push';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const scope = req.nextUrl.searchParams.get('scope');

  // Top-bar bell scope: staff user's notifications + real live pending operations from DB
  if (scope === 'mine') {
    const [
      mineRes,
      unreadRes,
      pendingOrdersRes,
      openTicketsRes,
      pendingDepositsRes,
      pendingUsdtRes,
      liveChatRes,
      staffPushRes,
      adminDevices,
    ] = await Promise.all([
      auth.userId
        ? auth.supabase
            .from('notifications')
            .select('id, title_ar, body_ar, category, action_href, is_read, created_at')
            .eq('user_id', auth.userId)
            .order('created_at', { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [], error: null }),
      auth.userId
        ? auth.supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', auth.userId)
            .eq('is_read', false)
        : Promise.resolve({ count: 0 }),
      auth.supabase
        .from('orders')
        .select('id, order_number, total_lyd, status, created_at, profiles(full_name, phone)', { count: 'exact' })
        .in('status', ['processing', 'preparing'])
        .order('created_at', { ascending: false })
        .limit(10),
      auth.supabase
        .from('support_tickets')
        .select('id, ticket_number, subject_ar, status, created_at', { count: 'exact' })
        .in('status', ['open', 'in_progress'])
        .order('created_at', { ascending: false })
        .limit(10),
      auth.supabase
        .from('wallet_deposits')
        .select('id, amount_lyd, status, created_at', { count: 'exact' })
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(10),
      auth.supabase
        .from('app_settings')
        .select('value, updated_at')
        .like('key', 'usdt_req_%')
        .limit(100),
      auth.supabase
        .from('app_settings')
        .select('value, updated_at')
        .like('key', 'live_chat_%')
        .limit(100),
      auth.userId
        ? auth.supabase
            .from('push_subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', auth.userId)
            .eq('is_active', true)
        : Promise.resolve({ count: 0 }),
      loadAdminPushDevices(auth.supabase),
    ]);

    if (mineRes.error) {
      return NextResponse.json({ error: mineRes.error.message }, { status: 500 });
    }

    const liveAlerts: Array<{
      id: string;
      kind: 'order' | 'ticket' | 'deposit';
      title_ar: string;
      body_ar: string;
      tab: 'orders' | 'reviews' | 'payments' | 'usdt' | 'live-chat';
      created_at: string;
    }> = [];

    for (const o of (pendingOrdersRes.data ?? []) as Array<{
      id: string;
      order_number: string;
      total_lyd: number;
      status: string;
      created_at: string;
      profiles?: { full_name?: string; phone?: string } | Array<{ full_name?: string; phone?: string }> | null;
    }>) {
      const prof = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
      const buyer = prof?.full_name?.trim() || prof?.phone?.trim() || 'عميل';
      const stLabel = o.status === 'preparing' ? 'قيد التجهيز' : 'قيد المعالجة';
      liveAlerts.push({
        id: `live-order-${o.id}`,
        kind: 'order',
        title_ar: `طلب #${o.order_number} (${stLabel})`,
        body_ar: `${buyer} · بقيمة ${Number(o.total_lyd ?? 0).toFixed(2)} د.ل — بانتظار التنفيذ والتسليم.`,
        tab: 'orders',
        created_at: o.created_at,
      });
    }

    for (const t of (openTicketsRes.data ?? []) as Array<{
      id: string;
      ticket_number: string;
      subject_ar: string;
      status: string;
      created_at: string;
    }>) {
      liveAlerts.push({
        id: `live-ticket-${t.id}`,
        kind: 'ticket',
        title_ar: `تذكرة دعم مفتوحة #${t.ticket_number}`,
        body_ar: t.subject_ar || 'رسالة جديدة من عميل بانتظار الرد.',
        tab: 'reviews',
        created_at: t.created_at,
      });
    }

    for (const d of (pendingDepositsRes.data ?? []) as Array<{
      id: string;
      amount_lyd: number;
      status: string;
      created_at: string;
    }>) {
      liveAlerts.push({
        id: `live-deposit-${d.id}`,
        kind: 'deposit',
        title_ar: `إيداع قيد الانتظار (${Number(d.amount_lyd ?? 0).toFixed(2)} د.ل)`,
        body_ar: 'عملية شحن محفظة لم تُحسم بعد — اضغط للمتابعة أو المطابقة.',
        tab: 'payments',
        created_at: d.created_at,
      });
    }

    let pendingUsdtCount = 0;
    for (const row of pendingUsdtRes.data ?? []) {
      const r = row.value as {
        id?: string;
        amount_usdt?: number;
        network?: string;
        estimated_lyd?: number;
        status?: string;
        created_at?: string;
      } | null;
      if (!r || (r.status !== 'pending' && r.status !== 'processing')) continue;
      pendingUsdtCount += 1;
      liveAlerts.push({
        id: `live-usdt-${r.id ?? pendingUsdtCount}`,
        kind: 'deposit',
        title_ar: `طلب شحن كبير USDT (${r.amount_usdt ?? 0} ${r.network ?? ''})`,
        body_ar: `المعادل التقديري: ${Number(r.estimated_lyd ?? 0).toFixed(2)} د.ل — اضغط لمراجعة التحويل وشحن المحفظة.`,
        tab: 'usdt',
        created_at: r.created_at ?? (row.updated_at as string) ?? new Date().toISOString(),
      });
    }

    let unreadLiveChatsCount = 0;
    for (const row of liveChatRes.data ?? []) {
      const v = row.value as {
        id?: string;
        visitor_name?: string;
        last_message_preview?: string;
        last_message_at?: string;
        unread_for_admin?: number;
      } | null;
      if (!v || !v.id || Number(v.unread_for_admin ?? 0) <= 0) continue;
      unreadLiveChatsCount += 1;
      liveAlerts.push({
        id: `live-chat-${v.id}`,
        kind: 'ticket',
        title_ar: `رسالة دعم مباشر — ${v.visitor_name?.trim() || 'زائر'}`,
        body_ar: v.last_message_preview?.trim() || 'رسالة جديدة بانتظار الرد.',
        tab: 'live-chat',
        created_at: v.last_message_at ?? (row.updated_at as string) ?? new Date().toISOString(),
      });
    }

    liveAlerts.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const unreadCount = unreadRes.count ?? 0;
    const pendingOrdersCount = pendingOrdersRes.count ?? 0;
    const openTicketsCount = openTicketsRes.count ?? 0;
    const pendingDepositsCount = pendingDepositsRes.count ?? 0;
    const totalAttention =
      unreadCount +
      pendingOrdersCount +
      openTicketsCount +
      pendingDepositsCount +
      pendingUsdtCount +
      unreadLiveChatsCount;

    return NextResponse.json(
      {
        items: mineRes.data ?? [],
        unreadCount,
        liveAlerts,
        liveCounts: {
          pendingOrders: pendingOrdersCount,
          openTickets: openTicketsCount,
          pendingDeposits: pendingDepositsCount,
          unreadLiveChats: unreadLiveChatsCount,
        },
        totalAttention,
        staffPushDevices:
          (staffPushRes.count ?? 0) + adminDevices.filter((d) => d.is_active).length,
        adminPushDevices: adminDevices.filter((d) => d.is_active).length,
        pushConfigured: isWebPushConfigured(),
      },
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
    const adminPush = await dispatchPushToAdminDevices(auth.supabase, {
      title: parsed.data.title_ar.trim(),
      body: parsed.data.body_ar.trim(),
      category: parsed.data.category,
      action_href: safeHref || '/admin?tab=notifications',
      tag: `miza-admin-selftest-${Date.now()}`,
      requireInteraction: true,
    });
    let userPush = { sent: 0, failed: 0, skipped: 0, totalDevices: 0, configured: adminPush.configured };
    if (auth.userId) {
      const userNotify = await notifyUsers(auth.supabase, [auth.userId], {
        title: parsed.data.title_ar.trim(),
        body: parsed.data.body_ar.trim(),
        category: parsed.data.category,
        actionHref: safeHref || '/admin?tab=notifications',
        tag: `miza-admin-selftest-${Date.now()}`,
        insertInApp: true,
        sendPush: adminPush.sent === 0,
        forcePush: true,
        requireInteraction: true,
      });
      userPush = userNotify.push;
    }
    return NextResponse.json({
      ok: true,
      count: 1,
      push: {
        sent: adminPush.sent + userPush.sent,
        failed: adminPush.failed + userPush.failed,
        skipped: adminPush.skipped + userPush.skipped,
        totalDevices: adminPush.totalDevices + userPush.totalDevices,
        configured: adminPush.configured || userPush.configured,
      },
    });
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

  const notifyResult = await notifyUsers(auth.supabase, recipientIds, {
    title: parsed.data.title_ar.trim(),
    body: parsed.data.body_ar.trim(),
    category: parsed.data.category,
    actionHref: safeHref,
    tag: `miza-admin-${parsed.data.target_mode}-${Date.now()}`,
    insertInApp: true,
    sendPush: parsed.data.send_push,
    forcePush: false,
  });

  if (notifyResult.inAppError) {
    return NextResponse.json({ error: notifyResult.inAppError }, { status: 400 });
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action:
      parsed.data.target_mode === 'single'
        ? 'notification_sent'
        : 'notification_broadcast',
    target_table: 'notifications',
    after_state: {
      target_mode: parsed.data.target_mode,
      count: recipientIds.length,
      title_ar: parsed.data.title_ar,
      push: notifyResult.push,
    },
  });

  return NextResponse.json(
    { ok: true, count: recipientIds.length, push: notifyResult.push },
    { status: 201 }
  );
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
