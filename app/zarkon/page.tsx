import type { Metadata } from 'next';
import { ZarkonCompanyPage } from '@/components/company/zarkon-company-page';
import {
  buildBreadcrumbJsonLd,
  buildZarkonServicesJsonLd,
  safeJsonLd,
  toAbsoluteUrl,
} from '@/lib/seo';

export const metadata: Metadata = {
  title: 'ZARKON — شركة زاركون لتقنية المعلومات | طرابلس',
  description:
    'شركة زاركون لتقنية المعلومات تأسست عام 2023 في طرابلس، شارع عمر المختار بالقرب من ميدان الشهداء. تطوير المتاجر والتطبيقات ومنظومات الأعمال.',
  alternates: {
    canonical: '/zarkon',
  },
  openGraph: {
    title: 'ZARKON — شركة زاركون لتقنية المعلومات | طرابلس',
    description:
      'تطوير المنصات الرقمية، تطبيقات الجوال، منظومات ERP/POS وربط بوابات الدفع المحلية في ليبيا.',
    url: toAbsoluteUrl('/zarkon'),
    type: 'website',
    locale: 'ar_LY',
    images: [
      {
        url: toAbsoluteUrl('/images/zarkon/zarkon-tripoli-office.jpg'),
        width: 1200,
        height: 630,
        alt: 'مقر شركة زاركون لتقنية المعلومات في طرابلس',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZARKON — شركة زاركون لتقنية المعلومات',
    description:
      'تطوير المنصات الرقمية، تطبيقات الجوال، منظومات ERP/POS وربط بوابات الدفع المحلية في ليبيا.',
    images: [toAbsoluteUrl('/images/zarkon/zarkon-tripoli-office.jpg')],
  },
};

export default function ZarkonPage() {
  const servicesLd = buildZarkonServicesJsonLd();
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'الرئيسية — MIZA ميزا شوب', path: '/' },
    { name: 'شركة زاركون لتقنية المعلومات', path: '/zarkon' },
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
      <ZarkonCompanyPage />
    </>
  );
}
