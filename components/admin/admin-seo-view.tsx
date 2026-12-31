'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { SeoSettings } from '@/lib/seo-settings';
import { adminHeaders, type NotifyFn } from './admin-types';
import {
  AdminPageHeader,
  EmptyState,
  FileUploadButton,
  StatusBadge,
} from './admin-ui';

interface SeoAuditData {
  score: number;
  totalPublished: number;
  healthyProducts: number;
  missingDescCount: number;
  missingThumbCount: number;
  titleLengthIssues: number;
  globalChecks: Array<{ label: string; ok: boolean; value: string }>;
  weakItems: Array<{
    slug: string;
    title_ar: string;
    issues: string[];
    severity: 'ok' | 'warn' | 'critical';
  }>;
}

interface SeoApiResponse {
  settings?: SeoSettings;
  audit?: SeoAuditData;
  siteUrl?: string;
  envGoogleVerificationSet?: boolean;
  error?: string;
}

const DEFAULT_FORM: SeoSettings = {
  home_title: 'MIZA - ميزا شوب | شركة زاركون لتقنية المعلومات',
  title_template: '%s | MIZA - ميزا شوب',
  meta_description:
    'متجر المنتجات والحلول الرقمية في ليبيا من شركة زاركون لتقنية المعلومات (ZARKON): تطبيقات موبايل، مواقع ومتاجر إلكترونية، منظومات ERP وPOS جاهزة.',
  keywords: [],
  og_image_url: '/images/zarkon/zarkon-tripoli-office.jpg',
  google_verification: '',
  bing_verification: '',
  allow_indexing: true,
  allow_follow: true,
  sitemap_product_priority: 0.8,
  robots_disallow_extra: [],
};

