import { NextRequest, NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import type { AuthenticatorTransport } from '@simplewebauthn/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, hashForLog, verifySameOrigin } from '@/lib/security/guards';
import { getRelyingPartyConfig, saveChallenge } from '@/lib/security/webauthn';
import { normalizeLibyanPhone } from '@/lib/format';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'خدمة الدخول بالبصمة غير مفعّلة بعد (Supabase غير متصل).', configured: false },
      { status: 503 }
    );
  }

  const ipHash = hashForLog(getClientIp(req));
  const rl = await checkRateLimit(supabase, `pk_login_opt:${ipHash}`, 20, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات الدخول بالبصمة مؤقتاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { phone?: string };
  const rawPhone = body?.phone?.replace(/[^\d+]/g, '').trim();

  let allowCredentials: Array<{ id: string; transports?: AuthenticatorTransport[] }> | undefined;

  if (rawPhone && rawPhone.length >= 7) {
    const libyan = normalizeLibyanPhone(rawPhone);
    const digits = rawPhone.replace(/\D/g, '');
    const candidates = Array.from(
      new Set(
        [
          libyan,
          libyan ? libyan.slice(1) : null,
          rawPhone.startsWith('+') ? rawPhone : `+${digits}`,
          digits,
        ].filter((v): v is string => Boolean(v))
      )
    );

    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .in('phone', candidates)
      .limit(1)
      .maybeSingle();

    if (profile?.id) {
      const { data: keys } = await supabase
        .from('user_passkeys')
        .select('credential_id, transports')
        .eq('user_id', profile.id)
        .is('revoked_at', null);

      if (keys && keys.length > 0) {
        allowCredentials = keys.map((k) => ({
          id: k.credential_id as string,
          transports: Array.isArray(k.transports)
            ? (k.transports as AuthenticatorTransport[])
            : undefined,
        }));
      }
    }
  }

  const { rpID } = getRelyingPartyConfig(req);
  const options = await generateAuthenticationOptions({
    rpID,
    timeout: 60000,
    userVerification: 'required',
    ...(allowCredentials ? { allowCredentials } : {}),
  });

  const saved = await saveChallenge(supabase, req, {
    userId: null,
    challenge: options.challenge,
    purpose: 'login',
    ttlSeconds: 180,
  });

  if (!saved) {
    return NextResponse.json(
      { error: 'تعذر تهيئة تحدي البصمة. تأكد من تنفيذ الترحيل 0005.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ options });
}
