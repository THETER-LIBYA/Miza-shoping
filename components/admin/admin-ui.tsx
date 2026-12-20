'use client';

import React, { useRef, useState } from 'react';
import { AlertTriangle, Loader2, Upload, X } from 'lucide-react';

export function AdminPageHeader({
  title,
  subtitle,
  actions,
  badge,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-black text-[#17183F] sm:text-2xl tracking-tight">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p className="mt-1 text-xs font-medium text-slate-500 sm:text-[13px] leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = 'violet',
  loading = false,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: 'violet' | 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
  loading?: boolean;
  onClick?: () => void;
}) {
  const accentClasses = {
    violet: 'bg-[#F3EDFF] text-[#6D28D9]',
    emerald: 'bg-emerald-50 text-emerald-700',
    blue: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    slate: 'bg-slate-100 text-slate-700',
  }[accent];

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group rounded-2xl border border-slate-200/90 bg-white p-4 text-right transition ${
        onClick ? 'cursor-pointer hover:border-[#702BE8]/35 hover:shadow-sm active:scale-[0.99]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold text-slate-500 sm:text-xs">{label}</p>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accentClasses}`}>
          <Icon className="h-[18px] w-[18px]" />
        </div>
      </div>
      {loading ? (
        <div className="mt-3 h-7 w-24 animate-pulse rounded-lg bg-slate-100" />
      ) : (
        <p className="mt-2.5 text-xl font-black text-[#17183F] tabular-nums sm:text-2xl truncate">
          {value}
        </p>
      )}
      {sub && <p className="mt-1 text-[11px] font-medium text-slate-400 truncate">{sub}</p>}
    </Tag>
  );
}

export function StatusBadge({
  children,
  tone = 'slate',
}: {
  children: React.ReactNode;
  tone?: 'green' | 'amber' | 'rose' | 'blue' | 'purple' | 'slate';
}) {
  const cls = {
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15',
    amber: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/15',
    rose: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/15',
    blue: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/15',
    purple: 'bg-[#F3EDFF] text-[#5B21B6] ring-1 ring-[#702BE8]/15',
    slate: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300/60',
  }[tone];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cls}`}>
      {children}
    </span>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-3 flex gap-4">
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} className="h-3 flex-1 animate-pulse rounded bg-slate-200/80" />
        ))}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 px-4 py-3.5">
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="h-3.5 flex-1 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3EDFF] text-[#702BE8]">
        <Icon className="h-6 w-6" />
      </div>
      <p className="mt-3 text-sm font-black text-[#17183F]">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function DrawerModal({
  open,
  onClose,
  title,
  subtitle,
  width = 'max-w-2xl',
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[26px] border border-slate-200 bg-white shadow-2xl sm:rounded-2xl ${width}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-black text-[#17183F] truncate">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 pb-safe">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'تأكيد',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              tone === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-[#F3EDFF] text-[#702BE8]'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[#17183F]">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold text-white transition disabled:opacity-60 ${
              tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#702BE8] hover:bg-[#5B21B6]'
            }`}
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}

export function FileUploadButton({
  accessToken,
  kind,
  accept,
  label,
  onUploaded,
  onError,
}: {
  accessToken: string | null;
  kind: 'media' | 'deliverable';
  accept: string;
  label: string;
  onUploaded: (result: { url?: string; path: string }) => void;
  onError: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!accessToken) {
      onError('يتطلب الرفع تسجيل دخول إداري مع ربط Supabase Storage.');
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      const res = await fetch('/api/admin/uploads', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Requested-With': 'ZarnixStore',
        },
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        path?: string;
        error?: string;
      };
      if (!res.ok || !data.path) {
        onError(data.error || 'تعذر رفع الملف إلى Storage.');
        return;
      }
      onUploaded({ url: data.url, path: data.path });
    } catch {
      onError('تعذر الاتصال بالخادم أثناء رفع الملف.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={(e) => void handleChange(e)}
        className="hidden"
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
      >
        {uploading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#702BE8]" />
        ) : (
          <Upload className="h-3.5 w-3.5 text-[#702BE8]" />
        )}
        <span>{uploading ? 'جارٍ الرفع...' : label}</span>
      </button>
    </>
  );
}
