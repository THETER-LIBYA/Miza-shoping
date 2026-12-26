import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DeliveryType,
  FulfillmentChoice,
  OrderItemOnboardingSubmission,
} from '@/types/zarnix';

export const PRODUCT_DELIVERY_CONFIG_KEY = 'product_delivery_config';
export const ORDER_ONBOARDING_KEY_PREFIX = 'order_onboarding_';
export const ORDER_CHOICE_KEY_PREFIX = 'order_choice_';

export const DEFAULT_DOWNLOAD_TITLE_AR = 'تحميل ملفات المشروع فقط (تشغيل ذاتي)';
export const DEFAULT_DOWNLOAD_DURATION_AR = 'تسليم فوري بعد الدفع';
export const DEFAULT_SETUP_TITLE_AR = 'تركيب وتشغيل كامل بواسطة فريقنا';
export const DEFAULT_SETUP_DURATION_AR = 'خلال 2 - 4 أيام عمل';

export interface ProductDeliveryConfig {
  delivery_duration_ar: string;
  post_purchase_instructions_ar: string;
  require_buyer_submission: boolean;
  allow_setup_choice?: boolean;
  setup_price_lyd?: number;
  setup_title_ar?: string;
  setup_duration_ar?: string;
  download_title_ar?: string;
  download_duration_ar?: string;
}

export interface PublicProductDeliveryMeta {
  delivery_duration_ar: string;
  require_buyer_submission: boolean;
  allow_setup_choice?: boolean;
  setup_price_lyd?: number;
  setup_title_ar?: string;
  setup_duration_ar?: string;
  download_title_ar?: string;
  download_duration_ar?: string;
}

export interface OrderItemFulfillmentRecord {
  choice: FulfillmentChoice;
  setup_fee_lyd: number;
  chosen_at: string;
  download_duration_ar?: string;
  setup_duration_ar?: string;
  setup_title_ar?: string;
}

export const DELIVERY_DURATION_PRESETS = [
  'تسليم فوري بعد الدفع',
  'خلال 24 ساعة عمل',
  'خلال 2 - 4 أيام عمل',
  'خلال 3 - 5 أيام عمل',
  'خلال أسبوع عمل',
] as const;

export function getDefaultDeliveryDuration(
  deliveryType: DeliveryType,
  instantDelivery?: boolean
): string {
  if (deliveryType === 'full_source_package') {
    return instantDelivery ? 'تسليم فوري بعد الدفع' : 'خلال 24 ساعة عمل';
  }
  if (deliveryType === 'installed_hosted') {
    return 'خلال 2 - 4 أيام عمل';
  }
  return 'خلال 3 - 5 أيام عمل';
}

export function isOnboardingRequiredByDefault(deliveryType: DeliveryType): boolean {
  return deliveryType === 'installed_hosted' || deliveryType === 'existing_live_project';
}

export function getDefaultPostPurchaseInstructions(deliveryType: DeliveryType): string {
  if (deliveryType === 'installed_hosted') {
    return [
      '1. أنشئ حساب Gmail جديد مخصّص لهذا المشروع فقط (لا تستخدم بريدك الشخصي الأساسي).',
      '2. حدّد اسم الدومين المقترح أو أرسل اسم الدومين إن كان لديك دومين مسبقاً.',
      '3. اكتب اسم المتجر أو التطبيق المطلوب وأي ملاحظات خاصة بالتجهيز.',
      '4. أرسل البيانات في النموذج بالأسفل ليبدأ الفريق التركيب والتجهيز فوراً.',
    ].join('\n');
  }
  if (deliveryType === 'existing_live_project') {
    return [
      '1. أنشئ حساب Gmail جديد مخصّص لاستلام ملكية المشروع والاستضافة والدومين.',
      '2. اكتب رقم تواصل أو اسم الشخص المخوّل باستلام محضر نقل الملكية.',
      '3. أرسل البيانات في النموذج بالأسفل ليتواصل معك الفريق ويستكمل إجراءات النقل الرسمية.',
    ].join('\n');
  }
  return [
    '1. أنشئ حساب Gmail جديد مخصّص لهذا المشروع فقط.',
    '2. حدّد اسم الدومين المقترح أو أرسل اسم الدومين إن كان لديك دومين مسبقاً.',
    '3. اكتب اسم المتجر أو التطبيق المطلوب وأي ملاحظات إضافية ليبدأ فريقنا التركيب الكامل.',
  ].join('\n');
}

function clampNonNegativeMoney(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(100_000, Math.round(num * 100) / 100);
}

