'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  Eye,
  EyeOff,
  FolderKanban,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { Banner, Category } from '@/types/zarnix';
import { formatArabicDate, formatLYD } from '@/lib/format';
import type { NotifyFn } from './admin-types';
import {
  AdminPageHeader,
  ConfirmModal,
  DrawerModal,
  EmptyState,
  FileUploadButton,
  StatusBadge,
  TableSkeleton,
} from './admin-ui';

const ICON_OPTIONS = [
  'globe',
  'smartphone',
  'shopping-cart',
  'store',
  'briefcase',
  'code',
  'headphones',
  'rocket',
  'shield',
  'cpu',
  'database',
  'layers',
];

const GRADIENT_PRESETS = [
  { label: 'بنفسجي ملكي', from: '#702BE8', to: '#4F20C7' },
  { label: 'أزرق سماوي', from: '#2563EB', to: '#3999F5' },
  { label: 'زمردي', from: '#059669', to: '#1DBB87' },
  { label: 'ذهبي دافئ', from: '#D97706', to: '#FFBD35' },
  { label: 'بنفسجي وردي', from: '#9333EA', to: '#EC4899' },
];

export function AdminCategoriesView({
  accessToken,
  isStaffReady,
  fallbackCategories,
  onNotify,
  onCatalogChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  fallbackCategories: Category[];
  onNotify: NotifyFn;
  onCatalogChanged?: () => void;
}) {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [delTarget, setDelTarget] = useState<Category | null>(null);
  const [form, setForm] = useState({
    id: '',
    name_ar: '',
    slug: '',
    description_ar: '',
    icon_key: 'globe',
    color_from: '#702BE8',
    color_to: '#3999F5',
    sort_order: '0',
    is_active: true,
  });

  const load = useCallback(async () => {
    if (!isStaffReady || !accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/categories', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as { items?: Category[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب التصنيفات', 'error');
        return;
      }
      setItems(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const list = isStaffReady ? items : fallbackCategories;

  const openCreate = () => {
    setForm({
      id: '',
      name_ar: '',
      slug: '',
      description_ar: '',
      icon_key: 'globe',
      color_from: '#702BE8',
      color_to: '#3999F5',
      sort_order: String(list.length),
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c: Category) => {
    setForm({
      id: c.id,
      name_ar: c.name_ar,
      slug: c.slug,
      description_ar: c.description_ar ?? '',
      icon_key: c.icon_key,
      color_from: c.color_from,
      color_to: c.color_to,
      sort_order: String(c.sort_order ?? 0),
      is_active: c.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady || !accessToken) {
      onNotify('تتطلب العملية ربط Supabase وتسجيل دخول المدير.', 'error');
      return;
    }
    const cleanSlug = form.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (cleanSlug.length < 2) {
      onNotify('يرجى إدخال Slug إنجليزي صالح (حرفين على الأقل).', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/categories', {
        method: form.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...(form.id ? { id: form.id } : {}),
          name_ar: form.name_ar.trim(),
          slug: cleanSlug,
          description_ar: form.description_ar.trim() || undefined,
          icon_key: form.icon_key,
          color_from: form.color_from,
          color_to: form.color_to,
          sort_order: Number(form.sort_order || 0),
          is_active: form.is_active,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ التصنيف', 'error');
        return;
      }
      onNotify(form.id ? 'تم تعديل التصنيف' : 'تم إضافة التصنيف', 'success');
      setModalOpen(false);
      await load();
      onCatalogChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !accessToken) return;
    const res = await fetch(`/api/admin/categories?id=${encodeURIComponent(delTarget.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'ZarnixStore',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onNotify(data.error || 'تعذر حذف التصنيف (قد يكون مرتبطاً بمنتجات).', 'error');
      return;
    }
    onNotify('تم حذف التصنيف بنجاح', 'success');
    setDelTarget(null);
    await load();
    onCatalogChanged?.();
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`التصنيفات (${list.length})`}
        subtitle="إدارة أقسام المتجر، الأيقونات، ألوان التدرج، والترتيب في الصفحة الرئيسية."
        actions={
          <div className="flex items-center gap-2">
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة تصنيف</span>
            </button>
          </div>
        }
      />

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : list.length === 0 ? (
        <EmptyState icon={Layers} title="لا توجد تصنيفات بعد" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {list.map((c) => (
            <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white text-xs font-black shadow-sm"
                    style={{ background: `linear-gradient(135deg, ${c.color_from}, ${c.color_to})` }}
                  >
                    {c.sort_order}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[#17183F] truncate">{c.name_ar}</p>
                    <p className="font-mono text-[11px] text-slate-400 truncate">{c.slug}</p>
                  </div>
                </div>
                <StatusBadge tone={c.is_active ? 'green' : 'slate'}>
                  {c.is_active ? 'نشط' : 'مخفي'}
                </StatusBadge>
              </div>
              {c.description_ar && <p className="text-xs text-slate-500 line-clamp-2">{c.description_ar}</p>}
              <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#F3EDFF] py-2 text-xs font-bold text-[#5B21B6]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDelTarget(c)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600"
                  aria-label="حذف"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <DrawerModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'تعديل التصنيف' : 'إضافة تصنيف جديد'}
        width="max-w-lg"
        footer={
          <button
            type="submit"
            form="admin-category-form"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>حفظ التصنيف</span>
          </button>
        }
      >
        <form id="admin-category-form" onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              الاسم بالعربية *
              <input
                type="text"
                required
                value={form.name_ar}
                onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
              />
            </label>
            <div className="block font-bold text-slate-600">
              <div className="flex items-center justify-between">
                <span>Slug *</span>
                <button
                  type="button"
                  onClick={() => {
                    const suffix = Math.random().toString(36).slice(2, 6);
                    setForm((f) => ({ ...f, slug: `cat-${suffix}` }));
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#702BE8] hover:underline"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>توليد</span>
                </button>
              </div>
              <input
                type="text"
                required
                dir="ltr"
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                placeholder="mobile-apps"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono outline-none"
              />
            </div>
          </div>
          <label className="block font-bold text-slate-600">
            وصف مختصر
            <input
              type="text"
              value={form.description_ar}
              onChange={(e) => setForm((f) => ({ ...f, description_ar: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              الأيقونة
              <select
                value={form.icon_key}
                onChange={(e) => setForm((f) => ({ ...f, icon_key: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none"
              >
                {ICON_OPTIONS.map((i) => (
                  <option key={i} value={i}>{i}</option>
                ))}
              </select>
            </label>
            <label className="block font-bold text-slate-600">
              الترتيب
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums outline-none"
              />
            </label>
          </div>
          <div>
            <p className="font-bold text-slate-600 mb-1.5">تدرج اللون</p>
            <div className="flex flex-wrap gap-2">
              {GRADIENT_PRESETS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, color_from: g.from, color_to: g.to }))}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-bold text-white transition ${
                    form.color_from === g.from ? 'ring-2 ring-offset-2 ring-[#702BE8]' : ''
                  }`}
                  style={{ background: `linear-gradient(135deg, ${g.from}, ${g.to})` }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 font-bold text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            <span>التصنيف نشط وظاهر بالمتجر</span>
          </label>
        </form>
      </DrawerModal>

      <ConfirmModal
        open={Boolean(delTarget)}
        title="حذف التصنيف؟"
        description={`هل تريد حذف التصنيف "${delTarget?.name_ar}" نهائياً؟`}
        confirmLabel="حذف"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}

export function AdminBannersView({
  accessToken,
  isStaffReady,
  fallbackBanners,
  onNotify,
  onCatalogChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  fallbackBanners: Banner[];
  onNotify: NotifyFn;
  onCatalogChanged?: () => void;
}) {
  const [items, setItems] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [delTarget, setDelTarget] = useState<Banner | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: '',
    placement: 'hero' as 'hero' | 'promo_mid',
    kicker_ar: '',
    title_ar: '',
    subtitle_ar: '',
    cta_label_ar: 'تصفح المتجر',
    cta_href: '',
    image_url: '/images/hero-zarnix.jpg',
    sort_order: '0',
    is_active: true,
  });

  const load = useCallback(async () => {
    if (!isStaffReady || !accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/banners', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as { items?: Banner[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب البنرات', 'error');
        return;
      }
      setItems(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const list = isStaffReady ? items : fallbackBanners;

  const openCreate = () => {
    setForm({
      id: '',
      placement: 'hero',
      kicker_ar: 'متجرك الرقمي الأول',
      title_ar: '',
      subtitle_ar: '',
      cta_label_ar: 'تصفح المتجر',
      cta_href: '',
      image_url: '/images/hero-zarnix.jpg',
      sort_order: String(list.length),
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (b: Banner) => {
    setForm({
      id: b.id,
      placement: b.placement,
      kicker_ar: b.kicker_ar ?? '',
      title_ar: b.title_ar,
      subtitle_ar: b.subtitle_ar ?? '',
      cta_label_ar: b.cta_label_ar ?? '',
      cta_href: b.cta_href ?? '',
      image_url: b.image_url ?? '/images/hero-zarnix.jpg',
      sort_order: String(b.sort_order ?? 0),
      is_active: b.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady || !accessToken) {
      onNotify('تتطلب العملية ربط Supabase وتسجيل دخول المدير.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/banners', {
        method: form.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...(form.id ? { id: form.id } : {}),
          placement: form.placement,
          kicker_ar: form.kicker_ar.trim() || null,
          title_ar: form.title_ar.trim(),
          subtitle_ar: form.subtitle_ar.trim() || null,
          cta_label_ar: form.cta_label_ar.trim() || null,
          cta_href: form.cta_href.trim() || null,
          image_url: form.image_url.trim() || null,
          sort_order: Number(form.sort_order || 0),
          is_active: form.is_active,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ البانر', 'error');
        return;
      }
      onNotify(form.id ? 'تم تعديل البانر' : 'تم إضافة البانر بنجاح', 'success');
      setModalOpen(false);
      await load();
      onCatalogChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !accessToken) return;
    const res = await fetch(`/api/admin/banners?id=${encodeURIComponent(delTarget.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'ZarnixStore',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onNotify(data.error || 'تعذر حذف البانر', 'error');
      return;
    }
    onNotify('تم حذف البانر', 'success');
    setDelTarget(null);
    await load();
    onCatalogChanged?.();
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`البنرات والمحتوى الترويجي (${list.length})`}
        subtitle="إدارة شرائح الـ Hero الرئيسية والبنر الترويجي الأوسط مع معاينة مباشرة ورفع الصور."
        actions={
          <div className="flex items-center gap-2">
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة بانر</span>
            </button>
          </div>
        }
      />

      {loading ? (
        <TableSkeleton rows={3} cols={3} />
      ) : list.length === 0 ? (
        <EmptyState icon={FolderKanban} title="لا توجد بنرات بعد" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {list.map((b) => (
            <div key={b.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="relative h-36 bg-slate-100">
                <img
                  src={b.image_url || '/images/hero-zarnix.jpg'}
                  alt={b.title_ar}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-l from-[#17183F]/75 via-[#17183F]/35 to-transparent p-4 flex flex-col justify-end text-white">
                  <span className="text-[10px] font-bold text-white/80">
                    {b.placement === 'hero' ? 'Hero رئيسي' : 'بنر ترويجي أوسط'}
                  </span>
                  <p className="text-base font-black truncate">{b.title_ar}</p>
                </div>
                <div className="absolute top-3 left-3">
                  <StatusBadge tone={b.is_active ? 'green' : 'slate'}>
                    {b.is_active ? 'مفعّل' : 'موقوف'}
                  </StatusBadge>
                </div>
              </div>
              <div className="p-3.5 flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500 truncate">{b.subtitle_ar || '—'}</p>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    className="rounded-xl bg-[#F3EDFF] px-3 py-1.5 text-[11px] font-bold text-[#5B21B6]"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => setDelTarget(b)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DrawerModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'تعديل البانر' : 'إضافة بانر جديد'}
        width="max-w-lg"
        footer={
          <button
            type="submit"
            form="admin-banner-form"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>حفظ البانر</span>
          </button>
        }
      >
        <form id="admin-banner-form" onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              الموضع
              <select
                value={form.placement}
                onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value as 'hero' | 'promo_mid' }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="hero">Hero رئيسي</option>
                <option value="promo_mid">بنر ترويجي أوسط</option>
              </select>
            </label>
            <label className="block font-bold text-slate-600">
              الترتيب
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
            </label>
          </div>
          <label className="block font-bold text-slate-600">
            العنوان *
            <input
              type="text"
              required
              value={form.title_ar}
              onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>
          <label className="block font-bold text-slate-600">
            الوصف المختصر
            <input
              type="text"
              value={form.subtitle_ar}
              onChange={(e) => setForm((f) => ({ ...f, subtitle_ar: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              شارة صغيرة
              <input
                type="text"
                value={form.kicker_ar}
                onChange={(e) => setForm((f) => ({ ...f, kicker_ar: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
            <label className="block font-bold text-slate-600">
              نص الزر
              <input
                type="text"
                value={form.cta_label_ar}
                onChange={(e) => setForm((f) => ({ ...f, cta_label_ar: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
          </div>
          <label className="block font-bold text-slate-600">
            رابط الزر (اختياري)
            <input
              type="text"
              dir="ltr"
              value={form.cta_href}
              onChange={(e) => setForm((f) => ({ ...f, cta_href: e.target.value }))}
              placeholder="/?tab=categories أو https://..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>
          <label className="block font-bold text-slate-600">
            رابط الصورة
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={form.image_url}
                onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
              />
              <FileUploadButton
                accessToken={accessToken}
                kind="media"
                accept="image/*"
                label="رفع"
                onUploaded={({ url }) => {
                  if (url) setForm((f) => ({ ...f, image_url: url }));
                }}
                onError={(msg) => onNotify(msg, 'error')}
              />
            </div>
          </label>
          <label className="flex items-center gap-2 font-bold text-slate-700">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            <span>مفعّل وظاهر بالمتجر</span>
          </label>
        </form>
      </DrawerModal>

      <ConfirmModal
        open={Boolean(delTarget)}
        title="حذف البانر؟"
        description={`سيتم حذف البانر "${delTarget?.title_ar}" نهائياً.`}
        confirmLabel="حذف"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}

interface AdminCouponRow {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_order_lyd: number;
  max_discount_lyd?: number | null;
  usage_count: number;
  usage_limit?: number | null;
  starts_at?: string | null;
  ends_at?: string | null;
  is_active: boolean;
}

export function AdminCouponsView({
  accessToken,
  isStaffReady,
  onNotify,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  onNotify: NotifyFn;
}) {
  const [items, setItems] = useState<AdminCouponRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [delTarget, setDelTarget] = useState<AdminCouponRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    id: '',
    code: '',
    discount_type: 'percent' as 'percent' | 'fixed',
    discount_value: '10',
    min_order_lyd: '0',
    max_discount_lyd: '',
    usage_limit: '',
    starts_at: '',
    ends_at: '',
    is_active: true,
  });

  const load = useCallback(async () => {
    if (!isStaffReady || !accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/coupons', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as { items?: AdminCouponRow[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب الكوبونات', 'error');
        return;
      }
      setItems(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const openCreate = () => {
    setForm({
      id: '',
      code: '',
      discount_type: 'percent',
      discount_value: '10',
      min_order_lyd: '0',
      max_discount_lyd: '',
      usage_limit: '',
      starts_at: '',
      ends_at: '',
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c: AdminCouponRow) => {
    setForm({
      id: c.id,
      code: c.code,
      discount_type: c.discount_type,
      discount_value: String(c.discount_value),
      min_order_lyd: String(c.min_order_lyd ?? 0),
      max_discount_lyd: c.max_discount_lyd ? String(c.max_discount_lyd) : '',
      usage_limit: c.usage_limit ? String(c.usage_limit) : '',
      starts_at: c.starts_at ? c.starts_at.slice(0, 10) : '',
      ends_at: c.ends_at ? c.ends_at.slice(0, 10) : '',
      is_active: c.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady || !accessToken) {
      onNotify('تتطلب العملية ربط Supabase وتسجيل دخول المدير.', 'error');
      return;
    }
    const val = Number(form.discount_value);
    if (form.discount_type === 'percent' && val > 100) {
      onNotify('نسبة الخصم يجب ألا تتجاوز 100%.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/coupons', {
        method: form.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...(form.id ? { id: form.id } : {}),
          code: form.code.trim().toUpperCase(),
          discount_type: form.discount_type,
          discount_value: val,
          min_order_lyd: Number(form.min_order_lyd || 0),
          max_discount_lyd: form.max_discount_lyd ? Number(form.max_discount_lyd) : null,
          usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
          starts_at: form.starts_at ? `${form.starts_at}T00:00:00.000Z` : null,
          ends_at: form.ends_at ? `${form.ends_at}T23:59:59.000Z` : null,
          is_active: form.is_active,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ الكوبون', 'error');
        return;
      }
      onNotify(form.id ? 'تم تعديل الكوبون' : 'تم إنشاء الكوبون بنجاح', 'success');
      setModalOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: AdminCouponRow) => {
    if (!accessToken) return;
    setTogglingId(c.id);
    try {
      const res = await fetch('/api/admin/coupons', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ZarnixStore',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id: c.id, is_active: !c.is_active }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تغيير حالة الكوبون', 'error');
        return;
      }
      onNotify(c.is_active ? 'تم إيقاف الكوبون' : 'تم تفعيل الكوبون', 'success');
      await load();
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !accessToken) return;
    const res = await fetch(`/api/admin/coupons?id=${encodeURIComponent(delTarget.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'ZarnixStore',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onNotify(data.error || 'تعذر حذف الكوبون', 'error');
      setDelTarget(null);
      return;
    }
    onNotify('تم حذف الكوبون بنجاح', 'success');
    setDelTarget(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`الكوبونات والعروض (${items.length})`}
        subtitle="إنشاء أكواد خصم نسبية أو ثابتة مع حد أدنى للطلب وسقف استخدام وتاريخ بداية وانتهاء."
        actions={
          <div className="flex items-center gap-2">
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة كوبون</span>
            </button>
          </div>
        }
      />

      {!isStaffReady ? (
        <EmptyState icon={Tag} title="بانتظار ربط قاعدة البيانات" description="سجّل دخول المدير بعد ربط Supabase لإدارة الكوبونات." />
      ) : loading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="لا توجد كوبونات مضافة بعد"
          action={
            <button type="button" onClick={openCreate} className="rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-bold text-white">
              إنشاء أول كوبون
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map((c) => {
            const pct = c.usage_limit ? Math.min(100, Math.round((c.usage_count / c.usage_limit) * 100)) : 0;
            return (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-base font-black text-[#5B21B6]">{c.code}</p>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 tabular-nums">
                      خصم {c.discount_type === 'percent' ? `${c.discount_value}%` : formatLYD(c.discount_value)}
                    </p>
                  </div>
                  <StatusBadge tone={c.is_active ? 'green' : 'slate'}>
                    {c.is_active ? 'مفعّل' : 'موقوف'}
                  </StatusBadge>
                </div>
                <div className="text-[11px] text-slate-500 space-y-1 tabular-nums">
                  <p>الحد الأدنى للطلب: {formatLYD(c.min_order_lyd)}</p>
                  <p>الاستخدام: {c.usage_count}{c.usage_limit ? ` / ${c.usage_limit}` : ' (غير محدود)'}</p>
                  {c.starts_at && <p>يبدأ في: {formatArabicDate(c.starts_at)}</p>}
                  {c.ends_at && <p>ينتهي في: {formatArabicDate(c.ends_at)}</p>}
                </div>
                {c.usage_limit && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-[#702BE8]" style={{ width: `${pct}%` }} />
                  </div>
                )}
                <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="flex-1 rounded-xl bg-[#F3EDFF] py-2 text-[11px] font-bold text-[#5B21B6]"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === c.id}
                    onClick={() => void toggleActive(c)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {c.is_active ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{c.is_active ? 'إيقاف' : 'تفعيل'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDelTarget(c)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600"
                    aria-label="حذف الكوبون"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DrawerModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `تعديل كوبون ${form.code}` : 'إنشاء كوبون جديد'}
        width="max-w-lg"
        footer={
          <button
            type="submit"
            form="admin-coupon-form"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>حفظ الكوبون</span>
          </button>
        }
      >
        <form id="admin-coupon-form" onSubmit={handleSave} className="space-y-3 text-xs">
          <label className="block font-bold text-slate-600">
            رمز الكوبون *
            <input
              type="text"
              required
              dir="ltr"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              placeholder="MIZA20"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold uppercase"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              نوع الخصم
              <select
                value={form.discount_type}
                onChange={(e) => setForm((f) => ({ ...f, discount_type: e.target.value as 'percent' | 'fixed' }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="percent">نسبة مئوية (%)</option>
                <option value="fixed">مبلغ ثابت (LYD)</option>
              </select>
            </label>
            <label className="block font-bold text-slate-600">
              القيمة *
              <input
                type="number"
                required
                min={1}
                max={form.discount_type === 'percent' ? 100 : undefined}
                step="0.01"
                value={form.discount_value}
                onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              الحد الأدنى للطلب (LYD)
              <input
                type="number"
                min={0}
                value={form.min_order_lyd}
                onChange={(e) => setForm((f) => ({ ...f, min_order_lyd: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
            </label>
            <label className="block font-bold text-slate-600">
              الحد الأقصى للاستخدام
              <input
                type="number"
                min={1}
                value={form.usage_limit}
                onChange={(e) => setForm((f) => ({ ...f, usage_limit: e.target.value }))}
                placeholder="غير محدود"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
              />
            </label>
          </div>
          <label className="block font-bold text-slate-600">
            أقصى قيمة خصم (LYD - اختياري)
            <input
              type="number"
              min={1}
              value={form.max_discount_lyd}
              onChange={(e) => setForm((f) => ({ ...f, max_discount_lyd: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-slate-600">
              تاريخ البداية (اختياري)
              <input
                type="date"
                value={form.starts_at}
                onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
            <label className="block font-bold text-slate-600">
              تاريخ الانتهاء (اختياري)
              <input
                type="date"
                value={form.ends_at}
                onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 font-bold text-slate-700">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            <span>الكوبون مفعّل</span>
          </label>
        </form>
      </DrawerModal>

      <ConfirmModal
        open={Boolean(delTarget)}
        title="حذف الكوبون؟"
        description={`سيتم حذف كود الخصم "${delTarget?.code}" نهائياً.`}
        confirmLabel="حذف"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}
