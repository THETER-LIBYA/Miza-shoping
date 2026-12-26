'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { Category, DeliveryType, Product } from '@/types/zarnix';
import {
  DEFAULT_DOWNLOAD_DURATION_AR,
  DEFAULT_DOWNLOAD_TITLE_AR,
  DEFAULT_SETUP_DURATION_AR,
  DEFAULT_SETUP_TITLE_AR,
  DELIVERY_DURATION_PRESETS,
  getDefaultPostPurchaseInstructions,
  isOnboardingRequiredByDefault,
} from '@/lib/delivery-onboarding';
import { calcDiscountPercent, formatLYD, getDeliveryTypeMeta } from '@/lib/format';
import { adminHeaders, downloadCsv, type AdminProductRow, type NotifyFn } from './admin-types';
import {
  AdminPageHeader,
  ConfirmModal,
  DrawerModal,
  EmptyState,
  FileUploadButton,
  StatusBadge,
  TableSkeleton,
} from './admin-ui';

interface EditableMedia {
  media_type: 'image' | 'video' | 'logo';
  url: string;
  caption_ar: string;
}
interface EditableSpec {
  spec_label: string;
  spec_value: string;
}
interface EditableDeliverable {
  kind: 'feature' | 'deliverable' | 'highlight';
  label_ar: string;
  icon_key: string;
}

const DEFAULT_FORM = {
  id: '' as string | undefined,
  title_ar: '',
  subtitle_ar: '',
  slug: '',
  category_id: '',
  badge_label_ar: '',
  badge_tone: 'purple' as 'purple' | 'green' | 'gold' | 'blue' | 'violet',
  short_description_ar: '',
  description_ar: '',
  delivery_type: 'full_source_package' as DeliveryType,
  price_lyd: '',
  original_price_lyd: '',
  thumbnail_url: '',
  live_demo_url: '',
  video_preview_url: '',
  hosting_duration_months: '',
  domain_included: false,
  renewal_included: false,
  delivery_duration_ar: 'تسليم فوري بعد الدفع',
  require_buyer_submission: false,
  post_purchase_instructions_ar: '',
  allow_setup_choice: false,
  setup_price_lyd: '0',
  setup_title_ar: '',
  setup_duration_ar: '',
  download_title_ar: '',
  download_duration_ar: 'تسليم فوري بعد الدفع',
  is_unique_asset: false,
  is_sold: false,
  allow_multiple_qty: false,
  instant_delivery: true,
  license_summary_ar: '',
  transfer_checklist_text: '',
  private_storage_path: '',
  is_featured: false,
  is_best_seller: false,
  is_published: true,
};

