import crypto from 'node:crypto';
import type { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';

export const ACCESS_COOKIE_NAME = 'zx_at';
export const REFRESH_COOKIE_NAME = 'zx_rt';

const COOKIE_ATTRS = 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/';

export function buildAuthCookieHeader(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${encodeURIComponent(value)}; ${COOKIE_ATTRS}; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}

export function attachSessionCookies(
  res: NextResponse,
  session: { access_token: string; refresh_token: string; expires_in?: number }
): void {
  const accessMaxAge = session.expires_in && session.expires_in > 0 ? session.expires_in : 3600;
  const refreshMaxAge = 60 * 60 * 24 * 30;
  res.headers.append('Set-Cookie', buildAuthCookieHeader(ACCESS_COOKIE_NAME, session.access_token, accessMaxAge));
  res.headers.append('Set-Cookie', buildAuthCookieHeader(REFRESH_COOKIE_NAME, session.refresh_token, refreshMaxAge));
}

export function clearSessionCookies(res: NextResponse): void {
  res.headers.append('Set-Cookie', buildAuthCookieHeader(ACCESS_COOKIE_NAME, '', 0));
  res.headers.append('Set-Cookie', buildAuthCookieHeader(REFRESH_COOKIE_NAME, '', 0));
  res.headers.append('Set-Cookie', buildAuthCookieHeader('zx_stepup', '', 0));
}

export function readCookieFromRequest(req: NextRequest, name: string): string | null {
  const raw = req.cookies.get(name)?.value;
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function extractBearerOrCookieToken(req: NextRequest): {
  token: string | null;
  source: 'header' | 'cookie' | null;
} {
  const authHeader = req.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'header' };
  }
  const cookieToken = readCookieFromRequest(req, ACCESS_COOKIE_NAME);
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return { token: null, source: null };
}

export function generateSessionNonce(): string {
  return crypto.randomBytes(24).toString('base64url');
}
