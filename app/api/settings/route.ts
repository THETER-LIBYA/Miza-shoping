import { NextRequest, NextResponse } from 'next/server';
import {
  loadProductDeliveryConfigMap,
  toPublicDeliveryMetaMap,
} from '@/lib/delivery-onboarding';
import { buildVisitorGeoInfo } from '@/lib/geo';
import { DEFAULT_PUBLIC_SETTINGS, normalizePublicSettings } from '@/lib/public-settings';
import { getSupabaseAdminClient, getSupabasePublicServerClient } from '@/lib/supabase/admin';
import { DEFAULT_USDT_CONFIG, loadUsdtConfig } from '@/lib/usdt-topup';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PUBLIC_KEYS = [
  'store_public',
  'payments_public',
  'policies_public',
  'features_public',
  'zarkon_page_content',
] as const;

export async function GET(req: NextRequest) {
  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

  const supabase = getSupabasePublicServerClient();
  const adminSupabase = getSupabaseAdminClient();
  if (!supabase && !adminSupabase) {
    const geo = buildVisitorGeoInfo(req.headers, DEFAULT_USDT_CONFIG.rate_lyd_per_usdt);
    return NextResponse.json({ ...DEFAULT_PUBLIC_SETTINGS, deliveryMeta: {}, geo }, { headers });
  }

  try {
    const reader = adminSupabase ?? supabase!;
    const [publicRes, deliveryConfig, usdtConfig] = await Promise.all([
      reader.from('app_settings').select('key, value').in('key', [...PUBLIC_KEYS]),
      adminSupabase ? loadProductDeliveryConfigMap(adminSupabase) : Promise.resolve({}),
      adminSupabase
        ? loadUsdtConfig(adminSupabase)
        : Promise.resolve(DEFAULT_USDT_CONFIG),
    ]);

    const normalized =
      publicRes.data && !publicRes.error
        ? normalizePublicSettings(publicRes.data)
        : DEFAULT_PUBLIC_SETTINGS;

    // Strictly expose ONLY delivery_duration_ar and require_buyer_submission publicly.
    // Private post_purchase_instructions_ar are NEVER sent before purchase.
    const deliveryMeta = toPublicDeliveryMetaMap(deliveryConfig);
    const geo = buildVisitorGeoInfo(req.headers, usdtConfig.rate_lyd_per_usdt);

    return NextResponse.json({ ...normalized, deliveryMeta, geo }, { headers });
  } catch {
    const geo = buildVisitorGeoInfo(req.headers, DEFAULT_USDT_CONFIG.rate_lyd_per_usdt);
    return NextResponse.json({ ...DEFAULT_PUBLIC_SETTINGS, deliveryMeta: {}, geo }, { headers });
  }
}
