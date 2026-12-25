import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PUBLIC_MEDIA_BUCKET = 'product-media-public';
const PRIVATE_DELIVERABLES_BUCKET = 'product-deliverables';

const PUBLIC_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const PUBLIC_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const PRIVATE_PACKAGE_EXTS = ['.zip', '.rar', '.7z', '.tar', '.gz', '.pdf'];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DELIVERABLE_BYTES = 50 * 1024 * 1024;

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.pdf': 'application/pdf',
};

const signRequestSchema = z.object({
  action: z.literal('sign'),
  kind: z.enum(['media', 'deliverable']).default('media'),
  filename: z.string().min(1).max(240),
  contentType: z.string().max(120).optional().default(''),
  size: z.number().int().positive().max(MAX_DELIVERABLE_BYTES + 1),
});

const confirmRequestSchema = z.object({
  action: z.literal('confirm'),
  kind: z.enum(['media', 'deliverable']).default('media'),
  path: z.string().min(3).max(320),
});

function sanitizeFilename(rawName: string, kind: 'media' | 'deliverable'): {
  safeBase: string;
  ext: string;
} {
  const leaf = rawName.split(/[/\\]/).pop() || '';
  const cleaned = leaf
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  const extMatch = cleaned.match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';
  const stemRaw = ext ? cleaned.slice(0, -ext.length) : cleaned;
  const stem = stemRaw.replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  const fallbackStem = kind === 'deliverable' ? 'package' : 'image';
  const finalStem = (stem || fallbackStem).slice(0, 80);
  return {
    safeBase: `${finalStem}${ext}`,
    ext,
  };
}

function resolveMimeType(rawType: string, ext: string, kind: 'media' | 'deliverable'): string {
  const normalized = rawType.trim().toLowerCase().split(';')[0] ?? '';
  if (kind === 'media') {
    if (PUBLIC_IMAGE_TYPES.includes(normalized)) return normalized;
    return EXT_MIME_MAP[ext] || 'image/jpeg';
  }
  if (ext === '.zip') return 'application/zip';
  if (normalized && normalized !== 'application/octet-stream') return normalized;
  return EXT_MIME_MAP[ext] || 'application/octet-stream';
}

function formatStorageErrorArabic(rawMessage: string, kind: 'media' | 'deliverable'): string {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();

  if (lower.includes('bucket not found')) {
    return kind === 'deliverable'
      ? 'حاوية التخزين الخاصة (product-deliverables) غير موجودة في Supabase Storage.'
      : 'حاوية صور المنتجات (product-media-public) غير موجودة في Supabase Storage.';
  }
  if (lower.includes('exceeded the maximum allowed size') || lower.includes('payload too large') || lower.includes('entity too large')) {
    return kind === 'deliverable'
      ? 'حجم الملف يتجاوز الحد المسموح به في Supabase Storage (الحد الأقصى 50 ميجابايت في الخطة المجانية).'
      : 'حجم الصورة يتجاوز الحد المسموح به (5 ميجابايت).';
  }
  if (lower.includes('mime type') && lower.includes('not supported')) {
    return `نوع الملف غير مسموح في إعدادات حاوية Supabase Storage (${msg}).`;
  }
  if (lower.includes('already exists')) {
    return 'يوجد ملف بنفس الاسم مسبقاً، أعد المحاولة.';
  }
  if (lower.includes('row-level security') || lower.includes('unauthorized') || lower.includes('signature verification')) {
    return `صلاحية التخزين غير مكتملة أو مفتاح الخدمة غير مطابق (${msg}).`;
  }
  return msg || 'تعذر رفع الملف إلى Storage.';
}

function isBucketMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('bucket not found') || lower.includes('no such bucket');
}

function isMimeRestrictionError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('mime type') && lower.includes('not supported');
}

async function ensureStorageBucket(
  supabase: SupabaseClient,
  kind: 'media' | 'deliverable'
): Promise<{ ok: true } | { ok: false; error: string }> {
  const bucket = kind === 'deliverable' ? PRIVATE_DELIVERABLES_BUCKET : PUBLIC_MEDIA_BUCKET;
  const isPublic = kind === 'media';
  const fileSizeLimit = kind === 'deliverable' ? MAX_DELIVERABLE_BYTES : MAX_IMAGE_BYTES;

  const { data: existing, error: getErr } = await supabase.storage.getBucket(bucket);
  if (!getErr && existing) {
    return { ok: true };
  }

  const getMsg = getErr?.message ?? '';
  if (getErr && !isBucketMissingError(getMsg) && !getMsg.toLowerCase().includes('not found')) {
    // Non-missing error (e.g. network or auth) — still attempt to surface clearly if subsequent op fails
    return { ok: true };
  }

  const { error: createErr } = await supabase.storage.createBucket(bucket, {
    public: isPublic,
    fileSizeLimit,
    ...(isPublic ? { allowedMimeTypes: PUBLIC_IMAGE_TYPES } : {}),
  });

  if (createErr && !createErr.message.toLowerCase().includes('already exists')) {
    return { ok: false, error: formatStorageErrorArabic(createErr.message, kind) };
  }
  return { ok: true };
}

