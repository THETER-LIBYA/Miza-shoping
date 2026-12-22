import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo';
import { loadSeoSettings } from '@/lib/seo-settings';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteUrl = getSiteUrl();
  const seo = await loadSeoSettings();

  if (!seo.allow_indexing) {
    return {
      rules: [
        {
          userAgent: '*',
          disallow: ['/'],
        },
      ],
      sitemap: `${siteUrl}/sitemap.xml`,
      host: siteUrl,
    };
  }

  const baseDisallow = ['/admin', '/admin/', '/api/', '/offline'];
  const mergedDisallow = Array.from(
    new Set([...baseDisallow, ...seo.robots_disallow_extra])
  );

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/zarkon', '/products/'],
        disallow: mergedDisallow,
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
