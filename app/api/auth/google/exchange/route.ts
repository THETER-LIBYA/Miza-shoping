import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeGoogleOAuthHandoff } from '@/lib/google-oauth';
import {
  checkRateLimit,
  getClientIp,
  hashForLog,
  logSecurityEvent,
  verifySameOrigin,
} from '@/lib/security/guards';
import { attachSessionCookies } from '@/lib/security/session-cookies';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const SYNTHETIC_EMAIL_SUFFIX = '@phone.miza.local';

const schema = z.object({
  handoff: z.string().min(20).max(128),
});

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const publicClient = getSupabasePublicServerClient();
  if (!supabaseAdmin || !publicClient) {
    return NextResponse.json(
      { error: 'خدمة الحسابات غير متاحة مؤقتاً. يرجى المحاولة لاحقاً.' },
      { status: 500 }
    );
  }

  const ipHash = hashForLog(getClientIp(req));
  const limit = await checkRateLimit(supabaseAdmin, `google_oauth_ex:${ipHash}`, 25, 300, 300);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد المحاولات مؤقتاً. يرجى المحاولة بعد قليل.' },
      { status: 429 }
    );
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'رمز إكمال تسجيل الدخول غير صالح.' }, { status: 400 });
  }

  const consumed = await consumeGoogleOAuthHandoff(supabaseAdmin, parsed.data.handoff);
  if (!consumed) {
    await logSecurityEvent(supabaseAdmin, req, {
      event_type: 'google_oauth_handoff_invalid',
      severity: 'warning',
    });
    return NextResponse.json(
      { error: 'انتهت صلاحية جلسة Google المؤقتة. يرجى المحاولة مجدداً.' },
      { status: 401 }
    );
  }

  // Re-check account block status and load verified auth email before minting session.
  const { data: profileRow } = await supabaseAdmin
    .from('profiles')
    .select('full_name, phone, email, is_blocked')
    .eq('id', consumed.userId)
    .maybeSingle();

  if (profileRow?.is_blocked) {
    return NextResponse.json(
      { error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.', code: 'ACCOUNT_BLOCKED' },
      { status: 403 }
    );
  }

  const { data: authUserData, error: authUserErr } =
    await supabaseAdmin.auth.admin.getUserById(consumed.userId);
  const authEmail = authUserData?.user?.email?.trim().toLowerCase() || '';
  if (
    authUserErr ||
    !authEmail ||
    authEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX) ||
    !authUserData?.user?.email_confirmed_at
  ) {
    return NextResponse.json(
      { error: 'تعذر التحقق من بيانات حساب Google. يرجى المحاولة مجدداً.' },
      { status: 401 }
    );
  }

  // Mint real Supabase Auth session (matches verify-otp flow)
  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email: authEmail,
  });
  const tokenHash = linkData?.properties?.hashed_token;
  if (linkErr || !tokenHash) {
    return NextResponse.json({ error: 'تعذر إصدار جلسة الدخول الآمنة.' }, { status: 500 });
  }

  const { data: sessionData, error: sessionErr } = await publicClient.auth.verifyOtp({
    type: 'magiclink',
    token_hash: tokenHash,
  });
  if (sessionErr || !sessionData.session || !sessionData.user) {
    return NextResponse.json({ error: 'تعذر تفعيل جلسة الدخول الآمنة.' }, { status: 500 });
  }

  await logSecurityEvent(supabaseAdmin, req, {
    user_id: consumed.userId,
    event_type: 'google_login_success',
    severity: 'info',
    metadata: { is_new_user: consumed.isNewUser },
  });

  const rawName = profileRow?.full_name?.trim() || '';
  const profileIncomplete = !rawName || rawName === 'عميل ميزا شوب';
  const cleanEmail =
    profileRow?.email && !profileRow.email.endsWith(SYNTHETIC_EMAIL_SUFFIX)
      ? profileRow.email
      : authEmail;

  const res = NextResponse.json({
    ok: true,
    access_token: sessionData.session.access_token,
    expires_at: sessionData.session.expires_at,
    is_new_user: consumed.isNewUser,
    needs_profile_completion: profileIncomplete,
    user: {
      id: consumed.userId,
      phone: profileRow?.phone || '',
      full_name: profileIncomplete ? '' : rawName,
      email: cleanEmail,
    },
  });

  attachSessionCookies(res, {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    expires_in: sessionData.session.expires_in,
  });

  return res;
}
