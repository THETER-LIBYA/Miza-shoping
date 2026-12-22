import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';

export const SEO_SETTINGS_KEY = 'seo_public';

export interface SeoSettings {
  home_title: string;
  title_template: string;
  meta_description: string;
  keywords: string[];
  og_image_url: string;
  google_verification: string;
  bing_verification: string;
  allow_indexing: boolean;
  allow_follow: boolean;
  sitemap_product_priority: number;
  robots_disallow_extra: string[];
  updated_at?: string | null;
}

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  home_title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات',
  title_template: '%s | MIZA - ميزا شوب',
  meta_description:
    'متجر المنتجات والحلول الرقمية في ليبيا من شركة زاركون لتقنية المعلومات (ZARKON): تطبيقات موبايل، مواقع ومتاجر إلكترونية، منظومات ERP وPOS جاهزة.',
  keywords: [
    'MIZA',
    'ميزا شوب',
    'ZARKON',
    'زاركون',
    'شركة زاركون لتقنية المعلومات',
    'تطوير تطبيقات ليبيا',
    'متاجر إلكترونية طرابلس',
    'برمجة مواقع ليبيا',
    'منظومات ERP ليبيا',
    'منظومة مبيعات POS طرابلس',
    'حلول رقمية ليبيا',
    'شراء مشاريع برمجية جاهزة',
    'ربط بوابات الدفع ليبيا MyPay',
  ],
  og_image_url: '/images/zarkon/zarkon-tripoli-office.jpg',
  google_verification: '',
  bing_verification: '',
  allow_indexing: true,
  allow_follow: true,
  sitemap_product_priority: 0.8,
  robots_disallow_extra: [],
  updated_at: null,
};

export function sanitizeOgImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_SEO_SETTINGS.og_image_url;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_SEO_SETTINGS.og_image_url;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\r\n]/.test(trimmed)) {
    return trimmed.slice(0, 400);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    // ignore invalid URL
  }
  return DEFAULT_SEO_SETTINGS.og_image_url;
}

export function sanitizeVerificationToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  // Allow only safe verification meta content characters
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.slice(0, 128);
}

export function sanitizeRobotsDisallowList(raw: unknown): string[] {
  const source = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of source) {
    if (typeof item !== 'string') continue;
    const line = item.trim();
    if (!line || !line.startsWith('/')) continue;
    if (/[\r\n\t\s]/.test(line)) continue;
    const safe = line.slice(0, 120);
    if (seen.has(safe)) continue;
    seen.add(safe);
    out.push(safe);
    if (out.length >= 30) break;
  }
  return out;
}

export function normalizeSeoSettings(raw: unknown, updatedAt?: string | null): SeoSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SEO_SETTINGS, updated_at: updatedAt ?? null };
  }
  const obj = raw as Record<string, unknown>;

  const homeTitle =
    typeof obj.home_title === 'string' && obj.home_title.trim().length >= 5
      ? obj.home_title.trim().slice(0, 100)
      : DEFAULT_SEO_SETTINGS.home_title;

  const rawTemplate = typeof obj.title_template === 'string' ? obj.title_template.trim() : '';
  const titleTemplate =
    rawTemplate.length >= 3 && rawTemplate.includes('%s')
      ? rawTemplate.slice(0, 80)
      : DEFAULT_SEO_SETTINGS.title_template;

  const metaDescription =
    typeof obj.meta_description === 'string' && obj.meta_description.trim().length >= 10
      ? obj.meta_description.trim().slice(0, 320)
      : DEFAULT_SEO_SETTINGS.meta_description;

  const rawKeywords = Array.isArray(obj.keywords)
    ? obj.keywords
    : DEFAULT_SEO_SETTINGS.keywords;
  const keywords = Array.from(
    new Set(
      rawKeywords
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim().slice(0, 60))
        .filter(Boolean)
    )
  ).slice(0, 40);

  const rawPriority = Number(obj.sitemap_product_priority);
  const sitemapProductPriority = Number.isFinite(rawPriority)
    ? Math.min(1, Math.max(0.1, Math.round(rawPriority * 10) / 10))
    : DEFAULT_SEO_SETTINGS.sitemap_product_priority;

  return {
    home_title: homeTitle,
    title_template: titleTemplate,
    meta_description: metaDescription,
    keywords: keywords.length > 0 ? keywords : DEFAULT_SEO_SETTINGS.keywords,
    og_image_url: sanitizeOgImageUrl(obj.og_image_url),
    google_verification: sanitizeVerificationToken(obj.google_verification),
    bing_verification: sanitizeVerificationToken(obj.bing_verification),
    allow_indexing: typeof obj.allow_indexing === 'boolean' ? obj.allow_indexing : true,
    allow_follow: typeof obj.allow_follow === 'boolean' ? obj.allow_follow : true,
    sitemap_product_priority: sitemapProductPriority,
    robots_disallow_extra: sanitizeRobotsDisallowList(obj.robots_disallow_extra),
    updated_at: updatedAt ?? null,
  };
}

export async function loadSeoSettings(
  supabaseClient?: SupabaseClient | null
): Promise<SeoSettings> {
  const client = supabaseClient ?? getSupabaseAdminClient();
  if (!client) return { ...DEFAULT_SEO_SETTINGS };
  try {
    const { data, error } = await client
      .from('app_settings')
      .select('setting_value, updated_at')
      .eq('setting_key', SEO_SETTINGS_KEY)
      .maybeSingle();

    if (error || !data) return { ...DEFAULT_SEO_SETTINGS };
    return normalizeSeoSettings(data.setting_value, data.updated_at ?? null);
  } catch {
    return { ...DEFAULT_SEO_SETTINGS };
  }
}