export function AdminSeoView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [form, setForm] = useState<SeoSettings>(DEFAULT_FORM);
  const [audit, setAudit] = useState<SeoAuditData | null>(null);
  const [siteUrl, setSiteUrl] = useState('https://www.zarkon.ly');
  const [envGoogleSet, setEnvGoogleSet] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keywordInput, setKeywordInput] = useState('');
  const [disallowText, setDisallowText] = useState('');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');

  const load = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/seo', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as SeoApiResponse;
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب إعدادات السيو', 'error');
        return;
      }
      if (data.settings) {
        setForm(data.settings);
        setDisallowText((data.settings.robots_disallow_extra ?? []).join('\n'));
      }
      if (data.audit) setAudit(data.audit);
      if (data.siteUrl) setSiteUrl(data.siteUrl);
      setEnvGoogleSet(Boolean(data.envGoogleVerificationSet));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const addKeywordsFromInput = () => {
    const parts = keywordInput
      .split(/[,،\n]+/)
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((prev) => ({
      ...prev,
      keywords: Array.from(new Set([...prev.keywords, ...parts])).slice(0, 40),
    }));
    setKeywordInput('');
  };

  const removeKeyword = (kw: string) => {
    setForm((prev) => ({
      ...prev,
      keywords: prev.keywords.filter((k) => k !== kw),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) return;
    const extraDisallow = disallowText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    setSaving(true);
    try {
      const res = await fetch('/api/admin/seo', {
        method: 'PATCH',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          home_title: form.home_title,
          title_template: form.title_template,
          meta_description: form.meta_description,
          keywords: form.keywords,
          og_image_url: form.og_image_url,
          google_verification: form.google_verification,
          bing_verification: form.bing_verification,
          allow_indexing: form.allow_indexing,
          allow_follow: form.allow_follow,
          sitemap_product_priority: Number(form.sitemap_product_priority),
          robots_disallow_extra: extraDisallow,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ إعدادات السيو', 'error');
        return;
      }
      onNotify('تم حفظ وتفعيل إعدادات السيو مباشرة في المتجر ومحركات البحث', 'success');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const copyUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify(`تم نسخ رابط ${label}`, 'info');
    } catch {
      onNotify('تعذر النسخ التلقائي — يمكنك نسخه يدوياً من الرابط.', 'error');
    }
  };

  const titleLen = form.home_title.trim().length;
  const descLen = form.meta_description.trim().length;
  const score = audit?.score ?? 0;
  const scoreColor =
    score >= 85
      ? 'text-emerald-600 bg-emerald-50 border-emerald-200'
      : score >= 65
        ? 'text-amber-600 bg-amber-50 border-amber-200'
        : 'text-rose-600 bg-rose-50 border-rose-200';
  const scoreBar =
    score >= 85 ? 'bg-emerald-500' : score >= 65 ? 'bg-amber-500' : 'bg-rose-500';

  const previewOgImage = form.og_image_url
    ? form.og_image_url.startsWith('http')
      ? form.og_image_url
      : form.og_image_url
    : '/images/zarkon/zarkon-tripoli-office.jpg';

  const displayHost = (() => {
    try {
      return new URL(siteUrl).hostname;
    } catch {
      return 'www.zarkon.ly';
    }
  })();

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="مركز تحكم السيو والأرشفة (SEO)"
        subtitle="إدارة حية لعناوين جوجل، الكلمات المفتاحية، خريطة الموقع Sitemap، ملف Robots، وتوثيق محركات البحث دون إعادة نشر."
        actions={
          isStaffReady && (
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>إعادة الفحص</span>
            </button>
          )
        }
      />

      {!isStaffReady ? (
        <EmptyState
          icon={Globe}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير لضبط إعدادات السيو ومراجعة صحة أرشفة المنتجات."
        />
      ) : (
        <>
          {/* Health Score Banner */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-500">مؤشر صحة السيو الإجمالي</p>
                  <p className="mt-1 text-3xl font-black text-[#17183F] tabular-nums">
                    {loading && !audit ? '—' : `${score}%`}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-extrabold ${scoreColor}`}>
                  <Sparkles className="h-3.5 w-3.5" />
                  {score >= 85 ? 'ممتاز' : score >= 65 ? 'جيد يحتاج تحسيناً' : 'ضعيف'}
                </span>
              </div>
              <div className="space-y-2">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${scoreBar}`}
                    style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>منتجات سليمة: {audit?.healthyProducts ?? 0} / {audit?.totalPublished ?? 0}</span>
                  <span>ملاحظات: {audit?.weakItems.length ?? 0}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(audit?.globalChecks ?? []).map((chk) => (
                <div
                  key={chk.label}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    chk.ok
                      ? 'border-emerald-100 bg-emerald-50/50 text-emerald-900'
                      : 'border-amber-100 bg-amber-50/60 text-amber-900'
                  }`}
                >
                  <span className="flex items-start gap-2 min-w-0">
                    {chk.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                    )}
                    <span className="font-bold leading-snug">{chk.label}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-extrabold opacity-80 whitespace-nowrap">
                    {chk.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Editable SEO Settings Form */}
            <form
              onSubmit={handleSave}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 text-xs lg:col-span-7"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-black text-[#17183F]">إعدادات البيانات الوصفية (Meta & Indexing)</h2>
                <StatusBadge tone={form.allow_indexing ? 'green' : 'rose'}>
                  {form.allow_indexing ? 'الأرشفة مفعّلة' : 'الأرشفة موقوفة'}
                </StatusBadge>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-extrabold text-[#17183F]">عنوان الصفحة الرئيسية (Title)</label>
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      titleLen >= 25 && titleLen <= 68 ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {titleLen} / 68 حرفاً (المثالي 25–68)
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.home_title}
                  onChange={(e) => setForm((p) => ({ ...p, home_title: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-bold outline-none focus:border-[#702BE8]"
                />
              </div>

              <div>
                <label className="block font-extrabold text-[#17183F] mb-1">
                  قالب عناوين الصفحات الفرعية (يجب أن يحتوي على <code dir="ltr" className="text-[#702BE8]">%s</code>)
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.title_template}
                  onChange={(e) => setForm((p) => ({ ...p, title_template: e.target.value }))}
                  placeholder="%s | MIZA - ميزا شوب"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-extrabold text-[#17183F]">الوصف التعريفي لمحركات البحث (Meta Description)</label>
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      descLen >= 90 && descLen <= 165 ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {descLen} / 165 حرفاً (المثالي 90–165)
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  maxLength={320}
                  value={form.meta_description}
                  onChange={(e) => setForm((p) => ({ ...p, meta_description: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 leading-relaxed outline-none focus:border-[#702BE8]"
                />
              </div>

              {/* Keywords */}
              <div>
                <label className="block font-extrabold text-[#17183F] mb-1.5">
                  الكلمات المفتاحية ({form.keywords.length}/40)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addKeywordsFromInput();
                      }
                    }}
                    placeholder="أضف كلمة أو عدة كلمات مفصولة بفاصلة..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                  />
                  <button
                    type="button"
                    onClick={addKeywordsFromInput}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة</span>
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {form.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F3EDFF] px-2.5 py-1 text-[11px] font-bold text-[#5B21B6]"
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() => removeKeyword(kw)}
                        aria-label={`حذف ${kw}`}
                        className="rounded-full p-0.5 hover:bg-[#702BE8]/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* OG Image */}
              <div>
                <label className="block font-extrabold text-[#17183F] mb-1.5">
                  صورة المشاركة الاجتماعية الافتراضية (OpenGraph 1200×630)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={form.og_image_url}
                    onChange={(e) => setForm((p) => ({ ...p, og_image_url: e.target.value }))}
                    placeholder="/images/zarkon/zarkon-tripoli-office.jpg"
                    className="min-w-[200px] flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                  />
                  <FileUploadButton
                    accessToken={accessToken}
                    kind="media"
                    accept="image/*"
                    label="رفع صورة"
                    onUploaded={(res) => {
                      if (res.url) {
                        setForm((p) => ({ ...p, og_image_url: res.url! }));
                        onNotify('تم رفع صورة المشاركة الاجتماعية', 'success');
                      }
                    }}
                    onError={(msg) => onNotify(msg, 'error')}
                  />
                </div>
              </div>

              {/* Verification codes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-extrabold text-[#17183F] mb-1">
                    رمز توثيق Google Search Console
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.google_verification}
                    onChange={(e) => setForm((p) => ({ ...p, google_verification: e.target.value }))}
                    placeholder={envGoogleSet ? 'مضبوط من متغيرات البيئة (يمكن تجاوزه)' : 'مثال: AbCdEf123...'}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-[#17183F] mb-1">
                    رمز توثيق Bing Webmaster (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.bing_verification}
                    onChange={(e) => setForm((p) => ({ ...p, bing_verification: e.target.value }))}
                    placeholder="msvalidate.01 token"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                  />
                </div>
              </div>

              {/* Indexing controls & sitemap priority */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <label className="flex items-center gap-2 font-bold text-[#17183F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allow_indexing}
                    onChange={(e) => setForm((p) => ({ ...p, allow_indexing: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#702BE8]"
                  />
                  <span>السماح بالفهرسة (index)</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-[#17183F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allow_follow}
                    onChange={(e) => setForm((p) => ({ ...p, allow_follow: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#702BE8]"
                  />
                  <span>تتبع الروابط (follow)</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">أولوية المنتجات:</span>
                  <select
                    value={String(form.sitemap_product_priority)}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, sitemap_product_priority: Number(e.target.value) }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
                  >
                    <option value="0.5">0.5</option>
                    <option value="0.6">0.6</option>
                    <option value="0.7">0.7</option>
                    <option value="0.8">0.8 (موصى به)</option>
                    <option value="0.9">0.9</option>
                    <option value="1">1.0</option>
                  </select>
                </div>
              </div>

              {/* Extra robots.txt disallow */}
              <div>
                <label className="block font-extrabold text-[#17183F] mb-1">
                  مسارات إضافية محجوبة في <code dir="ltr">robots.txt</code> (مسار واحد في كل سطر يبدأ بـ /)
                </label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={disallowText}
                  onChange={(e) => setDisallowText(e.target.value)}
                  placeholder={'/preview/\n/temp/'}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  المسارات الحساسة (/admin و /api/ و /offline) محجوبة دائماً تلقائياً ولا يمكن فتحها.
                </p>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#702BE8] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>حفظ وتطبيق إعدادات السيو فوراً</span>
              </button>
            </form>

            {/* Live Previews & Quick Files */}
            <div className="space-y-4 lg:col-span-5">
              {/* Google SERP Preview */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#17183F]">
                    <Search className="h-4 w-4 text-[#702BE8]" />
                    <span>معاينة حية في نتائج Google</span>
                  </div>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('desktop')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                        previewMode === 'desktop' ? 'bg-white text-[#17183F] shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      <Monitor className="h-3 w-3" />
                      حاسوب
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('mobile')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                        previewMode === 'mobile' ? 'bg-white text-[#17183F] shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      <Smartphone className="h-3 w-3" />
                      هاتف
                    </button>
                  </div>
                </div>

                <div
                  className={`rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 ${
                    previewMode === 'mobile' ? 'max-w-[330px] mx-auto' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-slate-600">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#702BE8] text-[10px] font-black text-white">
                      M
                    </span>
                    <div className="min-w-0 leading-tight">
                      <p className="font-bold text-[#17183F] truncate">MIZA - ميزا شوب</p>
                      <p dir="ltr" className="text-[10px] text-slate-500 truncate text-right">
                        {siteUrl}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-[15px] font-bold text-[#1a0dab] leading-snug line-clamp-2">
                    {form.home_title || 'عنوان المتجر في جوجل'}
                  </p>
                  <p className="mt-1 text-[12px] text-[#4d5156] leading-relaxed line-clamp-3">
                    {form.meta_description || 'الوصف التعريفي الذي يظهر أسفل العنوان في نتائج البحث.'}
                  </p>
                </div>
              </div>

              {/* Social Share Card Preview */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-[#17183F]">
                  <ImageIcon className="h-4 w-4 text-[#702BE8]" />
                  <span>معاينة بطاقة المشاركة (واتساب / فيسبوك / X)</span>
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <div className="relative h-36 w-full bg-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewOgImage}
                      alt="معاينة صورة المشاركة"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-3 bg-white">
                    <p dir="ltr" className="text-[10px] uppercase font-bold text-slate-400 text-right">
                      {displayHost}
                    </p>
                    <p className="mt-0.5 text-xs font-black text-[#17183F] line-clamp-1">
                      {form.home_title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2">
                      {form.meta_description}
                    </p>
                  </div>
                </div>
              </div>

              {/* Indexing files & Quick Checklist */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                <div className="flex items-center gap-1.5 font-black text-[#17183F]">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>ملفات الأرشفة المباشرة</span>
                </div>
                {[
                  { label: 'خريطة الموقع (Sitemap)', path: '/sitemap.xml' },
                  { label: 'تعليمات العناكب (Robots)', path: '/robots.txt' },
                ].map((f) => {
                  const full = `${siteUrl}${f.path}`;
                  return (
                    <div
                      key={f.path}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#17183F]">{f.label}</p>
                        <p dir="ltr" className="text-[10px] font-mono text-slate-500 truncate text-right">
                          {full}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyUrl(full, f.label)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                          title="نسخ الرابط"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <a
                          href={f.path}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#702BE8] hover:bg-[#F3EDFF]"
                          title="فتح"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
                <div className="rounded-xl bg-[#F8F5FF] border border-[#702BE8]/15 p-3 text-[11px] leading-relaxed text-[#4C1D95]">
                  <p className="font-black mb-1">خطوات سريعة لتصدر نتائج Google:</p>
                  <p>1. أضف نطاقك في Google Search Console والصق رمز التوثيق أعلاه ثم احفظ.</p>
                  <p>2. أرسل رابط <span dir="ltr" className="font-mono font-bold">/sitemap.xml</span> داخل قسم خرائط الموقع.</p>
                  <p>3. تأكد من خلو المنتجات أدناه من الأوصاف القصيرة أو الصور المفقودة.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Product SEO Audit Table */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div>
                <h3 className="text-sm font-black text-[#17183F]">
                  تدقيق سيو المنتجات المنشورة ({audit?.weakItems.length ?? 0} منتج يحتاج مراجعة)
                </h3>
                <p className="text-[11px] text-slate-500">
                  يتم فحص طول العنوان، الوصف القصير، وصورة المشاركة لكل منتج منشور في المتجر.
                </p>
              </div>
              {audit && audit.weakItems.length === 0 && (
                <StatusBadge tone="green">جميع المنتجات مستوفية لمعايير السيو</StatusBadge>
              )}
            </div>
            {audit && audit.weakItems.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {audit.weakItems.map((item) => (
                  <div
                    key={item.slug}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-[#17183F]">{item.title_ar}</span>
                        <StatusBadge tone={item.severity === 'critical' ? 'rose' : 'amber'}>
                          {item.severity === 'critical' ? 'أولوية عالية' : 'تحسين'}
                        </StatusBadge>
                      </div>
                      <ul className="space-y-0.5 text-[11px] text-slate-600 list-disc list-inside">
                        {item.issues.map((iss) => (
                          <li key={iss}>{iss}</li>
                        ))}
                      </ul>
                    </div>
                    <a
                      href={`/products/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#702BE8] hover:bg-[#F3EDFF]"
                    >
                      <span>معاينة</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-xs font-semibold text-emerald-700 bg-emerald-50/40">
                ممتاز! جميع المنتجات المنشورة تمتلك عناوين وأوصاف وصور مشاركة جاهزة للأرشفة.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
