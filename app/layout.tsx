import type { Metadata, Viewport } from 'next';
import { Cairo, Tajawal } from 'next/font/google';
import './globals.css';
import { StoreProvider } from '@/context/store-context';
import { ServiceWorkerRegistrar } from '@/components/pwa/sw-registrar';
import { OfflineIndicator } from '@/components/pwa/offline-indicator';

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

export const metadata: Metadata = {
  title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات (ZARKON)',
  description:
    'متجر الحلول والمنتجات الرقمية والتطبيقات والمواقع ومنظومات ERP وPOS من شركة زاركون لتقنية المعلومات (ZARKON) — طرابلس، ليبيا.',
  openGraph: {
    title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات (ZARKON)',
    description:
      'تطبيقات موبايل، مواقع احترافية، متاجر إلكترونية ومنظومات أعمال جاهزة ومخصّصة من زاركون.',
    type: 'website',
    locale: 'ar_LY',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات (ZARKON)',
    description:
      'تطبيقات موبايل، مواقع احترافية، متاجر إلكترونية ومنظومات أعمال جاهزة ومخصّصة من زاركون.',
  },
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
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${cairo.variable} ${tajawal.variable}`}>
      <body
        suppressHydrationWarning
        className="font-[family-name:var(--font-cairo),var(--font-tajawal),sans-serif] antialiased text-[#17183F] selection:bg-[#702BE8]/20 selection:text-[#4F20C7]"
      >
        <StoreProvider>
          <ServiceWorkerRegistrar />
          {children}
          <OfflineIndicator />
        </StoreProvider>
      </body>
    </html>
  );
}
