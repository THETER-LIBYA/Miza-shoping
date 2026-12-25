'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  ExternalLink,
  Eye,
  EyeOff,
  ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_ZARKON_PAGE_CONTENT,
  type ZarkonPageContent,
} from '@/lib/zarkon-page';
import { adminHeaders, type NotifyFn } from './admin-types';
import { AdminPageHeader, EmptyState, FileUploadButton } from './admin-ui';

export function AdminZarkonView({
  accessToken,
  isStaffReady,
  onNotify,
  onSettingsChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
  onSettingsChanged?: () => void;
}) {
  const [section, setSection] = useState<'identity' | 'content' | 'services' | 'process'>('identity');
  const [content, setContent] = useState<ZarkonPageContent>(DEFAULT_ZARKON_PAGE_CONTENT);
  const [projectTypesText, setProjectTypesText] = useState<string>(
    DEFAULT_ZARKON_PAGE_CONTENT.projectTypes.join('\n')
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadContent = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/zarkon', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const json = (await res.json().catch(() => ({}))) as {
        content?: ZarkonPageContent;
        error?: string;
      };
      if (!res.ok) {
        onNotify(json.error || 'تعذر جلب بيانات صفحة زاركون', 'error');
        return;
      }
      if (json.content) {
        setContent(json.content);
        setProjectTypesText(json.content.projectTypes.join('\n'));
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadContent(), 0);
    return () => window.clearTimeout(t);
  }, [loadContent]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isStaffReady) return;
    const projectTypes = projectTypesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (projectTypes.length === 0) {
      onNotify('أضف نوع مشروع واحد على الأقل في نموذج الطلب.', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/zarkon', {
        method: 'PUT',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...content,
          foundedYear: Number(content.foundedYear),
          projectTypes,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        content?: ZarkonPageContent;
        error?: string;
      };
      if (!res.ok) {
        onNotify(json.error || 'تعذر حفظ تعديلات صفحة الشركة', 'error');
        return;
      }
      if (json.content) {
        setContent(json.content);
        setProjectTypesText(json.content.projectTypes.join('\n'));
      }
      onSettingsChanged?.();
      onNotify('تم حفظ تعديلات صفحة شركة زاركون ونشرها مباشرة.', 'success');
    } finally {
      setSaving(false);
    }
  };

  if (!isStaffReady) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          title="صفحة شركة زاركون"
          subtitle="التحكم الكامل بنصوص وصور وخدمات وبيانات التواصل في الصفحة التعريفية للشركة."
        />
        <EmptyState
          icon={Building2}
          title="بانتظار ربط قاعدة البيانات"
          description="سجّل دخول المدير بعد ربط Supabase لتعديل صفحة شركة زاركون."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="صفحة شركة زاركون (/zarkon)"
        subtitle="عدّل النصوص، الصور، بيانات التواصل، الخدمات، وخطوات العمل في الصفحة التعريفية للشركة مباشرة."
        actions={
          <>
            <Link
              href="/zarkon"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>معاينة الصفحة</span>
            </Link>
            <button
              type="button"
              onClick={() => void loadContent()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-55"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>حفظ ونشر</span>
            </button>
          </>
        }
      />

      {/* Storefront visibility controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-black text-slate-900">الظهور في واجهة المتجر</h3>
            <p className="text-[11px] text-slate-500">
              تحكّم بإظهار أو إخفاء بطاقة الشركة في الرئيسية والتذييل، ثم اضغط «حفظ ونشر».
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            role="switch"
            aria-checked={content.showInHome}
            onClick={() => setContent((c) => ({ ...c, showInHome: !c.showInHome }))}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-right transition ${
              content.showInHome
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {content.showInHome ? (
                <Eye className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <EyeOff className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <div>
                <p className="text-xs font-extrabold text-slate-900">بطاقة الشركة في الرئيسية</p>
                <p className="text-[10px] font-semibold text-slate-500">
                  {content.showInHome ? 'ظاهرة للعملاء أسفل الصفحة' : 'مخفية من الصفحة الرئيسية'}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
                content.showInHome
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {content.showInHome ? 'مفعّل' : 'مخفي'}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={content.showInFooter}
            onClick={() => setContent((c) => ({ ...c, showInFooter: !c.showInFooter }))}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-right transition ${
              content.showInFooter
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {content.showInFooter ? (
                <Eye className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <EyeOff className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <div>
                <p className="text-xs font-extrabold text-slate-900">تذييل المتجر ورابط الشركة</p>
                <p className="text-[10px] font-semibold text-slate-500">
                  {content.showInFooter ? 'ظاهر أسفل صفحات المتجر' : 'مخفي من تذييل المتجر'}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
                content.showInFooter
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {content.showInFooter ? 'مفعّل' : 'مخفي'}
            </span>
          </button>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5">
        {(
          [
            { id: 'identity', label: 'الهوية والتواصل', icon: Building2 },
            { id: 'content', label: 'النصوص والصور', icon: ImageIcon },
            { id: 'services', label: `الخدمات (${content.services.length})`, icon: Layers },
            { id: 'process', label: 'آلية العمل ونموذج الطلب', icon: ListChecks },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                active
                  ? 'bg-[#702BE8] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        {section === 'identity' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-bold text-slate-700">اسم الشركة بالعربي *</span>
              <input
                type="text"
                required
                value={content.nameAr}
                onChange={(e) => setContent((c) => ({ ...c, nameAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">الشعار الإنجليزي (Wordmark) *</span>
              <input
                type="text"
                dir="ltr"
                required
                value={content.brandEn}
                onChange={(e) => setContent((c) => ({ ...c, brandEn: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">اسم المتجر الرسمي</span>
              <input
                type="text"
                value={content.storeNameAr}
                onChange={(e) => setContent((c) => ({ ...c, storeNameAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">سنة التأسيس</span>
              <input
                type="number"
                min={1990}
                max={2100}
                value={content.foundedYear}
                onChange={(e) => setContent((c) => ({ ...c, foundedYear: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold tabular-nums outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">المدينة</span>
              <input
                type="text"
                value={content.cityAr}
                onChange={(e) => setContent((c) => ({ ...c, cityAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">الشارع</span>
              <input
                type="text"
                value={content.streetAr}
                onChange={(e) => setContent((c) => ({ ...c, streetAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">أقرب معلم</span>
              <input
                type="text"
                value={content.landmarkAr}
                onChange={(e) => setContent((c) => ({ ...c, landmarkAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">أوقات العمل</span>
              <input
                type="text"
                value={content.workingHoursAr}
                onChange={(e) => setContent((c) => ({ ...c, workingHoursAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-bold text-slate-700">العنوان الكامل</span>
              <input
                type="text"
                value={content.addressAr}
                onChange={(e) => setContent((c) => ({ ...c, addressAr: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">رقم الهاتف للعرض والاتصال</span>
              <input
                type="text"
                dir="ltr"
                value={content.phoneDisplay}
                onChange={(e) => setContent((c) => ({ ...c, phoneDisplay: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono font-bold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">رقم واتساب (بالصيغة الدولية مثل 218913004448)</span>
              <input
                type="text"
                dir="ltr"
                value={content.whatsappDigits}
                onChange={(e) => setContent((c) => ({ ...c, whatsappDigits: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono font-bold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">البريد الإلكتروني الرسمي *</span>
              <input
                type="email"
                dir="ltr"
                required
                value={content.email}
                onChange={(e) => setContent((c) => ({ ...c, email: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">رابط الموقع على Google Maps</span>
              <input
                type="url"
                dir="ltr"
                value={content.mapsHref}
                onChange={(e) => setContent((c) => ({ ...c, mapsHref: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-[11px] outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </label>
          </div>
        )}

        {section === 'content' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-black text-[#17183F]">قسم الهيرو والصور الرئيسية</h3>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">العبارة الافتتاحية (Tagline) *</span>
                <input
                  type="text"
                  required
                  value={content.taglineAr}
                  onChange={(e) => setContent((c) => ({ ...c, taglineAr: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">الفقرة التعريفية تحت العنوان *</span>
                <textarea
                  rows={3}
                  required
                  value={content.heroBodyAr}
                  onChange={(e) => setContent((c) => ({ ...c, heroBodyAr: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="font-bold text-slate-700 block">صورة المكتب الرئيسية (Hero)</span>
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      dir="ltr"
                      value={content.officeImage}
                      onChange={(e) => setContent((c) => ({ ...c, officeImage: e.target.value }))}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                    />
                    <FileUploadButton
                      accessToken={accessToken}
                      kind="media"
                      accept="image/png,image/jpeg,image/webp"
                      label="رفع صورة"
                      onUploaded={(res) => {
                        if (res.url) {
                          setContent((c) => ({ ...c, officeImage: res.url! }));
                          onNotify('تم رفع صورة المكتب بنجاح.', 'success');
                        }
                      }}
                      onError={(msg) => onNotify(msg, 'error')}
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="font-bold text-slate-700 block">صورة قسم الخدمات</span>
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      dir="ltr"
                      value={content.deskImage}
                      onChange={(e) => setContent((c) => ({ ...c, deskImage: e.target.value }))}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] outline-none focus:border-[#702BE8]"
                    />
                    <FileUploadButton
                      accessToken={accessToken}
                      kind="media"
                      accept="image/png,image/jpeg,image/webp"
                      label="رفع صورة"
                      onUploaded={(res) => {
                        if (res.url) {
                          setContent((c) => ({ ...c, deskImage: res.url! }));
                          onNotify('تم رفع صورة الخدمات بنجاح.', 'success');
                        }
                      }}
                      onError={(msg) => onNotify(msg, 'error')}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-black text-[#17183F]">قسم «من نحن» والبانر الختامي للمتجر</h3>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">العنوان الفرعي لقسم من نحن</span>
                <input
                  type="text"
                  value={content.aboutSubtitleAr}
                  onChange={(e) => setContent((c) => ({ ...c, aboutSubtitleAr: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">الفقرة الأولى *</span>
                <textarea
                  rows={3}
                  required
                  value={content.aboutParagraph1Ar}
                  onChange={(e) => setContent((c) => ({ ...c, aboutParagraph1Ar: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">الفقرة الثانية</span>
                <textarea
                  rows={3}
                  value={content.aboutParagraph2Ar}
                  onChange={(e) => setContent((c) => ({ ...c, aboutParagraph2Ar: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <label className="block space-y-1">
                  <span className="font-bold text-slate-700">السطر العلوي في بانر المتجر</span>
                  <input
                    type="text"
                    value={content.bridgeEyebrowAr}
                    onChange={(e) => setContent((c) => ({ ...c, bridgeEyebrowAr: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-bold text-slate-700">عنوان بانر المتجر</span>
                  <input
                    type="text"
                    value={content.bridgeTitleAr}
                    onChange={(e) => setContent((c) => ({ ...c, bridgeTitleAr: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="font-bold text-slate-700">وصف بانر المتجر</span>
                  <textarea
                    rows={2}
                    value={content.bridgeBodyAr}
                    onChange={(e) => setContent((c) => ({ ...c, bridgeBodyAr: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {section === 'services' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">وصف قسم الخدمات</span>
                <input
                  type="text"
                  value={content.servicesSubtitleAr}
                  onChange={(e) => setContent((c) => ({ ...c, servicesSubtitleAr: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setContent((c) => ({
                    ...c,
                    services: [
                      ...c.services,
                      {
                        index: String(c.services.length + 1).padStart(2, '0'),
                        title: 'خدمة جديدة',
                        summary: '',
                        deliverables: '',
                        featured: false,
                      },
                    ],
                  }))
                }
                disabled={content.services.length >= 12}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3EDFF] px-3.5 py-2 font-extrabold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة خدمة</span>
              </button>
            </div>

            {content.services.map((svc, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-[#702BE8] tabular-nums">
                    خدمة {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={svc.featured}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setContent((c) => ({
                            ...c,
                            services: c.services.map((s, i) =>
                              i === idx ? { ...s, featured: checked } : s
                            ),
                          }));
                        }}
                      />
                      <span>خدمة مميزة (مع صورة)</span>
                    </label>
                    {content.services.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setContent((c) => ({
                            ...c,
                            services: c.services
                              .filter((_, i) => i !== idx)
                              .map((s, i) => ({ ...s, index: String(i + 1).padStart(2, '0') })),
                          }))
                        }
                        className="rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                        aria-label="حذف الخدمة"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={svc.title}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      services: c.services.map((s, i) =>
                        i === idx ? { ...s, title: e.target.value } : s
                      ),
                    }))
                  }
                  placeholder="عنوان الخدمة"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold outline-none focus:border-[#702BE8] focus:bg-white"
                />
                <textarea
                  rows={2}
                  value={svc.summary}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      services: c.services.map((s, i) =>
                        i === idx ? { ...s, summary: e.target.value } : s
                      ),
                    }))
                  }
                  placeholder="وصف الخدمة"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                />
                <input
                  type="text"
                  value={svc.deliverables}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      services: c.services.map((s, i) =>
                        i === idx ? { ...s, deliverables: e.target.value } : s
                      ),
                    }))
                  }
                  placeholder="المخرجات (مثال: متجر متكامل · لوحة إدارة)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </div>
            ))}
          </div>
        )}

        {section === 'process' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-[#17183F]">خطوات تنفيذ المشروع</h3>
                <button
                  type="button"
                  onClick={() =>
                    setContent((c) => ({
                      ...c,
                      process: [
                        ...c.process,
                        {
                          step: String(c.process.length + 1).padStart(2, '0'),
                          title: 'خطوة جديدة',
                          desc: '',
                        },
                      ],
                    }))
                  }
                  disabled={content.process.length >= 8}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#F3EDFF] px-3 py-1.5 font-extrabold text-[#5B21B6] hover:bg-[#EAE0FF] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة خطوة</span>
                </button>
              </div>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">الوصف الفرعي للقسم</span>
                <input
                  type="text"
                  value={content.processSubtitleAr}
                  onChange={(e) => setContent((c) => ({ ...c, processSubtitleAr: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-[#702BE8] focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {content.process.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-[#702BE8] tabular-nums">
                        الخطوة {String(idx + 1).padStart(2, '0')}
                      </span>
                      {content.process.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setContent((c) => ({
                              ...c,
                              process: c.process
                                .filter((_, i) => i !== idx)
                                .map((p, i) => ({ ...p, step: String(i + 1).padStart(2, '0') })),
                            }))
                          }
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        setContent((c) => ({
                          ...c,
                          process: c.process.map((p, i) =>
                            i === idx ? { ...p, title: e.target.value } : p
                          ),
                        }))
                      }
                      placeholder="عنوان الخطوة"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold outline-none focus:border-[#702BE8]"
                    />
                    <textarea
                      rows={2}
                      value={item.desc}
                      onChange={(e) =>
                        setContent((c) => ({
                          ...c,
                          process: c.process.map((p, i) =>
                            i === idx ? { ...p, desc: e.target.value } : p
                          ),
                        }))
                      }
                      placeholder="وصف الخطوة"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-[#702BE8]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
              <h3 className="text-sm font-black text-[#17183F]">أنواع المشاريع في نموذج «طلب مشروع»</h3>
              <p className="text-[11px] text-slate-500">اكتب نوع خدمة واحد في كل سطر.</p>
              <textarea
                rows={6}
                value={projectTypesText}
                onChange={(e) => setProjectTypesText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 outline-none focus:border-[#702BE8] focus:bg-white"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#702BE8] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-55"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>حفظ ونشر التعديلات</span>
          </button>
        </div>
      </form>
    </div>
  );
}
