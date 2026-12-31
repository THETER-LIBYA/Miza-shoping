import { NextRequest, NextResponse } from 'next/server';
import {
  ANALYTICS_PRESENCE_KEY,
  DEVICE_LABELS_AR,
  SOURCE_LABELS_AR,
  dailyAnalyticsKey,
  formatAnalyticsPathLabel,
  formatCountryLabelAr,
  isoToFlagEmoji,
  normalizeDailyBucket,
  normalizePresenceList,
  todayIsoDate,
} from '@/lib/analytics';
import { requireStaff } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const startedAt = Date.now();
  const daysParam = Number(req.nextUrl.searchParams.get('days') || '14');
  const days = [7, 14, 30].includes(daysParam) ? daysParam : 14;

  const now = new Date();
  const nowMs = now.getTime();
  const currentDateKeys: string[] = [];
  const prevDateKeys: string[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    currentDateKeys.push(todayIsoDate(d));
  }
  for (let i = days * 2 - 1; i >= days; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    prevDateKeys.push(todayIsoDate(d));
  }

  const dbKeys = [
    ANALYTICS_PRESENCE_KEY,
    ...currentDateKeys.map(dailyAnalyticsKey),
    ...prevDateKeys.map(dailyAnalyticsKey),
  ];

  const periodStartIso = new Date(nowMs - days * 86_400_000).toISOString();

  const [settingsRes, productsRes, ordersRes, orderItemsRes] = await Promise.all([
    auth.supabase
      .from('app_settings')
      .select('key, value, updated_at')
      .in('key', dbKeys),
    auth.supabase
      .from('products')
      .select('id, slug, title_ar, price_lyd, thumbnail_url, is_published')
      .eq('is_archived', false),
    auth.supabase
      .from('orders')
      .select('id, status, total_lyd, created_at')
      .gte('created_at', periodStartIso),
    auth.supabase
      .from('order_items')
      .select('order_id, product_id, quantity, unit_price_lyd'),
  ]);

  const byKey = new Map<string, unknown>();
  let lastPresenceAt: string | null = null;
  for (const row of settingsRes.data ?? []) {
    byKey.set(row.key as string, row.value);
    if (row.key === ANALYTICS_PRESENCE_KEY) {
      lastPresenceAt = (row.updated_at as string | null) ?? null;
    }
  }

  const productBySlug = new Map<
    string,
    { id: string; slug: string; title_ar: string; price_lyd: number; thumbnail_url: string }
  >();
  const productSlugById = new Map<string, string>();
  const productTitleBySlug = new Map<string, string>();

  for (const p of productsRes.data ?? []) {
    const slug = String(p.slug ?? '');
    const title = String(p.title_ar ?? slug);
    const id = String(p.id ?? '');
    if (slug) {
      productBySlug.set(slug, {
        id,
        slug,
        title_ar: title,
        price_lyd: Number(p.price_lyd ?? 0),
        thumbnail_url: String(p.thumbnail_url ?? ''),
      });
      productTitleBySlug.set(slug, title);
      if (id) productSlugById.set(id, slug);
    }
  }

  // Real live presence
  const activeList = normalizePresenceList(byKey.get(ANALYTICS_PRESENCE_KEY), nowMs).sort(
    (a, b) => b.last_seen - a.last_seen
  );

  const activePagesMap = new Map<string, number>();
  for (const p of activeList) {
    activePagesMap.set(p.path, (activePagesMap.get(p.path) ?? 0) + 1);
  }
  const activePages = Array.from(activePagesMap.entries())
    .map(([path, count]) => ({
      path,
      label: formatAnalyticsPathLabel(path, productTitleBySlug),
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const liveSessions = activeList.slice(0, 25).map((entry) => ({
    sid: entry.sid.slice(0, 8),
    path: entry.path,
    pageLabel: formatAnalyticsPathLabel(entry.path, productTitleBySlug),
    device: entry.device,
    deviceLabel: DEVICE_LABELS_AR[entry.device] ?? entry.device,
    os: entry.os,
    browser: entry.browser,
    source: entry.source,
    sourceLabel: SOURCE_LABELS_AR[entry.source] ?? entry.source,
    country: entry.country ?? 'UN',
    countryLabel: formatCountryLabelAr(entry.country ?? 'UN'),
    countryFlag: isoToFlagEmoji(entry.country ?? 'UN'),
    isReturning: entry.is_returning,
    views: entry.views,
    durationSeconds: Math.max(0, Math.round((entry.last_seen - entry.first_seen) / 1000)),
    lastSeenAgoSeconds: Math.max(0, Math.round((nowMs - entry.last_seen) / 1000)),
  }));

  // Aggregate current range
  const dailySeries: Array<{ date: string; fullDate: string; pageviews: number; visitors: number }> = [];
  const totalPaths: Record<string, number> = {};
  const totalSources: Record<string, number> = {};
  const totalCountries: Record<string, number> = {};
  const totalDevices: Record<string, number> = {};
  const totalOs: Record<string, number> = {};
  const totalBrowsers: Record<string, number> = {};
  const totalHours: Record<string, number> = {};
  const totalCampaigns: Record<string, number> = {};

  let totalPageviews = 0;
  const uniqueVisitorSet = new Set<string>();
  const returningVisitorSet = new Set<string>();
  let todayPageviews = 0;
  let todayVisitors = 0;
  let trackedDaysInRange = 0;

  const todayKey = todayIsoDate(now);

  const mergeMap = (target: Record<string, number>, src: Record<string, number>) => {
    for (const [k, v] of Object.entries(src)) {
      target[k] = (target[k] ?? 0) + v;
    }
  };

  for (const dateStr of currentDateKeys) {
    const rawBucket = byKey.get(dailyAnalyticsKey(dateStr));
    if (rawBucket) trackedDaysInRange += 1;
    const bucket = normalizeDailyBucket(dateStr, rawBucket);
    const visitors = bucket.unique_hashes.length;
    totalPageviews += bucket.pageviews;
    for (const h of bucket.unique_hashes) uniqueVisitorSet.add(h);
    for (const h of bucket.returning_hashes) returningVisitorSet.add(h);

    if (dateStr === todayKey) {
      todayPageviews = bucket.pageviews;
      todayVisitors = visitors;
    }

    dailySeries.push({
      date: dateStr.slice(5),
      fullDate: dateStr,
      pageviews: bucket.pageviews,
      visitors,
    });

    mergeMap(totalPaths, bucket.paths);
    mergeMap(totalSources, bucket.sources);
    mergeMap(totalCountries, bucket.countries);
    mergeMap(totalDevices, bucket.devices);
    mergeMap(totalOs, bucket.os);
    mergeMap(totalBrowsers, bucket.browsers);
    mergeMap(totalHours, bucket.hours);
    mergeMap(totalCampaigns, bucket.campaigns);
  }

  const totalVisitors = uniqueVisitorSet.size;
  const returningVisitors = returningVisitorSet.size;

  // Previous period for real comparison deltas
  let prevPageviews = 0;
  const prevVisitorSet = new Set<string>();
  for (const dateStr of prevDateKeys) {
    const bucket = normalizeDailyBucket(dateStr, byKey.get(dailyAnalyticsKey(dateStr)));
    prevPageviews += bucket.pageviews;
    for (const h of bucket.unique_hashes) prevVisitorSet.add(h);
  }
  const prevVisitors = prevVisitorSet.size;

  // Real Orders & Conversion Funnel within period
  const validPeriodOrders = (ordersRes.data ?? []).filter(
    (o) => o.status !== 'cancelled' && o.status !== 'refunded'
  );
  const validPeriodOrderIds = new Set(validPeriodOrders.map((o) => String(o.id)));
  const periodOrdersCount = validPeriodOrders.length;
  const periodRevenueLyd = validPeriodOrders.reduce(
    (sum, o) => sum + Number(o.total_lyd ?? 0),
    0
  );

  // Per-product sales inside period
  const salesBySlug = new Map<string, { unitsSold: number; revenueLyd: number }>();
  for (const item of orderItemsRes.data ?? []) {
    if (!validPeriodOrderIds.has(String(item.order_id))) continue;
    const slug = productSlugById.get(String(item.product_id));
    if (!slug) continue;
    const cur = salesBySlug.get(slug) ?? { unitsSold: 0, revenueLyd: 0 };
    const qty = Number(item.quantity ?? 1);
    cur.unitsSold += qty;
    cur.revenueLyd += qty * Number(item.unit_price_lyd ?? 0);
    salesBySlug.set(slug, cur);
  }

  // Top Viewed Products joined with real sales
  const topViewedProducts = Object.entries(totalPaths)
    .filter(([path]) => path.startsWith('/products/'))
    .map(([path, views]) => {
      const slug = path.slice('/products/'.length);
      const prod = productBySlug.get(slug);
      const sale = salesBySlug.get(slug) ?? { unitsSold: 0, revenueLyd: 0 };
      return {
        slug,
        title: prod?.title_ar ?? slug,
        priceLyd: prod?.price_lyd ?? 0,
        thumbnailUrl: prod?.thumbnail_url ?? '',
        views,
        unitsSold: sale.unitsSold,
        revenueLyd: Number(sale.revenueLyd.toFixed(2)),
        conversionPct: views > 0 ? Number(((sale.unitsSold / views) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  // Real Funnel Steps (all percentages computed consistently against total pageviews or visitors)
  const productViewsCount = Object.entries(totalPaths)
    .filter(([path]) => path.startsWith('/products/') || path === '/tab/categories')
    .reduce((s, [, c]) => s + c, 0);
  const cartViewsCount = totalPaths['/tab/cart'] ?? 0;

  const viewsBase = Math.max(totalPageviews, 1);
  const visitorsBase = Math.max(totalVisitors, 1);
  const funnel = [
    {
      step: 'visitors',
      label: 'الزوار الفريدون',
      count: totalVisitors,
      pct: totalVisitors > 0 ? 100 : 0,
    },
    {
      step: 'browse',
      label: 'مشاهدات المنتجات والأقسام',
      count: productViewsCount,
      pct: totalPageviews > 0 ? Math.min(100, Math.round((productViewsCount / viewsBase) * 100)) : 0,
    },
    {
      step: 'cart',
      label: 'مشاهدات السلة والدفع',
      count: cartViewsCount,
      pct: totalPageviews > 0 ? Math.min(100, Math.round((cartViewsCount / viewsBase) * 100)) : 0,
    },
    {
      step: 'orders',
      label: 'الطلبات المؤكدة',
      count: periodOrdersCount,
      pct: totalVisitors > 0 ? Math.min(100, Number(((periodOrdersCount / visitorsBase) * 100).toFixed(1))) : 0,
    },
  ];

  const toSortedList = (
    map: Record<string, number>,
    labelMap?: Record<string, string>,
    limit = 10,
    resolvePathLabel = false
  ) =>
    Object.entries(map)
      .map(([key, count]) => ({
        key,
        label: resolvePathLabel
          ? formatAnalyticsPathLabel(key, productTitleBySlug)
          : labelMap?.[key] ?? key,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);

  const hourlySeries = Array.from({ length: 24 }, (_, hr) => {
    const k = String(hr).padStart(2, '0');
    return { hour: `${k}:00`, views: totalHours[k] ?? 0 };
  });

  const mobileCount = totalDevices.mobile ?? 0;
  const searchCount = (totalSources.google ?? 0) + (totalSources.bing ?? 0);
  const newVisitors = Math.max(0, totalVisitors - returningVisitors);

  const knownCountryEntries = Object.entries(totalCountries).filter(([code]) => code !== 'UN');
  const knownCountryTotal = knownCountryEntries.reduce((s, [, c]) => s + c, 0);
  const libyaCount = totalCountries.LY ?? 0;
  const internationalCount = Math.max(0, knownCountryTotal - libyaCount);
  const internationalSharePct =
    knownCountryTotal > 0 ? Math.round((internationalCount / knownCountryTotal) * 100) : 0;
  const libyaSharePct =
    knownCountryTotal > 0 ? Math.round((libyaCount / knownCountryTotal) * 100) : 0;
  const countriesBase = Math.max(
    Object.values(totalCountries).reduce((s, c) => s + c, 0),
    1
  );
  const countries = Object.entries(totalCountries)
    .map(([code, count]) => ({
      key: code,
      label: formatCountryLabelAr(code),
      flag: isoToFlagEmoji(code),
      count,
      pct: Math.round((count / countriesBase) * 100),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  return NextResponse.json(
    {
      days,
      activeNow: activeList.length,
      activePages,
      liveSessions,
      summary: {
        totalPageviews,
        totalVisitors,
        todayPageviews,
        todayVisitors,
        returningVisitors,
        newVisitors,
        pagesPerVisitor: totalVisitors > 0 ? Number((totalPageviews / totalVisitors).toFixed(1)) : 0,
        mobileSharePct: totalPageviews > 0 ? Math.round((mobileCount / totalPageviews) * 100) : 0,
        searchSharePct: totalPageviews > 0 ? Math.round((searchCount / totalPageviews) * 100) : 0,
        internationalSharePct,
        libyaSharePct,
        viewsDeltaPct: calcDeltaPct(totalPageviews, prevPageviews),
        visitorsDeltaPct: calcDeltaPct(totalVisitors, prevVisitors),
        periodOrdersCount,
        periodRevenueLyd: Number(periodRevenueLyd.toFixed(2)),
        conversionRatePct:
          totalVisitors > 0
            ? Number(((periodOrdersCount / totalVisitors) * 100).toFixed(2))
            : 0,
      },
      funnel,
      topViewedProducts,
      dailySeries,
      hourlySeries,
      sources: toSortedList(totalSources, SOURCE_LABELS_AR, 10),
      countries,
      devices: toSortedList(totalDevices, DEVICE_LABELS_AR, 5),
      os: toSortedList(totalOs, undefined, 8),
      browsers: toSortedList(totalBrowsers, undefined, 8),
      topPages: toSortedList(totalPaths, undefined, 15, true),
      campaigns: toSortedList(totalCampaigns, undefined, 10),
      health: {
        timezone: 'Africa/Tripoli (UTC+2)',
        dbLatencyMs: Date.now() - startedAt,
        trackedDaysInRange,
        lastPresenceAt,
      },
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const [delPresence, delDaily] = await Promise.all([
    auth.supabase.from('app_settings').delete().eq('key', ANALYTICS_PRESENCE_KEY),
    auth.supabase.from('app_settings').delete().like('key', 'analytics_daily_%'),
  ]);

  if (delPresence.error || delDaily.error) {
    return NextResponse.json(
      { error: delPresence.error?.message || delDaily.error?.message || 'تعذر تصفير البيانات' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, resetAt: new Date().toISOString() });
}
