import { NextRequest, NextResponse } from 'next/server';
import { logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { isWebPushConfigured } from '@/lib/web-push';

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as {
    subscription?: {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    deviceLabel?: string;
  } | null;

  const sub = body?.subscription;
  const endpoint = sub?.endpoint?.trim();
  const p256dh = sub?.keys?.p256dh?.trim();
  const authSecret = sub?.keys?.auth?.trim();

  if (!endpoint || !p256dh || !authSecret) {
    return NextResponse.json({ error: 'بيانات اشتراك الإشعارات غير مكتملة.' }, { status: 400 });
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') {
      return NextResponse.json({ error: 'يجب أن يكون رابط الإشعارات آمناً (HTTPS).' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'رابط الاشتراك غير صالح.' }, { status: 400 });
  }

  const ua = (req.headers.get('user-agent') || '').slice(0, 200);
  const label = (body?.deviceLabel || 'جهاز متصفح').trim().slice(0, 64);

  const { error } = await auth.supabase.from('push_subscriptions').upsert(
    {
      user_id: auth.userId,
      endpoint,
      p256dh,
      auth_secret: authSecret,
      user_agent: ua,
      device_label: label,
      is_active: true,
      failure_count: 0,
    },
    { onConflict: 'endpoint' }
  );

  if (error) {
    return NextResponse.json(
      { error: 'تعذر حفظ اشتراك الإشعارات الفورية. تأكد من تنفيذ الترحيل 0005.' },
      { status: 500 }
    );
  }

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'push_subscribed',
    severity: 'info',
    metadata: { label },
  });

  return NextResponse.json({ ok: true, pushConfigured: isWebPushConfigured() });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (!body?.endpoint) {
    return NextResponse.json({ error: 'رابط الاشتراك مطلوب.' }, { status: 400 });
  }

  await auth.supabase
    .from('push_subscriptions')
    .update({ is_active: false })
    .eq('user_id', auth.userId)
    .eq('endpoint', body.endpoint);

  return NextResponse.json({ ok: true });
}
