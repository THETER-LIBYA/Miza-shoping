import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeGoogleOAuthHandoff } from '@/lib/google-oauth';
import { checkRateLimit, getClientIp, hashForLog, verifySameOrigin } from '@/lib/security/guards';
import { attachSessionCookies } from '@/lib/security/session-cookies';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const schema = z.object({
  handoff: z.string().min(20).max(128),
});

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }

  const supabaseAdmin = getSupabaseAdminClient();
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

  const session = consumeGoogleOAuthHandoff(parsed.data.handoff);
  if (!session) {
    return NextResponse.json(
      { error: 'انتهت صلاحية جلسة Google المؤقتة. يرجى المحاولة مجدداً.' },
      { status: 401 }
    );
  }

  const res = NextResponse.json({
    ok: true,
    access_token: session.access_token,
    expires_at: session.expires_at,
    is_new_user: session.is_new_user,
    needs_profile_completion: session.needs_profile_completion,
    user: session.user,
  });

  attachSessionCookies(res, {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
  });

  return res;
}
