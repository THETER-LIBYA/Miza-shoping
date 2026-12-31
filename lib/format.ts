import type { DeliveryType, OrderStatus } from '@/types/zarnix';

export function formatLYD(amount: number): string {
  const raw = Number.isFinite(amount) ? amount : 0;
  const num = Object.is(raw, -0) ? 0 : raw;
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
  const fixed = hasDecimals ? num.toFixed(2) : String(Math.round(num));
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${decPart ? `${formattedInt}.${decPart}` : formattedInt} د.ل`;
}

export function convertLydToUsd(amountLyd: number, lydPerUsd = 6.0): number {
  const raw = Number.isFinite(amountLyd) ? amountLyd : 0;
  const safeRate = Number.isFinite(lydPerUsd) && lydPerUsd > 0 ? lydPerUsd : 6.0;
  const converted = raw / safeRate;
  return Object.is(converted, -0) ? 0 : converted;
}

export function formatUSD(amountUsd: number): string {
  const raw = Number.isFinite(amountUsd) ? amountUsd : 0;
  const num = Object.is(raw, -0) ? 0 : raw;
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.009;
  const fixed = hasDecimals ? num.toFixed(2) : String(Math.round(num));
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${decPart ? `${formattedInt}.${decPart}` : formattedInt}`;
}

export function formatMoneyByCurrency(
  amountLyd: number,
  currency: 'LYD' | 'USD',
  lydPerUsd = 6.0
): string {
  if (currency === 'USD') {
    return formatUSD(convertLydToUsd(amountLyd, lydPerUsd));
  }
  return formatLYD(amountLyd);
}

export function calcDiscountPercent(price: number, original?: number | null): number {
  if (!original || original <= price || original <= 0) return 0;
  return Math.round(((original - price) / original) * 100);
}

export function normalizeLibyanPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^2189[1-5]\d{7}$/.test(digits)) return `+${digits}`;
  if (/^09[1-5]\d{7}$/.test(digits)) return `+218${digits.slice(1)}`;
  if (/^9[1-5]\d{7}$/.test(digits)) return `+218${digits}`;
  return null;
}

export function getDeliveryTypeMeta(type: DeliveryType): {
  label_ar: string;
  short_ar: string;
  desc_ar: string;
  badgeClass: string;
} {
  switch (type) {
    case 'full_source_package':
      return {
        label_ar: 'منتج رقمي كامل (كود مصدري)',
        short_ar: 'كود مصدري',
        desc_ar: 'حزمة الملفات الكاملة مع قاعدة البيانات ودليل التثبيت والترخيص.',
        badgeClass: 'bg-[#EFEAFE] text-[#4F20C7]',
      };
    case 'installed_hosted':
      return {
        label_ar: 'منتج جاهز ومركب على استضافة',
        short_ar: 'جاهز ومركب',
        desc_ar: 'يتم تسليم المشروع مركباً على استضافة ودومين جاهز بلوحة تحكم كاملة.',
        badgeClass: 'bg-[#DCEBFF] text-[#1D5BB8]',
      };
    case 'existing_live_project':
      return {
        label_ar: 'مشروع وموقع يعمل بالفعل',
        short_ar: 'مشروع قائم',
        desc_ar: 'موقع أو متجر قائم يتم نقله إلى ملكيتك وفق بنود النقل الموثقة.',
        badgeClass: 'bg-[#E5F8F1] text-[#0E7A58]',
      };
  }
}

export function getOrderStatusLabel(status: OrderStatus): {
  label_ar: string;
  tone: string;
} {
  switch (status) {
    case 'processing':
      return { label_ar: 'قيد المعالجة', tone: 'bg-[#EFEAFE] text-[#4F20C7]' };
    case 'preparing':
      return { label_ar: 'قيد التجهيز', tone: 'bg-[#DCEBFF] text-[#1D5BB8]' };
    case 'ready_for_delivery':
      return { label_ar: 'جاهز للتسليم', tone: 'bg-[#FEF3C7] text-[#92400E]' };
    case 'delivered':
      return { label_ar: 'تم التسليم', tone: 'bg-[#E5F8F1] text-[#0E7A58]' };
    case 'cancelled':
      return { label_ar: 'ملغي', tone: 'bg-[#FEE2E2] text-[#B91C1C]' };
    case 'refunded':
      return { label_ar: 'مسترد', tone: 'bg-[#F3F4F6] text-[#374151]' };
  }
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function formatArabicDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    const day = date.getUTCDate();
    const month = ARABIC_MONTHS[date.getUTCMonth()] ?? '';
    const year = date.getUTCFullYear();
    return `${day} ${month} ${year}`;
  } catch {
    return iso;
  }
}

export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
