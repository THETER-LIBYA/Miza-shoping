import { NextRequest, NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import type { AuthenticatorTransport } from '@simplewebauthn/server';
import { checkRateLimit, requireAuthenticatedUser } from '@/lib/security/guards';
import { getRelyingPartyConfig, saveChallenge } from '@/lib/security/webauthn';

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `pk_reg_opt:${auth.userId}`, 10, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات تسجيل البصمة مؤقتاً. حاول لاحقاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { preferPlatform?: boolean };
  const preferPlatform = Boolean(body?.preferPlatform);

  const { rpName, rpID } = getRelyingPartyConfig(req);
  const [{ data: existing }, { data: profile }] = await Promise.all([
    auth.supabase
      .from('user_passkeys')
      .select('credential_id, transports')
      .eq('user_id', auth.userId)
      .is('revoked_at', null),
    auth.supabase
      .from('profiles')
      .select('full_name, phone')
      .eq('id', auth.userId)
      .maybeSingle(),
  ]);

  const excludeCredentials = (existing ?? []).map((row) => ({
    id: row.credential_id as string,
    transports: Array.isArray(row.transports)
      ? (row.transports as AuthenticatorTransport[])
      : undefined,
  }));

  const userName = profile?.phone || auth.phone || auth.email || `user-${auth.userId.slice(0, 8)}`;
  const userDisplayName = profile?.full_name || userName;

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new Uint8Array(Buffer.from(auth.userId, 'utf8')),
    userName,
    userDisplayName,
    attestationType: 'none',
    timeout: 60000,
    excludeCredentials,
    authenticatorSelection: {
      residentKey: preferPlatform ? 'required' : 'preferred',
      userVerification: 'required',
      ...(preferPlatform ? { authenticatorAttachment: 'platform' } : {}),
    },
  });

  const saved = await saveChallenge(auth.supabase, req, {
    userId: auth.userId,
    challenge: options.challenge,
    purpose: 'register',
    ttlSeconds: 180,
  });

  if (!saved) {
    return NextResponse.json(
      { error: 'تعذر تهيئة تحدي الأمان في قاعدة البيانات. تأكد من تنفيذ الترحيل 0005.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ options });
}
