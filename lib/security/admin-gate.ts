import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { buildAuthCookieHeader, readCookieFromRequest } from './session-cookies';
import { safeTimingEqual } from './guards';

export const ADMIN_GATE_COOKIE = 'zx_admin_gate';
const ADMIN_GATE_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const globalForAdminGate = globalThis as typeof globalThis & { __mizaAdminGateSecret?: string };

function getSigningSecret(): string {
  const parts = [
    process.env.ADMIN_GATE_SECRET?.trim(),
    process.env.STEP_UP_SIGNING_SECRET?.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    process.env.ADMIN_PASSCODE?.trim(),
  ].filter((v): v is string => Boolean(v && v.length > 0));

  if (parts.length > 0) {
    return crypto.createHash('sha256').update(`miza_gate:${parts.join('|')}`).digest('hex');
  }

  if (!globalForAdminGate.__mizaAdminGateSecret) {
    globalForAdminGate.__mizaAdminGateSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAdminGate.__mizaAdminGateSecret;
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
}

export function isAdminPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE?.trim());
}

export function verifyAdminPasscode(candidate: string): boolean {
  const expected = process.env.ADMIN_PASSCODE?.trim();
  if (!expected) return false;
  const hashA = crypto.createHash('sha256').update(candidate.trim()).digest('hex');
  const hashB = crypto.createHash('sha256').update(expected).digest('hex');
  return safeTimingEqual(hashA, hashB);
}

export function attachAdminGateCookie(res: NextResponse): void {
  const payload = {
    gate: 'miza_admin',
    exp: Math.floor(Date.now() / 1000) + ADMIN_GATE_TTL_SECONDS,
    n: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const token = `${payloadB64}.${signPayload(payloadB64)}`;
  res.headers.append('Set-Cookie', buildAuthCookieHeader(ADMIN_GATE_COOKIE, token, ADMIN_GATE_TTL_SECONDS));
}

export function clearAdminGateCookie(res: NextResponse): void {
  res.headers.append('Set-Cookie', buildAuthCookieHeader(ADMIN_GATE_COOKIE, '', 0));
}

export function hasValidAdminGate(req: NextRequest): boolean {
  if (!isAdminPasscodeConfigured()) return false;
  const raw = readCookieFromRequest(req, ADMIN_GATE_COOKIE);
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  if (!safeTimingEqual(sig, signPayload(payloadB64))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      gate?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed.gate === 'miza_admin' && typeof parsed.exp === 'number' && parsed.exp > nowSec;
  } catch {
    return false;
  }
}
