import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, AuthenticatorTransport } from '@simplewebauthn/server';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import {
  checkRateLimit,
  getClientIp,
  hashForLog,
  logSecurityEvent,
  verifySameOrigin,
} from '@/lib/security/guards';
import { attachSessionCookies } from '@/lib/security/session-cookies';
import { consumeChallenge, getRelyingPartyConfig } from '@/lib/security/webauthn';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }

  const supabase = getSupabaseAdminClient();
  const publicClient = getSupabasePublicServerClient();
  if (!supabase || !publicClient) {
    return NextResponse.json(
      { error: 'قاعدة البيانات غير متصلة بعد.', configured: false },
      { status: 503 }
    );
  }

  const ipHash = hashForLog(getClientIp(req));
  const rl = await checkRateLimit(supabase, `pk_login_ver:${ipHash}`, 15, 300, 600);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم حظر محاولات البصمة مؤقتاً لحماية الحسابات.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    response?: AuthenticationResponseJSON;
    challenge?: string;
  } | null;

  const authResponse = body?.response;
  if (!authResponse?.id || !authResponse?.response?.clientDataJSON) {
    return NextResponse.json({ error: 'بيانات التحقق بالبصمة غير مكتملة.' }, { status: 400 });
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

  const consumed = await consumeChallenge(supabase, clientChallenge, 'login');
  if (!consumed) {
    await logSecurityEvent(supabase, req, {
      event_type: 'passkey_login_invalid_challenge',
      severity: 'warning',
    });
    return NextResponse.json({ error: 'انتهت صلاحية التحدي أو تم استخدامه.' }, { status: 400 });
  }

  const { data: passkey } = await supabase
    .from('user_passkeys')
    .select('id, user_id, credential_id, public_key, counter, transports, revoked_at')
    .eq('credential_id', authResponse.id)
    .is('revoked_at', null)
    .maybeSingle();

  if (!passkey) {
    await logSecurityEvent(supabase, req, {
      event_type: 'passkey_login_unknown_credential',
      severity: 'warning',
    });
    return NextResponse.json({ error: 'البصمة غير مسجلة أو تم إلغاؤها.' }, { status: 401 });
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
    await logSecurityEvent(supabase, req, {
      user_id: passkey.user_id as string,
      event_type: 'passkey_login_verify_failed',
      severity: 'warning',
      metadata: { reason, rpID, expectedOrigins },
    });
    const isOriginIssue = /origin|rpid|rp id/i.test(reason);
    return NextResponse.json(
      {
        error: isOriginIssue
          ? 'نطاق الموقع غير مطابق لمفتاح البصمة المسجل. تأكد من فتح الموقع عبر النطاق الرسمي HTTPS.'
          : 'فشل التحقق من البصمة. حاول مرة أخرى أو ادخل برمز SMS.',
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
    await logSecurityEvent(supabase, req, {
      user_id: passkey.user_id as string,
      event_type: 'passkey_replay_counter_alert',
      severity: 'critical',
      metadata: { passkey_id: passkey.id, oldCounter, newCounter },
    });
    return NextResponse.json(
      { error: 'تم رصد استخدام غير طبيعي لمفتاح البصمة. تم رفض الدخول لحمايتك.' },
      { status: 403 }
    );
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, is_blocked')
    .eq('id', passkey.user_id)
    .maybeSingle();

  if (profile?.is_blocked) {
    await logSecurityEvent(supabase, req, {
      user_id: passkey.user_id as string,
      event_type: 'passkey_blocked_user_login',
      severity: 'warning',
    });
    return NextResponse.json(
      { error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.' },
      { status: 403 }
    );
  }

  const { data: authUserData, error: authUserErr } = await supabase.auth.admin.getUserById(
    passkey.user_id as string
  );
  if (authUserErr || !authUserData.user?.email) {
    return NextResponse.json(
      { error: 'تعذر إنشاء جلسة آمنة لهذا الحساب حالياً. استخدم الدخول عبر رمز SMS.' },
      { status: 500 }
    );
  }

  const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
    type: 'magiclink',
    email: authUserData.user.email,
  });

  const tokenHash = linkData?.properties?.hashed_token;
  if (linkErr || !tokenHash) {
    return NextResponse.json({ error: 'تعذر إصدار جلسة الدخول الآمنة.' }, { status: 500 });
  }

  const { data: otpSession, error: otpErr } = await publicClient.auth.verifyOtp({
    type: 'magiclink',
    token_hash: tokenHash,
  });

  if (otpErr || !otpSession.session) {
    return NextResponse.json({ error: 'تعذر تفعيل جلسة الدخول الآمنة.' }, { status: 500 });
  }

  await Promise.all([
    supabase
      .from('user_passkeys')
      .update({ counter: newCounter, last_used_at: new Date().toISOString() })
      .eq('id', passkey.id),
    supabase
      .from('profiles')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', passkey.user_id),
    logSecurityEvent(supabase, req, {
      user_id: passkey.user_id as string,
      event_type: 'passkey_login_success',
      severity: 'info',
      metadata: { passkey_id: passkey.id },
    }),
  ]);

  const res = NextResponse.json({
    ok: true,
    user: {
      id: otpSession.user?.id,
      phone: otpSession.user?.phone,
      email: otpSession.user?.email,
    },
    access_token: otpSession.session.access_token,
    expires_at: otpSession.session.expires_at,
  });

  attachSessionCookies(res, otpSession.session);
  return res;
}
