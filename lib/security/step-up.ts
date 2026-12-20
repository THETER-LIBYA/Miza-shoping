import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { buildAuthCookieHeader, readCookieFromRequest } from './session-cookies';
import { safeTimingEqual } from './guards';

export type StepUpPurpose = 'wallet' | 'admin' | 'security';

const STEP_UP_COOKIE = 'zx_stepup';
const STEP_UP_TTL_SECONDS = 5 * 60;

const globalForStepUp = globalThis as typeof globalThis & { __zxStepUpSecret?: string };

function getSigningSecret(): string {
  const envSecret = process.env.STEP_UP_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (!globalForStepUp.__zxStepUpSecret) {
    globalForStepUp.__zxStepUpSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForStepUp.__zxStepUpSecret;
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
}

export function attachStepUpCookie(res: NextResponse, userId: string, purpose: StepUpPurpose): void {
  const payload = {
    uid: userId,
    purpose,
    exp: Math.floor(Date.now() / 1000) + STEP_UP_TTL_SECONDS,
    n: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const token = `${payloadB64}.${signPayload(payloadB64)}`;
  res.headers.append('Set-Cookie', buildAuthCookieHeader(STEP_UP_COOKIE, token, STEP_UP_TTL_SECONDS));
}

export function hasValidStepUp(req: NextRequest, userId: string, purpose: StepUpPurpose): boolean {
  const raw = readCookieFromRequest(req, STEP_UP_COOKIE);
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  if (!safeTimingEqual(sig, signPayload(payloadB64))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      purpose?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed.uid === userId && parsed.purpose === purpose && typeof parsed.exp === 'number' && parsed.exp > nowSec;
  } catch {
    return false;
  }
}
