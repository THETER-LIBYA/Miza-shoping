import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { buildAuthCookieHeader, readCookieFromRequest } from '@/lib/security/session-cookies';
import { safeTimingEqual } from '@/lib/security/guards';

export const LIVE_CHAT_PREFIX = 'live_chat_';
export const LIVE_CHAT_COOKIE = 'zx_live_chat';
const LIVE_CHAT_COOKIE_TTL = 60 * 60 * 24 * 30; // 30 days
const MAX_MESSAGES_PER_THREAD = 100;

export interface LiveChatMessage {
  id: string;
  sender: 'customer' | 'staff';
  sender_name: string;
  body: string;
  created_at: string;
}

export interface LiveChatThread {
  id: string;
  user_id: string | null;
  visitor_name: string;
  visitor_phone: string | null;
  status: 'open' | 'closed';
  unread_for_admin: number;
  unread_for_customer: number;
  last_message_preview: string;
  last_message_at: string;
  last_sender: 'customer' | 'staff';
  page_path: string | null;
  created_at: string;
  updated_at: string;
  messages: LiveChatMessage[];
}

export type LiveChatThreadSummary = Omit<LiveChatThread, 'messages'> & {
  messages_count: number;
};

const globalForLiveChat = globalThis as typeof globalThis & { __mizaLiveChatSecret?: string };

function getSigningSecret(): string {
  const parts = [
    process.env.ADMIN_GATE_SECRET?.trim(),
    process.env.STEP_UP_SIGNING_SECRET?.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  ].filter((v): v is string => Boolean(v && v.length > 0));

  if (parts.length > 0) {
    return crypto.createHash('sha256').update(`miza_live_chat:${parts.join('|')}`).digest('hex');
  }
  if (!globalForLiveChat.__mizaLiveChatSecret) {
    globalForLiveChat.__mizaLiveChatSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForLiveChat.__mizaLiveChatSecret;
}

function signThreadId(threadId: string): string {
  return crypto.createHmac('sha256', getSigningSecret()).update(threadId).digest('base64url');
}

export function attachLiveChatCookie(res: NextResponse, threadId: string): void {
  const token = `${threadId}.${signThreadId(threadId)}`;
  res.headers.append('Set-Cookie', buildAuthCookieHeader(LIVE_CHAT_COOKIE, token, LIVE_CHAT_COOKIE_TTL));
}

export function readLiveChatCookie(req: NextRequest): string | null {
  const raw = readCookieFromRequest(req, LIVE_CHAT_COOKIE);
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [threadId, sig] = parts;
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(threadId)) return null;
  if (!safeTimingEqual(sig, signThreadId(threadId))) return null;
  return threadId;
}

export function liveChatKey(id: string): string {
  return `${LIVE_CHAT_PREFIX}${id}`;
}

export function normalizeLiveChatThread(raw: unknown): LiveChatThread | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  if (!id) return null;

  const messages: LiveChatMessage[] = Array.isArray(o.messages)
    ? o.messages
        .map((m) => {
          if (!m || typeof m !== 'object') return null;
          const item = m as Record<string, unknown>;
          const body = typeof item.body === 'string' ? item.body.trim().slice(0, 2000) : '';
          if (!body) return null;
          return {
            id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
            sender: item.sender === 'staff' ? 'staff' : 'customer',
            sender_name:
              typeof item.sender_name === 'string' && item.sender_name.trim()
                ? item.sender_name.trim().slice(0, 80)
                : item.sender === 'staff'
                  ? 'فريق الدعم'
                  : 'زائر',
            body,
            created_at:
              typeof item.created_at === 'string' ? item.created_at : new Date().toISOString(),
          };
        })
        .filter((m): m is LiveChatMessage => Boolean(m))
        .slice(-MAX_MESSAGES_PER_THREAD)
    : [];

  const now = new Date().toISOString();
  const lastMsg = messages[messages.length - 1];

  return {
    id,
    user_id: typeof o.user_id === 'string' && o.user_id.trim() ? o.user_id.trim() : null,
    visitor_name:
      typeof o.visitor_name === 'string' && o.visitor_name.trim()
        ? o.visitor_name.trim().slice(0, 80)
        : 'زائر المتجر',
    visitor_phone:
      typeof o.visitor_phone === 'string' && o.visitor_phone.trim()
        ? o.visitor_phone.trim().slice(0, 32)
        : null,
    status: o.status === 'closed' ? 'closed' : 'open',
    unread_for_admin: Number.isFinite(Number(o.unread_for_admin))
      ? Math.max(0, Math.floor(Number(o.unread_for_admin)))
      : 0,
    unread_for_customer: Number.isFinite(Number(o.unread_for_customer))
      ? Math.max(0, Math.floor(Number(o.unread_for_customer)))
      : 0,
    last_message_preview:
      typeof o.last_message_preview === 'string' && o.last_message_preview.trim()
        ? o.last_message_preview.trim().slice(0, 140)
        : lastMsg?.body.slice(0, 140) || '',
    last_message_at:
      typeof o.last_message_at === 'string' ? o.last_message_at : lastMsg?.created_at || now,
    last_sender: o.last_sender === 'staff' ? 'staff' : 'customer',
    page_path:
      typeof o.page_path === 'string' && o.page_path.trim().startsWith('/')
        ? o.page_path.trim().slice(0, 120)
        : null,
    created_at: typeof o.created_at === 'string' ? o.created_at : now,
    updated_at: typeof o.updated_at === 'string' ? o.updated_at : now,
    messages,
  };
}

export async function readLiveChatThread(
  supabase: SupabaseClient,
  id: string
): Promise<LiveChatThread | null> {
  const db = getSupabaseAdminClient() ?? supabase;
  const { data } = await db
    .from('app_settings')
    .select('value')
    .eq('key', liveChatKey(id))
    .maybeSingle();
  return normalizeLiveChatThread(data?.value);
}

export async function findLiveChatThreadByUserId(
  supabase: SupabaseClient,
  userId: string
): Promise<LiveChatThread | null> {
  const db = getSupabaseAdminClient() ?? supabase;
  const { data } = await db
    .from('app_settings')
    .select('value, updated_at')
    .like('key', `${LIVE_CHAT_PREFIX}%`)
    .filter('value->>user_id', 'eq', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return normalizeLiveChatThread(data?.value);
}

export async function saveLiveChatThread(
  supabase: SupabaseClient,
  thread: LiveChatThread
): Promise<{ error: string | null }> {
  const db = getSupabaseAdminClient() ?? supabase;
  const trimmed: LiveChatThread = {
    ...thread,
    messages: thread.messages.slice(-MAX_MESSAGES_PER_THREAD),
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('app_settings').upsert(
    {
      key: liveChatKey(trimmed.id),
      value: trimmed,
      updated_at: trimmed.updated_at,
    },
    { onConflict: 'key' }
  );
  return { error: error ? error.message : null };
}

export async function listLiveChatThreads(
  supabase: SupabaseClient,
  limit = 150
): Promise<LiveChatThread[]> {
  const db = getSupabaseAdminClient() ?? supabase;
  const { data } = await db
    .from('app_settings')
    .select('value, updated_at')
    .like('key', `${LIVE_CHAT_PREFIX}%`)
    .order('updated_at', { ascending: false })
    .limit(limit);

  return (data ?? [])
    .map((row) => normalizeLiveChatThread(row.value))
    .filter((t): t is LiveChatThread => Boolean(t))
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}

export function toThreadSummary(thread: LiveChatThread): LiveChatThreadSummary {
  const { messages, ...rest } = thread;
  return {
    ...rest,
    messages_count: messages.length,
  };
}