export function AdminProductsView({
  accessToken,
  isStaffReady,
  categories,
  fallbackProducts,
  onNotify,
  onCatalogChanged,
}: {
  accessToken: string | null;
  isStaffReady: boolean;
  categories: Category[];
  fallbackProducts: Product[];
  onNotify: NotifyFn;
  onCatalogChanged?: () => void;
}) {
  const [items, setItems] = useState<AdminProductRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Editor Drawer
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<'basic' | 'pricing' | 'media' | 'specs'>('basic');
  const [form, setForm] = useState(DEFAULT_FORM);
  const [media, setMedia] = useState<EditableMedia[]>([]);
  const [specs, setSpecs] = useState<EditableSpec[]>([]);
  const [deliverables, setDeliverables] = useState<EditableDeliverable[]>([]);
  const [saving, setSaving] = useState(false);

  // Confirm archive
  const [confirmTarget, setConfirmTarget] = useState<{ id: string; title: string; restore: boolean } | null>(null);
  const [acting, setActing] = useState(false);

  // AI Autofill Assistant
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBrief, setAiBrief] = useState('');
  const [aiDuration, setAiDuration] = useState('خلال 3 أيام عمل');
  const [aiPriceHint, setAiPriceHint] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');

  const loadProducts = useCallback(async () => {
    if (!isStaffReady) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/products', {
        credentials: 'include',
        headers: adminHeaders(accessToken),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: AdminProductRow[]; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر جلب قائمة المنتجات', 'error');
        return;
      }
      setItems(data.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaffReady, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadProducts(), 0);
    return () => window.clearTimeout(t);
  }, [loadProducts]);

  const displayList: AdminProductRow[] = useMemo(() => {
    if (isStaffReady) return items;
    return fallbackProducts.map((p) => ({
      ...p,
      is_archived: false,
      product_media: p.media,
      product_specs: p.specs,
      product_deliverables: [
        ...p.features,
        ...p.deliverables,
        ...p.highlights.map((h) => ({ kind: 'highlight' as const, label_ar: h.label_ar, icon_key: h.icon_key })),
      ],
    }));
  }, [isStaffReady, items, fallbackProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return displayList.filter((p) => {
      if (statusFilter === 'archived' && !p.is_archived) return false;
      if (statusFilter === 'published' && (!p.is_published || p.is_archived)) return false;
      if (statusFilter === 'draft' && (p.is_published || p.is_archived)) return false;
      if (statusFilter === 'all' && p.is_archived) return false;
      if (deliveryFilter !== 'all' && p.delivery_type !== deliveryFilter) return false;
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (q && !`${p.title_ar} ${p.slug} ${p.subtitle_ar}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [displayList, search, deliveryFilter, statusFilter, categoryFilter]);

  const openCreate = () => {
    setForm({ ...DEFAULT_FORM, category_id: categories[0]?.id ?? '' });
    setMedia([]);
    setSpecs([
      { spec_label: 'Frontend', spec_value: 'Next.js' },
      { spec_label: 'Database', spec_value: 'PostgreSQL' },
    ]);
    setDeliverables([
      { kind: 'deliverable', label_ar: 'كود المصدر الكامل', icon_key: 'check' },
      { kind: 'feature', label_ar: 'تصميم عصري متجاوب مع الجوال', icon_key: 'check' },
    ]);
    setEditorTab('basic');
    setAiOpen(false);
    setAiBrief('');
    setAiPriceHint('');
    setAiError('');
    setEditorOpen(true);
  };

  const openEdit = (p: AdminProductRow) => {
    setForm({
      id: p.id,
      title_ar: p.title_ar,
      subtitle_ar: p.subtitle_ar ?? '',
      slug: p.slug,
      category_id: p.category_id ?? '',
      badge_label_ar: p.badge_label_ar ?? '',
      badge_tone: (p.badge_tone ?? 'purple') as 'purple' | 'green' | 'gold' | 'blue' | 'violet',
      short_description_ar: p.short_description_ar ?? '',
      description_ar: p.description_ar ?? '',
      delivery_type: p.delivery_type,
      price_lyd: String(p.price_lyd ?? 0),
      original_price_lyd: p.original_price_lyd ? String(p.original_price_lyd) : '',
      thumbnail_url: p.thumbnail_url ?? '',
      live_demo_url: p.live_demo_url ?? '',
      video_preview_url: p.video_preview_url ?? '',
      hosting_duration_months: p.hosting_duration_months ? String(p.hosting_duration_months) : '',
      domain_included: Boolean(p.domain_included),
      renewal_included: Boolean(p.renewal_included),
      delivery_duration_ar: p.delivery_duration_ar ?? '',
      require_buyer_submission:
        typeof p.require_buyer_submission === 'boolean'
          ? p.require_buyer_submission
          : isOnboardingRequiredByDefault(p.delivery_type),
      post_purchase_instructions_ar: p.post_purchase_instructions_ar ?? '',
      allow_setup_choice: Boolean(p.allow_setup_choice),
      setup_price_lyd: String(p.setup_price_lyd ?? 0),
      setup_title_ar: p.setup_title_ar ?? '',
      setup_duration_ar: p.setup_duration_ar ?? '',
      download_title_ar: p.download_title_ar ?? '',
      download_duration_ar: p.download_duration_ar ?? '',
      is_unique_asset: Boolean(p.is_unique_asset),
      is_sold: Boolean(p.is_sold),
      allow_multiple_qty: Boolean(p.allow_multiple_qty),
      instant_delivery: Boolean(p.instant_delivery),
      license_summary_ar: p.license_summary_ar ?? '',
      transfer_checklist_text: (p.transfer_checklist_ar ?? []).join('\n'),
      private_storage_path: p.private_storage_path ?? '',
      is_featured: Boolean(p.is_featured),
      is_best_seller: Boolean(p.is_best_seller),
      is_published: Boolean(p.is_published),
    });
    setMedia((p.product_media ?? []).map((m) => ({ media_type: m.media_type, url: m.url, caption_ar: m.caption_ar ?? '' })));
    setSpecs((p.product_specs ?? []).map((s) => ({ spec_label: s.spec_label, spec_value: s.spec_value })));
    setDeliverables(
      (p.product_deliverables ?? []).map((d) => ({
        kind: d.kind,
        label_ar: d.label_ar,
        icon_key: d.icon_key ?? 'check',
      }))
    );
    setEditorTab('basic');
    setAiOpen(false);
    setAiBrief('');
    setAiPriceHint('');
    setAiError('');
    setEditorOpen(true);
  };

  const handleAiAutofill = async () => {
    const cleanBrief = aiBrief.trim();
    if (cleanBrief.length < 5) {
      setAiError('اكتب وصفاً مختصراً للمنتج أو التطبيق (5 أحرف على الأقل).');
      return;
    }
    if (!isStaffReady) {
      setAiError('هذه الميزة تتطلب فتح بوابة الإدارة وربط حساب الموظف.');
      return;
    }
    setAiError('');
    setAiGenerating(true);
    try {
      const priceNum = aiPriceHint.trim() ? Number(aiPriceHint) : null;
      const res = await fetch('/api/admin/products/ai-draft', {
        method: 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          brief: cleanBrief,
          preferred_duration_ar: aiDuration.trim(),
          preferred_price_lyd:
            priceNum !== null && Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null,
          categories: categories.map((c) => ({ id: c.id, name_ar: c.name_ar })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        draft?: {
          title_ar: string;
          subtitle_ar: string;
          slug: string;
          category_id: string;
          badge_label_ar: string;
          badge_tone: 'purple' | 'green' | 'gold' | 'blue' | 'violet';
          short_description_ar: string;
          description_ar: string;
          delivery_type: DeliveryType;
          price_lyd: number;
          original_price_lyd: number | null;
          hosting_duration_months: number | null;
          domain_included: boolean;
          renewal_included: boolean;
          delivery_duration_ar: string;
          instant_delivery: boolean;
          is_unique_asset: boolean;
          allow_multiple_qty: boolean;
          is_featured: boolean;
          is_best_seller: boolean;
          require_buyer_submission: boolean;
          post_purchase_instructions_ar: string;
          license_summary_ar: string;
          transfer_checklist_ar: string[];
          specs: EditableSpec[];
          deliverables: EditableDeliverable[];
        };
      };
      if (!res.ok || !data.draft) {
        setAiError(data.error || 'تعذر توليد بيانات المنتج. حاول مرة أخرى.');
        return;
      }

      const d = data.draft;
      setForm((prev) => ({
        ...prev,
        title_ar: d.title_ar || prev.title_ar,
        subtitle_ar: d.subtitle_ar || prev.subtitle_ar,
        slug: d.slug || prev.slug,
        category_id: d.category_id || prev.category_id,
        badge_label_ar: d.badge_label_ar || prev.badge_label_ar,
        badge_tone: d.badge_tone || prev.badge_tone,
        short_description_ar: d.short_description_ar || prev.short_description_ar,
        description_ar: d.description_ar || prev.description_ar,
        delivery_type: d.delivery_type,
        price_lyd: String(d.price_lyd),
        original_price_lyd: d.original_price_lyd ? String(d.original_price_lyd) : '',
        hosting_duration_months: d.hosting_duration_months ? String(d.hosting_duration_months) : '',
        domain_included: d.domain_included,
        renewal_included: d.renewal_included,
        delivery_duration_ar: d.delivery_duration_ar,
        instant_delivery: d.instant_delivery,
        is_unique_asset: d.is_unique_asset,
        allow_multiple_qty: d.allow_multiple_qty,
        is_featured: d.is_featured,
        is_best_seller: d.is_best_seller,
        require_buyer_submission: d.require_buyer_submission,
        post_purchase_instructions_ar: d.post_purchase_instructions_ar,
        license_summary_ar: d.license_summary_ar,
        transfer_checklist_text: (d.transfer_checklist_ar ?? []).join('\n'),
      }));

      if (d.specs && d.specs.length > 0) {
        setSpecs(d.specs);
      }
      if (d.deliverables && d.deliverables.length > 0) {
        setDeliverables(d.deliverables);
      }

      setAiOpen(false);
      setEditorTab('basic');
      onNotify(
        `تمت تعبئة جميع الحقول بنجاح (${d.specs.length} مواصفة و${d.deliverables.length} ميزة/مخرج) — راجعها واضغط نشر.`,
        'success'
      );
    } catch {
      setAiError('تعذر الاتصال بالخادم لتوليد الحقول. تحقق من الإنترنت وحاول مجدداً.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStaffReady) {
      onNotify('حفظ المنتجات يتطلب ربط Supabase وفتح بوابة الإدارة.', 'error');
      return;
    }
    const cleanSlug = form.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (cleanSlug.length < 2) {
      onNotify('يرجى إدخال رابط إنجليزي (Slug) صالح.', 'error');
      setEditorTab('basic');
      return;
    }
    const resolvedThumb = form.thumbnail_url.trim() || '/images/miza-store.jpg';
    const hasCustomThumb = resolvedThumb !== '/images/miza-store.jpg';
    const cleanedMedia = media.filter((m) => {
      const url = m.url.trim();
      if (!url) return false;
      if (hasCustomThumb && url === '/images/miza-store.jpg') return false;
      return true;
    });

    const isExistingLive = form.delivery_type === 'existing_live_project';
    const isSourcePkg = form.delivery_type === 'full_source_package';
    const normalizedDownloadDuration = isSourcePkg
      ? (form.download_duration_ar.trim() || (form.instant_delivery ? DEFAULT_DOWNLOAD_DURATION_AR : 'خلال 24 ساعة عمل'))
      : '';
    const normalizedDeliveryDuration = isSourcePkg
      ? normalizedDownloadDuration
      : (form.delivery_duration_ar.trim() || (isExistingLive ? 'خلال 3 - 5 أيام عمل' : DEFAULT_SETUP_DURATION_AR));

    const payload = {
      ...(form.id ? { id: form.id } : {}),
      title_ar: form.title_ar.trim(),
      subtitle_ar: form.subtitle_ar.trim(),
      slug: cleanSlug,
      category_id: form.category_id || null,
      badge_label_ar: form.badge_label_ar.trim() || null,
      badge_tone: form.badge_tone,
      short_description_ar: form.short_description_ar.trim(),
      description_ar: form.description_ar.trim(),
      delivery_type: form.delivery_type,
      price_lyd: Number(form.price_lyd || 0),
      original_price_lyd: form.original_price_lyd ? Number(form.original_price_lyd) : null,
      thumbnail_url: resolvedThumb,
      live_demo_url: form.live_demo_url.trim() || null,
      video_preview_url: form.video_preview_url.trim() || null,
      hosting_duration_months:
        isSourcePkg && !form.allow_setup_choice
          ? null
          : form.hosting_duration_months
            ? Number(form.hosting_duration_months)
            : null,
      domain_included: isSourcePkg && !form.allow_setup_choice ? false : form.domain_included,
      renewal_included: isSourcePkg && !form.allow_setup_choice ? false : form.renewal_included,
      delivery_duration_ar: normalizedDeliveryDuration,
      require_buyer_submission: isExistingLive
        ? true
        : isSourcePkg
          ? form.allow_setup_choice
          : form.require_buyer_submission,
      post_purchase_instructions_ar: form.post_purchase_instructions_ar.trim(),
      allow_setup_choice: isSourcePkg ? form.allow_setup_choice : false,
      setup_price_lyd: isSourcePkg && form.allow_setup_choice ? Math.max(0, Number(form.setup_price_lyd || 0)) : 0,
      setup_title_ar: isSourcePkg && form.allow_setup_choice ? form.setup_title_ar.trim() : '',
      setup_duration_ar: isSourcePkg && form.allow_setup_choice ? form.setup_duration_ar.trim() : '',
      download_title_ar: isSourcePkg ? form.download_title_ar.trim() : '',
      download_duration_ar: normalizedDownloadDuration,
      is_unique_asset: isExistingLive ? true : form.is_unique_asset,
      is_sold: form.is_sold,
      allow_multiple_qty: isExistingLive ? false : form.allow_multiple_qty,
      instant_delivery: isSourcePkg ? form.instant_delivery : false,
      license_summary_ar: form.license_summary_ar.trim() || null,
      transfer_checklist_ar: form.transfer_checklist_text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      private_storage_path: form.private_storage_path.trim() || null,
      is_featured: form.is_featured,
      is_best_seller: form.is_best_seller,
      is_published: form.is_published,
      media: cleanedMedia,
      specs: specs.filter((s) => s.spec_label.trim() && s.spec_value.trim()),
      deliverables_all: deliverables.filter((d) => d.label_ar.trim()),
    };

    setSaving(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: form.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر حفظ المنتج', 'error');
        return;
      }
      onNotify(form.id ? 'تم تحديث المنتج بنجاح' : 'تمت إضافة المنتج وحفظه في قاعدة البيانات', 'success');
      setEditorOpen(false);
      await loadProducts();
      onCatalogChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (p: AdminProductRow) => {
    if (!isStaffReady) {
      onNotify('تتطلب العملية ربط Supabase وفتح بوابة الإدارة.', 'error');
      return;
    }
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      credentials: 'include',
      headers: adminHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: p.id, is_published: !p.is_published }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onNotify(data.error || 'تعذر تحديث حالة النشر', 'error');
      return;
    }
    onNotify(p.is_published ? 'تم إخفاء المنتج (مسودة)' : 'تم نشر المنتج في المتجر', 'success');
    await loadProducts();
    onCatalogChanged?.();
  };

  const handleConfirmArchive = async () => {
    if (!confirmTarget || !isStaffReady) return;
    setActing(true);
    try {
      const res = await fetch(
        `/api/admin/products?id=${encodeURIComponent(confirmTarget.id)}${confirmTarget.restore ? '&restore=1' : ''}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: adminHeaders(accessToken),
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'تعذر تنفيذ العملية', 'error');
        return;
      }
      onNotify(confirmTarget.restore ? 'تمت استعادة المنتج' : 'تمت أرشفة المنتج بنجاح', 'success');
      setConfirmTarget(null);
      await loadProducts();
      onCatalogChanged?.();
    } finally {
      setActing(false);
    }
  };

  const exportProductsCsv = () => {
    downloadCsv(
      'zarnix-products.csv',
      ['المعرّف', 'العنوان', 'Slug', 'نموذج التسليم', 'السعر LYD', 'السعر الأصلي', 'الحالة', 'المبيعات'],
      filtered.map((p) => [
        p.id,
        p.title_ar,
        p.slug,
        getDeliveryTypeMeta(p.delivery_type).short_ar,
        p.price_lyd,
        p.original_price_lyd ?? '',
        p.is_archived ? 'مؤرشف' : p.is_published ? 'منشور' : 'مسودة',
        p.sales_count ?? 0,
      ])
    );
  };

  const categoryName = (id?: string | null) =>
    categories.find((c) => c.id === id)?.name_ar || '—';

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={`إدارة المنتجات (${filtered.length})`}
        subtitle="تحكم كامل بجميع تفاصيل المنتج: التسعير، نماذج التسليم الثلاثة، الوسائط، المواصفات التقنية، وحزم الملفات الخاصة."
        actions={
          <>
            {isStaffReady && (
              <button
                type="button"
                onClick={() => void loadProducts()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={exportProductsCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تصدير CSV</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6]"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة منتج</span>
            </button>
          </>
        }
      />

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو Slug..."
            className="w-full bg-transparent text-xs font-semibold outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="all">جميع التصنيفات</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name_ar}</option>
          ))}
        </select>
        <select
          value={deliveryFilter}
          onChange={(e) => setDeliveryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="all">كل نماذج التسليم</option>
          <option value="full_source_package">كود مصدري كامل</option>
          <option value="installed_hosted">مركب على استضافة</option>
          <option value="existing_live_project">مشروع قائم (نقل ملكية)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'published' | 'draft' | 'archived')}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="all">النشطة (منشور ومسودة)</option>
          <option value="published">منشور فقط</option>
          <option value="draft">مسودة فقط</option>
          <option value="archived">المؤرشفة</option>
        </select>
      </div>

      {/* Data View */}
      {loading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title="لا توجد منتجات مطابقة"
          description="جرّب تغيير فلاتر البحث أو أضف منتجاً جديداً لمتجر MIZA - ميزا شوب."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[#702BE8] px-4 py-2 text-xs font-bold text-white"
            >
              إضافة أول منتج
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-2.5 lg:hidden">
            {filtered.map((p) => {
              const dm = getDeliveryTypeMeta(p.delivery_type);
              const disc = calcDiscountPercent(p.price_lyd, p.original_price_lyd);
              return (
                <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={p.thumbnail_url || '/images/miza-store.jpg'}
                      alt={p.title_ar}
                      referrerPolicy="no-referrer"
                      className="h-14 w-16 shrink-0 rounded-xl object-cover border border-slate-100"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-[#17183F] truncate">{p.title_ar}</p>
                      <p className="text-[11px] text-slate-500 truncate">{categoryName(p.category_id)} · {dm.short_ar}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black text-[#5B21B6] tabular-nums">{formatLYD(p.price_lyd)}</span>
                        {disc > 0 && <StatusBadge tone="amber">-{disc}%</StatusBadge>}
                        <StatusBadge tone={p.is_archived ? 'slate' : p.is_published ? 'green' : 'amber'}>
                          {p.is_archived ? 'مؤرشف' : p.is_published ? 'منشور' : 'مسودة'}
                        </StatusBadge>
                        {p.is_sold && <StatusBadge tone="rose">تم البيع</StatusBadge>}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#F3EDFF] py-2 text-[11px] font-bold text-[#5B21B6]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>تعديل</span>
                    </button>
                    {!p.is_archived && (
                      <button
                        type="button"
                        onClick={() => void togglePublish(p)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-slate-100 py-2 text-[11px] font-bold text-slate-700"
                      >
                        {p.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{p.is_published ? 'إخفاء' : 'نشر'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmTarget({ id: p.id, title: p.title_ar, restore: Boolean(p.is_archived) })}
                      className="inline-flex items-center justify-center rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700"
                    >
                      {p.is_archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden lg:block rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">المنتج</th>
                  <th className="px-4 py-3 font-bold">التصنيف</th>
                  <th className="px-4 py-3 font-bold">نموذج التسليم</th>
                  <th className="px-4 py-3 font-bold">السعر</th>
                  <th className="px-4 py-3 font-bold">المبيعات</th>
                  <th className="px-4 py-3 font-bold">الحالة</th>
                  <th className="px-4 py-3 font-bold text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const disc = calcDiscountPercent(p.price_lyd, p.original_price_lyd);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.thumbnail_url || '/images/miza-store.jpg'}
                            alt={p.title_ar}
                            referrerPolicy="no-referrer"
                            className="h-10 w-12 shrink-0 rounded-lg object-cover border border-slate-100"
                          />
                          <div className="min-w-0">
                            <p className="font-extrabold text-[#17183F] truncate max-w-[220px]">{p.title_ar}</p>
                            <p className="font-mono text-[10px] text-slate-400 truncate">{p.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-semibold">{categoryName(p.category_id)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={p.delivery_type === 'existing_live_project' ? 'green' : p.delivery_type === 'installed_hosted' ? 'blue' : 'purple'}>
                          {getDeliveryTypeMeta(p.delivery_type).short_ar}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span className="font-black text-[#17183F]">{formatLYD(p.price_lyd)}</span>
                        {disc > 0 && <span className="mr-1.5 text-[10px] font-bold text-amber-600">-{disc}%</span>}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-slate-600">{p.sales_count ?? 0}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <StatusBadge tone={p.is_archived ? 'slate' : p.is_published ? 'green' : 'amber'}>
                            {p.is_archived ? 'مؤرشف' : p.is_published ? 'منشور' : 'مسودة'}
                          </StatusBadge>
                          {p.is_sold && <StatusBadge tone="rose">تم البيع</StatusBadge>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/products/${p.slug}`}
                            target="_blank"
                            aria-label="معاينة في المتجر"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-[#702BE8]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label="تعديل المنتج"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-[#F3EDFF] hover:text-[#5B21B6]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {!p.is_archived && (
                            <button
                              type="button"
                              onClick={() => void togglePublish(p)}
                              aria-label="تبديل النشر"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {p.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ id: p.id, title: p.title_ar, restore: Boolean(p.is_archived) })}
                            aria-label={p.is_archived ? 'استعادة' : 'أرشفة'}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                          >
                            {p.is_archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Full Multi-Tab Product Editor Drawer */}
      <DrawerModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={form.id ? `تعديل المنتج: ${form.title_ar}` : 'إضافة منتج جديد'}
        subtitle="كل الحقول هنا تنعكس مباشرة في صفحة المنتج لدى العميل."
        width="max-w-3xl"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="submit"
              form="admin-product-form"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white hover:bg-[#5B21B6] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{form.id ? 'حفظ التعديلات' : 'نشر وحفظ المنتج'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        }
      >
        {/* AI Smart Autofill Trigger & Panel */}
        <div className="mb-3.5">
          {!aiOpen ? (
            <button
              type="button"
              onClick={() => {
                setAiError('');
                setAiOpen(true);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#702BE8]/25 bg-gradient-to-l from-[#702BE8] via-[#5F25D4] to-[#4F20C7] px-4 py-3 text-right text-white shadow-sm transition hover:opacity-95 active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <Sparkles className="h-4 w-4 text-white" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-black">تعبئة ذكية بالذكاء الاصطناعي</span>
                  <span className="block text-[10.5px] font-medium text-white/80 truncate">
                    اكتب وصفاً مختصراً للمنتج وسيملأ جميع التبويبات تلقائياً
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-xl bg-white/20 px-2.5 py-1 text-[10.5px] font-extrabold">
                جرّبه
              </span>
            </button>
          ) : (
            <div className="rounded-2xl border border-[#702BE8]/30 bg-gradient-to-b from-[#F8F5FF] to-white p-3.5 space-y-3 text-xs shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#702BE8] text-white">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-black text-[#17183F]">مساعد تعبئة المنتج بالذكاء الاصطناعي</p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      يحلل فكرتك ويملأ: الأساسي، التسعير والتسليم، تعليمات العميل، المواصفات والمميزات
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAiOpen(false)}
                  aria-label="إغلاق المساعد"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-500 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'متجر عطور (3 أيام)',
                    duration: 'خلال 3 أيام عمل',
                    text: 'متجر إلكتروني فاخر لبيع العطور مع سلة شراء ولوحة تحكم لإدارة المنتجات والطلبات وربط بوابة الدفع MyPay وتجهيزه على دومين واستضافة العميل',
                  },
                  {
                    label: 'تطبيق توصيل (أسبوع)',
                    duration: 'خلال أسبوع عمل',
                    text: 'تطبيق موبايل لتوصيل الطلبات والمطاعم مع تطبيق مندوب ولوحة تحكم إدارية وإشعارات فورية وتتبع الطلب على الخريطة',
                  },
                  {
                    label: 'منظومة مبيعات (أسبوع)',
                    duration: 'خلال أسبوع عمل',
                    text: 'منظومة مبيعات وكاشير POS وإدارة مخزون وفواتير وتقارير أرباح يومية وشهرية تدعم الباركود وتعدد المستخدمين',
                  },
                ].map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setAiBrief(ex.text);
                      setAiDuration(ex.duration);
                      setAiError('');
                    }}
                    className="rounded-lg border border-[#702BE8]/20 bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#5B21B6] hover:bg-[#F3EDFF]"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={aiBrief}
                onChange={(e) => {
                  setAiBrief(e.target.value);
                  if (aiError) setAiError('');
                }}
                placeholder="اكتب باختصار ما هو التطبيق أو الموقع الذي ستصممه ومميزاته الرئيسية..."
                className="w-full rounded-xl border border-[#702BE8]/25 bg-white px-3 py-2.5 leading-relaxed outline-none focus:border-[#702BE8]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <p className="mb-1 text-[10.5px] font-bold text-slate-600">مدة التسليم:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {['فوري', 'خلال 3 أيام عمل', 'خلال أسبوع عمل', 'خلال أسبوعين'].map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setAiDuration(dur)}
                        className={`rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                          aiDuration === dur
                            ? 'bg-[#702BE8] text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block text-[10.5px] font-bold text-slate-600">
                  سعر مقترح اختياري (د.ل)
                  <input
                    type="number"
                    min={0}
                    value={aiPriceHint}
                    onChange={(e) => setAiPriceHint(e.target.value)}
                    placeholder="اتركه فارغاً ليقترح السعر تلقائياً"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs tabular-nums outline-none focus:border-[#702BE8]"
                  />
                </label>
              </div>

              {aiError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
                  {aiError}
                </div>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => void handleAiAutofill()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#702BE8] py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#5B21B6] disabled:opacity-60"
                >
                  {aiGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>جارٍ التحليل وتعبئة الحقول...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>تحليل وتعبئة جميع الحقول الآن</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="mb-4 flex gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 pb-2.5">
          {[
            { id: 'basic', label: 'أساسي' },
            { id: 'pricing', label: 'التسعير والتسليم' },
            { id: 'media', label: 'الصور والوسائط' },
            { id: 'specs', label: 'المواصفات والمميزات' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setEditorTab(t.id as typeof editorTab)}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                editorTab === t.id
                  ? 'bg-[#702BE8] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form id="admin-product-form" onSubmit={handleSave} className="space-y-3.5 text-xs">
          {editorTab === 'basic' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block font-bold text-slate-600">
                  اسم المنتج *
                  <input
                    type="text"
                    required
                    value={form.title_ar}
                    onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                  />
                </label>
                <label className="block font-bold text-slate-600">
                  العنوان الفرعي
                  <input
                    type="text"
                    value={form.subtitle_ar}
                    onChange={(e) => setForm((f) => ({ ...f, subtitle_ar: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="block font-bold text-slate-600">
                  <div className="flex items-center justify-between">
                    <span>الرابط الإنجليزي (Slug) *</span>
                    <button
                      type="button"
                      onClick={() => {
                        const base = (form.subtitle_ar || form.title_ar)
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-|-$/g, '');
                        const suffix = Math.random().toString(36).slice(2, 6);
                        setForm((f) => ({
                          ...f,
                          slug: base.length >= 3 ? base : `miza-item-${suffix}`,
                        }));
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#702BE8] hover:underline"
                    >
                      <Wand2 className="h-3 w-3" />
                      <span>توليد تلقائي</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={form.slug}
                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="miza-store-pro"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono outline-none focus:border-[#702BE8]"
                  />
                </div>
                <label className="block font-bold text-slate-600">
                  التصنيف
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none"
                  >
                    <option value="">بدون تصنيف</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name_ar}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-bold text-slate-600">
                  شارة العرض (مثل: الأكثر مبيعاً)
                  <input
                    type="text"
                    value={form.badge_label_ar}
                    onChange={(e) => setForm((f) => ({ ...f, badge_label_ar: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
                  />
                </label>
                <label className="block font-bold text-slate-600">
                  لون الشارة
                  <select
                    value={form.badge_tone}
                    onChange={(e) => setForm((f) => ({ ...f, badge_tone: e.target.value as typeof form.badge_tone }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold outline-none"
                  >
                    <option value="purple">بنفسجي</option>
                    <option value="green">أخضر</option>
                    <option value="gold">ذهبي</option>
                    <option value="blue">أزرق</option>
                    <option value="violet">بنفسجي فاتح</option>
                  </select>
                </label>
              </div>
              <label className="block font-bold text-slate-600">
                وصف قصير (يظهر في البطاقة)
                <textarea
                  rows={2}
                  value={form.short_description_ar}
                  onChange={(e) => setForm((f) => ({ ...f, short_description_ar: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
                />
              </label>
              <label className="block font-bold text-slate-600">
                الوصف الكامل
                <textarea
                  rows={4}
                  value={form.description_ar}
                  onChange={(e) => setForm((f) => ({ ...f, description_ar: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none"
                />
              </label>
              <div className="flex flex-wrap gap-4 rounded-xl bg-slate-50 p-3">
                {[
                  { key: 'is_published', label: 'منشور للعملاء' },
                  { key: 'is_featured', label: 'منتج مميز' },
                  { key: 'is_best_seller', label: 'الأكثر مبيعاً' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form[opt.key as keyof typeof form])}
                      onChange={(e) => setForm((f) => ({ ...f, [opt.key]: e.target.checked }))}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </>
          )}

          {editorTab === 'pricing' && (
            <div className="space-y-4">
              {/* 1. Pricing & Delivery Model */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                <p className="font-black text-[#17183F]">1. السعر ونموذج البيع</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block font-bold text-slate-600">
                    السعر الأساسي (LYD) *
                    <input
                      type="number"
                      required
                      min={0}
                      step="0.01"
                      value={form.price_lyd}
                      onChange={(e) => setForm((f) => ({ ...f, price_lyd: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums outline-none focus:border-[#702BE8]"
                    />
                  </label>
                  <label className="block font-bold text-slate-600">
                    السعر قبل الخصم (اختياري)
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.original_price_lyd}
                      onChange={(e) => setForm((f) => ({ ...f, original_price_lyd: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums outline-none focus:border-[#702BE8]"
                    />
                  </label>
                </div>

                <div>
                  <p className="mb-1.5 font-bold text-slate-600">اختر نموذج التسليم *</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        value: 'full_source_package' as DeliveryType,
                        title: 'ملفات مشروع (تسليم فوري)',
                        desc: 'يحمل المشتري الملفات فوراً، ويمكنك إضافة خيار التركيب برسوم ومدة أطول.',
                      },
                      {
                        value: 'installed_hosted' as DeliveryType,
                        title: 'مركّب على استضافة',
                        desc: 'تجهيز وتركيب كامل بواسطة الفريق مع طلب بيانات العميل بعد الدفع.',
                      },
                      {
                        value: 'existing_live_project' as DeliveryType,
                        title: 'مشروع قائم (نقل ملكية)',
                        desc: 'يُباع لعميل واحد فقط وبتركيب ونقل ملكية كامل إجباري بعد الدفع.',
                      },
                    ].map((opt) => {
                      const active = form.delivery_type === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            const nextType = opt.value;
                            setForm((f) => {
                              if (nextType === 'existing_live_project') {
                                const nonInstantDur =
                                  f.delivery_duration_ar.trim() && !f.delivery_duration_ar.includes('فوري')
                                    ? f.delivery_duration_ar
                                    : 'خلال 3 - 5 أيام عمل';
                                return {
                                  ...f,
                                  delivery_type: nextType,
                                  allow_setup_choice: false,
                                  setup_price_lyd: '0',
                                  instant_delivery: false,
                                  is_unique_asset: true,
                                  allow_multiple_qty: false,
                                  require_buyer_submission: true,
                                  delivery_duration_ar: nonInstantDur,
                                  post_purchase_instructions_ar:
                                    f.post_purchase_instructions_ar.trim() ||
                                    getDefaultPostPurchaseInstructions('existing_live_project'),
                                };
                              }
                              if (nextType === 'installed_hosted') {
                                const nonInstantDur =
                                  f.delivery_duration_ar.trim() && !f.delivery_duration_ar.includes('فوري')
                                    ? f.delivery_duration_ar
                                    : DEFAULT_SETUP_DURATION_AR;
                                return {
                                  ...f,
                                  delivery_type: nextType,
                                  allow_setup_choice: false,
                                  setup_price_lyd: '0',
                                  instant_delivery: false,
                                  require_buyer_submission: true,
                                  delivery_duration_ar: nonInstantDur,
                                  post_purchase_instructions_ar:
                                    f.post_purchase_instructions_ar.trim() ||
                                    getDefaultPostPurchaseInstructions('installed_hosted'),
                                };
                              }
                              const dlDur = f.download_duration_ar.trim() || DEFAULT_DOWNLOAD_DURATION_AR;
                              return {
                                ...f,
                                delivery_type: nextType,
                                instant_delivery: !dlDur.includes('24'),
                                download_duration_ar: dlDur,
                                delivery_duration_ar: dlDur,
                                require_buyer_submission: f.allow_setup_choice,
                              };
                            });
                          }}
                          className={`rounded-xl border-2 p-2.5 text-right transition ${
                            active
                              ? 'border-[#702BE8] bg-[#F5F0FF] shadow-sm'
                              : 'border-slate-200 bg-slate-50/70 hover:border-[#702BE8]/40'
                          }`}
                        >
                          <span className="block font-black text-[#17183F]">{opt.title}</span>
                          <span className="mt-1 block text-[10.5px] font-semibold leading-relaxed text-slate-500">
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 2. Delivery Duration, Setup Upgrade & Hosting (Zero Duplication per Model) */}
              {form.delivery_type === 'full_source_package' ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-[#702BE8]/20 bg-[#F7F3FF]/70 p-3.5 space-y-2.5">
                    <p className="font-black text-[#17183F]">2. التسليم الأساسي للملفات (بدون استضافة أو دومين)</p>
                    <p className="text-[11px] font-semibold text-slate-600">
                      عند شراء السعر الأساسي يحصل العميل على ملفات المشروع فقط بدون استضافة أو دومين أو تركيب.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[DEFAULT_DOWNLOAD_DURATION_AR, 'خلال 24 ساعة عمل'].map((preset) => {
                        const currentDl = form.download_duration_ar.trim() || DEFAULT_DOWNLOAD_DURATION_AR;
                        const active = currentDl === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setForm((f) => ({
                                ...f,
                                instant_delivery: preset === DEFAULT_DOWNLOAD_DURATION_AR,
                                download_duration_ar: preset,
                                delivery_duration_ar: preset,
                              }))
                            }
                            className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold transition ${
                              active
                                ? 'bg-[#702BE8] text-white shadow-sm'
                                : 'bg-white border border-[#702BE8]/20 text-[#4F20C7] hover:bg-[#EFEAFE]'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Setup Add-on Card */}
                  <div className="rounded-2xl border border-[#1DBB87]/35 bg-[#EBFBF5]/70 p-3.5 space-y-3">
                    <label className="flex items-start gap-2 font-black text-[#065F46] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.allow_setup_choice}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setForm((f) => ({
                            ...f,
                            allow_setup_choice: checked,
                            require_buyer_submission: checked,
                            post_purchase_instructions_ar:
                              checked && !f.post_purchase_instructions_ar.trim()
                                ? getDefaultPostPurchaseInstructions('full_source_package')
                                : f.post_purchase_instructions_ar,
                            setup_title_ar:
                              checked && !f.setup_title_ar.trim() ? DEFAULT_SETUP_TITLE_AR : f.setup_title_ar,
                            setup_duration_ar:
                              checked && !f.setup_duration_ar.trim() ? DEFAULT_SETUP_DURATION_AR : f.setup_duration_ar,
                            download_title_ar:
                              checked && !f.download_title_ar.trim() ? DEFAULT_DOWNLOAD_TITLE_AR : f.download_title_ar,
                            download_duration_ar: f.download_duration_ar.trim() || DEFAULT_DOWNLOAD_DURATION_AR,
                          }));
                        }}
                        className="mt-0.5"
                      />
                      <span>إتاحة خيار التركيب الكامل بواسطة فريقنا (زيادة السعر والمدة + استضافة ودومين)</span>
                    </label>

                    {form.allow_setup_choice && (
                      <div className="space-y-3 border-t border-[#1DBB87]/25 pt-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="block font-bold text-[#17183F]">
                            الزيادة على السعر للتركيب الكامل (د.ل)
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={form.setup_price_lyd}
                              onChange={(e) => setForm((f) => ({ ...f, setup_price_lyd: e.target.value }))}
                              placeholder="مثال: 250"
                              className="mt-1 w-full rounded-xl border border-[#1DBB87]/35 bg-white px-3 py-2 text-xs tabular-nums outline-none focus:border-[#0E7A58]"
                            />
                          </label>
                          <label className="block font-bold text-[#17183F]">
                            مدة تنفيذ التركيب الكامل
                            <input
                              type="text"
                              value={form.setup_duration_ar}
                              onChange={(e) => setForm((f) => ({ ...f, setup_duration_ar: e.target.value }))}
                              placeholder={DEFAULT_SETUP_DURATION_AR}
                              className="mt-1 w-full rounded-xl border border-[#1DBB87]/35 bg-white px-3 py-2 text-xs outline-none focus:border-[#0E7A58]"
                            />
                          </label>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {['خلال 2 - 4 أيام عمل', 'خلال 3 - 5 أيام عمل', 'خلال أسبوع عمل'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setForm((f) => ({ ...f, setup_duration_ar: preset }))}
                              className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                                form.setup_duration_ar === preset
                                  ? 'bg-[#0E7A58] text-white'
                                  : 'bg-white border border-[#1DBB87]/30 text-[#065F46] hover:bg-[#D1FAE5]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                          <label className="block font-bold text-[#17183F]">
                            مدة الاستضافة مع التركيب (أشهر)
                            <input
                              type="number"
                              min={1}
                              value={form.hosting_duration_months}
                              onChange={(e) => setForm((f) => ({ ...f, hosting_duration_months: e.target.value }))}
                              placeholder="مثال: 12"
                              className="mt-1 w-full rounded-xl border border-[#1DBB87]/35 bg-white px-3 py-2 tabular-nums outline-none"
                            />
                          </label>
                          <label className="flex items-center gap-2 rounded-xl border border-[#1DBB87]/25 bg-white px-3 py-2 font-bold text-[#17183F] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.domain_included}
                              onChange={(e) => setForm((f) => ({ ...f, domain_included: e.target.checked }))}
                            />
                            <span>دومين مشمول</span>
                          </label>
                          <label className="flex items-center gap-2 rounded-xl border border-[#1DBB87]/25 bg-white px-3 py-2 font-bold text-[#17183F] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.renewal_included}
                              onChange={(e) => setForm((f) => ({ ...f, renewal_included: e.target.checked }))}
                            />
                            <span>تجديد مشمول</span>
                          </label>
                        </div>

                        <label className="block font-bold text-[#17183F]">
                          تعليمات ما بعد الدفع (تظهر فقط لمن يختار التركيب الكامل)
                          <textarea
                            rows={3}
                            value={form.post_purchase_instructions_ar}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, post_purchase_instructions_ar: e.target.value }))
                            }
                            placeholder="1. أنشئ حساب Gmail جديد مخصص للمشروع&#10;2. اكتب اسم الدومين المطلوب..."
                            className="mt-1 w-full rounded-xl border border-[#1DBB87]/35 bg-white px-3 py-2 leading-relaxed outline-none focus:border-[#0E7A58]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#702BE8]/20 bg-[#F7F3FF]/70 p-3.5 space-y-3">
                  <p className="font-black text-[#17183F]">2. مدة التسليم والتركيب والاستضافة</p>

                  {form.delivery_type === 'existing_live_project' && (
                    <div className="rounded-xl border border-[#1DBB87]/35 bg-[#EBFBF5] px-3 py-2 text-[11px] font-bold text-[#065F46] leading-relaxed">
                      مشروع قائم: خيار التركيب ونقل الملكية الكامل إجباري، ولا يُباع إلا لعميل واحد فقط. وبعد الدفع يظهر للعميل نموذج إرسال بياناته (Gmail والدومين) فوراً.
                    </div>
                  )}

                  <label className="block font-bold text-[#17183F]">
                    مدة التسليم والتركيب المتوقعة *
                    <input
                      type="text"
                      value={form.delivery_duration_ar}
                      onChange={(e) => setForm((f) => ({ ...f, delivery_duration_ar: e.target.value }))}
                      placeholder="مثال: خلال 3 - 5 أيام عمل"
                      className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 outline-none focus:border-[#702BE8]"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DELIVERY_DURATION_PRESETS.filter((p) => p !== DEFAULT_DOWNLOAD_DURATION_AR).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, delivery_duration_ar: preset }))}
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                          form.delivery_duration_ar === preset
                            ? 'bg-[#702BE8] text-white'
                            : 'bg-white border border-[#702BE8]/20 text-[#4F20C7] hover:bg-[#EFEAFE]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                    <label className="block font-bold text-[#17183F]">
                      مدة الاستضافة (أشهر)
                      <input
                        type="number"
                        min={1}
                        value={form.hosting_duration_months}
                        onChange={(e) => setForm((f) => ({ ...f, hosting_duration_months: e.target.value }))}
                        placeholder="مثال: 12"
                        className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 tabular-nums outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-[#702BE8]/15 bg-white px-3 py-2 font-bold text-[#17183F] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.domain_included}
                        onChange={(e) => setForm((f) => ({ ...f, domain_included: e.target.checked }))}
                      />
                      <span>دومين مشمول</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-[#702BE8]/15 bg-white px-3 py-2 font-bold text-[#17183F] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.renewal_included}
                        onChange={(e) => setForm((f) => ({ ...f, renewal_included: e.target.checked }))}
                      />
                      <span>تجديد مشمول</span>
                    </label>
                  </div>

                  {form.delivery_type === 'installed_hosted' && (
                    <label className="flex items-start gap-2 font-bold text-[#17183F] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={form.require_buyer_submission}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            require_buyer_submission: e.target.checked,
                            post_purchase_instructions_ar:
                              e.target.checked && !f.post_purchase_instructions_ar.trim()
                                ? getDefaultPostPurchaseInstructions(f.delivery_type)
                                : f.post_purchase_instructions_ar,
                          }))
                        }
                        className="mt-0.5"
                      />
                      <span>طلب إرسال بيانات التجهيز (Gmail والدومين) من العميل بعد الدفع</span>
                    </label>
                  )}

                  {(form.delivery_type === 'existing_live_project' || form.require_buyer_submission) && (
                    <label className="block font-bold text-[#17183F]">
                      تعليمات ما بعد الدفع للعميل (مثل إنشاء Gmail جديد والدومين)
                      <textarea
                        rows={4}
                        value={form.post_purchase_instructions_ar}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, post_purchase_instructions_ar: e.target.value }))
                        }
                        placeholder="1. أنشئ حساب Gmail جديد مخصص للمشروع&#10;2. اكتب اسم الدومين المطلوب..."
                        className="mt-1 w-full rounded-xl border border-[#702BE8]/20 bg-white px-3 py-2 leading-relaxed outline-none focus:border-[#702BE8]"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* 3. Files, Live Demo, License & Stock Status */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                <p className="font-black text-[#17183F]">3. الملفات والروابط والترخيص</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block font-bold text-slate-600">
                    رابط المعاينة الحية (https://...)
                    <input
                      type="url"
                      dir="ltr"
                      value={form.live_demo_url}
                      onChange={(e) => setForm((f) => ({ ...f, live_demo_url: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                    />
                  </label>
                  <label className="block font-bold text-slate-600">
                    ملخص الترخيص
                    <input
                      type="text"
                      value={form.license_summary_ar}
                      onChange={(e) => setForm((f) => ({ ...f, license_summary_ar: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                    />
                  </label>
                </div>

                <label className="block font-bold text-slate-600">
                  ملف التسليم الخاص (Storage Private Bucket)
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={form.private_storage_path}
                      onChange={(e) => setForm((f) => ({ ...f, private_storage_path: e.target.value }))}
                      placeholder="packages/project-v1.zip"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono outline-none"
                    />
                    <FileUploadButton
                      accessToken={accessToken}
                      kind="deliverable"
                      accept=".zip,.rar,.7z,.tar,.gz,.pdf"
                      label="رفع ZIP"
                      onUploaded={({ path }) => {
                        setForm((f) => ({ ...f, private_storage_path: path }));
                        onNotify('تم رفع ملف الحزمة بنجاح إلى Storage الخاص', 'success');
                      }}
                      onError={(msg) => onNotify(msg, 'error')}
                    />
                  </div>
                </label>

                <label className="block font-bold text-slate-600">
                  خطوات التسليم ونقل الملكية (سطر لكل خطوة)
                  <textarea
                    rows={3}
                    value={form.transfer_checklist_text}
                    onChange={(e) => setForm((f) => ({ ...f, transfer_checklist_text: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                  />
                </label>

                <div className="flex flex-wrap gap-4 rounded-xl bg-slate-50 p-3">
                  {form.delivery_type === 'existing_live_project' ? (
                    <>
                      <span className="font-bold text-[#065F46]">✓ أصل فريد (يُباع مرة واحدة)</span>
                      <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.is_sold}
                          onChange={(e) => setForm((f) => ({ ...f, is_sold: e.target.checked }))}
                        />
                        <span>تم البيع (إغلاق الشراء)</span>
                      </label>
                    </>
                  ) : (
                    <>
                      <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.is_unique_asset}
                          onChange={(e) => setForm((f) => ({ ...f, is_unique_asset: e.target.checked }))}
                        />
                        <span>أصل فريد (مرة واحدة)</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.allow_multiple_qty}
                          onChange={(e) => setForm((f) => ({ ...f, allow_multiple_qty: e.target.checked }))}
                        />
                        <span>السماح بكمية متعددة</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.is_sold}
                          onChange={(e) => setForm((f) => ({ ...f, is_sold: e.target.checked }))}
                        />
                        <span>تم البيع</span>
                      </label>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {editorTab === 'media' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div>
                  <p className="font-black text-[#17183F]">الصورة الرئيسية للمنتج</p>
                  <p className="text-[10.5px] font-semibold text-slate-500">
                    تظهر تلقائياً في بطاقة المتجر وفي الغلاف العلوي لصفحة المنتج.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={form.thumbnail_url || '/images/miza-store.jpg'}
                    alt="preview"
                    referrerPolicy="no-referrer"
                    className="h-16 w-20 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="flex flex-1 flex-wrap gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={form.thumbnail_url}
                      onChange={(e) => setForm((f) => ({ ...f, thumbnail_url: e.target.value }))}
                      placeholder="https://... أو /images/..."
                      className="min-w-[180px] flex-1 rounded-xl border border-slate-200 px-3 py-2 outline-none"
                    />
                    <FileUploadButton
                      accessToken={accessToken}
                      kind="media"
                      accept="image/*"
                      label="رفع صورة"
                      onUploaded={({ url }) => {
                        if (url) {
                          setForm((f) => ({ ...f, thumbnail_url: url }));
                          onNotify('تم رفع الصورة بنجاح', 'success');
                        }
                      }}
                      onError={(msg) => onNotify(msg, 'error')}
                    />
                  </div>
                </div>
              </div>

              <label className="block font-bold text-slate-600">
                رابط فيديو المعاينة (اختياري)
                <input
                  type="url"
                  dir="ltr"
                  value={form.video_preview_url}
                  onChange={(e) => setForm((f) => ({ ...f, video_preview_url: e.target.value }))}
                  placeholder="https://youtube.com/... أو رابط فيديو MP4"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-[#702BE8]"
                />
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-black text-[#17183F]">معرض الصور والفيديو الإضافي ({media.length})</p>
                    <p className="text-[10.5px] font-semibold text-slate-500">
                      لقطات شاشة إضافية تظهر أسفل الغلاف الرئيسي (اختياري).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMedia((m) => [...m, { media_type: 'image', url: '', caption_ar: '' }])}
                    className="rounded-lg bg-[#F3EDFF] px-3 py-1 text-[11px] font-bold text-[#5B21B6]"
                  >
                    + إضافة عنصر
                  </button>
                </div>
                {media.map((m, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                    <select
                      value={m.media_type}
                      onChange={(e) =>
                        setMedia((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, media_type: e.target.value as EditableMedia['media_type'] } : row))
                        )
                      }
                      className="rounded-lg border border-slate-200 px-2 py-1.5 font-bold"
                    >
                      <option value="image">صورة</option>
                      <option value="video">فيديو</option>
                      <option value="logo">شعار</option>
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      value={m.url}
                      onChange={(e) =>
                        setMedia((prev) => prev.map((row, i) => (i === idx ? { ...row, url: e.target.value } : row)))
                      }
                      placeholder="رابط الصورة أو الفيديو"
                      className="min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setMedia((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {editorTab === 'specs' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-black text-[#17183F]">المواصفات التقنية ({specs.length})</p>
                  <button
                    type="button"
                    onClick={() => setSpecs((s) => [...s, { spec_label: '', spec_value: '' }])}
                    className="rounded-lg bg-[#F3EDFF] px-3 py-1 text-[11px] font-bold text-[#5B21B6]"
                  >
                    + إضافة مواصفة
                  </button>
                </div>
                {specs.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={s.spec_label}
                      onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, spec_label: e.target.value } : r)))}
                      placeholder="المسمى (Frontend)"
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                    />
                    <input
                      type="text"
                      value={s.spec_value}
                      onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, spec_value: e.target.value } : r)))}
                      placeholder="القيمة (Next.js)"
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <p className="font-black text-[#17183F]">المميزات وما سيحصل عليه العميل ({deliverables.length})</p>
                  <button
                    type="button"
                    onClick={() => setDeliverables((d) => [...d, { kind: 'deliverable', label_ar: '', icon_key: 'check' }])}
                    className="rounded-lg bg-[#F3EDFF] px-3 py-1 text-[11px] font-bold text-[#5B21B6]"
                  >
                    + إضافة بند
                  </button>
                </div>
                {deliverables.map((d, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={d.kind}
                      onChange={(e) =>
                        setDeliverables((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, kind: e.target.value as EditableDeliverable['kind'] } : r))
                        )
                      }
                      className="rounded-lg border border-slate-200 px-2 py-1.5 font-bold"
                    >
                      <option value="deliverable">مخرَج تسليم</option>
                      <option value="feature">ميزة</option>
                      <option value="highlight">نقطة سريعة</option>
                    </select>
                    <input
                      type="text"
                      value={d.label_ar}
                      onChange={(e) => setDeliverables((prev) => prev.map((r, i) => (i === idx ? { ...r, label_ar: e.target.value } : r)))}
                      placeholder="وصف البند بالعربية..."
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDeliverables((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </DrawerModal>

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.restore ? 'استعادة المنتج؟' : 'أرشفة المنتج؟'}
        description={
          confirmTarget?.restore
            ? `سيُستعاد المنتج "${confirmTarget?.title}" كمسودة لتتمكن من نشره مجدداً.`
            : `سيُخفى المنتج "${confirmTarget?.title}" من المتجر دون حذف سجلات الطلبات المرتبطة به.`
        }
        confirmLabel={confirmTarget?.restore ? 'استعادة' : 'أرشفة'}
        tone={confirmTarget?.restore ? 'primary' : 'danger'}
        loading={acting}
        onConfirm={() => void handleConfirmArchive()}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}
