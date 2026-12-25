import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { notifyUsers } from '@/lib/notifications-hub';
import {
  listLiveChatThreads,
  liveChatKey,
  readLiveChatThread,
  saveLiveChatThread,
  toThreadSummary,
} from '@/lib/live-chat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const threadId = req.nextUrl.searchParams.get('threadId')?.trim() || '';
  const markRead = req.nextUrl.searchParams.get('markRead') === '1';

  if (threadId) {
    let thread = await readLiveChatThread(auth.supabase, threadId);
    if (!thread) {
      return NextResponse.json({ error: 'المحادثة غير موجودة.' }, { status: 404 });
    }
    if (markRead && thread.unread_for_admin > 0) {
      thread = { ...thread, unread_for_admin: 0 };
      await saveLiveChatThread(auth.supabase, thread);
    }
    return NextResponse.json({ thread }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const threads = await listLiveChatThreads(auth.supabase, 150);
  const unreadThreadsCount = threads.filter((t) => t.unread_for_admin > 0).length;
  const openCount = threads.filter((t) => t.status === 'open').length;

  return NextResponse.json(
    {
      threads: threads.map(toThreadSummary),
      unreadThreadsCount,
      openCount,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const replySchema = z.object({
  thread_id: z.string().trim().min(4).max(64),
  message: z
    .string()
    .trim()
    .min(1, 'يرجى كتابة نص الرد.')
    .max(2000, 'الرد طويل جداً.'),
});

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const parsed = replySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات الرد غير صالحة.' },
      { status: 400 }
    );
  }

  const thread = await readLiveChatThread(auth.supabase, parsed.data.thread_id);
  if (!thread) {
    return NextResponse.json({ error: 'المحادثة غير موجودة.' }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  const msg = {
    id: crypto.randomUUID(),
    sender: 'staff' as const,
    sender_name: 'فريق الدعم',
    body: parsed.data.message,
    created_at: nowIso,
  };

  thread.messages = [...thread.messages, msg].slice(-100);
  thread.status = 'open';
  thread.unread_for_admin = 0;
  thread.unread_for_customer = (thread.unread_for_customer ?? 0) + 1;
  thread.last_message_preview = parsed.data.message.slice(0, 140);
  thread.last_message_at = nowIso;
  thread.last_sender = 'staff';
  thread.updated_at = nowIso;

  const saved = await saveLiveChatThread(auth.supabase, thread);
  if (saved.error) {
    return NextResponse.json({ error: 'تعذر حفظ الرد حالياً.' }, { status: 500 });
  }

  // If the customer has a registered account, send them an external push + in-app alert too!
  if (thread.user_id) {
    const snippet = parsed.data.message.slice(0, 110);
    await notifyUsers(auth.supabase, [thread.user_id], {
      title: 'رد جديد من الدعم المباشر',
      body: `${snippet}${parsed.data.message.length > 110 ? '...' : ''}`,
      category: 'support',
      actionHref: '/?livechat=open',
      tag: `miza-live-chat-reply-${thread.id}`,
      insertInApp: true,
      sendPush: true,
      requireInteraction: true,
    }).catch(() => undefined);
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'live_chat_reply',
    target_table: 'app_settings',
    target_id: liveChatKey(thread.id),
    after_state: { visitor_name: thread.visitor_name },
  });

  return NextResponse.json({ ok: true, thread }, { headers: { 'Cache-Control': 'no-store' } });
}

const patchSchema = z.object({
  thread_id: z.string().trim().min(4).max(64),
  status: z.enum(['open', 'closed']).optional(),
  markRead: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات غير صالحة.' }, { status: 400 });
  }

  const thread = await readLiveChatThread(auth.supabase, parsed.data.thread_id);
  if (!thread) {
    return NextResponse.json({ error: 'المحادثة غير موجودة.' }, { status: 404 });
  }

  if (parsed.data.status) thread.status = parsed.data.status;
  if (parsed.data.markRead) thread.unread_for_admin = 0;

  const saved = await saveLiveChatThread(auth.supabase, thread);
  if (saved.error) {
    return NextResponse.json({ error: 'تعذر تحديث المحادثة.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, thread });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const id = req.nextUrl.searchParams.get('id')?.trim();
  if (!id || !/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
    return NextResponse.json({ error: 'معرّف المحادثة غير صالح.' }, { status: 400 });
  }

  await auth.supabase.from('app_settings').delete().eq('key', liveChatKey(id));
  return NextResponse.json({ ok: true });
}