function validateFileSpec(
  kind: 'media' | 'deliverable',
  filename: string,
  contentType: string,
  size: number
):
  | { ok: true; bucket: string; path: string; mimeType: string }
  | { ok: false; error: string } {
  const maxSize = kind === 'deliverable' ? MAX_DELIVERABLE_BYTES : MAX_IMAGE_BYTES;
  if (size <= 0) {
    return { ok: false, error: 'الملف المختار فارغ.' };
  }
  if (size > maxSize) {
    return {
      ok: false,
      error:
        kind === 'deliverable'
          ? 'الحد الأقصى لملف التسليم 50 ميجابايت.'
          : 'الحد الأقصى للصورة 5 ميجابايت.',
    };
  }

  const { safeBase, ext } = sanitizeFilename(filename, kind);
  const mimeType = resolveMimeType(contentType, ext, kind);

  if (kind === 'media') {
    if (!PUBLIC_IMAGE_EXTS.includes(ext) || !PUBLIC_IMAGE_TYPES.includes(mimeType)) {
      return { ok: false, error: 'صيغة الصورة غير مدعومة (JPG, PNG, WebP, GIF فقط).' };
    }
    return {
      ok: true,
      bucket: PUBLIC_MEDIA_BUCKET,
      path: `admin/${Date.now()}-${safeBase}`,
      mimeType,
    };
  }

  if (!PRIVATE_PACKAGE_EXTS.includes(ext)) {
    return { ok: false, error: 'صيغة الحزمة غير مدعومة (ZIP, RAR, 7Z, TAR, GZ, PDF فقط).' };
  }
  return {
    ok: true,
    bucket: PRIVATE_DELIVERABLES_BUCKET,
    path: `packages/${Date.now()}-${safeBase}`,
    mimeType,
  };
}

function isSafeStoragePath(path: string, kind: 'media' | 'deliverable'): boolean {
  const prefix = kind === 'deliverable' ? 'packages/' : 'admin/';
  if (!path.startsWith(prefix)) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('//')) return false;
  return /^[a-zA-Z0-9._/-]+$/.test(path);
}

