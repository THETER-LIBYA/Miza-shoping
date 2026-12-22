import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getClientIp, hashForLog } from './guards';

export type ChallengePurpose =
  | 'register'
  | 'login'
  | 'step_up_wallet'
  | 'step_up_admin'
  | 'step_up_security';

export interface RelyingPartyConfig {
  rpName: string;
  rpID: string;
  origin: string;
  expectedOrigins: string[];
}

function normalizeOrigin(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeRpId(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).hostname.replace(/^\.+|\.+$/g, '');
    }
  } catch {
    // fallback to string cleanup
  }
  return trimmed.split('/')[0].split(':')[0].replace(/^\.+|\.+$/g, '') || null;
}

function isHostWithinRpId(hostname: string, rpID: string): boolean {
  const h = hostname.toLowerCase();
  const r = rpID.toLowerCase();
  return h === r || h.endsWith(`.${r}`);
}

export function getRelyingPartyConfig(req: NextRequest): RelyingPartyConfig {
  const rpName = process.env.WEBAUTHN_RP_NAME?.trim() || 'MIZA - ميزا شوب';
  const envOrigin = normalizeOrigin(process.env.WEBAUTHN_ORIGIN);
  const envRpId = normalizeRpId(process.env.WEBAUTHN_RP_ID);

  const protoRaw =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() ||
    (req.nextUrl.protocol === 'https:' ? 'https' : 'http');
  const proto = protoRaw === 'https' ? 'https' : 'http';
  const rawHost = (
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    req.nextUrl.host
  ).toLowerCase();
  const reqHostname = rawHost.split(':')[0];
  const reqOrigin = normalizeOrigin(`${proto}://${rawHost}`);

  const envOriginHostname = envOrigin ? new URL(envOrigin).hostname : null;
  const rpID = envRpId || (envOriginHostname ? envOriginHostname.replace(/^www\./, '') : reqHostname);

  const originSet = new Set<string>();
  if (envOrigin) {
    originSet.add(envOrigin);
    try {
      const u = new URL(envOrigin);
      if (u.protocol === 'https:' && isHostWithinRpId(u.hostname, rpID)) {
        const altHost = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
        if (isHostWithinRpId(altHost, rpID)) {
          originSet.add(`${u.protocol}//${altHost}${u.port ? `:${u.port}` : ''}`.toLowerCase());
        }
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (reqOrigin && isHostWithinRpId(reqHostname, rpID)) {
    originSet.add(reqOrigin);
  }

  if (originSet.size === 0 && reqOrigin) {
    originSet.add(reqOrigin);
  }

  const origin = envOrigin || reqOrigin || `https://${rpID}`;
  return {
    rpName,
    rpID,
    origin,
    expectedOrigins: Array.from(originSet),
  };
}

export async function saveChallenge(
  supabase: SupabaseClient,
  req: NextRequest,
  opts: { userId: string | null; challenge: string; purpose: ChallengePurpose; ttlSeconds?: number }
): Promise<boolean> {
  const expiresAt = new Date(Date.now() + (opts.ttlSeconds ?? 180) * 1000).toISOString();
  const { error } = await supabase.from('auth_challenges').insert({
    user_id: opts.userId,
    challenge: opts.challenge,
    purpose: opts.purpose,
    ip_hash: hashForLog(getClientIp(req)),
    expires_at: expiresAt,
  });
  return !error;
}

export async function consumeChallenge(
  supabase: SupabaseClient,
  challenge: string,
  purpose: ChallengePurpose,
  userId?: string | null
): Promise<{ id: string; user_id: string | null } | null> {
  const nowIso = new Date().toISOString();
  let query = supabase
    .from('auth_challenges')
    .select('id, user_id, expires_at, consumed_at')
    .eq('challenge', challenge)
    .eq('purpose', purpose)
    .is('consumed_at', null)
    .gt('expires_at', nowIso);

  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;

  const { data: updated, error: updateErr } = await supabase
    .from('auth_challenges')
    .update({ consumed_at: nowIso })
    .eq('id', data.id)
    .is('consumed_at', null)
    .select('id, user_id')
    .maybeSingle();

  if (updateErr || !updated) return null;
  return updated as { id: string; user_id: string | null };
}
