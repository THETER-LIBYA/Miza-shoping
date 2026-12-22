import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeLibyanPhone } from '@/lib/format';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  isResalaConfigured,
  OTP_CHALLENGE_COOKIE,
  sendResalaOtpSms,
  storeOtpChallenge,
} from '@/lib/resala';
import { buildAuthCookieHeader } from '@/lib/security/session-cookies';
import {
  checkRateLimit,
  getClientIp,
  hashForLog,
  logSecurityEvent,
  verifySameOrigin,
} from '@/lib/security/guards';

const schema = z.object({ phone: z.string().min(8).max(20) });

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'يرجى إدخال رقم هاتف ليبي صحيح.' }, { status: 400 });
  }
  const normalizedPhone = normalizeLibyanPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return NextResponse.json(
      { error: 'الرجاء إدخال رقم هاتف ليبي صحيح يبدأ بـ 091 أو 092 أو 093 أو 094 أو 095.' },
      { status: 400 }
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const ipHash = hashForLog(getClientIp(req));
  const phoneLimit = await checkRateLimit(supabaseAdmin, `otp_phone:${hashForLog(normalizedPhone)}`, 1, 60, 60);
  if (!phoneLimit.allowed) {
    return NextResponse.json(
      { error: `يرجى الانتظار ${phoneLimit.retryAfter} ثانية قبل إعادة إرسال الرمز.` },
      { status: 429 }
    );
  }
  const ipLimit = await checkRateLimit(supabaseAdmin, `otp_ip:${ipHash}`, 8, 600, 900);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز حد طلبات التحقق مؤقتاً. حاول بعد عدة دقائق.' },
      { status: 429 }
    );
  }

  if (!supabaseAdmin || !isResalaConfigured()) {
    return NextResponse.json(
      {
        error:
          'خدمة تسجيل الدخول عبر الرسائل القصيرة غير مفعّلة بعد. تأكد من إضافة مفاتيح Supabase و RESALA_API_KEY على الخادم.',
        code: 'AUTH_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  const smsResult = await sendResalaOtpSms(normalizedPhone);
  if (!smsResult.ok) {
    await logSecurityEvent(supabaseAdmin, req, {
      event_type: 'otp_send_failed',
      severity: 'warning',
      metadata: { phone_hash: hashForLog(normalizedPhone), status: smsResult.status },
    });
    return NextResponse.json({ error: smsResult.error }, { status: smsResult.status });
  }

  const stored = await storeOtpChallenge(supabaseAdmin, normalizedPhone, smsResult.pin);
  if (!stored.ok) {
    return NextResponse.json({ error: stored.error }, { status: 500 });
  }

  await logSecurityEvent(supabaseAdmin, req, {
    event_type: 'otp_sent',
    severity: 'info',
    metadata: {
      phone_hash: hashForLog(normalizedPhone),
      mode: smsResult.mode,
    },
  });

  const res = NextResponse.json({
    ok: true,
    phone: normalizedPhone,
    cooldown_seconds: 60,
  });
  res.headers.append(
    'Set-Cookie',
    buildAuthCookieHeader(OTP_CHALLENGE_COOKIE, stored.challengeId, stored.expiresIn)
  );
  return res;
}
