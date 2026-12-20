import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  attachSessionCookies,
  clearSessionCookies,
  readCookieFromRequest,
} from '@/lib/security/session-cookies';

export async function GET(req: NextRequest) {
  const supabaseAdmin = getSupabaseAdminClient();
  const supabasePublic = getSupabasePublicServerClient();
  if (!supabaseAdmin || !supabasePublic) {
    return NextResponse.json({ authenticated: false, configured: false });
  }

  const accessToken = readCookieFromRequest(req, ACCESS_COOKIE_NAME);
  const refreshToken = readCookieFromRequest(req, REFRESH_COOKIE_NAME);
  if (!accessToken && !refreshToken) {
    return NextResponse.json({ authenticated: false, configured: true });
  }

  if (accessToken) {
    const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (!error && data.user) {
      return NextResponse.json({
        authenticated: true,
        configured: true,
        access_token: accessToken,
        user: { id: data.user.id, phone: data.user.phone ?? '', email: data.user.email ?? undefined },
      });
    }
  }

  if (refreshToken) {
    const { data, error } = await supabasePublic.auth.refreshSession({ refresh_token: refreshToken });
    if (!error && data.session && data.user) {
      const res = NextResponse.json({
        authenticated: true,
        configured: true,
        access_token: data.session.access_token,
        user: { id: data.user.id, phone: data.user.phone ?? '', email: data.user.email ?? undefined },
      });
      attachSessionCookies(res, {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_in: data.session.expires_in,
      });
      return res;
    }
  }

  const res = NextResponse.json({ authenticated: false, configured: true });
  clearSessionCookies(res);
  return res;
}
