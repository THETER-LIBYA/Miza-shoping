import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, hashForLog } from '@/lib/security/guards';
import { extractBearerOrCookieToken } from '@/lib/security/session-cookies';
import { notifyStaff } from '@/lib/notifications-hub';
import {
  attachLiveChatCookie,
  findLiveChatThreadByUserId,
  readLiveChatCookie,
  readLiveChatThread,
  saveLiveChatThread,
  type LiveChatThread,
} from '@/lib/live-chat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function resolveCallerUser(req: NextRequest, supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>) {
  const { token } = extractBearerOrCookieToken(req);
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, phone')
      .eq('id', data.user.id)
      .maybeSingle();
    return {
      userId: data.user.id,
      name: profile?.full_name?.trim() || data.user.email?.split('@')[0] || 'عميل مسجّل',
      phone: profile?.phone?.trim() || null,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { configured: false, thread: null },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const caller = await resolveCallerUser(req, supabase);
  const cookieThreadId = readLiveChatCookie(req);

  let thread: LiveChatThread | null = null;
  if (caller) {
    thread = await findLiveChatThreadByUserId(supabase, caller.userId);
  }
  if (!thread && cookieThreadId) {
    const byCookie = await readLiveChatThread(supabase, cookieThreadId);
    // Do not expose another authenticated user's thread to a different user
    if (byCookie && (!byCookie.user_id || byCookie.user_id === caller?.userId)) {
      thread = byCookie;
    }
  }

  const markRead = req.nextUrl.searchParams.get('markRead') === '1';
  if (thread && markRead && thread.unread_for_customer > 0) {
    thread = { ...thread, unread_for_customer: 0 };
    await saveLiveChatThread(supabase, thread);
  }

  return NextResponse.json(
    { configured: true, thread },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const sendSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'يرجى كتابة رسالتك أولاً.')
    .max(1500, 'الرسالة طويلة جداً (الحد الأقصى 1500 حرف).'),
  name: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  page_path: z.string().trim().max(120).optional().nullable(),
});

export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'خدمة الدعم المباشر غير متاحة مؤقتاً.' },
      { status: 503 }
    );
  }

  const caller = await resolveCallerUser(req, supabase);
  const ipHash = hashForLog(getClientIp(req));
  const rateKey = caller ? `live_chat_u:${caller.userId}` : `live_chat_ip:${ipHash}`;
  const rl = await checkRateLimit(supabase, rateKey, 18, 120, 180);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم إرسال رسائل كثيرة بسرعة. انتظر قليلاً ثم أعد المحاولة.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const parsed = sendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات الرسالة غير صالحة.' },
      { status: 400 }
    );
  }

  const cookieThreadId = readLiveChatCookie(req);
  let thread: LiveChatThread | null = null;

  if (caller) {
    thread = await findLiveChatThreadByUserId(supabase, caller.userId);
  }
  if (!thread && cookieThreadId) {
    const byCookie = await readLiveChatThread(supabase, cookieThreadId);
    if (byCookie && (!byCookie.user_id || byCookie.user_id === caller?.userId)) {
      thread = byCookie;
    }
  }

  const nowIso = new Date().toISOString();
  const providedName = parsed.data.name?.trim() || '';
  const providedPhone = parsed.data.phone?.trim() || '';
  const safePath =
    parsed.data.page_path && parsed.data.page_path.startsWith('/')
      ? parsed.data.page_path.slice(0, 120)
      : null;

  const isNewThread = !thread;
  const senderDisplayName =
    caller?.name || providedName || thread?.visitor_name || 'زائر المتجر';

  if (!thread) {
    const id = crypto.randomBytes(12).toString('base64url');
    thread = {
      id,
      user_id: caller?.userId ?? null,
      visitor_name: senderDisplayName,
      visitor_phone: caller?.phone || providedPhone || null,
      status: 'open',
      unread_for_admin: 0,
      unread_for_customer: 0,
      last_message_preview: '',
      last_message_at: nowIso,
      last_sender: 'customer',
      page_path: safePath,
      created_at: nowIso,
      updated_at: nowIso,
      messages: [],
    };
  } else {
    if (caller && !thread.user_id) thread.user_id = caller.userId;
    if (caller?.name) thread.visitor_name = caller.name;
    else if (providedName) thread.visitor_name = providedName;
    if (caller?.phone) thread.visitor_phone = caller.phone;
    else if (providedPhone) thread.visitor_phone = providedPhone;
    if (safePath) thread.page_path = safePath;
  }

  const msg = {
    id: crypto.randomUUID(),
    sender: 'customer' as const,
    sender_name: senderDisplayName,
    body: parsed.data.message,
    created_at: nowIso,
  };

  thread.messages = [...thread.messages, msg].slice(-100);
  thread.status = 'open';
  thread.unread_for_admin = (thread.unread_for_admin ?? 0) + 1;
  thread.last_message_preview = parsed.data.message.slice(0, 140);
  thread.last_message_at = nowIso;
  thread.last_sender = 'customer';
  thread.updated_at = nowIso;

  const saved = await saveLiveChatThread(supabase, thread);
  if (saved.error) {
    return NextResponse.json({ error: 'تعذر إرسال رسالتك حالياً. حاول مجدداً.' }, { status: 500 });
  }

  const snippet = parsed.data.message.slice(0, 110);
  await notifyStaff(
    supabase,
    {
      title: isNewThread
        ? `محادثة دعم مباشر جديدة — ${senderDisplayName}`
        : `رسالة جديدة من ${senderDisplayName}`,
      body: `${snippet}${parsed.data.message.length > 110 ? '...' : ''}`,
      category: 'support',
      actionHref: '/admin?tab=live-chat',
      tag: `miza-live-chat-${thread.id}`,
      insertInApp: true,
      sendPush: true,
      requireInteraction: true,
    },
    ['super_admin', 'admin', 'support']
  ).catch(() => undefined);

  const res = NextResponse.json(
    { ok: true, thread },
    { status: isNewThread ? 201 : 200, headers: { 'Cache-Control': 'no-store' } }
  );
  attachLiveChatCookie(res, thread.id);
  return res;
}
