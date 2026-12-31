import { ZARKON_COMPANY, ZARKON_SERVICES } from '@/lib/company';
import type { Product } from '@/types/zarnix';

const DEFAULT_PRODUCTION_URL = 'https://www.zarkon.ly';

export function getSiteUrl(): string {
  const candidates = [process.env.APP_BASE_URL, process.env.APP_URL];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin.replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid URL
    }
  }
  return DEFAULT_PRODUCTION_URL;
}

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return getSiteUrl();
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${getSiteUrl()}${normalizedPath}`;
}

/**
 * Safely serialize JSON-LD for embedding inside <script type="application/ld+json">.
 * Escapes "<" to prevent premature closing </script> tags from user/DB content.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function truncateSeoText(text: string, maxLen = 158): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

export function buildOrganizationJsonLd() {
  const siteUrl = getSiteUrl();
  const orgId = `${siteUrl}/#organization`;
  const storeId = `${siteUrl}/#store`;
  const websiteId = `${siteUrl}/#website`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Organization', 'LocalBusiness'],
        '@id': orgId,
        name: ZARKON_COMPANY.nameAr,
        alternateName: [ZARKON_COMPANY.brandEn, 'ZARKON IT', 'زاركون'],
        url: `${siteUrl}/zarkon`,
        logo: toAbsoluteUrl('/images/miza-logo-mark.jpg'),
        image: toAbsoluteUrl(ZARKON_COMPANY.officeImage),
        description:
          'شركة زاركون لتقنية المعلومات في طرابلس، ليبيا — تطوير المتاجر الإلكترونية، تطبيقات الجوال، منظومات ERP/POS، وربط بوابات الدفع المحلية ورسائل OTP.',
        foundingDate: String(ZARKON_COMPANY.foundedYear),
        telephone: ZARKON_COMPANY.phoneIntl,
        email: ZARKON_COMPANY.email,
        address: {
          '@type': 'PostalAddress',
          streetAddress: `${ZARKON_COMPANY.streetAr}، ${ZARKON_COMPANY.landmarkAr}`,
          addressLocality: 'طرابلس',
          addressRegion: 'طرابلس',
          addressCountry: 'LY',
        },
        areaServed: {
          '@type': 'Country',
          name: 'Libya',
        },
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
            opens: '09:00',
            closes: '17:00',
          },
        ],
        contactPoint: [
          {
            '@type': 'ContactPoint',
            telephone: ZARKON_COMPANY.phoneIntl,
            contactType: 'customer service',
            areaServed: 'LY',
            availableLanguage: ['Arabic', 'English'],
          },
        ],
      },
      {
        '@type': 'OnlineStore',
        '@id': storeId,
        name: ZARKON_COMPANY.storeNameAr,
        url: siteUrl,
        logo: toAbsoluteUrl('/images/miza-logo-mark.jpg'),
        image: toAbsoluteUrl(ZARKON_COMPANY.officeImage),
        description:
          'متجر الحلول والمنتجات الرقمية والتطبيقات والمواقع ومنظومات ERP وPOS في ليبيا من تشغيل شركة زاركون لتقنية المعلومات.',
        currenciesAccepted: 'LYD',
        priceRange: '$$',
        parentOrganization: { '@id': orgId },
        telephone: ZARKON_COMPANY.phoneIntl,
        email: ZARKON_COMPANY.email,
        address: {
          '@type': 'PostalAddress',
          streetAddress: `${ZARKON_COMPANY.streetAr}، ${ZARKON_COMPANY.landmarkAr}`,
          addressLocality: 'طرابلس',
          addressCountry: 'LY',
        },
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: siteUrl,
        name: ZARKON_COMPANY.storeNameAr,
        inLanguage: 'ar-LY',
        publisher: { '@id': orgId },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${siteUrl}/?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path),
    })),
  };
}

export function buildZarkonServicesJsonLd() {
  const siteUrl = getSiteUrl();
  const orgId = `${siteUrl}/#organization`;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `خدمات ${ZARKON_COMPANY.nameAr}`,
    itemListElement: ZARKON_SERVICES.map((svc, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': 'Service',
        name: svc.title,
        description: svc.summary,
        provider: { '@id': orgId },
        areaServed: {
          '@type': 'Country',
          name: 'Libya',
        },
      },
    })),
  };
}

export function buildProductJsonLd(product: Product) {
  const siteUrl = getSiteUrl();
  const productUrl = toAbsoluteUrl(`/products/${product.slug}`);
  const images = [
    product.thumbnail_url,
    ...(product.media ?? []).map((m) => m.url),
  ]
    .filter((u): u is string => Boolean(u && u.trim()))
    .map((u) => toAbsoluteUrl(u));

  const uniqueImages = Array.from(new Set(images));
  const hasRealReviews =
    typeof product.reviews_count === 'number' &&
    product.reviews_count > 0 &&
    typeof product.rating_avg === 'number' &&
    product.rating_avg > 0;

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title_ar,
    description: truncateSeoText(
      product.short_description_ar || product.description_ar || product.subtitle_ar,
      300
    ),
    sku: product.slug,
    url: productUrl,
    ...(uniqueImages.length > 0 ? { image: uniqueImages } : {}),
    brand: {
      '@type': 'Brand',
      name: ZARKON_COMPANY.brandEn,
    },
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: 'LYD',
      price: Number(product.price_lyd).toFixed(2),
      availability: product.is_sold
        ? 'https://schema.org/OutOfStock'
        : 'https://schema.org/InStock',
      seller: {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: ZARKON_COMPANY.nameAr,
      },
    },
    ...(hasRealReviews
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(product.rating_avg).toFixed(1),
            reviewCount: product.reviews_count,
          },
        }
      : {}),
  };
}
