import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ANALYTICS_PRESENCE_KEY,
  anonymizeVisitorHash,
  classifyReferrer,
  dailyAnalyticsKey,
  detectClientProfile,
  incrementBucketMap,
  isBotUserAgent,
  libyaHourString,
  normalizeDailyBucket,
  normalizePresenceList,
  normalizeTrackPath,
  todayIsoDate,
} from '@/lib/analytics';
import { resolveVisitorCountryCode } from '@/lib/geo';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const trackSchema = z.object({
  path: z.string().min(1).max(200),
  sid: z.string().min(6).max(64),
  referrer: z.string().max(400).optional().nullable(),
  utm_source: z.string().max(80).optional().nullable(),
  utm_campaign: z.string().max(80).optional().nullable(),
  is_returning: z.boolean().optional().default(false),
  heartbeat: z.boolean().optional().default(false),
  diagnostic: z.boolean().optional().default(false),
});

// Lightweight in-memory per-session rate guard (avoids unnecessary DB writes on floods)
const lastHitMap = new Map<string, number>();

function allowHit(sid: string, heartbeat: boolean): boolean {
  const now = Date.now();
  if (lastHitMap.size > 4000) {
    lastHitMap.clear();
  }
  const minGapMs = heartbeat ? 15_000 : 1_000;
  const key = `${sid}:${heartbeat ? 'h' : 'p'}`;
  const prev = lastHitMap.get(key) ?? 0;
  if (now - prev < minGapMs) return false;
  lastHitMap.set(key, now);
  return true;
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const parsed = trackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return new NextResponse(null, { status: 204 });
  }

  const supabase = getSupabaseAdminClient();

  // Diagnostic ping mode (used by admin pipeline verification without inflating visitor counts)
  if (parsed.data.diagnostic) {
    if (!supabase) {
      return NextResponse.json(
        { ok: false, dbConnected: false, error: 'Supabase admin client is not configured' },
        { status: 200 }
      );
    }
    const { data, error } = await supabase
      .from('app_settings')
      .select('key, updated_at')
      .eq('key', ANALYTICS_PRESENCE_KEY)
      .maybeSingle();

    return NextResponse.json({
      ok: !error,
      dbConnected: true,
      hasPresenceRow: Boolean(data),
      lastPresenceUpdate: data?.updated_at ?? null,
      latencyMs: Date.now() - startedAt,
      error: error?.message ?? null,
    });
  }

  // Skip owner/admin excluded browser and browser prefetch/preview requests
  if (req.cookies.get('miza_ignore_analytics')?.value === '1') {
    return new NextResponse(null, { status: 204 });
  }
  const purpose = (
    req.headers.get('sec-purpose') ||
    req.headers.get('purpose') ||
    req.headers.get('x-purpose') ||
    ''
  ).toLowerCase();
  if (
    purpose.includes('prefetch') ||
    purpose.includes('preview') ||
    req.headers.get('next-router-prefetch') === '1' ||
    req.headers.get('x-middleware-prefetch') === '1'
  ) {
    return new NextResponse(null, { status: 204 });
  }

  const ua = req.headers.get('user-agent') ?? '';
  if (isBotUserAgent(ua)) {
    return new NextResponse(null, { status: 204 });
  }

  const safePath = normalizeTrackPath(parsed.data.path);
  if (!safePath) {
    return new NextResponse(null, { status: 204 });
  }

  const now = new Date();
  const nowMs = now.getTime();
  const dateStr = todayIsoDate(now);
  const visitorHash = anonymizeVisitorHash(parsed.data.sid);

  if (!allowHit(visitorHash, parsed.data.heartbeat)) {
    return new NextResponse(null, { status: 204 });
  }

  if (!supabase) {
    return new NextResponse(null, { status: 204 });
  }

  const source = classifyReferrer(parsed.data.referrer, parsed.data.utm_source);
  const { device, os, browser } = detectClientProfile(ua);
  const country = resolveVisitorCountryCode(req.headers) ?? 'UN';

  try {
    // 1. Update live presence (rolling 5-minute active visitors)
    const { data: presRow } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', ANALYTICS_PRESENCE_KEY)
      .maybeSingle();

    const currentActive = normalizePresenceList(presRow?.value, nowMs);
    const existing = currentActive.find((entry) => entry.sid === visitorHash);
    const active = currentActive.filter((entry) => entry.sid !== visitorHash);

    active.push({
      sid: visitorHash,
      path: safePath,
      device,
      os,
      browser,
      source: existing && source === 'direct' ? existing.source : source,
      first_seen: existing?.first_seen ?? nowMs,
      last_seen: nowMs,
      views: existing
        ? existing.views + (parsed.data.heartbeat ? 0 : 1)
        : 1,
      is_returning: parsed.data.is_returning || Boolean(existing?.is_returning),
      country:
        country !== 'UN'
          ? country
          : existing?.country && existing.country !== 'UN'
          ? existing.country
          : 'UN',
    });

    const presWrite = supabase.from('app_settings').upsert(
      {
        key: ANALYTICS_PRESENCE_KEY,
        value: active.slice(-500),
        updated_at: now.toISOString(),
      },
      { onConflict: 'key' }
    );

    // 2. Increment daily traffic stats only for genuine pageviews (not heartbeats)
    if (!parsed.data.heartbeat) {
      const dayKey = dailyAnalyticsKey(dateStr);
      const { data: dayRow } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', dayKey)
        .maybeSingle();

      const bucket = normalizeDailyBucket(dateStr, dayRow?.value);
      bucket.pageviews += 1;

      if (!bucket.unique_hashes.includes(visitorHash) && bucket.unique_hashes.length < 2000) {
        bucket.unique_hashes.push(visitorHash);
      }
      if (
        parsed.data.is_returning &&
        !bucket.returning_hashes.includes(visitorHash) &&
        bucket.returning_hashes.length < 2000
      ) {
        bucket.returning_hashes.push(visitorHash);
      }

      incrementBucketMap(bucket.paths, safePath, 80);
      incrementBucketMap(bucket.sources, source, 20);
      incrementBucketMap(bucket.countries, country, 80);
      incrementBucketMap(bucket.devices, device, 5);
      incrementBucketMap(bucket.os, os, 12);
      incrementBucketMap(bucket.browsers, browser, 12);

      const hourKey = libyaHourString(now);
      bucket.hours[hourKey] = (bucket.hours[hourKey] ?? 0) + 1;

      const campaign = parsed.data.utm_campaign?.trim();
      if (campaign) {
        incrementBucketMap(bucket.campaigns, campaign, 25);
      }

      const [pRes, dRes] = await Promise.all([
        presWrite,
        supabase.from('app_settings').upsert(
          {
            key: dayKey,
            value: bucket,
            updated_at: now.toISOString(),
          },
          { onConflict: 'key' }
        ),
      ]);

      if (pRes.error) console.error('Analytics presence upsert error:', pRes.error.message);
      if (dRes.error) console.error('Analytics daily upsert error:', dRes.error.message);
    } else {
      const pRes = await presWrite;
      if (pRes.error) console.error('Analytics presence heartbeat upsert error:', pRes.error.message);
    }
  } catch (err) {
    console.error('Analytics track exception:', err);
  }

  return NextResponse.json({ ok: true });
}
