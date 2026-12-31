import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import {
  clearGoogleStateCookie,
  consumeGoogleOAuthState,
  createGoogleOAuthHandoff,
  getGoogleClientCredentials,
  getGoogleRedirectUri,
  GOOGLE_STATE_COOKIE,
  renderGoogleCallbackHtml,
} from '@/lib/google-oauth';
import { checkRateLimit, getClientIp, hashForLog, logSecurityEvent } from '@/lib/security/guards';
import { attachSessionCookies, readCookieFromRequest } from '@/lib/security/session-cookies';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const SYNTHETIC_EMAIL_SUFFIX = '@phone.miza.local';

function htmlResponse(
  payload: Parameters<typeof renderGoogleCallbackHtml>[0],
  status: number
): NextResponse {
  const res = new NextResponse(renderGoogleCallbackHtml(payload), {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  clearGoogleStateCookie(res);
  return res;
}

function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

async function resolveOrCreateGoogleUser(
  supabaseAdmin: SupabaseClient,
  googleEmail: string,
  googleName: string,
  googleSub: string
): Promise<
  | { ok: true; user: User; isNewUser: boolean }
  | { ok: false; status: number; error: string }
> {
  // 1) Safely look up an existing verified Auth user with this exact email.
  //    Never trust unverified profiles.email rows to prevent account takeover.
  let matchedUser: User | null = null;
  for (let page = 1; page <= 10; page += 1) {
    const { data: listed, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (listErr || !listed?.users?.length) break;

    const found = listed.users.find((u) => {
      const candidateEmail = u.email?.trim().toLowerCase() || '';
      return (
        candidateEmail === googleEmail &&
        !candidateEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX) &&
        Boolean(u.email_confirmed_at)
      );
    });
    if (found) {
      matchedUser = found;
      break;
    }
    if (listed.users.length < 200) break;
  }

  if (matchedUser) {
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('is_blocked')
      .eq('id', matchedUser.id)
      .maybeSingle();

    if (existingProfile?.is_blocked) {
      return {
        ok: false,
        status: 403,
        error: 'حسابك موقوف مؤقتاً. تواصل مع الدعم الفني.',
      };
    }

    return { ok: true, user: matchedUser, isNewUser: false };
  }

  // 2) Create new Supabase Auth user with Google-verified email.
  const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email: googleEmail,
    email_confirm: true,
    user_metadata: {
      full_name: googleName || undefined,
      auth_provider: 'google',
      google_sub: googleSub || undefined,
    },
  });

  if (createErr || !created?.user) {
    return {
      ok: false,
      status: 500,
      error: 'تعذر إنشاء الحساب باستخدام Google. يرجى المحاولة لاحقاً.',
    };
  }

  return { ok: true, user: created.user, isNewUser: true };
}

