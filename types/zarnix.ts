export type AppRole = 'customer' | 'support' | 'admin' | 'super_admin';

export type DeliveryType =
  | 'full_source_package'
  | 'installed_hosted'
  | 'existing_live_project';

export type FulfillmentChoice = 'download_only' | 'full_setup';

export type OrderStatus =
  | 'processing'
  | 'preparing'
  | 'ready_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export type WalletTxType =
  | 'deposit'
  | 'purchase'
  | 'refund'
  | 'admin_credit'
  | 'admin_debit';

export type DepositStatus =
  | 'pending'
  | 'successful'
  | 'failed'
  | 'expired'
  | 'cancelled';

export interface Category {
  id: string;
  slug: string;
  name_ar: string;
  description_ar?: string;
  icon_key: string;
  color_from: string;
  color_to: string;
  sort_order: number;
  is_active: boolean;
}

export interface ProductMedia {
  id: string;
  media_type: 'image' | 'video' | 'logo';
  url: string;
  caption_ar?: string;
}

export interface ProductSpec {
  id: string;
  spec_label: string;
  spec_value: string;
  icon_key: string;
}

export interface ProductDeliverable {
  id: string;
  kind: 'feature' | 'deliverable' | 'highlight';
  label_ar: string;
  icon_key: string;
}

export interface Product {
  id: string;
  slug: string;
  category_id: string;
  title_ar: string;
  subtitle_ar: string;
  short_description_ar: string;
  description_ar: string;
  badge_label_ar?: string;
  badge_tone?: 'purple' | 'green' | 'gold' | 'blue' | 'violet';
  delivery_type: DeliveryType;
  is_unique_asset: boolean;
  is_sold: boolean;
  allow_multiple_qty: boolean;
  instant_delivery: boolean;
  price_lyd: number;
  original_price_lyd?: number | null;
  thumbnail_url: string;
  live_demo_url?: string | null;
  video_preview_url?: string | null;
  hosting_duration_months?: number | null;
  domain_included: boolean;
  renewal_included: boolean;
  license_summary_ar?: string | null;
  transfer_checklist_ar: string[];
  delivery_duration_ar?: string | null;
  post_purchase_instructions_ar?: string | null;
  require_buyer_submission?: boolean;
  allow_setup_choice?: boolean;
  setup_price_lyd?: number;
  setup_title_ar?: string | null;
  setup_duration_ar?: string | null;
  download_title_ar?: string | null;
  download_duration_ar?: string | null;
  rating_avg: number;
  reviews_count: number;
  sales_count: number;
  is_featured: boolean;
  is_best_seller: boolean;
  is_published: boolean;
  media: ProductMedia[];
  specs: ProductSpec[];
  deliverables: ProductDeliverable[];
  features: ProductDeliverable[];
  highlights: { label_ar: string; icon_key: string }[];
}

export interface Banner {
  id: string;
  placement: 'hero' | 'promo_mid';
  kicker_ar?: string;
  title_ar: string;
  subtitle_ar?: string;
  cta_label_ar?: string;
  cta_href?: string;
  image_url: string;
  sort_order: number;
  is_active: boolean;
}

export interface Review {
  id: string;
  product_id: string;
  user_id: string;
  reviewer_name: string;
  rating: number;
  comment_ar: string;
  is_verified_purchase: boolean;
  created_at: string;
}

export interface CartEntry {
  product: Product;
  quantity: number;
  fulfillmentChoice?: FulfillmentChoice;
  setupPriceLyd?: number;
}

export interface WalletAccount {
  id: string;
  user_id: string;
  currency: 'LYD';
  balance: number;
  total_deposited: number;
  total_spent: number;
}

export interface WalletLedgerEntry {
  id: string;
  tx_type: WalletTxType;
  amount: number;
  direction: 'credit' | 'debit';
  balance_after: number;
  reference_key: string;
  source: string;
  description_ar: string;
  created_at: string;
}

export interface OrderItemOnboardingSubmission {
  dedicated_email?: string;
  desired_domain?: string;
  notes_ar: string;
  submitted_at: string;
  ticket_id?: string | null;
  ticket_number?: string | null;
}

export interface OrderItem {
  id: string;
  product_id: string;
  title_snapshot: string;
  delivery_type: DeliveryType;
  unit_price_lyd: number;
  quantity: number;
  delivery_status: OrderStatus;
  delivery_url?: string | null;
  live_site_url?: string | null;
  hosting_expires_at?: string | null;
  admin_access_notes?: string | null;
  storage_file_path?: string | null;
  delivery_duration_ar?: string | null;
  post_purchase_instructions_ar?: string | null;
  require_buyer_submission?: boolean;
  fulfillment_choice?: FulfillmentChoice | null;
  setup_fee_lyd?: number | null;
  onboarding_submission?: OrderItemOnboardingSubmission | null;
}

export interface Order {
  id: string;
  order_number: string;
  subtotal_lyd: number;
  discount_lyd: number;
  total_lyd: number;
  status: OrderStatus;
  created_at: string;
  items: OrderItem[];
}

export interface NotificationItem {
  id: string;
  title_ar: string;
  body_ar: string;
  category: string;
  action_href?: string;
  is_read: boolean;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  ticket_number: string;
  subject_ar: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high';
  created_at: string;
}

export interface NotificationPreferences {
  push_enabled: boolean;
  orders_enabled: boolean;
  wallet_enabled: boolean;
  security_enabled: boolean;
  promos_enabled: boolean;
  sound_enabled: boolean;
  vibration_enabled: boolean;
  biometric_lock_enabled: boolean;
  require_biometric_for_wallet: boolean;
  require_biometric_for_admin: boolean;
}

export interface PasskeyDevice {
  id: string;
  device_name: string;
  device_type: string;
  backed_up: boolean;
  transports: string[];
  created_at: string;
  last_used_at: string | null;
}

export interface SecurityEvent {
  id: string;
  user_id?: string | null;
  event_type: string;
  severity: 'info' | 'warning' | 'critical';
  ip_hash?: string | null;
  user_agent?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface IntegrationStatus {
  supabaseConfigured: boolean;
  resalaConfigured: boolean;
  googleAuthConfigured?: boolean;
  mypayConfigured: boolean;
  pushConfigured?: boolean;
  vapidPublicKey?: string | null;
  webauthnReady?: boolean;
  enabledPaymentMethods: string[];
  missingEnvVars: string[];
}

export interface UserProfile {
  id: string;
  full_name: string;
  phone: string;
  email?: string;
  roles: AppRole[];
  profile_incomplete?: boolean;
}

export type AppTab = 'home' | 'categories' | 'cart' | 'favorites' | 'account';
export type AccountSection =
  | 'overview'
  | 'wallet'
  | 'orders'
  | 'downloads'
  | 'notifications'
  | 'security'
  | 'support'
  | 'profile'
  | 'policies';
