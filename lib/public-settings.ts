import { ZARKON_COMPANY } from './company';

export interface PublicStoreInfo {
  name: string;
  tagline_ar: string;
  support_email: string;
  support_phone: string;
}

export interface PublicPaymentsInfo {
  topup_min_lyd: number;
  topup_max_lyd: number;
  mypay_notice_ar: string;
}

export interface PublicPoliciesInfo {
  privacy_ar: string;
  terms_ar: string;
  delivery_notice: string;
}

export interface PublicFeaturesInfo {
  reviews_enabled: boolean;
}

export interface PublicZarkonInfo {
  show_home_card: boolean;
  show_footer: boolean;
  brand_en: string;
  name_ar: string;
  founded_year: number;
  address_ar: string;
}

export interface PublicStoreSettings {
  store: PublicStoreInfo;
  payments: PublicPaymentsInfo;
  policies: PublicPoliciesInfo;
  features: PublicFeaturesInfo;
  zarkon: PublicZarkonInfo;
}

export const HARD_MIN_TOPUP_LYD = 10;
export const HARD_MAX_TOPUP_LYD = 5000;
export const DEFAULT_TOPUP_MAX_LYD = 250;

export const DEFAULT_PUBLIC_SETTINGS: PublicStoreSettings = {
  store: {
    name: 'MIZA - ميزا شوب',
    tagline_ar: 'إحدى منصات شركة زاركون لتقنية المعلومات',
    support_email: ZARKON_COMPANY.email,
    support_phone: ZARKON_COMPANY.phoneDisplay,
  },
  payments: {
    topup_min_lyd: HARD_MIN_TOPUP_LYD,
    topup_max_lyd: DEFAULT_TOPUP_MAX_LYD,
    mypay_notice_ar: 'تتم عمليات شحن المحفظة تلقائياً بعد تأكيد الدفع الإلكتروني.',
  },
  policies: {
    privacy_ar:
      'لا يتم تخزين رموز التحقق OTP أو أسرار الدفع على متصفح المستخدم، وتُحفظ بيانات الحساب والطلبات بسرية تامة ولا تُشارك مع أي طرف خارجي إلا بالقدر اللازم لتنفيذ عملية الشراء والدفع.',
    terms_ar:
      'تتم كافة عمليات شحن المحفظة عبر قنوات الدفع الإلكتروني المعتمدة لضمان سلامة الأرصدة، وتخضع عمليات شراء المنتجات والخدمات الرقمية لبنود الترخيص الموضحة في صفحة كل منتج.',
    delivery_notice:
      'يتم تسليم المنتجات الرقمية الكاملة فور تأكيد الطلب من المحفظة، بينما تخضع المنتجات المركبة والمشاريع القائمة لعملية إعداد ونقل ملكية موثقة عبر الإدارة ولا تُسجل كتسليم فوري.',
  },
  features: {
    reviews_enabled: false,
  },
  zarkon: {
    show_home_card: true,
    show_footer: true,
    brand_en: ZARKON_COMPANY.brandEn,
    name_ar: ZARKON_COMPANY.nameAr,
    founded_year: ZARKON_COMPANY.foundedYear,
    address_ar: ZARKON_COMPANY.addressAr,
  },
};

function safeString(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function safeEmail(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return fallback;
  return trimmed;
}

function safePhone(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 32);
  if (!/^[+\d][\d\s-]{5,24}$/.test(trimmed)) return fallback;
  return trimmed;
}

export function sanitizeTopupLimits(
  rawMin: unknown,
  rawMax: unknown
): { min: number; max: number } {
  const parsedMin = typeof rawMin === 'number' ? rawMin : Number(rawMin);
  const parsedMax = typeof rawMax === 'number' ? rawMax : Number(rawMax);

  const min =
    Number.isFinite(parsedMin) && parsedMin >= HARD_MIN_TOPUP_LYD && parsedMin < HARD_MAX_TOPUP_LYD
      ? Math.round(parsedMin)
      : HARD_MIN_TOPUP_LYD;
  const max =
    Number.isFinite(parsedMax) && parsedMax > min && parsedMax <= HARD_MAX_TOPUP_LYD
      ? Math.round(parsedMax)
      : DEFAULT_TOPUP_MAX_LYD;

  return { min, max };
}

