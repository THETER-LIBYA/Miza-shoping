import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'MIZA - ميزا شوب | متجر الحلول الرقمية',
    short_name: 'ميزا شوب',
    description:
      'متجر الحلول والمنتجات الرقمية والتطبيقات والمواقع الإلكترونية ومنظومات المبيعات مع محفظة آمنة وإشعارات فورية.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    dir: 'rtl',
    lang: 'ar',
    background_color: '#F4F0FC',
    theme_color: '#702BE8',
    categories: ['shopping', 'business', 'productivity'],
    prefer_related_applications: false,
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'محفظتي',
        short_name: 'المحفظة',
        description: 'عرض رصيد المحفظة والشحن السريع',
        url: '/?tab=account&section=wallet',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
      },
      {
        name: 'طلباتي',
        short_name: 'الطلبات',
        description: 'متابعة الطلبات والتنزيلات الرقمية',
        url: '/?tab=account&section=orders',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
      },
      {
        name: 'الإشعارات',
        short_name: 'الإشعارات',
        description: 'عرض التنبيهات الفورية وتنبيهات الأمان',
        url: '/?tab=account&section=notifications',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
      },
      {
        name: 'الأمان والبصمة',
        short_name: 'الأمان',
        description: 'إدارة البصمة والأجهزة الموثوقة',
        url: '/?tab=account&section=security',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
      },
    ],
  };
}
