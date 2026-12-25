import { NextRequest, NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { consumeChallenge, getRelyingPartyConfig } from '@/lib/security/webauthn';
import { notifyUsers } from '@/lib/notifications-hub';

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `pk_reg_ver:${auth.userId}`, 10, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'محاولات متكررة لتسجيل البصمة. حاول لاحقاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    response?: RegistrationResponseJSON;
    deviceName?: string;
    challenge?: string;
  } | null;

  const regResponse = body?.response;
  if (!regResponse?.response?.clientDataJSON || !regResponse?.id) {
    return NextResponse.json({ error: 'بيانات تسجيل البصمة غير مكتملة.' }, { status: 400 });
  }

  let clientChallenge = body?.challenge || '';
  if (!clientChallenge) {
    try {
      const decoded = JSON.parse(
        Buffer.from(regResponse.response.clientDataJSON, 'base64url').toString('utf8')
      ) as { challenge?: string };
      clientChallenge = decoded.challenge || '';
    } catch {
      return NextResponse.json({ error: 'بيانات التحدي غير صالحة.' }, { status: 400 });
    }
  }

  const consumed = await consumeChallenge(auth.supabase, clientChallenge, 'register', auth.userId);
  if (!consumed) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_register_invalid_challenge',
      severity: 'warning',
    });
    return NextResponse.json({ error: 'انتهت صلاحية التحدي أو تم استخدامه مسبقاً.' }, { status: 400 });
  }

  const { rpID, expectedOrigins } = getRelyingPartyConfig(req);

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: regResponse,
      expectedChallenge: clientChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown';
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'passkey_register_verify_failed',
      severity: 'warning',
      metadata: { reason, rpID, expectedOrigins },
    });
    const isOriginIssue = /origin|rpid|rp id/i.test(reason);
    return NextResponse.json(
      {
        error: isOriginIssue
          ? 'نطاق الموقع غير مطابق لإعدادات البصمة. تأكد من فتح الموقع عبر النطاق الرسمي HTTPS.'
          : 'فشل التحقق من مفتاح البصمة. حاول مجدداً.',
      },
      { status: 400 }
    );
  }

  if (!verification.verified || !verification.registrationInfo) {
    return NextResponse.json({ error: 'لم يتم تأكيد البصمة بنجاح.' }, { status: 400 });
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const cleanName = (body?.deviceName || 'جهاز موثوق').trim().slice(0, 64) || 'جهاز موثوق';
  const publicKeyB64 = Buffer.from(credential.publicKey).toString('base64url');

  const { data: inserted, error: insertErr } = await auth.supabase
    .from('user_passkeys')
    .insert({
      user_id: auth.userId,
      credential_id: credential.id,
      public_key: publicKeyB64,
      counter: credential.counter,
      device_name: cleanName,
      device_type: credentialDeviceType,
      backed_up: credentialBackedUp,
      transports: Array.isArray(regResponse.response.transports)
        ? regResponse.response.transports
        : [],
    })
    .select('id, device_name, device_type, backed_up, transports, created_at, last_used_at')
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      return NextResponse.json({ error: 'هذا الجهاز مسجل مسبقاً في حسابك.' }, { status: 409 });
    }
    return NextResponse.json(
      { error: 'تعذر حفظ البصمة في قاعدة البيانات. تأكد من تنفيذ ترحيلات قاعدة البيانات.' },
      { status: 500 }
    );
  }

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'passkey_registered',
    severity: 'info',
    metadata: { device_name: cleanName, device_type: credentialDeviceType },
  });

  await notifyUsers(auth.supabase, [auth.userId], {
    title: 'تم تفعيل بصمة جديدة',
    body: `تم ربط الجهاز "${cleanName}" بحسابك بنجاح لحماية الدخول والمحفظة.`,
    category: 'security',
    actionHref: '/?tab=account&section=security',
    tag: `miza-passkey-${inserted.id}`,
    insertInApp: true,
    sendPush: true,
    forcePush: true,
  });

  return NextResponse.json({ verified: true, device: inserted });
}
