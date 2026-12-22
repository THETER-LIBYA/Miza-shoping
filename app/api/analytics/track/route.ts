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
  normalizeDailyBucket,
  normalizePresenceList,
  normalizeTrackPath,
  todayIsoDate,
} from '@/lib/analytics';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const trackSchema = z.object({
  path: z.string().min(1).max(200),
  sid: z.string().min(6).max(64),
  referrer: z.string().max(400).optional().nullable(),
  utm_source: z.string().max(80).optional().nullable(),
  utm_campaign: z.string().max(80).optional().nullable(),
  heartbeat: z.boolean().optional().default(false),
});

// Lightweight in-memory per-session rate guard (avoids unnecessary DB writes on floods)
const lastHitMap = new Map<string, number>();

function allowHit(sid: string, heartbeat: boolean): boolean {
  const now = Date.now();
  if (lastHitMap.size > 4000) {
    lastHitMap.clear();
  }
  const minGapMs = heartbeat ? 20_000 : 1_500;
  const key = `${sid}:${heartbeat ? 'h' : 'p'}`;
  const prev = lastHitMap.get(key) ?? 0;
  if (now - prev < minGapMs) return false;
  lastHitMap.set(key, now);
  return true;
}

export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent') ?? '';
  if (isBotUserAgent(ua)) {
    return new NextResponse(null, { status: 204 });
  }

  const parsed = trackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return new NextResponse(null, { status: 204 });
  }

  const safePath = normalizeTrackPath(parsed.data.path);
  if (!safePath) {
    return new NextResponse(null, { status: 204 });
  }

  const now = new Date();
  const nowMs = now.getTime();
  const dateStr = todayIsoDate(now);
  const visitorHash = anonymizeVisitorHash(parsed.data.sid, dateStr);

  if (!allowHit(visitorHash, parsed.data.heartbeat)) {
    return new NextResponse(null, { status: 204 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return new NextResponse(null, { status: 204 });
  }

  const source = classifyReferrer(parsed.data.referrer, parsed.data.utm_source);
  const { device, os, browser } = detectClientProfile(ua);

  try {
    // 1. Update live presence (rolling 5-minute active visitors)
    const { data: presRow } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', ANALYTICS_PRESENCE_KEY)
      .maybeSingle();

    const active = normalizePresenceList(presRow?.value, nowMs).filter(
      (entry) => entry.sid !== visitorHash
    );
    active.push({
      sid: visitorHash,
      path: safePath,
      device,
      source,
      last_seen: nowMs,
    });

    const writes: PromiseLike<unknown>[] = [
      supabase.from('app_settings').upsert({
        key: ANALYTICS_PRESENCE_KEY,
        value: active.slice(-500),
        updated_at: now.toISOString(),
      }),
    ];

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
      if (!bucket.unique_hashes.includes(visitorHash) && bucket.unique_hashes.length < 1500) {
        bucket.unique_hashes.push(visitorHash);
      }
      incrementBucketMap(bucket.paths, safePath, 80);
      incrementBucketMap(bucket.sources, source, 20);
      incrementBucketMap(bucket.devices, device, 5);
      incrementBucketMap(bucket.os, os, 12);
      incrementBucketMap(bucket.browsers, browser, 12);
      const hourKey = String(now.getUTCHours()).padStart(2, '0');
      bucket.hours[hourKey] = (bucket.hours[hourKey] ?? 0) + 1;

      const campaign = parsed.data.utm_campaign?.trim();
      if (campaign) {
        incrementBucketMap(bucket.campaigns, campaign, 25);
      }

      writes.push(
        supabase.from('app_settings').upsert({
          key: dayKey,
          value: bucket,
          updated_at: now.toISOString(),
        })
      );
    }

    await Promise.all(writes);
  } catch {
    // Analytics must never break storefront UX
  }

  return new NextResponse(null, { status: 204 });
}
