import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ZARKON_COMPANY,
  ZARKON_PROCESS,
  ZARKON_PROJECT_TYPES,
  ZARKON_SERVICES,
} from '@/lib/company';

export const ZARKON_PAGE_SETTING_KEY = 'zarkon_page_content';

export interface ZarkonServiceItem {
  index: string;
  title: string;
  summary: string;
  deliverables: string;
  featured: boolean;
}

export interface ZarkonProcessItem {
  step: string;
  title: string;
  desc: string;
}

export interface ZarkonPageContent {
  showInHome: boolean;
  showInFooter: boolean;
  brandEn: string;
  nameAr: string;
  storeNameAr: string;
  foundedYear: number;
  cityAr: string;
  streetAr: string;
  landmarkAr: string;
  addressAr: string;
  phoneDisplay: string;
  whatsappDigits: string;
  email: string;
  workingHoursAr: string;
  mapsHref: string;
  taglineAr: string;
  heroBodyAr: string;
  officeImage: string;
  deskImage: string;
  aboutSubtitleAr: string;
  aboutParagraph1Ar: string;
  aboutParagraph2Ar: string;
  servicesSubtitleAr: string;
  processSubtitleAr: string;
  bridgeEyebrowAr: string;
  bridgeTitleAr: string;
  bridgeBodyAr: string;
  services: ZarkonServiceItem[];
  process: ZarkonProcessItem[];
  projectTypes: string[];
  updated_at?: string;
}

export const DEFAULT_ZARKON_PAGE_CONTENT: ZarkonPageContent = {
  showInHome: true,
  showInFooter: true,
  brandEn: ZARKON_COMPANY.brandEn,
  nameAr: ZARKON_COMPANY.nameAr,
  storeNameAr: ZARKON_COMPANY.storeNameAr,
  foundedYear: ZARKON_COMPANY.foundedYear,
  cityAr: ZARKON_COMPANY.cityAr,
  streetAr: ZARKON_COMPANY.streetAr,
  landmarkAr: ZARKON_COMPANY.landmarkAr,
  addressAr: ZARKON_COMPANY.addressAr,
  phoneDisplay: ZARKON_COMPANY.phoneDisplay,
  whatsappDigits: ZARKON_COMPANY.whatsappDigits,
  email: ZARKON_COMPANY.email,
  workingHoursAr: ZARKON_COMPANY.workingHoursAr,
  mapsHref: ZARKON_COMPANY.mapsHref,
  taglineAr: ZARKON_COMPANY.taglineAr,
  heroBodyAr:
    'نصمم ونطوّر المواقع، تطبيقات الجوال، ومنظومات الأعمال المخصّصة — ونوفّر عبر متجرنا الرسمي حلولاً رقمية جاهزة للانطلاق الفوري مع دعم فني مباشر من طرابلس.',
  officeImage: ZARKON_COMPANY.officeImage,
  deskImage: ZARKON_COMPANY.deskImage,
  aboutSubtitleAr: `هوية تقنية مستقرة في قلب طرابلس منذ ${ZARKON_COMPANY.foundedYear}`,
  aboutParagraph1Ar: `انطلقت ${ZARKON_COMPANY.nameAr} (${ZARKON_COMPANY.brandEn}) عام ${ZARKON_COMPANY.foundedYear} من شارع عمر المختار بالقرب من ميدان الشهداء في طرابلس، برؤية واضحة: تقديم حلول برمجية عملية ومستقرة تناسب السوق الليبي وتخدم أصحاب المتاجر والشركات دون تعقيد.`,
  aboutParagraph2Ar: `لأن بعض المشاريع تحتاج انطلاقاً فورياً بينما تحتاج أخرى لتفصيل خاص، أطلقنا منصة ${ZARKON_COMPANY.storeNameAr} لتكون واجهتنا الرقمية لشراء المنصات والتطبيقات ومنظومات الأعمال الجاهزة، إلى جانب فريق التطوير لدينا الذي ينفّذ المشاريع المخصّصة ويربط خدمات الدفع المحلي والرسائل القصيرة بأعلى درجات الموثوقية.`,
  servicesSubtitleAr:
    'حلول برمجية مبنية للاستخدام الفعلي — من أول شاشة تصميم حتى ربط الدفع والدعم الفني.',
  processSubtitleAr:
    'خطوات واضحة من أول مكالمة حتى تشغيل المشروع على استضافتك الرسمية.',
  bridgeEyebrowAr: `إحدى منصات ${ZARKON_COMPANY.nameAr}`,
  bridgeTitleAr: 'تبحث عن نظام أو متجر جاهز للتشغيل الآن؟',
  bridgeBodyAr: `تصفح ${ZARKON_COMPANY.storeNameAr} لاستكشاف الحلول الرقمية الجاهزة، المنظومات، والتطبيقات مع تفاصيل واضحة وشراء آمن بالدينار الليبي.`,
  services: ZARKON_SERVICES.map((s) => ({
    index: s.index,
    title: s.title,
    summary: s.summary,
    deliverables: s.deliverables,
    featured: Boolean(s.featured),
  })),
  process: ZARKON_PROCESS.map((p) => ({
    step: p.step,
    title: p.title,
    desc: p.desc,
  })),
  projectTypes: [...ZARKON_PROJECT_TYPES],
};

