import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '@/lib/admin-auth';
import {
  deactivateAdminPushDevice,
  dispatchPushToAdminDevices,
  loadAdminPushDevices,
  upsertAdminPushDevice,
} from '@/lib/admin-push';
import { isWebPushConfigured } from '@/lib/web-push';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const endpoint = req.nextUrl.searchParams.get('endpoint')?.trim() || '';
  const devices = await loadAdminPushDevices(auth.supabase);
  const activeDevices = devices.filter((d) => d.is_active);
  const registered = endpoint
    ? activeDevices.some((d) => d.endpoint === endpoint)
    : false;

  return NextResponse.json(
    {
      configured: isWebPushConfigured(),
      totalActive: activeDevices.length,
      registered,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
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
  const label = (body?.deviceLabel || 'جهاز إدارة').trim().slice(0, 64);
  const origin = (req.headers.get('origin') || req.nextUrl.origin || '').slice(0, 120);

  const saved = await upsertAdminPushDevice(auth.supabase, {
    endpoint,
    p256dh,
    auth_secret: authSecret,
    device_label: label,
    user_agent: ua,
    origin,
  });

  if (saved.error) {
    return NextResponse.json({ error: 'تعذر حفظ اشتراك إشعارات الإدارة.' }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    pushConfigured: isWebPushConfigured(),
    totalActive: saved.totalActive,
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as {
    title?: string;
    body?: string;
  } | null;

  const push = await dispatchPushToAdminDevices(auth.supabase, {
    title: body?.title?.trim() || 'اختبار إشعارات لوحة التحكم MIZA',
    body:
      body?.body?.trim() ||
      'إشعارات الإدارة الخارجية تعمل بنجاح على هذا الجهاز حتى عند إغلاق المتصفح.',
    category: 'order',
    action_href: '/admin?tab=notifications',
    tag: `miza-admin-test-${Date.now()}`,
    requireInteraction: true,
  });

  return NextResponse.json({ ok: true, push });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (!body?.endpoint?.trim()) {
    return NextResponse.json({ error: 'رابط الاشتراك مطلوب.' }, { status: 400 });
  }

  await deactivateAdminPushDevice(auth.supabase, body.endpoint.trim());
  return NextResponse.json({ ok: true });
}
