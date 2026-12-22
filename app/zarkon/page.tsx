import type { Metadata } from 'next';
import { ZarkonCompanyPage } from '@/components/company/zarkon-company-page';

export const metadata: Metadata = {
  title: 'ZARKON — شركة زاركون لتقنية المعلومات | طرابلس، ليبيا',
  description:
    'شركة زاركون لتقنية المعلومات (ZARKON) تأسست عام 2023 في طرابلس، شارع عمر المختار بالقرب من ميدان الشهداء. تطوير المتاجر والتطبيقات ومنظومات الأعمال والجهة المشغّلة لمتجر ميزا شوب.',
  openGraph: {
    title: 'ZARKON — شركة زاركون لتقنية المعلومات',
    description:
      'تطوير المنصات الرقمية، تطبيقات الجوال، منظومات ERP/POS وربط بوابات الدفع المحلية في ليبيا.',
    type: 'website',
    locale: 'ar_LY',
  },
};

export default function ZarkonPage() {
  return <ZarkonCompanyPage />;
}
