import { NextRequest, NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import type { AuthenticatorTransport } from '@simplewebauthn/server';
import { checkRateLimit, requireAuthenticatedUser } from '@/lib/security/guards';
import type { StepUpPurpose } from '@/lib/security/step-up';
import { getRelyingPartyConfig, saveChallenge, type ChallengePurpose } from '@/lib/security/webauthn';

const PURPOSE_MAP: Record<StepUpPurpose, ChallengePurpose> = {
  wallet: 'step_up_wallet',
  admin: 'step_up_admin',
  security: 'step_up_security',
};

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `pk_step_opt:${auth.userId}`, 20, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات التحقق بالبصمة مؤقتاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { purpose?: StepUpPurpose };
  const purpose: StepUpPurpose =
    body.purpose && body.purpose in PURPOSE_MAP ? body.purpose : 'wallet';

  const { data: keys } = await auth.supabase
    .from('user_passkeys')
    .select('credential_id, transports')
    .eq('user_id', auth.userId)
    .is('revoked_at', null);

  if (!keys || keys.length === 0) {
    return NextResponse.json(
      { error: 'لا توجد بصمة مسجلة في حسابك بعد. قم بإضافة جهاز من مركز الأمان.', code: 'NO_PASSKEYS' },
      { status: 400 }
    );
  }

  const { rpID } = getRelyingPartyConfig(req);
  const options = await generateAuthenticationOptions({
    rpID,
    timeout: 60000,
    userVerification: 'required',
    allowCredentials: keys.map((k) => ({
      id: k.credential_id as string,
      transports: Array.isArray(k.transports)
        ? (k.transports as AuthenticatorTransport[])
        : undefined,
    })),
  });

  const saved = await saveChallenge(auth.supabase, req, {
    userId: auth.userId,
    challenge: options.challenge,
    purpose: PURPOSE_MAP[purpose],
    ttlSeconds: 120,
  });

  if (!saved) {
    return NextResponse.json({ error: 'تعذر تجهيز تحدي التحقق بالبصمة.' }, { status: 500 });
  }

  return NextResponse.json({ options, purpose });
}