export function normalizeProductDeliveryConfigMap(
  raw: unknown
): Record<string, ProductDeliveryConfig> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, ProductDeliveryConfig> = {};
  for (const [productId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!productId || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    result[productId] = {
      delivery_duration_ar:
        typeof obj.delivery_duration_ar === 'string'
          ? obj.delivery_duration_ar.trim().slice(0, 120)
          : '',
      post_purchase_instructions_ar:
        typeof obj.post_purchase_instructions_ar === 'string'
          ? obj.post_purchase_instructions_ar.trim().slice(0, 2500)
          : '',
      require_buyer_submission: Boolean(obj.require_buyer_submission),
      allow_setup_choice: Boolean(obj.allow_setup_choice),
      setup_price_lyd: clampNonNegativeMoney(obj.setup_price_lyd),
      setup_title_ar:
        typeof obj.setup_title_ar === 'string'
          ? obj.setup_title_ar.trim().slice(0, 120)
          : '',
      setup_duration_ar:
        typeof obj.setup_duration_ar === 'string'
          ? obj.setup_duration_ar.trim().slice(0, 120)
          : '',
      download_title_ar:
        typeof obj.download_title_ar === 'string'
          ? obj.download_title_ar.trim().slice(0, 120)
          : '',
      download_duration_ar:
        typeof obj.download_duration_ar === 'string'
          ? obj.download_duration_ar.trim().slice(0, 120)
          : '',
    };
  }
  return result;
}

export function toPublicDeliveryMetaMap(
  configMap: Record<string, ProductDeliveryConfig>
): Record<string, PublicProductDeliveryMeta> {
  const result: Record<string, PublicProductDeliveryMeta> = {};
  for (const [productId, cfg] of Object.entries(configMap)) {
    // SECURITY: NEVER expose post_purchase_instructions_ar publicly before purchase.
    result[productId] = {
      delivery_duration_ar: cfg.delivery_duration_ar,
      require_buyer_submission: cfg.require_buyer_submission,
      allow_setup_choice: Boolean(cfg.allow_setup_choice),
      setup_price_lyd: clampNonNegativeMoney(cfg.setup_price_lyd),
      setup_title_ar: cfg.setup_title_ar || '',
      setup_duration_ar: cfg.setup_duration_ar || '',
      download_title_ar: cfg.download_title_ar || '',
      download_duration_ar: cfg.download_duration_ar || '',
    };
  }
  return result;
}

export function normalizeOrderOnboardingMap(
  raw: unknown
): Record<string, OrderItemOnboardingSubmission> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, OrderItemOnboardingSubmission> = {};
  for (const [orderItemId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!orderItemId || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    if (typeof obj.notes_ar !== 'string' || typeof obj.submitted_at !== 'string') continue;
    result[orderItemId] = {
      dedicated_email:
        typeof obj.dedicated_email === 'string' && obj.dedicated_email.trim()
          ? obj.dedicated_email.trim().slice(0, 160)
          : undefined,
      desired_domain:
        typeof obj.desired_domain === 'string' && obj.desired_domain.trim()
          ? obj.desired_domain.trim().slice(0, 160)
          : undefined,
      notes_ar: obj.notes_ar.trim().slice(0, 2000),
      submitted_at: obj.submitted_at,
      ticket_id: typeof obj.ticket_id === 'string' ? obj.ticket_id : null,
      ticket_number: typeof obj.ticket_number === 'string' ? obj.ticket_number : null,
    };
  }
  return result;
}

export function normalizeOrderChoiceMap(
  raw: unknown
): Record<string, OrderItemFulfillmentRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, OrderItemFulfillmentRecord> = {};
  for (const [orderItemId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!orderItemId || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    if (obj.choice !== 'download_only' && obj.choice !== 'full_setup') continue;
    result[orderItemId] = {
      choice: obj.choice,
      setup_fee_lyd: clampNonNegativeMoney(obj.setup_fee_lyd),
      chosen_at: typeof obj.chosen_at === 'string' ? obj.chosen_at : new Date().toISOString(),
      download_duration_ar:
        typeof obj.download_duration_ar === 'string' ? obj.download_duration_ar.slice(0, 120) : undefined,
      setup_duration_ar:
        typeof obj.setup_duration_ar === 'string' ? obj.setup_duration_ar.slice(0, 120) : undefined,
      setup_title_ar:
        typeof obj.setup_title_ar === 'string' ? obj.setup_title_ar.slice(0, 120) : undefined,
    };
  }
  return result;
}

export function orderOnboardingKey(orderId: string): string {
  return `${ORDER_ONBOARDING_KEY_PREFIX}${orderId}`;
}

export function orderChoiceKey(orderId: string): string {
  return `${ORDER_CHOICE_KEY_PREFIX}${orderId}`;
}

