import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { INITIAL_PRODUCTS } from '@/lib/catalog-data';
import { getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { ProductDetailsView } from '@/components/store/product-details-view';
import { AuthModal } from '@/components/auth/auth-modal';
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  safeJsonLd,
  toAbsoluteUrl,
  truncateSeoText,
} from '@/lib/seo';
import type { Product } from '@/types/zarnix';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const bySortOrder = <T extends { sort_order?: number | null }>(rows?: T[] | null): T[] =>
  [...(rows ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

const getProductBySlug = cache(async (slug: string): Promise<Product | undefined> => {
  const supabase = getSupabasePublicServerClient();
  if (supabase) {
    const { data } = await supabase
      .from('products')
      .select('*, product_media(*), product_specs(*), product_deliverables(*)')
      .eq('slug', slug)
      .eq('is_published', true)
      .eq('is_archived', false)
      .maybeSingle();

    if (data) {
      const raw = data as Record<string, unknown>;
      const dels = bySortOrder(
        raw.product_deliverables as Array<Product['deliverables'][number] & { sort_order?: number }>
      );
      return {
        ...data,
        media: bySortOrder(raw.product_media as Array<Product['media'][number] & { sort_order?: number }>),
        specs: bySortOrder(raw.product_specs as Array<Product['specs'][number] & { sort_order?: number }>),
        deliverables: dels.filter((d) => d.kind === 'deliverable'),
        features: dels.filter((d) => d.kind === 'feature'),
        highlights: dels
          .filter((d) => d.kind === 'highlight')
          .map((d) => ({ label_ar: d.label_ar, icon_key: d.icon_key })),
      } as Product;
    }
  }

  return INITIAL_PRODUCTS.find((p) => p.slug === slug);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return {
      title: 'المنتج غير موجود',
      robots: { index: false, follow: false },
    };
  }

  const title = truncateSeoText(product.title_ar, 56);
  const description = truncateSeoText(
    product.short_description_ar ||
      product.description_ar ||
      `${product.title_ar} — ${product.subtitle_ar} متوفر الآن عبر متجر ميزا شوب من زاركون.`,
    158
  );
  const canonicalUrl = toAbsoluteUrl(`/products/${product.slug}`);
  const ogImage = product.thumbnail_url
    ? toAbsoluteUrl(product.thumbnail_url)
    : toAbsoluteUrl('/images/zarkon/zarkon-tripoli-office.jpg');

  return {
    title,
    description,
    alternates: {
      canonical: `/products/${product.slug}`,
    },
    openGraph: {
      title: `${title} | MIZA - ميزا شوب`,
      description,
      url: canonicalUrl,
      type: 'website',
      locale: 'ar_LY',
      images: [
        {
          url: ogImage,
          alt: product.title_ar,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | MIZA - ميزا شوب`,
      description,
      images: [ogImage],
    },
  };
}

const getRelatedProducts = cache(async (currentProduct: Product): Promise<Product[]> => {
  const supabase = getSupabasePublicServerClient();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('products')
        .select('id, slug, category_id, title_ar, subtitle_ar, short_description_ar, delivery_type, price_lyd, original_price_lyd, thumbnail_url, is_unique_asset, is_sold, is_published')
        .eq('is_published', true)
        .eq('is_archived', false)
        .neq('id', currentProduct.id)
        .order('sales_count', { ascending: false })
        .limit(6);

      if (data && data.length > 0) {
        const mapped = data as Product[];
        const sameCategory = mapped.filter((p) => p.category_id && p.category_id === currentProduct.category_id);
        const others = mapped.filter((p) => !sameCategory.some((sc) => sc.id === p.id));
        return [...sameCategory, ...others].slice(0, 3);
      }
    } catch {
      // Fallback below
    }
  }

  return INITIAL_PRODUCTS.filter((p) => p.slug !== currentProduct.slug && p.is_published).slice(0, 3);
});

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const relatedProducts = await getRelatedProducts(product);
  const productLd = buildProductJsonLd(product);
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'الرئيسية — MIZA ميزا شوب', path: '/' },
    { name: product.title_ar, path: `/products/${product.slug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <ProductDetailsView product={product} relatedProducts={relatedProducts} />
      <AuthModal />
    </>
  );
}
