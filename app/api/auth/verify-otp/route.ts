import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeLibyanPhone } from '@/lib/format';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { attachSessionCookies } from '@/lib/security/session-cookies';
import { checkRateLimit, getClientIp, hashForLog, logSecurityEvent, verifySameOrigin } from '@/lib/security/guards';

const schema = z.object({
  phone: z.string().min(8).max(20),
  token: z.string().regex(/^\d{6}$/, 'يجب إدخال رمز مكون من 6 أرقام'),
});

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'يرجى إدخال رمز تحقق مكون من 6 أرقام.' }, { status: 400 });
  }
  const normalizedPhone = normalizeLibyanPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return NextResponse.json({ error: 'رقم الهاتف غير صالح.' }, { status: 400 });
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const ipHash = hashForLog(getClientIp(req));
  const limit = await checkRateLimit(supabaseAdmin, `otp_verify:${hashForLog(normalizedPhone)}:${ipHash}`, 5, 300, 900);
  if (!limit.allowed) {
    await logSecurityEvent(supabaseAdmin, req, { event_type: 'otp_bruteforce_blocked', severity: 'critical', metadata: { phone_hash: hashForLog(normalizedPhone) } });
    return NextResponse.json({ error: 'تم حظر محاولات التحقق مؤقتاً بسبب كثرة المحاولات الخاطئة.' }, { status: 429 });
  }

  const supabase = getSupabasePublicServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'خدمة التحقق غير مفعلة بعد. يجب ربط Supabase وإعداد Resala أولاً.', code: 'AUTH_NOT_CONFIGURED' }, { status: 503 });
  }

  const { data, error } = await supabase.auth.verifyOtp({
    phone: normalizedPhone,
    token: parsed.data.token,
    type: 'sms',
  });
  if (error || !data.session || !data.user) {
    await logSecurityEvent(supabaseAdmin, req, { event_type: 'otp_verify_failed', severity: 'warning', metadata: { phone_hash: hashForLog(normalizedPhone) } });
    return NextResponse.json({ error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.' }, { status: 401 });
  }

  if (supabaseAdmin) {
    await supabaseAdmin.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', data.user.id);
    await logSecurityEvent(supabaseAdmin, req, { user_id: data.user.id, event_type: 'otp_login_success', severity: 'info' });
  }

  const res = NextResponse.json({
    ok: true,
    access_token: data.session.access_token,
    expires_at: data.session.expires_at,
    user: { id: data.user.id, phone: data.user.phone ?? normalizedPhone },
  });
  attachSessionCookies(res, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_in: data.session.expires_in,
  });
  return res;
}