export async function loadProductDeliveryConfigMap(
  supabase: SupabaseClient
): Promise<Record<string, ProductDeliveryConfig>> {
  const { data } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', PRODUCT_DELIVERY_CONFIG_KEY)
    .maybeSingle();
  return normalizeProductDeliveryConfigMap(data?.value);
}

export async function saveProductDeliveryConfigEntry(
  supabase: SupabaseClient,
  productId: string,
  entry: Partial<ProductDeliveryConfig>,
  actorId: string | null
): Promise<void> {
  const current = await loadProductDeliveryConfigMap(supabase);
  const existing: ProductDeliveryConfig = current[productId] ?? {
    delivery_duration_ar: '',
    post_purchase_instructions_ar: '',
    require_buyer_submission: false,
    allow_setup_choice: false,
    setup_price_lyd: 0,
    setup_title_ar: '',
    setup_duration_ar: '',
    download_title_ar: '',
    download_duration_ar: '',
  };
  const updated: Record<string, ProductDeliveryConfig> = {
    ...current,
    [productId]: {
      delivery_duration_ar:
        entry.delivery_duration_ar !== undefined
          ? entry.delivery_duration_ar.trim().slice(0, 120)
          : existing.delivery_duration_ar,
      post_purchase_instructions_ar:
        entry.post_purchase_instructions_ar !== undefined
          ? entry.post_purchase_instructions_ar.trim().slice(0, 2500)
          : existing.post_purchase_instructions_ar,
      require_buyer_submission:
        entry.require_buyer_submission !== undefined
          ? Boolean(entry.require_buyer_submission)
          : existing.require_buyer_submission,
      allow_setup_choice:
        entry.allow_setup_choice !== undefined
          ? Boolean(entry.allow_setup_choice)
          : Boolean(existing.allow_setup_choice),
      setup_price_lyd:
        entry.setup_price_lyd !== undefined
          ? clampNonNegativeMoney(entry.setup_price_lyd)
          : clampNonNegativeMoney(existing.setup_price_lyd),
      setup_title_ar:
        entry.setup_title_ar !== undefined
          ? entry.setup_title_ar.trim().slice(0, 120)
          : existing.setup_title_ar || '',
      setup_duration_ar:
        entry.setup_duration_ar !== undefined
          ? entry.setup_duration_ar.trim().slice(0, 120)
          : existing.setup_duration_ar || '',
      download_title_ar:
        entry.download_title_ar !== undefined
          ? entry.download_title_ar.trim().slice(0, 120)
          : existing.download_title_ar || '',
      download_duration_ar:
        entry.download_duration_ar !== undefined
          ? entry.download_duration_ar.trim().slice(0, 120)
          : existing.download_duration_ar || '',
    },
  };

  await supabase.from('app_settings').upsert({
    key: PRODUCT_DELIVERY_CONFIG_KEY,
    value: updated,
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  });
}