async function handleJsonRequest(req: NextRequest): Promise<NextResponse> {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const action =
    rawBody && typeof rawBody === 'object' ? (rawBody as { action?: unknown }).action : undefined;

  if (action === 'sign') {
    const parsed = signRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'بيانات الملف غير صالحة أو حجمه يتجاوز 50 ميجابايت.' },
        { status: 400 }
      );
    }

    const { kind, filename, contentType, size } = parsed.data;
    const spec = validateFileSpec(kind, filename, contentType, size);
    if (!spec.ok) {
      return NextResponse.json({ error: spec.error }, { status: 400 });
    }

    const bucketReady = await ensureStorageBucket(auth.supabase, kind);
    if (!bucketReady.ok) {
      return NextResponse.json({ error: bucketReady.error }, { status: 500 });
    }

    let { data: signed, error: signErr } = await auth.supabase.storage
      .from(spec.bucket)
      .createSignedUploadUrl(spec.path, { upsert: false });

    if (signErr && isBucketMissingError(signErr.message)) {
      const retryBucket = await ensureStorageBucket(auth.supabase, kind);
      if (retryBucket.ok) {
        const retry = await auth.supabase.storage
          .from(spec.bucket)
          .createSignedUploadUrl(spec.path, { upsert: false });
        signed = retry.data;
        signErr = retry.error;
      }
    }

    if (signErr || !signed?.signedUrl || !signed?.token) {
      return NextResponse.json(
        { error: formatStorageErrorArabic(signErr?.message || 'تعذر إنشاء رابط الرفع المؤقت.', kind) },
        { status: 400 }
      );
    }

    const publicUrl =
      kind === 'media'
        ? auth.supabase.storage.from(spec.bucket).getPublicUrl(spec.path).data.publicUrl
        : undefined;

    return NextResponse.json({
      mode: 'signed',
      bucket: spec.bucket,
      path: signed.path || spec.path,
      signedUrl: signed.signedUrl,
      token: signed.token,
      contentType: spec.mimeType,
      ...(publicUrl ? { publicUrl } : {}),
    });
  }

  if (action === 'confirm') {
    const parsed = confirmRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'مسار الملف غير صالح.' }, { status: 400 });
    }
    const { kind, path } = parsed.data;
    if (!isSafeStoragePath(path, kind)) {
      return NextResponse.json({ error: 'مسار الملف غير مصرح به.' }, { status: 400 });
    }

    const bucket = kind === 'deliverable' ? PRIVATE_DELIVERABLES_BUCKET : PUBLIC_MEDIA_BUCKET;
    const slashIdx = path.lastIndexOf('/');
    const folder = path.slice(0, slashIdx);
    const name = path.slice(slashIdx + 1);

    const { data: listed, error: listErr } = await auth.supabase.storage
      .from(bucket)
      .list(folder, { limit: 10, search: name });

    if (listErr) {
      return NextResponse.json(
        { error: formatStorageErrorArabic(listErr.message, kind) },
        { status: 400 }
      );
    }

    const found = (listed ?? []).some((item) => item.name === name);
    if (!found) {
      return NextResponse.json(
        { error: 'لم يكتمل حفظ الملف في Supabase Storage. أعد المحاولة.' },
        { status: 404 }
      );
    }

    await writeAuditLog(auth.supabase, {
      actor_id: auth.userId,
      action: kind === 'deliverable' ? 'deliverable_uploaded' : 'media_uploaded',
      target_table: `storage.${bucket}`,
      target_id: path,
    });

    if (kind === 'media') {
      const { data: pub } = auth.supabase.storage.from(bucket).getPublicUrl(path);
      return NextResponse.json({ path, url: pub.publicUrl });
    }
    return NextResponse.json({ path });
  }

  return NextResponse.json({ error: 'نوع العملية غير مدعوم.' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    return handleJsonRequest(req);
  }

  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'بيانات الملف غير صالحة أو حجمه يتجاوز حد الخادم.' }, { status: 400 });
  }

  const file = formData.get('file');
  const kindRaw = String(formData.get('kind') || 'media');
  const kind: 'media' | 'deliverable' = kindRaw === 'deliverable' ? 'deliverable' : 'media';

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'لم يتم إرفاق أي ملف.' }, { status: 400 });
  }

  const spec = validateFileSpec(kind, file.name, file.type, file.size);
  if (!spec.ok) {
    return NextResponse.json({ error: spec.error }, { status: 400 });
  }

  const bucketReady = await ensureStorageBucket(auth.supabase, kind);
  if (!bucketReady.ok) {
    return NextResponse.json({ error: bucketReady.error }, { status: 500 });
  }

  const bytes = await file.arrayBuffer();
  let uploadResult = await auth.supabase.storage
    .from(spec.bucket)
    .upload(spec.path, bytes, { contentType: spec.mimeType, upsert: false });

  if (uploadResult.error && isBucketMissingError(uploadResult.error.message)) {
    const retryBucket = await ensureStorageBucket(auth.supabase, kind);
    if (retryBucket.ok) {
      uploadResult = await auth.supabase.storage
        .from(spec.bucket)
        .upload(spec.path, bytes, { contentType: spec.mimeType, upsert: false });
    }
  } else if (
    uploadResult.error &&
    kind === 'deliverable' &&
    isMimeRestrictionError(uploadResult.error.message)
  ) {
    // Relax restrictive MIME filter on the private admin-only deliverables bucket and retry once
    await auth.supabase.storage.updateBucket(PRIVATE_DELIVERABLES_BUCKET, {
      public: false,
      fileSizeLimit: MAX_DELIVERABLE_BYTES,
      allowedMimeTypes: undefined,
    });
    uploadResult = await auth.supabase.storage
      .from(spec.bucket)
      .upload(spec.path, bytes, { contentType: spec.mimeType, upsert: false });
  }

  if (uploadResult.error) {
    return NextResponse.json(
      { error: formatStorageErrorArabic(uploadResult.error.message, kind) },
      { status: 400 }
    );
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: kind === 'deliverable' ? 'deliverable_uploaded' : 'media_uploaded',
    target_table: `storage.${spec.bucket}`,
    target_id: spec.path,
  });

  if (kind === 'media') {
    const { data: pub } = auth.supabase.storage.from(spec.bucket).getPublicUrl(spec.path);
    return NextResponse.json({ url: pub.publicUrl, path: spec.path });
  }
  return NextResponse.json({ path: spec.path });
}
