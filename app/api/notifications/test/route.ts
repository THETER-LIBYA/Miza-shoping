import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuthenticatedUser } from '@/lib/security/guards';
import { dispatchPushToUsers, isWebPushConfigured } from '@/lib/web-push';

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `notif_test:${auth.userId}`, 5, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم إرسال طلبات تحقق متكررة مؤخراً. يرجى الانتظار قليلاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const title = 'تأكيد تفعيل إشعارات MIZA - ميزا شوب';
  const body = 'جهازك مهيأ بنجاح لاستلام تنبيهات الطلبات والمحفظة وتنبيهات الأمان لحظياً.';

  const { data: notif, error } = await auth.supabase
    .from('notifications')
    .insert({
      user_id: auth.userId,
      title_ar: title,
      body_ar: body,
      category: 'security',
      action_href: '/?tab=account&section=notifications',
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: 'تعذر إرسال تنبيه التحقق حالياً.' }, { status: 500 });
  }

  const pushResult = await dispatchPushToUsers(auth.supabase, [auth.userId], {
    title,
    body,
    category: 'security',
    action_href: '/?tab=account&section=notifications',
    tag: 'miza-verify',
  });

  return NextResponse.json({
    ok: true,
    notification: notif,
    pushConfigured: isWebPushConfigured(),
    push: pushResult,
  });
}
