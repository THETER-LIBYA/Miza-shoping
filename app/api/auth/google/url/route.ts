import { NextRequest, NextResponse } from 'next/server';
import {
  buildGoogleStateCookieHeader,
  createGoogleOAuthState,
  getGoogleClientCredentials,
  getGoogleRedirectUri,
} from '@/lib/google-oauth';
import { checkRateLimit, getClientIp, hashForLog } from '@/lib/security/guards';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const credentials = getGoogleClientCredentials();
  if (!credentials) {
    return NextResponse.json(
      {
        error: 'تسجيل الدخول بحساب Google غير مفعّل بعد. يرجى إضافة بيانات الربط في إعدادات الخادم.',
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
      },
      { status: 500 }
    );
  }

  const redirectUri = getGoogleRedirectUri();
  if (!redirectUri) {
    return NextResponse.json(
      {
        error: 'رابط الموقع (APP_URL) غير مضبوط في إعدادات الإنتاج.',
        code: 'APP_URL_NOT_CONFIGURED',
      },
      { status: 500 }
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    return NextResponse.json(
      {
        error: 'خدمة الحسابات غير متاحة مؤقتاً. يرجى المحاولة لاحقاً.',
        code: 'SUPABASE_NOT_CONFIGURED',
      },
      { status: 500 }
    );
  }

  const ipHash = hashForLog(getClientIp(req));
  const limit = await checkRateLimit(supabaseAdmin, `google_oauth_url:${ipHash}`, 25, 300, 300);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات تسجيل الدخول مؤقتاً. يرجى المحاولة بعد قليل.' },
      { status: 429 }
    );
  }

  const createdState = await createGoogleOAuthState(supabaseAdmin, ipHash);
  if (!createdState.ok) {
    return NextResponse.json({ error: createdState.error }, { status: 500 });
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', credentials.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', createdState.state);
  authUrl.searchParams.set('code_challenge', createdState.codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const res = NextResponse.json({ url: authUrl.toString() });
  res.headers.append('Set-Cookie', buildGoogleStateCookieHeader(createdState.nonce, 600));
  return res;
}
