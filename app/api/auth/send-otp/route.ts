import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeLibyanPhone } from '@/lib/format';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, hashForLog, logSecurityEvent, verifySameOrigin } from '@/lib/security/guards';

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
    return NextResponse.json({ error: 'الرجاء إدخال رقم هاتف ليبي صحيح يبدأ بـ 091 أو 092 أو 093 أو 094 أو 095.' }, { status: 400 });
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const ipHash = hashForLog(getClientIp(req));
  const phoneLimit = await checkRateLimit(supabaseAdmin, `otp_phone:${normalizedPhone}`, 1, 60, 60);
  if (!phoneLimit.allowed) {
    return NextResponse.json({ error: `يرجى الانتظار ${phoneLimit.retryAfter} ثانية قبل إعادة إرسال الرمز.` }, { status: 429 });
  }
  const ipLimit = await checkRateLimit(supabaseAdmin, `otp_ip:${ipHash}`, 8, 600, 900);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: 'تم تجاوز حد طلبات التحقق مؤقتاً. حاول بعد عدة دقائق.' }, { status: 429 });
  }

  const supabase = getSupabasePublicServerClient();
  if (!supabase) {
    return NextResponse.json({
      error: 'خدمة تسجيل الدخول عبر الرسائل القصيرة غير مفعّلة بعد لأن متغيرات Supabase وResala غير مُدخلة على الخادم.',
      code: 'AUTH_NOT_CONFIGURED',
    }, { status: 503 });
  }

  const { error } = await supabase.auth.signInWithOtp({
    phone: normalizedPhone,
    options: { channel: 'sms', shouldCreateUser: true },
  });
  if (error) {
    await logSecurityEvent(supabaseAdmin, req, { event_type: 'otp_send_failed', severity: 'warning', metadata: { phone_hash: hashForLog(normalizedPhone) } });
    return NextResponse.json({ error: 'تعذر إرسال رمز التحقق حالياً. تأكد من تفعيل Send SMS Hook وربط قالب Resala المعتمد.' }, { status: 502 });
  }

  await logSecurityEvent(supabaseAdmin, req, { event_type: 'otp_sent', severity: 'info', metadata: { phone_hash: hashForLog(normalizedPhone) } });
  return NextResponse.json({ ok: true, phone: normalizedPhone, cooldown_seconds: 60 });
}
