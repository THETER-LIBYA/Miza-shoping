import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { extractBearerOrCookieToken } from './session-cookies';

const memoryRateBuckets = new Map<string, { hits: number; resetAt: number; blockedUntil: number }>();

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return (req.headers.get('x-real-ip') || 'unknown').slice(0, 64);
}

export function hashForLog(value: string): string {
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(0, 16) || 'zarnix-log-salt';
  return crypto.createHash('sha256').update(`${salt}:${value}`).digest('hex').slice(0, 24);
}

export function getExpectedHosts(req: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const xFwdHost = req.headers.get('x-forwarded-host');
  const host = req.headers.get('host');
  if (xFwdHost) xFwdHost.split(',').forEach((h) => hosts.add(h.trim().toLowerCase()));
  if (host) hosts.add(host.trim().toLowerCase());
  const appUrl = process.env.APP_BASE_URL || process.env.APP_URL;
  if (appUrl && appUrl.startsWith('http')) {
    try {
      hosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // ignore invalid env URL
    }
  }
  return hosts;
}

export function verifySameOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers.get('x-requested-with') === 'ZarnixStore') return true;

  const allowedHosts = getExpectedHosts(req);
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host.toLowerCase());
    } catch {
      return false;
    }
  }
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }
  if (req.headers.get('authorization')?.startsWith('Bearer ')) return true;
  return false;
}

export function isSafeRelativeOrHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function checkRateLimit(
  supabase: SupabaseClient | null,
  bucketKey: string,
  maxHits: number,
  windowSeconds: number,
  blockSeconds = 300
): Promise<{ allowed: boolean; retryAfter: number }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('check_rate_limit', {
      p_bucket_key: bucketKey,
      p_max_hits: maxHits,
      p_window_seconds: windowSeconds,
      p_block_seconds: blockSeconds,
    });
    if (!error && data && typeof data === 'object') {
      const res = data as { allowed?: boolean; retry_after?: number };
      return {
        allowed: Boolean(res.allowed),
        retryAfter: Number(res.retry_after ?? 60),
      };
    }
  }

  const now = Date.now();
  const existing = memoryRateBuckets.get(bucketKey);
  if (existing && existing.blockedUntil > now) {
    return { allowed: false, retryAfter: Math.ceil((existing.blockedUntil - now) / 1000) };
  }
  if (!existing || existing.resetAt < now) {
    memoryRateBuckets.set(bucketKey, { hits: 1, resetAt: now + windowSeconds * 1000, blockedUntil: 0 });
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.hits >= maxHits) {
    existing.blockedUntil = now + blockSeconds * 1000;
    memoryRateBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfter: blockSeconds };
  }
  existing.hits += 1;
  memoryRateBuckets.set(bucketKey, existing);
  return { allowed: true, retryAfter: 0 };
}

export async function logSecurityEvent(
  supabase: SupabaseClient | null,
  req: NextRequest | null,
  entry: {
    user_id?: string | null;
    event_type: string;
    severity?: 'info' | 'warning' | 'critical';
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  if (!supabase) return;
  try {
    const ipHash = req ? hashForLog(getClientIp(req)) : null;
    const ua = req ? (req.headers.get('user-agent') || '').slice(0, 240) : null;
    await supabase.from('security_events').insert({
      user_id: entry.user_id ?? null,
      event_type: entry.event_type,
      severity: entry.severity ?? 'info',
      ip_hash: ipHash,
      user_agent: ua,
      metadata: entry.metadata ?? {},
    });
  } catch {
    // Graceful when migration 0005 not yet executed
  }
}

export interface AuthUserResult {
  supabase: SupabaseClient;
  userId: string;
  phone: string | null;
  email: string | null;
  token: string;
  authSource: 'header' | 'cookie';
}

export async function requireAuthenticatedUser(
  req: NextRequest,
  opts?: { requireSameOrigin?: boolean }
): Promise<AuthUserResult | NextResponse> {
  if (opts?.requireSameOrigin !== false && !verifySameOrigin(req)) {
    return NextResponse.json(
      { error: 'تم رفض الطلب لحماية الجلسة (تحقق المصدر غير صالح).' },
      { status: 403 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'قاعدة البيانات Supabase غير متصلة بعد.', configured: false },
      { status: 503 }
    );
  }

  const { token, source } = extractBearerOrCookieToken(req);
  if (!token || !source) {
    return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً.' }, { status: 401 });
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData.user) {
    return NextResponse.json({ error: 'جلسة الدخول غير صالحة أو منتهية.' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('is_blocked')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profile?.is_blocked) {
    await logSecurityEvent(supabase, req, {
      user_id: userData.user.id,
      event_type: 'blocked_user_access_attempt',
      severity: 'warning',
      metadata: { path: req.nextUrl.pathname },
    });
    return NextResponse.json(
      { error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.', code: 'ACCOUNT_BLOCKED' },
      { status: 403 }
    );
  }

  return {
    supabase,
    userId: userData.user.id,
    phone: userData.user.phone ?? null,
    email: userData.user.email ?? null,
    token,
    authSource: source,
  };
}
