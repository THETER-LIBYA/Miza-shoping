import type { Metadata, Viewport } from 'next';
import { Cairo, Tajawal } from 'next/font/google';
import './globals.css';
import { StoreProvider } from '@/context/store-context';
import { ServiceWorkerRegistrar } from '@/components/pwa/sw-registrar';
import { OfflineIndicator } from '@/components/pwa/offline-indicator';
import { LiveChatWidget } from '@/components/support/live-chat-widget';

import { StoreAnalyticsTracker } from '@/components/analytics/store-analytics-tracker';
import { buildOrganizationJsonLd, getSiteUrl, safeJsonLd, toAbsoluteUrl } from '@/lib/seo';
import { loadSeoSettings } from '@/lib/seo-settings';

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

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#702BE8',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = getSiteUrl();
  const seo = await loadSeoSettings();
  const googleVerification =
    seo.google_verification || process.env.GOOGLE_SITE_VERIFICATION?.trim() || '';
  const bingVerification = seo.bing_verification || '';
  const ogImageAbsolute = toAbsoluteUrl(seo.og_image_url);

  const verification: Metadata['verification'] = {
    ...(googleVerification ? { google: googleVerification } : {}),
    ...(bingVerification ? { other: { 'msvalidate.01': bingVerification } } : {}),
  };

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: seo.home_title,
      template: seo.title_template,
    },
    description: seo.meta_description,
    keywords: seo.keywords,
    authors: [{ name: 'شركة زاركون لتقنية المعلومات (ZARKON)', url: `${siteUrl}/zarkon` }],
    creator: 'ZARKON',
    publisher: 'شركة زاركون لتقنية المعلومات',
    category: 'technology',
    alternates: {
      canonical: '/',
    },
    robots: {
      index: seo.allow_indexing,
      follow: seo.allow_follow,
      googleBot: {
        index: seo.allow_indexing,
        follow: seo.allow_follow,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title: seo.home_title,
      description: seo.meta_description,
      url: siteUrl,
      siteName: 'MIZA - ميزا شوب',
      type: 'website',
      locale: 'ar_LY',
      images: [
        {
          url: ogImageAbsolute,
          width: 1200,
          height: 630,
          alt: seo.home_title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: seo.home_title,
      description: seo.meta_description,
      images: [ogImageAbsolute],
    },
    ...(googleVerification || bingVerification ? { verification } : {}),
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
}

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
          <StoreAnalyticsTracker />
          {children}
          <OfflineIndicator />
          <LiveChatWidget />
        </StoreProvider>
      </body>
    </html>
  );
}
