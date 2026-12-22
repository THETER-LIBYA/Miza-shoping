import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { z } from 'zod';
import { normalizeLibyanPhone } from '@/lib/format';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { OTP_CHALLENGE_COOKIE, verifyAndConsumeOtpChallenge } from '@/lib/resala';
import {
  attachSessionCookies,
  buildAuthCookieHeader,
  readCookieFromRequest,
} from '@/lib/security/session-cookies';
import {
  checkRateLimit,
  getClientIp,
  hashForLog,
  logSecurityEvent,
  verifySameOrigin,
} from '@/lib/security/guards';

const schema = z.object({
  phone: z.string().min(8).max(20),
  token: z.string().regex(/^\d{6}$/, 'يجب إدخال رمز مكون من 6 أرقام'),
});

function buildSyntheticPhoneEmail(phoneDigits: string): string {
  return `p${phoneDigits}@phone.miza.local`;
}

async function resolveOrCreatePhoneUser(
  supabaseAdmin: SupabaseClient,
  normalizedPhone: string
): Promise<
  | { ok: true; user: User; email: string; isNewUser: boolean }
  | { ok: false; status: number; error: string; code?: string }
> {
  const phoneDigits = normalizedPhone.replace(/\D/g, '');
  const syntheticEmail = buildSyntheticPhoneEmail(phoneDigits);

  // 1) Fast indexed lookup in profiles
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, phone, is_blocked')
    .in('phone', [normalizedPhone, phoneDigits])
    .limit(1)
    .maybeSingle();

  if (profile?.id) {
    if (profile.is_blocked) {
      return {
        ok: false,
        status: 403,
        error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.',
        code: 'ACCOUNT_BLOCKED',
      };
    }

    const { data: existingAuth, error: getErr } = await supabaseAdmin.auth.admin.getUserById(
      profile.id as string
    );
    if (!getErr && existingAuth?.user) {
      let email = existingAuth.user.email?.trim() || '';
      if (!email) {
        const { data: updated, error: updErr } = await supabaseAdmin.auth.admin.updateUserById(
          existingAuth.user.id,
          { email: syntheticEmail, email_confirm: true, phone: normalizedPhone, phone_confirm: true }
        );
        if (updErr || !updated.user?.email) {
          return { ok: false, status: 500, error: 'تعذر تهيئة جلسة الحساب الحالية.' };
        }
        email = updated.user.email;
      }
      return { ok: true, user: existingAuth.user, email, isNewUser: false };
    }
  }

  // 2) Create new Supabase Auth user directly (no SMS Hook needed)
  const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    phone: normalizedPhone,
    phone_confirm: true,
    email: syntheticEmail,
    email_confirm: true,
    user_metadata: { phone: normalizedPhone },
  });

  if (!createErr && created.user) {
    return {
      ok: true,
      user: created.user,
      email: created.user.email || syntheticEmail,
      isNewUser: true,
    };
  }

  // 3) Fallback lookup if auth user already existed before profiles synced
  let matchedUser: User | null = null;
  for (let page = 1; page <= 5; page += 1) {
    const { data: listed, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (listErr || !listed?.users?.length) break;

    const found = listed.users.find((u) => {
      const uPhoneDigits = (u.phone || '').replace(/\D/g, '');
      return u.email?.toLowerCase() === syntheticEmail || (uPhoneDigits && uPhoneDigits === phoneDigits);
    });
    if (found) {
      matchedUser = found;
      break;
    }
    if (listed.users.length < 200) break;
  }

  if (!matchedUser) {
    return { ok: false, status: 500, error: 'تعذر إنشاء أو العثور على حساب الهاتف.' };
  }

  const { data: matchedProfile } = await supabaseAdmin
    .from('profiles')
    .select('is_blocked')
    .eq('id', matchedUser.id)
    .maybeSingle();

  if (matchedProfile?.is_blocked) {
    return {
      ok: false,
      status: 403,
      error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.',
      code: 'ACCOUNT_BLOCKED',
    };
  }

  let email = matchedUser.email?.trim() || '';
  if (!email) {
    const { data: updated, error: updErr } = await supabaseAdmin.auth.admin.updateUserById(
      matchedUser.id,
      { email: syntheticEmail, email_confirm: true, phone: normalizedPhone, phone_confirm: true }
    );
    if (updErr || !updated.user?.email) {
      return { ok: false, status: 500, error: 'تعذر تهيئة جلسة الحساب الحالية.' };
    }
    email = updated.user.email;
  }

  return { ok: true, user: matchedUser, email, isNewUser: false };
}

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
  const publicClient = getSupabasePublicServerClient();
  const ipHash = hashForLog(getClientIp(req));
  const phoneHash = hashForLog(normalizedPhone);

  const limit = await checkRateLimit(supabaseAdmin, `otp_verify:${phoneHash}:${ipHash}`, 5, 300, 900);
  if (!limit.allowed) {
    await logSecurityEvent(supabaseAdmin, req, {
      event_type: 'otp_bruteforce_blocked',
      severity: 'critical',
      metadata: { phone_hash: phoneHash },
    });
    return NextResponse.json(
      { error: 'تم حظر محاولات التحقق مؤقتاً بسبب كثرة المحاولات الخاطئة.' },
      { status: 429 }
    );
  }

  if (!supabaseAdmin || !publicClient) {
    return NextResponse.json(
      { error: 'خدمة التحقق غير مفعلة بعد. يجب ربط Supabase أولاً.', code: 'AUTH_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  const challengeIdHint = readCookieFromRequest(req, OTP_CHALLENGE_COOKIE);
  const verification = await verifyAndConsumeOtpChallenge(
    supabaseAdmin,
    normalizedPhone,
    parsed.data.token,
    challengeIdHint
  );

  if (!verification.ok) {
    await logSecurityEvent(supabaseAdmin, req, {
      event_type: 'otp_verify_failed',
      severity: 'warning',
      metadata: { phone_hash: phoneHash, reason: verification.reason },
    });
    const errorMsg =
      verification.reason === 'expired'
        ? 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد.'
        : verification.reason === 'not_found'
          ? 'لا يوجد رمز تحقق نشط لهذا الرقم. يرجى طلب رمز جديد.'
          : 'رمز التحقق غير صحيح. يرجى التأكد وإعادة المحاولة.';
    return NextResponse.json({ error: errorMsg }, { status: 401 });
  }

  const accountResult = await resolveOrCreatePhoneUser(supabaseAdmin, normalizedPhone);
  if (!accountResult.ok) {
    return NextResponse.json(
      { error: accountResult.error, ...(accountResult.code ? { code: accountResult.code } : {}) },
      { status: accountResult.status }
    );
  }

  // Mint a real Supabase Auth session (same secure mechanism as Passkey verification)
  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email: accountResult.email,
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

  await supabaseAdmin
    .from('profiles')
    .update({
      phone: normalizedPhone,
      last_login_at: new Date().toISOString(),
    })
    .eq('id', sessionData.user.id);

  const { data: profileRow } = await supabaseAdmin
    .from('profiles')
    .select('full_name, email')
    .eq('id', sessionData.user.id)
    .maybeSingle();

  const rawFullName = profileRow?.full_name?.trim() || '';
  const profileIncomplete = !rawFullName || rawFullName === 'عميل ميزا شوب';
  const cleanEmail =
    profileRow?.email && !profileRow.email.endsWith('@phone.miza.local')
      ? profileRow.email
      : undefined;

  await logSecurityEvent(supabaseAdmin, req, {
    user_id: sessionData.user.id,
    event_type: 'otp_login_success',
    severity: 'info',
  });

  const res = NextResponse.json({
    ok: true,
    access_token: sessionData.session.access_token,
    expires_at: sessionData.session.expires_at,
    is_new_user: accountResult.isNewUser,
    needs_profile_completion: profileIncomplete,
    user: {
      id: sessionData.user.id,
      phone: normalizedPhone,
      full_name: profileIncomplete ? '' : rawFullName,
      email: cleanEmail,
    },
  });
  attachSessionCookies(res, {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    expires_in: sessionData.session.expires_in,
  });
  // Clear short-lived OTP challenge cookie
  res.headers.append('Set-Cookie', buildAuthCookieHeader(OTP_CHALLENGE_COOKIE, '', 0));
  return res;
}
