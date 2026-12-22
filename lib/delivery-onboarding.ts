import type { SupabaseClient } from '@supabase/supabase-js';
import type { DeliveryType, OrderItemOnboardingSubmission } from '@/types/zarnix';

export const PRODUCT_DELIVERY_CONFIG_KEY = 'product_delivery_config';
export const ORDER_ONBOARDING_KEY_PREFIX = 'order_onboarding_';

export interface ProductDeliveryConfig {
  delivery_duration_ar: string;
  post_purchase_instructions_ar: string;
  require_buyer_submission: boolean;
}

export interface PublicProductDeliveryMeta {
  delivery_duration_ar: string;
  require_buyer_submission: boolean;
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
  return '';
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
    };
  }
  return result;
}

export function toPublicDeliveryMetaMap(
  configMap: Record<string, ProductDeliveryConfig>
): Record<string, PublicProductDeliveryMeta> {
  const result: Record<string, PublicProductDeliveryMeta> = {};
  for (const [productId, cfg] of Object.entries(configMap)) {
    result[productId] = {
      delivery_duration_ar: cfg.delivery_duration_ar,
      require_buyer_submission: cfg.require_buyer_submission,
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

export function orderOnboardingKey(orderId: string): string {
  return `${ORDER_ONBOARDING_KEY_PREFIX}${orderId}`;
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
  const existing = current[productId] ?? {
    delivery_duration_ar: '',
    post_purchase_instructions_ar: '',
    require_buyer_submission: false,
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

export function resolveEffectiveDeliveryDuration(
  product: { id: string; delivery_type: DeliveryType; instant_delivery?: boolean; delivery_duration_ar?: string | null },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): string {
  const fromMeta = deliveryMetaMap?.[product.id]?.delivery_duration_ar?.trim();
  if (fromMeta) return fromMeta;
  const fromProduct = product.delivery_duration_ar?.trim();
  if (fromProduct) return fromProduct;
  return getDefaultDeliveryDuration(product.delivery_type, product.instant_delivery);
}

export function resolveRequiresBuyerSubmission(
  product: { id: string; delivery_type: DeliveryType; require_buyer_submission?: boolean },
  deliveryMetaMap?: Record<string, PublicProductDeliveryMeta>
): boolean {
  const fromMeta = deliveryMetaMap?.[product.id];
  if (fromMeta !== undefined) return Boolean(fromMeta.require_buyer_submission);
  if (typeof product.require_buyer_submission === 'boolean') return product.require_buyer_submission;
  return isOnboardingRequiredByDefault(product.delivery_type);
}
