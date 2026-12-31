import crypto from 'node:crypto';
import type { NextResponse } from 'next/server';

export const GOOGLE_STATE_COOKIE = 'zx_google_state_nonce';
const STATE_TTL_MS = 10 * 60 * 1000;
const STATE_MAX_ENTRIES = 1000;
const HANDOFF_TTL_MS = 60 * 1000;
const HANDOFF_MAX_ENTRIES = 500;

interface GoogleOAuthStateRecord {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface GoogleOAuthHandoffRecord {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  is_new_user: boolean;
  needs_profile_completion: boolean;
  user: {
    id: string;
    phone: string;
    full_name: string;
    email: string;
  };
  expiresAt: number;
}

declare global {
  var __zxGoogleOAuthStates: Map<string, GoogleOAuthStateRecord> | undefined;
  var __zxGoogleOAuthHandoffs: Map<string, GoogleOAuthHandoffRecord> | undefined;
}

function getStateStore(): Map<string, GoogleOAuthStateRecord> {
  if (!globalThis.__zxGoogleOAuthStates) {
    globalThis.__zxGoogleOAuthStates = new Map();
  }
  return globalThis.__zxGoogleOAuthStates;
}

function getHandoffStore(): Map<string, GoogleOAuthHandoffRecord> {
  if (!globalThis.__zxGoogleOAuthHandoffs) {
    globalThis.__zxGoogleOAuthHandoffs = new Map();
  }
  return globalThis.__zxGoogleOAuthHandoffs;
}

function sweepExpired<T extends { expiresAt: number }>(
  map: Map<string, T>,
  maxEntries: number
): void {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) {
      map.delete(k);
    }
  }
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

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

export function getGoogleAppUrl(): string {
  const raw =
    process.env.APP_URL?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    'http://localhost:3000';
  const candidate = raw && raw !== 'MY_APP_URL' && /^https?:\/\//i.test(raw)
    ? raw
    : 'http://localhost:3000';
  return candidate.replace(/\/+$/, '');
}

export function getGoogleRedirectUri(): string {
  return `${getGoogleAppUrl()}/auth/callback`;
}

export function buildGoogleStateCookieHeader(value: string, maxAgeSeconds: number): string {
  // Intentionally omit Partitioned so the top-level OAuth popup and opener share the state cookie cleanly.
  return `${GOOGLE_STATE_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=None; Path=/auth/callback; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}

export function clearGoogleStateCookie(res: NextResponse): void {
  res.headers.append('Set-Cookie', buildGoogleStateCookieHeader('', 0));
}

export function createGoogleOAuthState(): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const store = getStateStore();
  sweepExpired(store, STATE_MAX_ENTRIES);

  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  store.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeGoogleOAuthState(
  state: string | null | undefined,
  cookieNonce: string | null | undefined
): { codeVerifier: string } | null {
  if (!state || !cookieNonce) return null;

  const store = getStateStore();
  const record = store.get(state);
  store.delete(state);

  if (!record || record.expiresAt <= Date.now()) {
    return null;
  }

  const providedHash = sha256Hex(cookieNonce);
  if (!safeDigestEqual(record.nonceHash, providedHash)) {
    return null;
  }

  return { codeVerifier: record.codeVerifier };
}

export function createGoogleOAuthHandoff(
  payload: Omit<GoogleOAuthHandoffRecord, 'expiresAt'>
): string {
  const store = getHandoffStore();
  sweepExpired(store, HANDOFF_MAX_ENTRIES);

  const handoff = crypto.randomBytes(32).toString('base64url');
  store.set(handoff, {
    ...payload,
    expiresAt: Date.now() + HANDOFF_TTL_MS,
  });
  return handoff;
}

export function consumeGoogleOAuthHandoff(
  handoff: string | null | undefined
): Omit<GoogleOAuthHandoffRecord, 'expiresAt'> | null {
  if (!handoff || handoff.length < 20 || handoff.length > 128) return null;

  const store = getHandoffStore();
  const record = store.get(handoff);
  store.delete(handoff);

  if (!record || record.expiresAt <= Date.now()) {
    return null;
  }

  const { expiresAt: _unused, ...rest } = record;
  void _unused;
  return rest;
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