export async function GET(req: NextRequest) {
  const credentials = getGoogleClientCredentials();
  if (!credentials) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'تسجيل الدخول بحساب Google غير مفعّل بعد.' },
      500
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const publicClient = getSupabasePublicServerClient();
  if (!supabaseAdmin || !publicClient) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'خدمة الحسابات غير متاحة مؤقتاً. يرجى المحاولة لاحقاً.' },
      500
    );
  }

  const ipHash = hashForLog(getClientIp(req));
  const limit = await checkRateLimit(supabaseAdmin, `google_oauth_cb:${ipHash}`, 25, 300, 300);
  if (!limit.allowed) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'تم تجاوز عدد محاولات الدخول مؤقتاً. حاول بعد قليل.' },
      429
    );
  }

  const providerError = req.nextUrl.searchParams.get('error');
  if (providerError) {
    return htmlResponse(
      {
        type: 'GOOGLE_OAUTH_ERROR',
        error:
          providerError === 'access_denied'
            ? 'تم إلغاء تسجيل الدخول بحساب Google.'
            : 'تعذر إتمام المصادقة عبر Google.',
      },
      400
    );
  }

  const code = req.nextUrl.searchParams.get('code')?.trim() || '';
  const state = req.nextUrl.searchParams.get('state')?.trim() || '';
  const cookieNonce = readCookieFromRequest(req, GOOGLE_STATE_COOKIE);

  if (!code || !state) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'استجابة Google غير مكتملة. يرجى إعادة المحاولة.' },
      400
    );
  }

  const stateResult = consumeGoogleOAuthState(state, cookieNonce);
  if (!stateResult) {
    await logSecurityEvent(supabaseAdmin, req, {
      event_type: 'google_oauth_state_invalid',
      severity: 'warning',
    });
    return htmlResponse(
      {
        type: 'GOOGLE_OAUTH_ERROR',
        error: 'انتهت صلاحية جلسة التحقق أو تعذر التحقق من الأمان. يرجى المحاولة مجدداً.',
      },
      400
    );
  }

  const redirectUri = getGoogleRedirectUri();

  // Exchange authorization code for Google access token
  let googleAccessToken = '';
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: stateResult.codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(12000),
    });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return htmlResponse(
        { type: 'GOOGLE_OAUTH_ERROR', error: 'تعذر التحقق من رمز Google. يرجى المحاولة مجدداً.' },
        400
      );
    }
    googleAccessToken = tokenJson.access_token;
  } catch {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'حدث خطأ أثناء الاتصال بخوادم Google.' },
      500
    );
  }

  // Fetch verified identity profile from Google OpenID UserInfo endpoint
  let googleEmail = '';
  let googleName = '';
  let googleSub = '';
  try {
    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${googleAccessToken}` },
      signal: AbortSignal.timeout(12000),
    });
    const profileJson = (await profileRes.json().catch(() => ({}))) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!profileRes.ok || !profileJson.email || profileJson.email_verified !== true) {
      return htmlResponse(
        {
          type: 'GOOGLE_OAUTH_ERROR',
          error: 'يجب أن يكون البريد الإلكتروني لحساب Google موثقاً للمتابعة.',
        },
        400
      );
    }
    const candidateEmail = profileJson.email.trim().toLowerCase();
    if (candidateEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX)) {
      return htmlResponse(
        { type: 'GOOGLE_OAUTH_ERROR', error: 'البريد الإلكتروني غير مدعوم.' },
        400
      );
    }
    googleEmail = candidateEmail;
    googleName = sanitizeDisplayName(profileJson.name);
    googleSub = typeof profileJson.sub === 'string' ? profileJson.sub.slice(0, 128) : '';
  } catch {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'تعذر قراءة بيانات الحساب من Google.' },
      500
    );
  }

  const accountResult = await resolveOrCreateGoogleUser(
    supabaseAdmin,
    googleEmail,
    googleName,
    googleSub
  );
  if (!accountResult.ok) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: accountResult.error },
      accountResult.status
    );
  }

  // Mint real Supabase Auth session (matches verify-otp flow)
  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email: googleEmail,
  });
  const tokenHash = linkData?.properties?.hashed_token;
  if (linkErr || !tokenHash) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'تعذر إصدار جلسة الدخول الآمنة.' },
      500
    );
  }

  const { data: sessionData, error: sessionErr } = await publicClient.auth.verifyOtp({
    type: 'magiclink',
    token_hash: tokenHash,
  });
  if (sessionErr || !sessionData.session || !sessionData.user) {
    return htmlResponse(
      { type: 'GOOGLE_OAUTH_ERROR', error: 'تعذر تفعيل جلسة الدخول الآمنة.' },
      500
    );
  }

  const userId = sessionData.user.id;
  const { data: existingProfile } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, phone, email')
    .eq('id', userId)
    .maybeSingle();

  const existingName = existingProfile?.full_name?.trim() || '';
  const shouldSetName = !existingName || existingName === 'عميل ميزا شوب';
  const finalName = shouldSetName && googleName ? googleName : existingName;
  const existingEmail = existingProfile?.email?.trim() || '';
  const finalEmail =
    !existingEmail || existingEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX)
      ? googleEmail
      : existingEmail;

  if (existingProfile) {
    await supabaseAdmin
      .from('profiles')
      .update({
        full_name: finalName,
        email: finalEmail,
        last_login_at: new Date().toISOString(),
      })
      .eq('id', userId);
  } else {
    await supabaseAdmin.from('profiles').upsert(
      {
        id: userId,
        full_name: finalName,
        phone: null,
        email: finalEmail,
        last_login_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  }

  await supabaseAdmin
    .from('user_roles')
    .upsert({ user_id: userId, role: 'customer' }, { onConflict: 'user_id,role' });

  await supabaseAdmin.from('wallet_accounts').upsert(
    { user_id: userId, currency: 'LYD', balance: 0, total_deposited: 0, total_spent: 0 },
    { onConflict: 'user_id', ignoreDuplicates: true }
  );

  await logSecurityEvent(supabaseAdmin, req, {
    user_id: userId,
    event_type: 'google_login_success',
    severity: 'info',
    metadata: { is_new_user: accountResult.isNewUser },
  });

  const profileIncomplete = !finalName || finalName === 'عميل ميزا شوب';
  const handoff = createGoogleOAuthHandoff({
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    expires_in: sessionData.session.expires_in,
    expires_at: sessionData.session.expires_at,
    is_new_user: accountResult.isNewUser,
    needs_profile_completion: profileIncomplete,
    user: {
      id: userId,
      phone: existingProfile?.phone || '',
      full_name: profileIncomplete ? '' : finalName,
      email: finalEmail,
    },
  });

  const res = htmlResponse({ type: 'GOOGLE_OAUTH_SUCCESS', handoff }, 200);
  // Also attach cookies directly as a fallback when opened outside a partitioned iframe
  attachSessionCookies(res, {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    expires_in: sessionData.session.expires_in,
  });
  return res;
}
