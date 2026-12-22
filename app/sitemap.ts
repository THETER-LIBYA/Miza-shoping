import type { MetadataRoute } from 'next';
import { INITIAL_PRODUCTS } from '@/lib/catalog-data';
import { getSiteUrl, toAbsoluteUrl } from '@/lib/seo';
import { loadSeoSettings } from '@/lib/seo-settings';
import { getSupabasePublicServerClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface SitemapProductRow {
  slug: string;
  updated_at?: string | null;
  created_at?: string | null;
  thumbnail_url?: string | null;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();
  const seo = await loadSeoSettings();

  let productRows: SitemapProductRow[] = [];
  const supabase = getSupabasePublicServerClient();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('products')
        .select('slug, updated_at, created_at, thumbnail_url')
        .eq('is_published', true)
        .eq('is_archived', false)
        .order('updated_at', { ascending: false })
        .limit(1000);
      if (data && data.length > 0) {
        productRows = data as SitemapProductRow[];
      }
    } catch {
      // Fallback to showcase catalog if Supabase is temporarily unreachable
    }
  }

  if (productRows.length === 0) {
    productRows = INITIAL_PRODUCTS.filter((p) => p.is_published).map((p) => ({
      slug: p.slug,
      updated_at: null,
      thumbnail_url: p.thumbnail_url,
    }));
  }

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${siteUrl}/zarkon`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
  ];

  const productEntries: MetadataRoute.Sitemap = productRows.map((p) => ({
    url: `${siteUrl}/products/${p.slug}`,
    lastModified: p.updated_at ? new Date(p.updated_at) : now,
    changeFrequency: 'weekly',
    priority: seo.sitemap_product_priority,
    ...(p.thumbnail_url ? { images: [toAbsoluteUrl(p.thumbnail_url)] } : {}),
  }));

  return [...staticEntries, ...productEntries];
}
