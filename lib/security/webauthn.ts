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
}

export function getRelyingPartyConfig(req: NextRequest): RelyingPartyConfig {
  const rpName = process.env.WEBAUTHN_RP_NAME?.trim() || 'MIZA - ميزا شوب';
  const envOrigin = process.env.WEBAUTHN_ORIGIN?.trim();
  const envRpId = process.env.WEBAUTHN_RP_ID?.trim();
  if (envOrigin && envRpId) return { rpName, rpID: envRpId, origin: envOrigin };

  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    (req.nextUrl.protocol === 'https:' ? 'https' : 'http');
  const rawHost =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    req.nextUrl.host;
  const hostname = rawHost.split(':')[0].toLowerCase();
  return { rpName, rpID: envRpId || hostname, origin: envOrigin || `${proto}://${rawHost}` };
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
