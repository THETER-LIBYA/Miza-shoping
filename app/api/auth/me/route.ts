import { NextRequest, NextResponse } from 'next/server';
import type { DeliveryType, OrderItem } from '@/types/zarnix';
import {
  getDefaultDeliveryDuration,
  getDefaultPostPurchaseInstructions,
  isOnboardingRequiredByDefault,
  loadOrderChoiceMaps,
  loadOrderOnboardingMaps,
  loadProductDeliveryConfigMap,
} from '@/lib/delivery-onboarding';
import { requireAuthenticatedUser } from '@/lib/security/guards';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req, { requireSameOrigin: false });
  if (auth instanceof NextResponse) return auth;

  const { supabase, userId, phone, email } = auth;

  // Ensure profile exists for newly signed-in phone accounts even if trigger was bypassed
  let { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, phone, email')
    .eq('id', userId)
    .maybeSingle();

  if (!profile) {
    const { data: createdProfile } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: '',
          phone: phone || null,
          email: email || null,
        },
        { onConflict: 'id' }
      )
      .select('id, full_name, phone, email')
      .maybeSingle();
    profile = createdProfile ?? {
      id: userId,
      full_name: '',
      phone: phone || null,
      email: email || null,
    };

    await supabase
      .from('user_roles')
      .upsert({ user_id: userId, role: 'customer' }, { onConflict: 'user_id,role' });
  }

  const [rolesRes, walletRes, ledgerRes, ordersRes, notifRes] = await Promise.all([
    supabase.from('user_roles').select('role').eq('user_id', userId),
    supabase.from('wallet_accounts').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('wallet_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  // Ensure wallet account exists for newly created accounts
  let walletData = walletRes.data;
  if (!walletData) {
    const { data: createdWallet } = await supabase
      .from('wallet_accounts')
      .upsert(
        { user_id: userId, currency: 'LYD', balance: 0, total_deposited: 0, total_spent: 0 },
        { onConflict: 'user_id' }
      )
      .select('*')
      .maybeSingle();
    walletData = createdWallet ?? null;
  }

  const displayPhone = profile.phone || phone || '';
  const displayEmail =
    profile.email && !profile.email.endsWith('@phone.miza.local')
      ? profile.email
      : email && !email.endsWith('@phone.miza.local')
        ? email
        : undefined;

  const rawFullName = profile.full_name?.trim() || '';
  const profileIncomplete = !rawFullName || rawFullName === 'عميل ميزا شوب';

  const orderRows = (ordersRes.data ?? []) as Array<{
    id: string;
    order_items?: OrderItem[];
    [k: string]: unknown;
  }>;
  const orderIds = orderRows.map((o) => o.id);
  const [deliveryConfigMap, onboardingByOrder, choicesByOrder] = await Promise.all([
    loadProductDeliveryConfigMap(supabase),
    loadOrderOnboardingMaps(supabase, orderIds),
    loadOrderChoiceMaps(supabase, orderIds),
  ]);

  return NextResponse.json({
    user: {
      id: userId,
      full_name: profileIncomplete ? 'عميل ميزا شوب' : rawFullName,
      phone: displayPhone,
      email: displayEmail,
      roles: (rolesRes.data ?? []).map((r) => r.role),
      profile_incomplete: profileIncomplete,
    },
    wallet: walletData
      ? {
          id: walletData.id,
          user_id: walletData.user_id,
          currency: 'LYD',
          balance: Number(walletData.balance ?? 0),
          total_deposited: Number(walletData.total_deposited ?? 0),
          total_spent: Number(walletData.total_spent ?? 0),
        }
      : null,
    ledger: ledgerRes.data ?? [],
    orders: orderRows.map((o) => {
      const subMap = onboardingByOrder[o.id] ?? {};
      const choiceMap = choicesByOrder[o.id] ?? {};
      const items = (o.order_items ?? []).map((item) => {
        const cfg = deliveryConfigMap[item.product_id];
        const dt = item.delivery_type as DeliveryType;
        const choiceRec = choiceMap[item.id];
        const isExistingLive = dt === 'existing_live_project';
        const isDownloadOnly = !isExistingLive && choiceRec?.choice === 'download_only';
        const isFullSetup = isExistingLive || choiceRec?.choice === 'full_setup';
        const requireSub = isExistingLive
          ? true
          : isDownloadOnly
            ? false
            : isFullSetup
              ? true
              : (cfg?.require_buyer_submission ?? isOnboardingRequiredByDefault(dt));

        const rawCfgDuration = cfg?.delivery_duration_ar?.trim() || '';
        const safeLiveDuration =
          rawCfgDuration && !rawCfgDuration.includes('فوري')
            ? rawCfgDuration
            : getDefaultDeliveryDuration(dt, false);

        const duration = isExistingLive
          ? safeLiveDuration
          : isDownloadOnly
            ? choiceRec?.download_duration_ar || cfg?.download_duration_ar || 'تسليم فوري بعد الدفع'
            : isFullSetup
              ? choiceRec?.setup_duration_ar || cfg?.setup_duration_ar || cfg?.delivery_duration_ar || getDefaultDeliveryDuration(dt, false)
              : cfg?.delivery_duration_ar || getDefaultDeliveryDuration(dt, false);

        return {
          ...item,
          delivery_duration_ar: duration,
          require_buyer_submission: requireSub,
          fulfillment_choice: isExistingLive ? 'full_setup' : (choiceRec?.choice ?? (requireSub ? 'full_setup' : 'download_only')),
          setup_fee_lyd: isExistingLive ? 0 : (choiceRec?.setup_fee_lyd ?? 0),
          post_purchase_instructions_ar: requireSub
            ? (cfg?.post_purchase_instructions_ar || getDefaultPostPurchaseInstructions(dt))
            : '',
          onboarding_submission: subMap[item.id] ?? null,
        };
      });
      return { ...o, items };
    }),
    notifications: notifRes.data ?? [],
  });
}
