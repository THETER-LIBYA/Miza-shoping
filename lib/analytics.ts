import crypto from 'node:crypto';

export const ANALYTICS_PRESENCE_KEY = 'analytics_presence';
export const ANALYTICS_DAILY_PREFIX = 'analytics_daily_';
export const PRESENCE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes active window

export interface PresenceEntry {
  sid: string;
  path: string;
  device: 'mobile' | 'desktop' | 'tablet';
  source: string;
  last_seen: number;
}

export interface DailyAnalyticsBucket {
  date: string;
  pageviews: number;
  unique_hashes: string[];
  paths: Record<string, number>;
  sources: Record<string, number>;
  devices: Record<string, number>;
  os: Record<string, number>;
  browsers: Record<string, number>;
  hours: Record<string, number>;
  campaigns: Record<string, number>;
}

export const SOURCE_LABELS_AR: Record<string, string> = {
  direct: 'دخول مباشر',
  google: 'بحث Google',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  twitter: 'X / Twitter',
  youtube: 'YouTube',
  bing: 'بحث Bing',
  other: 'مصادر أخرى',
};

export const DEVICE_LABELS_AR: Record<string, string> = {
  mobile: 'هاتف ذكي',
  desktop: 'حاسوب',
  tablet: 'جهاز لوحي',
};

export function todayIsoDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function dailyAnalyticsKey(dateStr: string): string {
  return `${ANALYTICS_DAILY_PREFIX}${dateStr}`;
}

export function isBotUserAgent(ua: string): boolean {
  if (!ua) return true;
  return /bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client|facebookexternalhit|whatsapp|telegrambot/i.test(
    ua
  );
}

export function normalizeTrackPath(raw: string): string | null {
  const cleaned = raw.trim().split('?')[0].split('#')[0];
  if (!cleaned.startsWith('/')) return null;
  if (
    cleaned.startsWith('/admin') ||
    cleaned.startsWith('/api') ||
    cleaned.startsWith('/_next') ||
    cleaned.startsWith('/offline')
  ) {
    return null;
  }
  const compact = cleaned.length > 1 ? cleaned.replace(/\/+$/, '') : '/';
  return compact.slice(0, 120);
}

export function classifyReferrer(referrer?: string | null, utmSource?: string | null): string {
  const utm = (utmSource ?? '').trim().toLowerCase();
  if (utm) {
    if (utm.includes('google')) return 'google';
    if (utm.includes('fb') || utm.includes('facebook') || utm.includes('meta')) return 'facebook';
    if (utm.includes('ig') || utm.includes('insta')) return 'instagram';
    if (utm.includes('tiktok') || utm.includes('tt')) return 'tiktok';
    if (utm.includes('wa') || utm.includes('whatsapp')) return 'whatsapp';
    if (utm.includes('tg') || utm.includes('telegram')) return 'telegram';
    if (utm.includes('twitter') || utm === 'x') return 'twitter';
    if (utm.includes('youtube') || utm === 'yt') return 'youtube';
    if (utm.includes('bing')) return 'bing';
    return 'other';
  }

  const ref = (referrer ?? '').trim();
  if (!ref) return 'direct';
  try {
    const parsed = new URL(ref);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('zarkon.ly') || host === 'localhost' || host === '127.0.0.1') {
      return 'direct';
    }
    if (host.includes('google.')) return 'google';
    if (host.includes('bing.')) return 'bing';
    if (host.includes('facebook.') || host.includes('fb.com') || host.includes('m.facebook')) return 'facebook';
    if (host.includes('instagram.')) return 'instagram';
    if (host.includes('tiktok.')) return 'tiktok';
    if (host.includes('whatsapp.') || host.includes('wa.me')) return 'whatsapp';
    if (host.includes('t.me') || host.includes('telegram.')) return 'telegram';
    if (host.includes('twitter.') || host === 'x.com' || host.endsWith('.x.com') || host === 't.co') return 'twitter';
    if (host.includes('youtube.') || host.includes('youtu.be')) return 'youtube';
    return 'other';
  } catch {
    return 'direct';
  }
}

export function detectClientProfile(ua: string): {
  device: 'mobile' | 'desktop' | 'tablet';
  os: string;
  browser: string;
} {
  const device: 'mobile' | 'desktop' | 'tablet' = /iPad|Tablet/i.test(ua)
    ? 'tablet'
    : /Android|iPhone|iPod|Mobile/i.test(ua)
    ? 'mobile'
    : 'desktop';

  let os = 'أخرى';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'أخرى';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return { device, os, browser };
}

export function anonymizeVisitorHash(rawSid: string, dateStr: string): string {
  const salt = process.env.ADMIN_GATE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'miza-zarkon-analytics';
  return crypto
    .createHash('sha256')
    .update(`${dateStr}:${salt}:${rawSid}`)
    .digest('hex')
    .slice(0, 16);
}

export function createEmptyDailyBucket(date: string): DailyAnalyticsBucket {
  return {
    date,
    pageviews: 0,
    unique_hashes: [],
    paths: {},
    sources: {},
    devices: {},
    os: {},
    browsers: {},
    hours: {},
    campaigns: {},
  };
}

export function normalizeDailyBucket(date: string, raw: unknown): DailyAnalyticsBucket {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyDailyBucket(date);
  }
  const obj = raw as Record<string, unknown>;
  const safeNumMap = (m: unknown): Record<string, number> => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k.slice(0, 120)] = Math.floor(v);
      }
    }
    return out;
  };
  const unique_hashes = Array.isArray(obj.unique_hashes)
    ? obj.unique_hashes.filter((h): h is string => typeof h === 'string').slice(0, 1500)
    : [];

  return {
    date,
    pageviews: typeof obj.pageviews === 'number' && Number.isFinite(obj.pageviews) ? Math.floor(obj.pageviews) : 0,
    unique_hashes,
    paths: safeNumMap(obj.paths),
    sources: safeNumMap(obj.sources),
    devices: safeNumMap(obj.devices),
    os: safeNumMap(obj.os),
    browsers: safeNumMap(obj.browsers),
    hours: safeNumMap(obj.hours),
    campaigns: safeNumMap(obj.campaigns),
  };
}

export function normalizePresenceList(raw: unknown, nowMs = Date.now()): PresenceEntry[] {
  if (!raw || !Array.isArray(raw)) return [];
  const cutoff = nowMs - PRESENCE_WINDOW_MS;
  const out: PresenceEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (
      typeof o.sid !== 'string' ||
      typeof o.path !== 'string' ||
      typeof o.last_seen !== 'number' ||
      o.last_seen < cutoff
    ) {
      continue;
    }
    const dev = o.device === 'mobile' || o.device === 'tablet' || o.device === 'desktop' ? o.device : 'desktop';
    out.push({
      sid: o.sid.slice(0, 24),
      path: o.path.slice(0, 120),
      device: dev,
      source: typeof o.source === 'string' ? o.source.slice(0, 32) : 'direct',
      last_seen: o.last_seen,
    });
  }
  return out.slice(-500);
}

export function incrementBucketMap(map: Record<string, number>, key: string, maxKeys = 80): void {
  const safeKey = key.trim().slice(0, 120);
  if (!safeKey) return;
  if (map[safeKey] !== undefined) {
    map[safeKey] += 1;
    return;
  }
  if (Object.keys(map).length < maxKeys) {
    map[safeKey] = 1;
  } else {
    map.other = (map.other ?? 0) + 1;
  }
}
