import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextResponse } from 'next/server';

export const GOOGLE_STATE_COOKIE = 'zx_google_state_nonce';
const STATE_TTL_SECONDS = 10 * 60;
const HANDOFF_TTL_SECONDS = 60;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeDigestEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getGoogleClientCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function getGoogleAppUrl(): string | null {
  const candidates = [process.env.APP_URL, process.env.APP_BASE_URL];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        // Never allow silent localhost fallback in production deployments (e.g. Vercel).
        if (
          process.env.NODE_ENV === 'production' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
        ) {
          continue;
        }
        return parsed.origin.replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid URL candidate
    }
  }

  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return 'http://localhost:3000';
}

export function getGoogleRedirectUri(): string | null {
  const base = getGoogleAppUrl();
  if (!base) return null;
  return `${base}/auth/callback`;
}

export function buildGoogleStateCookieHeader(value: string, maxAgeSeconds: number): string {
  // Intentionally omit Partitioned so the top-level OAuth popup and opener share the state cookie cleanly.
  return `${GOOGLE_STATE_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=None; Path=/auth/callback; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}

export function clearGoogleStateCookie(res: NextResponse): void {
  res.headers.append('Set-Cookie', buildGoogleStateCookieHeader('', 0));
}

/**
 * Persists a single-use CSRF state + PKCE verifier inside the RLS-locked `public.auth_challenges` table
 * so Vercel Serverless / multi-instance deployments share state reliably without in-memory Maps.
 */
export async function createGoogleOAuthState(
  supabaseAdmin: SupabaseClient,
  ipHash: string | null
): Promise<
  | { ok: true; state: string; nonce: string; codeChallenge: string }
  | { ok: false; error: string }
> {
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  const stateHash = sha256Hex(state);
  const nonceHash = sha256Hex(nonce);
  const challenge = `oauth_state:${stateHash}:${nonceHash}:${codeVerifier}`;
  const expiresAt = new Date(Date.now() + STATE_TTL_SECONDS * 1000).toISOString();

  const { error } = await supabaseAdmin.from('auth_challenges').insert({
    user_id: null,
    challenge,
    purpose: 'login',
    ip_hash: ipHash,
    expires_at: expiresAt,
    consumed_at: null,
  });

  if (error) {
    return {
      ok: false,
      error: 'تعذر تجهيز جلسة التحقق مع Google حالياً. يرجى المحاولة لاحقاً.',
    };
  }

  return { ok: true, state, nonce, codeChallenge };
}

/**
 * Atomically consumes a Google OAuth state row (`consumed_at IS NULL`) to block concurrent replay attacks.
 */
export async function consumeGoogleOAuthState(
  supabaseAdmin: SupabaseClient,
  state: string | null | undefined,
  cookieNonce: string | null | undefined
): Promise<{ codeVerifier: string } | null> {
  if (!state || !cookieNonce || state.length < 16 || state.length > 128) return null;

  const stateHash = sha256Hex(state);
  const nowIso = new Date().toISOString();

  const { data: row, error } = await supabaseAdmin
    .from('auth_challenges')
    .update({ consumed_at: nowIso })
    .eq('purpose', 'login')
    .like('challenge', `oauth_state:${stateHash}:%`)
    .is('consumed_at', null)
    .select('id, challenge, expires_at')
    .maybeSingle();

  if (error || !row || typeof row.challenge !== 'string') {
    return null;
  }

  const expiresMs = new Date(row.expires_at).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return null;
  }

  const parts = row.challenge.split(':');
  if (parts.length !== 4 || parts[0] !== 'oauth_state') {
    return null;
  }
  const [, storedStateHash, storedNonceHash, codeVerifier] = parts;
  if (!storedStateHash || !storedNonceHash || !codeVerifier) {
    return null;
  }
  if (!safeDigestEqual(storedStateHash, stateHash)) {
    return null;
  }

  const providedNonceHash = sha256Hex(cookieNonce);
  if (!safeDigestEqual(storedNonceHash, providedNonceHash)) {
    return null;
  }

  return { codeVerifier };
}

/**
 * Stores ONLY a short-lived hashed single-use handoff bound to `user_id` (60s TTL).
 * Zero access tokens or refresh tokens are ever written to `auth_challenges`.
 */
export async function createGoogleOAuthHandoff(
  supabaseAdmin: SupabaseClient,
  params: {
    userId: string;
    isNewUser: boolean;
    needsProfileCompletion: boolean;
    ipHash: string | null;
  }
): Promise<string | null> {
  const handoff = crypto.randomBytes(32).toString('base64url');
  const handoffHash = sha256Hex(handoff);
  const challenge = `oauth_handoff:${handoffHash}:${params.isNewUser ? '1' : '0'}:${params.needsProfileCompletion ? '1' : '0'}`;
  const expiresAt = new Date(Date.now() + HANDOFF_TTL_SECONDS * 1000).toISOString();

  const { error } = await supabaseAdmin.from('auth_challenges').insert({
    user_id: params.userId,
    challenge,
    purpose: 'login',
    ip_hash: params.ipHash,
    expires_at: expiresAt,
    consumed_at: null,
  });

  if (error) return null;
  return handoff;
}

export async function consumeGoogleOAuthHandoff(
  supabaseAdmin: SupabaseClient,
  handoff: string | null | undefined
): Promise<{
  userId: string;
  isNewUser: boolean;
  needsProfileCompletion: boolean;
} | null> {
  if (!handoff || handoff.length < 20 || handoff.length > 128) return null;

  const handoffHash = sha256Hex(handoff);
  const nowIso = new Date().toISOString();

  const { data: row, error } = await supabaseAdmin
    .from('auth_challenges')
    .update({ consumed_at: nowIso })
    .eq('purpose', 'login')
    .like('challenge', `oauth_handoff:${handoffHash}:%`)
    .is('consumed_at', null)
    .select('id, user_id, challenge, expires_at')
    .maybeSingle();

  if (error || !row || !row.user_id || typeof row.challenge !== 'string') {
    return null;
  }

  const expiresMs = new Date(row.expires_at).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return null;
  }

  const parts = row.challenge.split(':');
  if (parts.length !== 4 || parts[0] !== 'oauth_handoff') {
    return null;
  }
  const [, storedHash, isNewFlag, needsProfileFlag] = parts;
  if (!storedHash || !safeDigestEqual(storedHash, handoffHash)) {
    return null;
  }

  return {
    userId: String(row.user_id),
    isNewUser: isNewFlag === '1',
    needsProfileCompletion: needsProfileFlag === '1',
  };
}

export type GoogleCallbackPayload =
  | { type: 'GOOGLE_OAUTH_SUCCESS'; handoff: string }
  | { type: 'GOOGLE_OAUTH_ERROR'; error: string };

export function renderGoogleCallbackHtml(payload: GoogleCallbackPayload): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const isSuccess = payload.type === 'GOOGLE_OAUTH_SUCCESS';
  const heading = isSuccess
    ? 'تم تسجيل الدخول بنجاح'
    : 'تعذر إكمال تسجيل الدخول';
  const sub = isSuccess
    ? 'يمكنك إغلاق هذه النافذة الآن، سيتم تحويلك تلقائياً إلى ميزا شوب.'
    : payload.error;

  const escapedHeading = heading
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const escapedSub = sub
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>MIZA - ميزا شوب</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F1FD;font-family:system-ui,-apple-system,sans-serif;color:#17183F;padding:24px;text-align:center}
    .card{max-width:360px;width:100%;background:#fff;border-radius:24px;padding:28px 24px;box-shadow:0 16px 40px rgba(79,32,199,.12);border:1px solid rgba(112,43,232,.12)}
    h1{margin:0 0 8px;font-size:18px;font-weight:800}
    p{margin:0;font-size:13px;line-height:1.7;color:#656583}
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapedHeading}</h1>
    <p>${escapedSub}</p>
  </div>
  <script>
    (function () {
      var payload = ${safeJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          window.setTimeout(function () { window.close(); }, 250);
          return;
        }
      } catch (e) {}
      if (payload.type === 'GOOGLE_OAUTH_SUCCESS') {
        window.location.replace('/');
      }
    })();
  </script>
</body>
</html>`;
}
