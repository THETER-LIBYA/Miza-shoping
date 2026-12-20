import { notFound } from 'next/navigation';
import { INITIAL_PRODUCTS } from '@/lib/catalog-data';
import { getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { ProductDetailsView } from '@/components/store/product-details-view';
import { AuthModal } from '@/components/auth/auth-modal';
import type { Product } from '@/types/zarnix';

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let product: Product | undefined;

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
      const dels = (raw.product_deliverables as Product['deliverables']) ?? [];
      product = {
        ...data,
        media: (raw.product_media as Product['media']) ?? [],
        specs: (raw.product_specs as Product['specs']) ?? [],
        deliverables: dels.filter((d) => d.kind === 'deliverable'),
        features: dels.filter((d) => d.kind === 'feature'),
        highlights: dels
          .filter((d) => d.kind === 'highlight')
          .map((d) => ({ label_ar: d.label_ar, icon_key: d.icon_key })),
      } as Product;
    }
  }

  if (!product) {
    product = INITIAL_PRODUCTS.find((p) => p.slug === slug);
  }

  if (!product) {
    notFound();
  }

  return (
    <>
      <ProductDetailsView product={product} />
      <AuthModal />
    </>
  );
}
