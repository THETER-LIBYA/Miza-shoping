import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { clearSessionCookies, extractBearerOrCookieToken } from '@/lib/security/session-cookies';
import { clearAdminGateCookie } from '@/lib/security/admin-gate';
import { logSecurityEvent, verifySameOrigin } from '@/lib/security/guards';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }
  const supabaseAdmin = getSupabaseAdminClient();
  const { token } = extractBearerOrCookieToken(req);
  if (supabaseAdmin && token) {
    try {
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (data.user) {
        await supabaseAdmin.auth.admin.signOut(token, 'local');
        await logSecurityEvent(supabaseAdmin, req, { user_id: data.user.id, event_type: 'logout', severity: 'info' });
      }
    } catch {
      // clear cookies anyway
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookies(res);
  clearAdminGateCookie(res);
  return res;
}
