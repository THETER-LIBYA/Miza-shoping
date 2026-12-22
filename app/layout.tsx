import type { Metadata, Viewport } from 'next';
import { Cairo, Tajawal } from 'next/font/google';
import './globals.css';
import { StoreProvider } from '@/context/store-context';
import { ServiceWorkerRegistrar } from '@/components/pwa/sw-registrar';
import { OfflineIndicator } from '@/components/pwa/offline-indicator';

import { buildOrganizationJsonLd, getSiteUrl, safeJsonLd, toAbsoluteUrl } from '@/lib/seo';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-cairo',
  display: 'swap',
});

const tajawal = Tajawal({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '700', '800'],
  variable: '--font-tajawal',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#702BE8',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

const siteUrl = getSiteUrl();
const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات',
    template: '%s | MIZA - ميزا شوب',
  },
  description:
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
  authors: [{ name: 'شركة زاركون لتقنية المعلومات (ZARKON)', url: `${siteUrl}/zarkon` }],
  creator: 'ZARKON',
  publisher: 'شركة زاركون لتقنية المعلومات',
  category: 'technology',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات',
    description:
      'تطبيقات موبايل، مواقع احترافية، متاجر إلكترونية ومنظومات أعمال جاهزة ومخصّصة من زاركون — طرابلس، ليبيا.',
    url: siteUrl,
    siteName: 'MIZA - ميزا شوب',
    type: 'website',
    locale: 'ar_LY',
    images: [
      {
        url: toAbsoluteUrl('/images/zarkon/zarkon-tripoli-office.jpg'),
        width: 1200,
        height: 630,
        alt: 'MIZA - ميزا شوب من شركة زاركون لتقنية المعلومات',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات',
    description:
      'تطبيقات موبايل، مواقع احترافية، متاجر إلكترونية ومنظومات أعمال جاهزة ومخصّصة من زاركون.',
    images: [toAbsoluteUrl('/images/zarkon/zarkon-tripoli-office.jpg')],
  },
  ...(googleVerification
    ? { verification: { google: googleVerification } }
    : {}),
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'MIZA - ميزا شوب',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = buildOrganizationJsonLd();

  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${cairo.variable} ${tajawal.variable}`}>
      <body
        suppressHydrationWarning
        className="font-[family-name:var(--font-cairo),var(--font-tajawal),sans-serif] antialiased text-[#17183F] selection:bg-[#702BE8]/20 selection:text-[#4F20C7]"
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
        <StoreProvider>
          <ServiceWorkerRegistrar />
          {children}
          <OfflineIndicator />
        </StoreProvider>
      </body>
    </html>
  );
}
