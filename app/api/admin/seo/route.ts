import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { INITIAL_PRODUCTS } from '@/lib/catalog-data';
import { getSiteUrl } from '@/lib/seo';
import {
  SEO_SETTINGS_KEY,
  loadSeoSettings,
  normalizeSeoSettings,
} from '@/lib/seo-settings';

export const dynamic = 'force-dynamic';

interface AuditProductInput {
  slug: string;
  title_ar: string;
  short_description_ar?: string | null;
  thumbnail_url?: string | null;
  is_published?: boolean;
}

interface ProductAuditIssue {
  slug: string;
  title_ar: string;
  issues: string[];
  severity: 'ok' | 'warn' | 'critical';
}

function computeSeoAudit(
  settings: ReturnType<typeof normalizeSeoSettings>,
  products: AuditProductInput[],
  envGoogleVerificationSet: boolean
) {
  const published = products.filter((p) => p.is_published !== false);
  const weakItems: ProductAuditIssue[] = [];

  let missingDescCount = 0;
  let missingThumbCount = 0;
  let titleLengthIssues = 0;

  for (const p of published) {
    const issues: string[] = [];
    const titleLen = (p.title_ar || '').trim().length;
    const descLen = (p.short_description_ar || '').trim().length;
    const thumb = (p.thumbnail_url || '').trim();

    if (titleLen < 8 || titleLen > 70) {
      issues.push(titleLen < 8 ? 'العنوان قصير جداً (أقل من 8 أحرف)' : 'العنوان طويل (أكثر من 70 حرفاً)');
      titleLengthIssues += 1;
    }
    if (descLen < 35) {
      issues.push('الوصف القصير مفقود أو قصير جداً (يُفضّل 60-155 حرفاً)');
      missingDescCount += 1;
    }
    if (!thumb) {
      issues.push('لا توجد صورة مصغّرة للمشاركة (OG Image)');
      missingThumbCount += 1;
    }

    if (issues.length > 0) {
      weakItems.push({
        slug: p.slug,
        title_ar: p.title_ar,
        issues,
        severity: !thumb || descLen < 15 ? 'critical' : 'warn',
      });
    }
  }

  let score = 0;
  // Site-wide signals (60 pts)
  const homeTitleLen = settings.home_title.trim().length;
  if (homeTitleLen >= 25 && homeTitleLen <= 68) score += 15;
  else if (homeTitleLen >= 10) score += 9;

  const metaDescLen = settings.meta_description.trim().length;
  if (metaDescLen >= 90 && metaDescLen <= 165) score += 15;
  else if (metaDescLen >= 40) score += 9;

  if (settings.keywords.length >= 5) score += 8;
  else if (settings.keywords.length >= 1) score += 4;

  if (settings.og_image_url) score += 8;
  if (settings.allow_indexing && settings.allow_follow) score += 8;
  if (settings.google_verification || envGoogleVerificationSet) score += 6;

  // Product catalog signals (40 pts)
  if (published.length === 0) {
    score += 20;
  } else {
    const descOkRatio = Math.max(0, 1 - missingDescCount / published.length);
    const thumbOkRatio = Math.max(0, 1 - missingThumbCount / published.length);
    const titleOkRatio = Math.max(0, 1 - titleLengthIssues / published.length);
    score += Math.round(descOkRatio * 18 + thumbOkRatio * 14 + titleOkRatio * 8);
  }

  return {
    score: Math.min(100, Math.max(0, score)),
    totalPublished: published.length,
    healthyProducts: Math.max(0, published.length - weakItems.length),
    missingDescCount,
    missingThumbCount,
    titleLengthIssues,
    globalChecks: [
      {
        label: 'طول عنوان الرئيسية (25–68 حرفاً)',
        ok: homeTitleLen >= 25 && homeTitleLen <= 68,
        value: `${homeTitleLen} حرفاً`,
      },
      {
        label: 'طول الوصف التعريفي (90–165 حرفاً)',
        ok: metaDescLen >= 90 && metaDescLen <= 165,
        value: `${metaDescLen} حرفاً`,
      },
      {
        label: 'تغطية الكلمات المفتاحية (5+ كلمات)',
        ok: settings.keywords.length >= 5,
        value: `${settings.keywords.length} كلمة`,
      },
      {
        label: 'صورة المشاركة الاجتماعية الافتراضية',
        ok: Boolean(settings.og_image_url),
        value: settings.og_image_url ? 'مضبوطة' : 'غير مضبوطة',
      },
      {
        label: 'السماح لمحركات البحث بالأرشفة (index/follow)',
        ok: settings.allow_indexing && settings.allow_follow,
        value: settings.allow_indexing ? 'مسموح بالأرشفة' : 'محجوب مؤقتاً',
      },
      {
        label: 'توثيق ملكية الموقع في Google Search Console',
        ok: Boolean(settings.google_verification || envGoogleVerificationSet),
        value:
          settings.google_verification || envGoogleVerificationSet
            ? 'موثّق'
            : 'غير مضاف بعد',
      },
    ],
    weakItems: weakItems.slice(0, 25),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const settings = await loadSeoSettings(auth.supabase);
  const envGoogleVerificationSet = Boolean(process.env.GOOGLE_SITE_VERIFICATION?.trim());

  let productRows: AuditProductInput[] = [];
  try {
    const { data } = await auth.supabase
      .from('products')
      .select('slug, title_ar, short_description_ar, thumbnail_url, is_published, is_archived')
      .eq('is_archived', false)
      .order('updated_at', { ascending: false })
      .limit(200);
    if (data && data.length > 0) {
      productRows = data as AuditProductInput[];
    }
  } catch {
    // fallback below
  }

  if (productRows.length === 0) {
    productRows = INITIAL_PRODUCTS.map((p) => ({
      slug: p.slug,
      title_ar: p.title_ar,
      short_description_ar: p.short_description_ar,
      thumbnail_url: p.thumbnail_url,
      is_published: p.is_published,
    }));
  }

  const audit = computeSeoAudit(settings, productRows, envGoogleVerificationSet);

  return NextResponse.json(
    {
      settings,
      audit,
      siteUrl: getSiteUrl(),
      envGoogleVerificationSet,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const seoPatchSchema = z.object({
  home_title: z.string().trim().min(5).max(100),
  title_template: z.string().trim().min(3).max(80).refine((v) => v.includes('%s'), {
    message: 'قالب العنوان يجب أن يحتوي على %s لوضع اسم الصفحة.',
  }),
  meta_description: z.string().trim().min(10).max(320),
  keywords: z.array(z.string().trim().min(1).max(60)).min(1).max(40),
  og_image_url: z.string().trim().max(400),
  google_verification: z.string().trim().max(128).optional().default(''),
  bing_verification: z.string().trim().max(128).optional().default(''),
  allow_indexing: z.boolean(),
  allow_follow: z.boolean(),
  sitemap_product_priority: z.number().min(0.1).max(1),
  robots_disallow_extra: z.array(z.string().trim().max(120)).max(30).optional().default([]),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const rawBody = await req.json().catch(() => null);
  const parsed = seoPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات إعدادات السيو غير صالحة.' },
      { status: 400 }
    );
  }

  // Validate OG image explicitly (reject javascript:/data: etc.)
  const og = parsed.data.og_image_url;
  if (og) {
    const isRelative = og.startsWith('/') && !og.startsWith('//') && !/[\r\n]/.test(og);
    let isHttp = false;
    try {
      const u = new URL(og);
      isHttp = u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      isHttp = false;
    }
    if (!isRelative && !isHttp) {
      return NextResponse.json(
        { error: 'رابط صورة المشاركة يجب أن يبدأ بـ / أو https:// فقط.' },
        { status: 400 }
      );
    }
  }

  const normalized = normalizeSeoSettings(parsed.data);
  const storedValue = {
    home_title: normalized.home_title,
    title_template: normalized.title_template,
    meta_description: normalized.meta_description,
    keywords: normalized.keywords,
    og_image_url: normalized.og_image_url,
    google_verification: normalized.google_verification,
    bing_verification: normalized.bing_verification,
    allow_indexing: normalized.allow_indexing,
    allow_follow: normalized.allow_follow,
    sitemap_product_priority: normalized.sitemap_product_priority,
    robots_disallow_extra: normalized.robots_disallow_extra,
  };

  const { error } = await auth.supabase.from('app_settings').upsert(
    {
      setting_key: SEO_SETTINGS_KEY,
      setting_value: storedValue,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'setting_key' }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'settings_updated',
    target_table: 'app_settings',
    target_id: SEO_SETTINGS_KEY,
    after_state: {
      home_title: storedValue.home_title,
      allow_indexing: storedValue.allow_indexing,
      keywords_count: storedValue.keywords.length,
    },
  });

  return NextResponse.json({ ok: true, settings: storedValue });
}