function stripGatewayVendorNames(text: string): string {
  return text
    .replace(/بوابة الدفع الآمنة\s*MyPay/gi, 'بوابة الدفع الإلكتروني الآمنة')
    .replace(/عبر بوابة\s*MyPay\s*الموقّعة/gi, 'عبر قنوات الدفع الإلكتروني المعتمدة')
    .replace(/بوابة\s*MyPay/gi, 'بوابة الدفع الإلكتروني')
    .replace(/\bMyPay\b/gi, 'بوابة الدفع الإلكتروني')
    .replace(/ماي باي|ماي بال/gi, 'بوابة الدفع الإلكتروني')
    .replace(/عبر\s*Resala\s*SMS/gi, 'عبر الرسائل النصية')
    .replace(/\bResala\b/gi, 'خدمة الرسائل النصية');
}

export function buildSafeTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : ZARKON_COMPANY.phoneHref;
}

export function buildSafeMailHref(email: string): string {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? `mailto:${email.trim()}`
    : ZARKON_COMPANY.emailHref;
}

export function normalizePublicSettings(
  rows?: Array<{ key: string; value: unknown }> | null
): PublicStoreSettings {
  const list = Array.isArray(rows) ? rows : [];
  const getObj = (key: string): Record<string, unknown> => {
    const found = list.find((r) => r.key === key)?.value;
    return found && typeof found === 'object' && !Array.isArray(found)
      ? (found as Record<string, unknown>)
      : {};
  };

  const sp = getObj('store_public');
  const pp = getObj('payments_public');
  const pol = getObj('policies_public');
  const feat = getObj('features_public');
  const zrk = getObj('zarkon_page_content');
  const zrkYear = Number(zrk.foundedYear);

  const limits = sanitizeTopupLimits(
    pp.topup_min_lyd ?? sp.min_deposit_lyd,
    pp.topup_max_lyd ?? sp.max_deposit_lyd
  );

  return {
    store: {
      name: safeString(sp.name, DEFAULT_PUBLIC_SETTINGS.store.name, 80),
      tagline_ar: safeString(
        sp.tagline_ar ?? sp.tagline,
        DEFAULT_PUBLIC_SETTINGS.store.tagline_ar,
        140
      ),
      support_email: safeEmail(sp.support_email, DEFAULT_PUBLIC_SETTINGS.store.support_email),
      support_phone: safePhone(sp.support_phone, DEFAULT_PUBLIC_SETTINGS.store.support_phone),
    },
    payments: {
      topup_min_lyd: limits.min,
      topup_max_lyd: limits.max,
      mypay_notice_ar: stripGatewayVendorNames(
        safeString(
          pp.mypay_notice_ar,
          DEFAULT_PUBLIC_SETTINGS.payments.mypay_notice_ar,
          500
        )
      ),
    },
    policies: {
      privacy_ar: stripGatewayVendorNames(
        safeString(pol.privacy_ar, DEFAULT_PUBLIC_SETTINGS.policies.privacy_ar, 6000)
      ),
      terms_ar: stripGatewayVendorNames(
        safeString(pol.terms_ar, DEFAULT_PUBLIC_SETTINGS.policies.terms_ar, 6000)
      ),
      delivery_notice: stripGatewayVendorNames(
        safeString(
          pol.delivery_notice,
          DEFAULT_PUBLIC_SETTINGS.policies.delivery_notice,
          3000
        )
      ),
    },
    features: {
      reviews_enabled:
        typeof feat.reviews_enabled === 'boolean'
          ? feat.reviews_enabled
          : DEFAULT_PUBLIC_SETTINGS.features.reviews_enabled,
    },
    zarkon: {
      show_home_card:
        typeof zrk.showInHome === 'boolean'
          ? zrk.showInHome
          : DEFAULT_PUBLIC_SETTINGS.zarkon.show_home_card,
      show_footer:
        typeof zrk.showInFooter === 'boolean'
          ? zrk.showInFooter
          : DEFAULT_PUBLIC_SETTINGS.zarkon.show_footer,
      brand_en: safeString(zrk.brandEn, DEFAULT_PUBLIC_SETTINGS.zarkon.brand_en, 40),
      name_ar: safeString(zrk.nameAr, DEFAULT_PUBLIC_SETTINGS.zarkon.name_ar, 120),
      founded_year:
        Number.isFinite(zrkYear) && zrkYear >= 1990 && zrkYear <= 2100
          ? Math.floor(zrkYear)
          : DEFAULT_PUBLIC_SETTINGS.zarkon.founded_year,
      address_ar: safeString(zrk.addressAr, DEFAULT_PUBLIC_SETTINGS.zarkon.address_ar, 220),
    },
  };
}