function sanitizeImagePathOrUrl(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.trim();
  if (!clean) return fallback;
  if (clean.startsWith('/') && !clean.startsWith('//')) return clean;
  try {
    const u = new URL(clean);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

function sanitizeSafeExternalUrl(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.trim();
  if (!clean) return fallback;
  try {
    const u = new URL(clean);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

export function buildPhoneHref(phoneDisplay: string): string {
  const digits = phoneDisplay.replace(/\D/g, '');
  if (!digits) return '#';
  if (digits.startsWith('0') && digits.length === 10) return `tel:+218${digits.slice(1)}`;
  if (digits.startsWith('218')) return `tel:+${digits}`;
  return `tel:+${digits}`;
}

export function buildWhatsappHref(whatsappDigits: string): string {
  const digits = whatsappDigits.replace(/\D/g, '');
  if (!digits) return 'https://wa.me/';
  if (digits.startsWith('0') && digits.length === 10) return `https://wa.me/218${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

export function normalizeZarkonPageContent(raw: unknown): ZarkonPageContent {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_ZARKON_PAGE_CONTENT };
  }
  const o = raw as Record<string, unknown>;
  const str = (key: keyof ZarkonPageContent, max = 600): string => {
    const val = o[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim().slice(0, max);
    }
    return String(DEFAULT_ZARKON_PAGE_CONTENT[key] ?? '');
  };

  const yearNum = Number(o.foundedYear);
  const foundedYear =
    Number.isFinite(yearNum) && yearNum >= 1990 && yearNum <= 2100
      ? Math.floor(yearNum)
      : DEFAULT_ZARKON_PAGE_CONTENT.foundedYear;

  const services: ZarkonServiceItem[] = Array.isArray(o.services)
    ? o.services
        .map((item, idx) => {
          if (!item || typeof item !== 'object') return null;
          const s = item as Record<string, unknown>;
          const title = typeof s.title === 'string' ? s.title.trim().slice(0, 140) : '';
          if (!title) return null;
          return {
            index: String(idx + 1).padStart(2, '0'),
            title,
            summary: typeof s.summary === 'string' ? s.summary.trim().slice(0, 500) : '',
            deliverables:
              typeof s.deliverables === 'string' ? s.deliverables.trim().slice(0, 200) : '',
            featured: Boolean(s.featured),
          };
        })
        .filter((s): s is ZarkonServiceItem => Boolean(s))
        .slice(0, 12)
    : DEFAULT_ZARKON_PAGE_CONTENT.services;

  const process: ZarkonProcessItem[] = Array.isArray(o.process)
    ? o.process
        .map((item, idx) => {
          if (!item || typeof item !== 'object') return null;
          const p = item as Record<string, unknown>;
          const title = typeof p.title === 'string' ? p.title.trim().slice(0, 120) : '';
          if (!title) return null;
          return {
            step: String(idx + 1).padStart(2, '0'),
            title,
            desc: typeof p.desc === 'string' ? p.desc.trim().slice(0, 400) : '',
          };
        })
        .filter((p): p is ZarkonProcessItem => Boolean(p))
        .slice(0, 8)
    : DEFAULT_ZARKON_PAGE_CONTENT.process;

  const projectTypes: string[] = Array.isArray(o.projectTypes)
    ? o.projectTypes
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 120))
        .slice(0, 20)
    : DEFAULT_ZARKON_PAGE_CONTENT.projectTypes;

  return {
    showInHome: typeof o.showInHome === 'boolean' ? o.showInHome : true,
    showInFooter: typeof o.showInFooter === 'boolean' ? o.showInFooter : true,
    brandEn: str('brandEn', 40),
    nameAr: str('nameAr', 120),
    storeNameAr: str('storeNameAr', 120),
    foundedYear,
    cityAr: str('cityAr', 80),
    streetAr: str('streetAr', 120),
    landmarkAr: str('landmarkAr', 120),
    addressAr: str('addressAr', 220),
    phoneDisplay: str('phoneDisplay', 40),
    whatsappDigits: str('whatsappDigits', 25),
    email: str('email', 120),
    workingHoursAr: str('workingHoursAr', 120),
    mapsHref: sanitizeSafeExternalUrl(o.mapsHref, DEFAULT_ZARKON_PAGE_CONTENT.mapsHref),
    taglineAr: str('taglineAr', 280),
    heroBodyAr: str('heroBodyAr', 550),
    officeImage: sanitizeImagePathOrUrl(o.officeImage, DEFAULT_ZARKON_PAGE_CONTENT.officeImage),
    deskImage: sanitizeImagePathOrUrl(o.deskImage, DEFAULT_ZARKON_PAGE_CONTENT.deskImage),
    aboutSubtitleAr: str('aboutSubtitleAr', 200),
    aboutParagraph1Ar: str('aboutParagraph1Ar', 900),
    aboutParagraph2Ar: str('aboutParagraph2Ar', 900),
    servicesSubtitleAr: str('servicesSubtitleAr', 300),
    processSubtitleAr: str('processSubtitleAr', 300),
    bridgeEyebrowAr: str('bridgeEyebrowAr', 160),
    bridgeTitleAr: str('bridgeTitleAr', 200),
    bridgeBodyAr: str('bridgeBodyAr', 500),
    services: services.length > 0 ? services : DEFAULT_ZARKON_PAGE_CONTENT.services,
    process: process.length > 0 ? process : DEFAULT_ZARKON_PAGE_CONTENT.process,
    projectTypes:
      projectTypes.length > 0 ? projectTypes : DEFAULT_ZARKON_PAGE_CONTENT.projectTypes,
    updated_at: typeof o.updated_at === 'string' ? o.updated_at : undefined,
  };
}

export async function loadZarkonPageContent(
  supabase: SupabaseClient | null
): Promise<ZarkonPageContent> {
  if (!supabase) return { ...DEFAULT_ZARKON_PAGE_CONTENT };
  try {
    const { data } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', ZARKON_PAGE_SETTING_KEY)
      .maybeSingle();
    return normalizeZarkonPageContent(data?.value);
  } catch {
    return { ...DEFAULT_ZARKON_PAGE_CONTENT };
  }
}
