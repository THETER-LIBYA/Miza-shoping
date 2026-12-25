import { NextResponse } from 'next/server';
import {
  loadProductDeliveryConfigMap,
  toPublicDeliveryMetaMap,
} from '@/lib/delivery-onboarding';
import { DEFAULT_PUBLIC_SETTINGS, normalizePublicSettings } from '@/lib/public-settings';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PUBLIC_KEYS = [
  'store_public',
  'payments_public',
  'policies_public',
  'features_public',
  'zarkon_page_content',
] as const;

export async function GET() {
  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

  const supabase = getSupabasePublicServerClient();
  const adminSupabase = getSupabaseAdminClient();
  if (!supabase && !adminSupabase) {
    return NextResponse.json({ ...DEFAULT_PUBLIC_SETTINGS, deliveryMeta: {} }, { headers });
  }

  try {
    const reader = adminSupabase ?? supabase!;
    const [publicRes, deliveryConfig] = await Promise.all([
      reader.from('app_settings').select('key, value').in('key', [...PUBLIC_KEYS]),
      adminSupabase ? loadProductDeliveryConfigMap(adminSupabase) : Promise.resolve({}),
    ]);

    const normalized =
      publicRes.data && !publicRes.error
        ? normalizePublicSettings(publicRes.data)
        : DEFAULT_PUBLIC_SETTINGS;

    // Strictly expose ONLY delivery_duration_ar and require_buyer_submission publicly.
    // Private post_purchase_instructions_ar are NEVER sent before purchase.
    const deliveryMeta = toPublicDeliveryMetaMap(deliveryConfig);

    return NextResponse.json({ ...normalized, deliveryMeta }, { headers });
  } catch {
    return NextResponse.json({ ...DEFAULT_PUBLIC_SETTINGS, deliveryMeta: {} }, { headers });
  }
}
