import type { Metadata } from 'next';
import { ZarkonCompanyPage } from '@/components/company/zarkon-company-page';
import {
  buildBreadcrumbJsonLd,
  buildZarkonServicesJsonLd,
  safeJsonLd,
  toAbsoluteUrl,
} from '@/lib/seo';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { loadZarkonPageContent } from '@/lib/zarkon-page';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function fetchContent() {
  const reader = getSupabaseAdminClient() ?? getSupabasePublicServerClient();
  return loadZarkonPageContent(reader);
}

export async function generateMetadata(): Promise<Metadata> {
  const content = await fetchContent();
  const title = `${content.brandEn} — ${content.nameAr} | ${content.cityAr}`;
  const description = `${content.nameAr} تأسست عام ${content.foundedYear} في ${content.addressAr}. ${content.taglineAr}`;
  const imageUrl = toAbsoluteUrl(content.officeImage);

  return {
    title,
    description,
    alternates: {
      canonical: '/zarkon',
    },
    openGraph: {
      title,
      description,
      url: toAbsoluteUrl('/zarkon'),
      type: 'website',
      locale: 'ar_LY',
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: content.nameAr,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${content.brandEn} — ${content.nameAr}`,
      description,
      images: [imageUrl],
    },
  };
}

export default async function ZarkonPage() {
  const content = await fetchContent();
  const servicesLd = buildZarkonServicesJsonLd();
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: `الرئيسية — ${content.storeNameAr}`, path: '/' },
    { name: content.nameAr, path: '/zarkon' },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(servicesLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <ZarkonCompanyPage content={content} />
    </>
  );
}
