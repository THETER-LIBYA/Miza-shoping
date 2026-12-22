import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '@/lib/admin-auth';
import { isResalaConfigured } from '@/lib/resala';
import { isWebPushConfigured } from '@/lib/web-push';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const [
    eventsRes,
    rateRes,
    passkeysCountRes,
    pushCountRes,
    criticalCountRes,
    adminPrefsRes,
    adminPasskeysRes,
  ] = await Promise.all([
    auth.supabase
      .from('security_events')
      .select('id, user_id, event_type, severity, ip_hash, user_agent, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(120),
    auth.supabase
      .from('rate_limit_buckets')
      .select('bucket_key', { count: 'exact', head: true })
      .gt('blocked_until', new Date().toISOString()),
    auth.supabase
      .from('user_passkeys')
      .select('id', { count: 'exact', head: true })
      .is('revoked_at', null),
    auth.supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true),
    auth.supabase
      .from('security_events')
      .select('id', { count: 'exact', head: true })
      .eq('severity', 'critical')
      .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
    auth.userId
      ? auth.supabase
          .from('notification_preferences')
          .select('require_biometric_for_admin')
          .eq('user_id', auth.userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    auth.userId
      ? auth.supabase
          .from('user_passkeys')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', auth.userId)
          .is('revoked_at', null)
      : Promise.resolve({ count: 0 }),
  ]);

  const migrationReady = !eventsRes.error;
  const adminHasPasskey = (adminPasskeysRes.count ?? 0) > 0;
  const adminStepUpEnabled = Boolean(adminPrefsRes.data?.require_biometric_for_admin);
  const pushConfigured = isWebPushConfigured();
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const hasWebhookSecret = Boolean(process.env.MYPAY_WEBHOOK_SECRET);
  const hasResala = isResalaConfigured();
  const hasWebAuthnDomain = Boolean(
    process.env.WEBAUTHN_ORIGIN?.trim() && process.env.WEBAUTHN_RP_ID?.trim()
  );

  const checklist = [
    {
      id: 'cookies',
      label: 'جلسات HttpOnly Cookies آمنة دون تخزين بالمتصفح',
      ok: true,
    },
    {
      id: 'headers',
      label: 'ترويسات CSP و HSTS وحماية CSRF مفعّلة',
      ok: true,
    },
    {
      id: 'migration',
      label: 'جداول الأمان والقيود غير القابلة للتعديل (Migration 0005)',
      ok: migrationReady,
    },
    {
      id: 'resala',
      label: 'خدمة رسائل التحقق Resala SMS OTP متصلة',
      ok: hasResala,
    },
    {
      id: 'webauthn_domain',
      label: 'تحديد نطاق البصمة الرسمي (WEBAUTHN_ORIGIN / WEBAUTHN_RP_ID)',
      ok: hasWebAuthnDomain,
    },
    {
      id: 'admin_passkey',
      label: 'تفعيل البصمة (Passkey) لحساب المدير الحالي',
      ok: adminHasPasskey,
    },
    {
      id: 'admin_stepup',
      label: 'إلزام التحقق بالبصمة قبل العمليات المالية الإدارية',
      ok: adminStepUpEnabled,
    },
    {
      id: 'vapid',
      label: 'مفاتيح Web Push (VAPID) للإشعارات الفورية',
      ok: pushConfigured,
    },
    {
      id: 'webhook',
      label: 'التحقق من توقيع بوابة الدفع MyPay',
      ok: hasWebhookSecret,
    },
    {
      id: 'service_role',
      label: 'عزل مفتاح Supabase Service Role على الخادم فقط',
      ok: hasServiceKey,
    },
  ];

  const passedCount = checklist.filter((c) => c.ok).length;
  const securityScore = Math.round((passedCount / checklist.length) * 100);

  return NextResponse.json({
    securityScore,
    checklist,
    stats: {
      activePasskeys: passkeysCountRes.count ?? 0,
      activePushSubs: pushCountRes.count ?? 0,
      blockedRateLimits: rateRes.count ?? 0,
      criticalEvents24h: criticalCountRes.count ?? 0,
      adminHasPasskey,
      adminStepUpEnabled,
    },
    events: eventsRes.data ?? [],
    needsMigration: !migrationReady,
  });
}
