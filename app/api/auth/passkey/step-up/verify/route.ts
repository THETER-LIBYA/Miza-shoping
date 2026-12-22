import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, AuthenticatorTransport } from '@simplewebauthn/server';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { attachStepUpCookie, type StepUpPurpose } from '@/lib/security/step-up';
import { consumeChallenge, getRelyingPartyConfig, type ChallengePurpose } from '@/lib/security/webauthn';

const PURPOSE_MAP: Record<StepUpPurpose, ChallengePurpose> = {
  wallet: 'step_up_wallet',
  admin: 'step_up_admin',
  security: 'step_up_security',
};

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `pk_step_ver:${auth.userId}`, 15, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز محاولات التحقق بالبصمة مؤقتاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    response?: AuthenticationResponseJSON;
    purpose?: StepUpPurpose;
    challenge?: string;
  } | null;

  const purpose: StepUpPurpose =
    body?.purpose && body.purpose in PURPOSE_MAP ? body.purpose : 'wallet';
  const authResponse = body?.response;

  if (!authResponse?.id || !authResponse?.response?.clientDataJSON) {
    return NextResponse.json({ error: 'بيانات البصمة غير مكتملة.' }, { status: 400 });
  }

  let clientChallenge = body?.challenge || '';
  if (!clientChallenge) {
    try {
      const decoded = JSON.parse(
        Buffer.from(authResponse.response.clientDataJSON, 'base64url').toString('utf8')
      ) as { challenge?: string };
      clientChallenge = decoded.challenge || '';
    } catch {
      return NextResponse.json({ error: 'بيانات التحدي غير صالحة.' }, { status: 400 });
    }
  }

  const consumed = await consumeChallenge(auth.supabase, clientChallenge, PURPOSE_MAP[purpose], auth.userId);
  if (!consumed) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_step_up_invalid_challenge',
      severity: 'warning',
      metadata: { purpose },
    });
    return NextResponse.json({ error: 'انتهت صلاحية التحدي أو تم استخدامه.' }, { status: 400 });
  }

  const { data: passkey } = await auth.supabase
    .from('user_passkeys')
    .select('id, credential_id, public_key, counter, transports')
    .eq('user_id', auth.userId)
    .eq('credential_id', authResponse.id)
    .is('revoked_at', null)
    .maybeSingle();

  if (!passkey) {
    return NextResponse.json({ error: 'هذا الجهاز غير مرتبط بحسابك.' }, { status: 403 });
  }

  const { rpID, expectedOrigins } = getRelyingPartyConfig(req);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: authResponse,
      expectedChallenge: clientChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credential_id as string,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key as string, 'base64url')),
        counter: Number(passkey.counter ?? 0),
        transports: Array.isArray(passkey.transports)
          ? (passkey.transports as AuthenticatorTransport[])
          : undefined,
      },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown';
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_step_up_verify_failed',
      severity: 'warning',
      metadata: { purpose, reason, rpID, expectedOrigins },
    });
    const isOriginIssue = /origin|rpid|rp id/i.test(reason);
    return NextResponse.json(
      {
        error: isOriginIssue
          ? 'نطاق الموقع غير مطابق لمفتاح البصمة المسجل.'
          : 'فشل التحقق من البصمة.',
      },
      { status: 401 }
    );
  }

  if (!verification.verified) {
    return NextResponse.json({ error: 'لم تنجح مطابقة البصمة.' }, { status: 401 });
  }

  const newCounter = verification.authenticationInfo.newCounter;
  const oldCounter = Number(passkey.counter ?? 0);
  if (oldCounter > 0 && newCounter > 0 && newCounter <= oldCounter) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_step_up_replay_alert',
      severity: 'critical',
      metadata: { purpose, passkey_id: passkey.id },
    });
    return NextResponse.json({ error: 'تم رصد نشاط غير طبيعي لمفتاح البصمة.' }, { status: 403 });
  }

  await Promise.all([
    auth.supabase
      .from('user_passkeys')
      .update({ counter: newCounter, last_used_at: new Date().toISOString() })
      .eq('id', passkey.id),
    logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_step_up_verified',
      severity: 'info',
      metadata: { purpose, passkey_id: passkey.id },
    }),
  ]);

  const res = NextResponse.json({ verified: true, purpose, expiresIn: 300 });
  attachStepUpCookie(res, auth.userId, purpose);
  return res;
}
