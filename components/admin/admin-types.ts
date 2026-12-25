import type { AppRole, DeliveryType, OrderStatus } from '@/types/zarnix';

export type AdminTab =
  | 'dashboard'
  | 'analytics'
  | 'products'
  | 'categories'
  | 'orders'
  | 'users'
  | 'wallets'
  | 'payments'
  | 'usdt'
  | 'coupons'
  | 'banners'
  | 'zarkon'
  | 'reviews'
  | 'live-chat'
  | 'notifications'
  | 'seo'
  | 'security'
  | 'roles'
  | 'audit'
  | 'settings';

export type NotifyFn = (msg: string, tone?: 'success' | 'error' | 'info') => void;

export function adminHeaders(
  accessToken: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'ZarnixStore',
    ...extra,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

export interface AdminOverviewData {
  configured: boolean;
  days?: number;
  roles?: AppRole[];
  stats?: {
    totalSales: number;
    todaySales: number;
    monthSales: number;
    ordersCount: number;
    pendingOrdersCount: number;
    usersCount: number;
    blockedUsersCount: number;
    productsCount: number;
    publishedProductsCount: number;
    totalWalletBalance: number;
    successfulDeposits: number;
    pendingDeposits: number;
    pendingUsdtCount?: number;
    openTicketsCount: number;
    unreadLiveChatsCount?: number;
    hiddenReviewsCount: number;
    activeCouponsCount: number;
    activeBannersCount: number;
    categoriesCount?: number;
    avgOrderValue: number;
  };
  salesSeries?: { date: string; sales: number; orders: number }[];
  ordersByStatus?: { status: string; count: number }[];
  deliveryBreakdown?: { delivery_type: DeliveryType; count: number }[];
  topProducts?: { title: string; units: number; revenue: number }[];
  recentOrders?: Array<{
    id: string;
    order_number: string;
    total_lyd: number;
    status: OrderStatus;
    created_at: string;
    profiles?: { full_name?: string; phone?: string } | null;
  }>;
  recentUsers?: Array<{
    id: string;
    full_name: string;
    phone: string;
    is_blocked: boolean;
    created_at: string;
  }>;
  auditLogs?: AdminAuditLog[];
  error?: string;
}

export interface AdminAuditLog {
  id: string;
  action: string;
  target_table: string;
  target_id?: string | null;
  reason?: string | null;
  before_state?: unknown;
  after_state?: unknown;
  created_at: string;
  profiles?: { full_name?: string; phone?: string } | null;
}

export interface AdminProductRow {
  id: string;
  slug: string;
  category_id?: string | null;
  title_ar: string;
  subtitle_ar: string;
  short_description_ar: string;
  description_ar: string;
  badge_label_ar?: string | null;
  badge_tone?: 'purple' | 'green' | 'gold' | 'blue' | 'violet' | null;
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
  delivery_duration_ar?: string | null;
  post_purchase_instructions_ar?: string | null;
  require_buyer_submission?: boolean;
  allow_setup_choice?: boolean;
  setup_price_lyd?: number;
  setup_title_ar?: string | null;
  setup_duration_ar?: string | null;
  download_title_ar?: string | null;
  download_duration_ar?: string | null;
  license_summary_ar?: string | null;
  transfer_checklist_ar?: string[];
  rating_avg?: number;
  reviews_count?: number;
  sales_count?: number;
  is_featured: boolean;
  is_best_seller: boolean;
  is_published: boolean;
  is_archived?: boolean;
  private_storage_path?: string | null;
  install_guide_path?: string | null;
  created_at?: string;
  product_media?: Array<{ id?: string; media_type: 'image' | 'video' | 'logo'; url: string; caption_ar?: string | null }>;
  product_specs?: Array<{ id?: string; spec_label: string; spec_value: string; icon_key?: string }>;
  product_deliverables?: Array<{ id?: string; kind: 'feature' | 'deliverable' | 'highlight'; label_ar: string; icon_key?: string }>;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ORDER_STATUS_AR: Record<string, string> = {
  processing: 'قيد المعالجة',
  preparing: 'قيد التجهيز',
  ready_for_delivery: 'جاهز للتسليم',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  refunded: 'مسترد',
};

export const ROLE_META: Record<AppRole, { label: string; tone: 'purple' | 'blue' | 'amber' | 'slate' }> = {
  super_admin: { label: 'مدير عام', tone: 'purple' },
  admin: { label: 'مدير', tone: 'blue' },
  support: { label: 'دعم فني', tone: 'amber' },
  customer: { label: 'عميل', tone: 'slate' },
};

export const AUDIT_ACTION_AR: Record<string, string> = {
  product_created: 'إضافة منتج',
  product_updated: 'تعديل منتج',
  product_archived: 'أرشفة منتج',
  product_restored: 'استعادة منتج',
  category_created: 'إضافة تصنيف',
  category_updated: 'تعديل تصنيف',
  category_deleted: 'حذف تصنيف',
  order_updated: 'تحديث طلب/تسليم',
  user_blocked: 'حظر مستخدم',
  user_unblocked: 'تفعيل مستخدم',
  coupon_created: 'إنشاء كوبون',
  coupon_updated: 'تعديل كوبون',
  coupon_deleted: 'حذف كوبون',
  banner_created: 'إضافة بانر',
  banner_updated: 'تعديل بانر',
  banner_deleted: 'حذف بانر',
  review_shown: 'إظهار تقييم',
  review_hidden: 'إخفاء تقييم',
  review_deleted: 'حذف تقييم',
  ticket_status_updated: 'تغيير حالة تذكرة',
  ticket_reply: 'رد على تذكرة دعم',
  settings_updated: 'تحديث إعدادات',
  role_assigned: 'منح صلاحية',
  role_revoked: 'إزالة صلاحية',
  notification_sent: 'إرسال إشعار',
  notification_broadcast: 'بث إشعار جماعي',
  media_uploaded: 'رفع صورة',
  deliverable_uploaded: 'رفع حزمة تسليم',
  usdt_settings_updated: 'تحديث إعدادات شحن USDT',
  usdt_topup_approved: 'اعتماد شحن USDT للمحفظة',
  usdt_topup_rejected: 'رفض طلب شحن USDT',
  zarkon_page_updated: 'تحديث صفحة شركة زاركون',
  live_chat_reply: 'رد على محادثة دعم مباشر',
};
