import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '@/lib/admin-auth';
import { ANALYTICS_PRESENCE_KEY, dailyAnalyticsKey, normalizePresenceList, todayIsoDate } from '@/lib/analytics';
import { getEnabledMyPayMethods, isMyPayConfigured } from '@/lib/mypay';
import { isResalaConfigured } from '@/lib/resala';
import { isWebPushConfigured } from '@/lib/web-push';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface HealthCheckItem {
  id: string;
  category: 'database' | 'analytics' | 'integrations' | 'catalog' | 'security';
  title: string;
  status: 'pass' | 'warn' | 'fail';
  latencyMs: number;
  detail: string;
  actionTab?: string;
  actionLabel?: string;
}

async function probeRemoteHost(urlStr: string): Promise<{ ok: boolean; status?: number; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const res = await fetch(urlStr, {
      method: 'HEAD',
      signal: AbortSignal.timeout(3500),
      cache: 'no-store',
    });
    return { ok: res.status < 500, status: res.status, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'تعذر الوصول للمضيف',
    };
  }
}

async function runHealthDiagnostics(req: NextRequest, activeWriteTest: boolean) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const startedAt = Date.now();
  const checks: HealthCheckItem[] = [];
  const { supabase } = auth;

  // 1. Database tables & query latency check
  const dbStart = Date.now();
  const coreTables: ReadonlyArray<{ table: string; pk: string }> = [
    { table: 'profiles', pk: 'id' },
    { table: 'products', pk: 'id' },
    { table: 'orders', pk: 'id' },
    { table: 'wallet_accounts', pk: 'id' },
    { table: 'notifications', pk: 'id' },
    { table: 'push_subscriptions', pk: 'id' },
    { table: 'security_events', pk: 'id' },
    { table: 'webauthn_credentials', pk: 'id' },
    { table: 'app_settings', pk: 'key' },
    { table: 'admin_audit_logs', pk: 'id' },
  ];

  const tableResults = await Promise.all(
    coreTables.map(async ({ table: tbl, pk }) => {
      const res = await supabase.from(tbl).select(pk, { count: 'exact', head: true });
      return {
        table: tbl,
        ok: !res.error,
        count: res.count ?? 0,
        error: res.error?.message,
      };
    })
  );
  const dbLatency = Date.now() - dbStart;
  const failedTables = tableResults.filter((t) => !t.ok);

  checks.push({
    id: 'db_core_tables',
    category: 'database',
    title: 'جداول PostgreSQL والترحيلات',
    status: failedTables.length === 0 ? 'pass' : 'fail',
    latencyMs: dbLatency,
    detail:
      failedTables.length === 0
        ? `جميع الجداول الأساسية (${coreTables.length}/${coreTables.length}) متاحة وسريعة الاستجابة (${dbLatency}ms).`
        : `جداول مفقودة أو غير متاحة: ${failedTables.map((f) => f.table).join(', ')}`,
    actionTab: 'settings',
    actionLabel: 'الإعدادات',
  });

  // 2. Analytics write/read round-trip check
  const anStart = Date.now();
  const todayKey = dailyAnalyticsKey(todayIsoDate());
  let analyticsOk = false;
  let analyticsDetail = '';

  if (activeWriteTest) {
    const pingWrite = await supabase.from('app_settings').upsert(
      {
        key: 'system_health_last_run',
        value: {
          checked_at: new Date().toISOString(),
          actor_id: auth.userId,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    const [presRes, dayRes] = await Promise.all([
      supabase.from('app_settings').select('value, updated_at').eq('key', ANALYTICS_PRESENCE_KEY).maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', todayKey).maybeSingle(),
    ]);
    const activeCount = normalizePresenceList(presRes.data?.value).length;
    const todayViews = Number((dayRes.data?.value as { pageviews?: number } | null)?.pageviews ?? 0);
    analyticsOk = !pingWrite.error && !presRes.error && !dayRes.error;
    analyticsDetail = analyticsOk
      ? `القراءة والكتابة الفعلية في app_settings تعمل بنجاح (${Date.now() - anStart}ms) · نشطون الآن: ${activeCount} · مشاهدات اليوم: ${todayViews}`
      : `فشل التحقق من الكتابة: ${pingWrite.error?.message || presRes.error?.message || dayRes.error?.message}`;
  } else {
    const [presRes, dayRes] = await Promise.all([
      supabase.from('app_settings').select('value, updated_at').eq('key', ANALYTICS_PRESENCE_KEY).maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', todayKey).maybeSingle(),
    ]);
    const activeCount = normalizePresenceList(presRes.data?.value).length;
    const todayViews = Number((dayRes.data?.value as { pageviews?: number } | null)?.pageviews ?? 0);
    analyticsOk = !presRes.error && !dayRes.error;
    analyticsDetail = analyticsOk
      ? `سجل الحضور والإحصاء اليومي متاحان · متصلون الآن: ${activeCount} · مشاهدات اليوم: ${todayViews}`
      : `تعذر قراءة بيانات التحليلات: ${presRes.error?.message || dayRes.error?.message}`;
  }

  checks.push({
    id: 'analytics_pipeline',
    category: 'analytics',
    title: 'مسار تتبع الزوار والتحليلات الحية',
    status: analyticsOk ? 'pass' : 'fail',
    latencyMs: Date.now() - anStart,
    detail: analyticsDetail,
    actionTab: 'analytics',
    actionLabel: 'لوحة الزوار',
  });

  // 3. External Gateways & Keys Check (Resala, MyPay, Web Push, Gemini)
  const resalaReady = isResalaConfigured();
  const mypayReady = isMyPayConfigured();
  const mypayMethods = mypayReady ? getEnabledMyPayMethods() : [];
  const pushReady = isWebPushConfigured();
  const geminiReady = Boolean(process.env.GEMINI_API_KEY?.trim());

  let mypayProbeText = '';
  let mypayStatus: 'pass' | 'warn' | 'fail' = mypayReady ? 'pass' : 'warn';
  let mypayLatency = 0;

  if (mypayReady && activeWriteTest && process.env.MYPAY_BASE_URL) {
    const probe = await probeRemoteHost(process.env.MYPAY_BASE_URL);
    mypayLatency = probe.latencyMs;
    if (!probe.ok) {
      mypayStatus = 'warn';
      mypayProbeText = ` · تعذر الوصول المباشر للرابط (${probe.error || `HTTP ${probe.status}`})`;
    } else {
      mypayProbeText = ` · اتصال الخادم مؤكد (${probe.latencyMs}ms)`;
    }
  }

  checks.push({
    id: 'gateway_mypay',
    category: 'integrations',
    title: 'بوابة الدفع الإلكتروني MyPay',
    status: mypayStatus,
    latencyMs: mypayLatency,
    detail: mypayReady
      ? `مهيأة بالكامل (${mypayMethods.length} وسائل دفع نشطة)${mypayProbeText}`
      : 'مفاتيح MyPay غير مكتملة في متغيرات البيئة — لن يتمكن العملاء من شحن المحفظة إلكترونياً.',
    actionTab: 'payments',
    actionLabel: 'المدفوعات',
  });

  checks.push({
    id: 'gateway_resala',
    category: 'integrations',
    title: 'بوابة رسائل التحقق Resala SMS OTP',
    status: resalaReady ? 'pass' : 'warn',
    latencyMs: 0,
    detail: resalaReady
      ? 'مفتاح RESALA_API_KEY مفعّل وجاهز لإرسال رموز التحقق للهواتف الليبية.'
      : 'RESALA_API_KEY غير مضبوط — تسجيل الدخول عبر SMS متوقف مؤقتاً.',
    actionTab: 'settings',
    actionLabel: 'الإعدادات',
  });

  checks.push({
    id: 'gateway_push_ai',
    category: 'integrations',
    title: 'الإشعارات الفورية (VAPID) والذكاء الاصطناعي (Gemini)',
    status: pushReady && geminiReady ? 'pass' : 'warn',
    latencyMs: 0,
    detail: `Web Push: ${pushReady ? 'مفعّل' : 'غير مضبوط'} · مساعد إضافة المنتجات Gemini: ${geminiReady ? 'مفعّل' : 'غير مضبوط'}`,
    actionTab: 'notifications',
    actionLabel: 'الإشعارات',
  });

  // 4. Catalog & SEO Hygiene
  const catStart = Date.now();
  const [prodRes, seoRes] = await Promise.all([
    supabase
      .from('products')
      .select('id, slug, title_ar, thumbnail_url, short_description_ar, price_lyd, is_published')
      .eq('is_archived', false)
      .eq('is_published', true),
    supabase.from('app_settings').select('value').eq('key', 'seo_settings').maybeSingle(),
  ]);
  const published = prodRes.data ?? [];
  const missingThumb = published.filter((p) => !String(p.thumbnail_url ?? '').trim()).length;
  const weakDesc = published.filter((p) => String(p.short_description_ar ?? '').trim().length < 20).length;
  const zeroPrice = published.filter((p) => Number(p.price_lyd ?? 0) <= 0).length;

  checks.push({
    id: 'catalog_seo_hygiene',
    category: 'catalog',
    title: 'سلامة الكتالوج والسيو (SEO)',
    status: published.length === 0 || missingThumb > 0 || zeroPrice > 0 ? 'warn' : weakDesc > 0 ? 'warn' : 'pass',
    latencyMs: Date.now() - catStart,
    detail:
      published.length === 0
        ? 'لا توجد منتجات منشورة في قاعدة البيانات بعد.'
        : `منشور: ${published.length} منتج · صور مفقودة: ${missingThumb} · وصف مختصر قصير: ${weakDesc} · إعدادات SEO: ${seoRes.data ? 'محفوظة' : 'افتراضية'}`,
    actionTab: 'seo',
    actionLabel: 'إعدادات السيو',
  });

  // 5. Operations & Security Backlog
  const secStart = Date.now();
  const since24h = new Date(Date.now() - 86_400_000).toISOString();
  const [pendingOrdRes, pendingDepRes, openTickRes, critSecRes] = await Promise.all([
    supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['processing', 'preparing']),
    supabase.from('wallet_deposits').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
    supabase.from('security_events').select('id', { count: 'exact', head: true }).eq('severity', 'critical').gte('created_at', since24h),
  ]);

  const pendingOrd = pendingOrdRes.count ?? 0;
  const pendingDep = pendingDepRes.count ?? 0;
  const openTick = openTickRes.count ?? 0;
  const critSec = critSecRes.count ?? 0;

  checks.push({
    id: 'ops_security_posture',
    category: 'security',
    title: 'العمليات المعلقة والأمن السيبراني',
    status: critSec > 0 ? 'fail' : pendingOrd > 5 || openTick > 5 ? 'warn' : 'pass',
    latencyMs: Date.now() - secStart,
    detail: `طلبات بانتظار التنفيذ: ${pendingOrd} · إيداعات معلقة: ${pendingDep} · تذاكر مفتوحة: ${openTick} · أحداث أمنية حرجة (24س): ${critSec}`,
    actionTab: critSec > 0 ? 'security' : 'orders',
    actionLabel: critSec > 0 ? 'مركز الأمان' : 'الطلبات',
  });

  const passed = checks.filter((c) => c.status === 'pass').length;
  const warnings = checks.filter((c) => c.status === 'warn').length;
  const failed = checks.filter((c) => c.status === 'fail').length;
  const overallStatus: 'healthy' | 'warning' | 'critical' =
    failed > 0 ? 'critical' : warnings > 0 ? 'warning' : 'healthy';

  const tableCounts: Record<string, { ok: boolean; count: number; error?: string }> = {};
  for (const r of tableResults) {
    tableCounts[r.table] = { ok: r.ok, count: r.count, ...(r.error ? { error: r.error } : {}) };
  }

  return NextResponse.json(
    {
      checkedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startedAt,
      overallStatus,
      activeWriteTest,
      summary: {
        passed,
        warnings,
        failed,
        total: checks.length,
      },
      checks,
      tableCounts,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function GET(req: NextRequest) {
  return runHealthDiagnostics(req, false);
}

export async function POST(req: NextRequest) {
  return runHealthDiagnostics(req, true);
}