export async function loadOrderOnboardingMaps(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Record<string, Record<string, OrderItemOnboardingSubmission>>> {
  if (orderIds.length === 0) return {};
  const keys = orderIds.map(orderOnboardingKey);
  const { data } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', keys);

  const byOrder: Record<string, Record<string, OrderItemOnboardingSubmission>> = {};
  for (const row of data ?? []) {
    const key = typeof row.key === 'string' ? row.key : '';
    if (!key.startsWith(ORDER_ONBOARDING_KEY_PREFIX)) continue;
    const orderId = key.slice(ORDER_ONBOARDING_KEY_PREFIX.length);
    byOrder[orderId] = normalizeOrderOnboardingMap(row.value);
  }
  return byOrder;
}

export async function loadOrderChoiceMaps(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Record<string, Record<string, OrderItemFulfillmentRecord>>> {
  if (orderIds.length === 0) return {};
  const keys = orderIds.map(orderChoiceKey);
  const { data } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', keys);

  const byOrder: Record<string, Record<string, OrderItemFulfillmentRecord>> = {};
  for (const row of data ?? []) {
    const key = typeof row.key === 'string' ? row.key : '';
    if (!key.startsWith(ORDER_CHOICE_KEY_PREFIX)) continue;
    const orderId = key.slice(ORDER_CHOICE_KEY_PREFIX.length);
    byOrder[orderId] = normalizeOrderChoiceMap(row.value);
  }
  return byOrder;
}

export async function saveOrderChoiceMap(
  supabase: SupabaseClient,
  orderId: string,
  map: Record<string, OrderItemFulfillmentRecord>,
  actorId: string | null
): Promise<void> {
  await supabase.from('app_settings').upsert({
    key: orderChoiceKey(orderId),
    value: map,
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  });
}

export function resolveEffectiveDeliveryDuration(
  product: { id: string; delivery_type: DeliveryType; instant_delivery?: boolean; delivery_duration_ar?: string | null },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): string {
  const fromMeta = deliveryMetaMap?.[product.id]?.delivery_duration_ar?.trim();
  if (fromMeta) {
    if (product.delivery_type === 'existing_live_project' && fromMeta.includes('فوري')) {
      return getDefaultDeliveryDuration(product.delivery_type, false);
    }
    return fromMeta;
  }
  const fromProduct = product.delivery_duration_ar?.trim();
  if (fromProduct) {
    if (product.delivery_type === 'existing_live_project' && fromProduct.includes('فوري')) {
      return getDefaultDeliveryDuration(product.delivery_type, false);
    }
    return fromProduct;
  }
  return getDefaultDeliveryDuration(product.delivery_type, product.instant_delivery);
}

export function resolveRequiresBuyerSubmission(
  product: { id: string; delivery_type: DeliveryType; require_buyer_submission?: boolean },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): boolean {
  if (product.delivery_type === 'existing_live_project') {
    return true;
  }
  const fromMeta = deliveryMetaMap?.[product.id];
  if (fromMeta !== undefined) {
    return Boolean(fromMeta.require_buyer_submission);
  }
  if (typeof product.require_buyer_submission === 'boolean') return product.require_buyer_submission;
  return isOnboardingRequiredByDefault(product.delivery_type);
}

export function resolveProductSetupChoiceMeta(
  product: {
    id: string;
    delivery_type: DeliveryType;
    instant_delivery?: boolean;
    delivery_duration_ar?: string | null;
    allow_setup_choice?: boolean;
    setup_price_lyd?: number;
    setup_title_ar?: string | null;
    setup_duration_ar?: string | null;
    download_title_ar?: string | null;
    download_duration_ar?: string | null;
  },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): {
  allowSetupChoice: boolean;
  setupPriceLyd: number;
  setupTitleAr: string;
  setupDurationAr: string;
  downloadTitleAr: string;
  downloadDurationAr: string;
} {
  const meta = deliveryMetaMap?.[product.id];
  // Existing live projects ALWAYS require full setup & ownership transfer — never download-only.
  const allowSetupChoice =
    product.delivery_type !== 'existing_live_project' &&
    Boolean(meta?.allow_setup_choice ?? product.allow_setup_choice);
  const setupPriceLyd = allowSetupChoice
    ? clampNonNegativeMoney(meta?.setup_price_lyd ?? product.setup_price_lyd ?? 0)
    : 0;
  const downloadTitleAr =
    (meta?.download_title_ar || product.download_title_ar || '').trim() || DEFAULT_DOWNLOAD_TITLE_AR;
  const downloadDurationAr =
    (meta?.download_duration_ar || product.download_duration_ar || '').trim() ||
    (product.delivery_type === 'full_source_package'
      ? getDefaultDeliveryDuration('full_source_package', product.instant_delivery ?? true)
      : DEFAULT_DOWNLOAD_DURATION_AR);
  const setupTitleAr =
    (meta?.setup_title_ar || product.setup_title_ar || '').trim() || DEFAULT_SETUP_TITLE_AR;
  const rawMetaDur = (meta?.delivery_duration_ar || product.delivery_duration_ar || '').trim();
  const setupDurationAr =
    (meta?.setup_duration_ar || product.setup_duration_ar || (rawMetaDur && !rawMetaDur.includes('فوري') ? rawMetaDur : '')).trim() ||
    DEFAULT_SETUP_DURATION_AR;

  return {
    allowSetupChoice,
    setupPriceLyd,
    setupTitleAr,
    setupDurationAr,
    downloadTitleAr,
    downloadDurationAr,
  };
}

export function resolveStorefrontCardDuration(
  product: {
    id: string;
    delivery_type: DeliveryType;
    instant_delivery?: boolean;
    delivery_duration_ar?: string | null;
    allow_setup_choice?: boolean;
    setup_price_lyd?: number;
    setup_title_ar?: string | null;
    setup_duration_ar?: string | null;
    download_title_ar?: string | null;
    download_duration_ar?: string | null;
  },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): string {
  if (product.delivery_type === 'existing_live_project') {
    return resolveEffectiveDeliveryDuration(product, deliveryMetaMap);
  }
  const choiceMeta = resolveProductSetupChoiceMeta(product, deliveryMetaMap);
  if (choiceMeta.allowSetupChoice) {
    // Card displays the base price, so display the matching base option duration.
    return choiceMeta.downloadDurationAr;
  }
  return resolveEffectiveDeliveryDuration(product, deliveryMetaMap);
}
