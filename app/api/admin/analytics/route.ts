import { NextRequest, NextResponse } from 'next/server';
import {
  ANALYTICS_PRESENCE_KEY,
  DEVICE_LABELS_AR,
  SOURCE_LABELS_AR,
  dailyAnalyticsKey,
  normalizeDailyBucket,
  normalizePresenceList,
  todayIsoDate,
} from '@/lib/analytics';
import { requireStaff } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const daysParam = Number(req.nextUrl.searchParams.get('days') || '14');
  const days = [7, 14, 30].includes(daysParam) ? daysParam : 14;

  const now = new Date();
  const dateKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    dateKeys.push(todayIsoDate(d));
  }

  const dbKeys = [ANALYTICS_PRESENCE_KEY, ...dateKeys.map(dailyAnalyticsKey)];
  const { data } = await auth.supabase
    .from('app_settings')
    .select('key, value')
    .in('key', dbKeys);

  const byKey = new Map<string, unknown>();
  for (const row of data ?? []) {
    byKey.set(row.key as string, row.value);
  }

  const activeList = normalizePresenceList(byKey.get(ANALYTICS_PRESENCE_KEY), now.getTime());
  const activePagesMap = new Map<string, number>();
  for (const p of activeList) {
    activePagesMap.set(p.path, (activePagesMap.get(p.path) ?? 0) + 1);
  }
  const activePages = Array.from(activePagesMap.entries())
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const dailySeries: Array<{ date: string; fullDate: string; pageviews: number; visitors: number }> = [];
  const totalPaths: Record<string, number> = {};
  const totalSources: Record<string, number> = {};
  const totalDevices: Record<string, number> = {};
  const totalOs: Record<string, number> = {};
  const totalBrowsers: Record<string, number> = {};
  const totalHours: Record<string, number> = {};
  const totalCampaigns: Record<string, number> = {};

  let totalPageviews = 0;
  let totalVisitors = 0;
  let todayPageviews = 0;
  let todayVisitors = 0;

  const todayKey = todayIsoDate(now);

  const mergeMap = (target: Record<string, number>, src: Record<string, number>) => {
    for (const [k, v] of Object.entries(src)) {
      target[k] = (target[k] ?? 0) + v;
    }
  };

  for (const dateStr of dateKeys) {
    const bucket = normalizeDailyBucket(dateStr, byKey.get(dailyAnalyticsKey(dateStr)));
    const visitors = bucket.unique_hashes.length;
    totalPageviews += bucket.pageviews;
    totalVisitors += visitors;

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
    mergeMap(totalDevices, bucket.devices);
    mergeMap(totalOs, bucket.os);
    mergeMap(totalBrowsers, bucket.browsers);
    mergeMap(totalHours, bucket.hours);
    mergeMap(totalCampaigns, bucket.campaigns);
  }

  const toSortedList = (
    map: Record<string, number>,
    labelMap?: Record<string, string>,
    limit = 10
  ) =>
    Object.entries(map)
      .map(([key, count]) => ({
        key,
        label: labelMap?.[key] ?? key,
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

  return NextResponse.json(
    {
      days,
      activeNow: activeList.length,
      activePages,
      summary: {
        totalPageviews,
        totalVisitors,
        todayPageviews,
        todayVisitors,
        pagesPerVisitor: totalVisitors > 0 ? Number((totalPageviews / totalVisitors).toFixed(1)) : 0,
        mobileSharePct: totalPageviews > 0 ? Math.round((mobileCount / totalPageviews) * 100) : 0,
        searchSharePct: totalPageviews > 0 ? Math.round((searchCount / totalPageviews) * 100) : 0,
      },
      dailySeries,
      hourlySeries,
      sources: toSortedList(totalSources, SOURCE_LABELS_AR, 10),
      devices: toSortedList(totalDevices, DEVICE_LABELS_AR, 5),
      os: toSortedList(totalOs, undefined, 8),
      browsers: toSortedList(totalBrowsers, undefined, 8),
      topPages: toSortedList(totalPaths, undefined, 15),
      campaigns: toSortedList(totalCampaigns, undefined, 10),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
