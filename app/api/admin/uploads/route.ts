import { NextRequest, NextResponse } from 'next/server';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

const PUBLIC_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const PUBLIC_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const PRIVATE_PACKAGE_EXTS = ['.zip', '.rar', '.7z', '.tar', '.gz', '.pdf'];

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'بيانات الملف غير صالحة.' }, { status: 400 });
  }

  const file = formData.get('file');
  const bucketKind = String(formData.get('kind') || 'media'); // 'media' | 'deliverable'

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'لم يتم إرفاق أي ملف.' }, { status: 400 });
  }

  const maxSize = bucketKind === 'deliverable' ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
  if (file.size > maxSize) {
    return NextResponse.json(
      {
        error:
          bucketKind === 'deliverable'
            ? 'الحد الأقصى لملف التسليم 50 ميجابايت.'
            : 'الحد الأقصى للصورة 5 ميجابايت.',
      },
      { status: 400 }
    );
  }

  const safeBase = file.name
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-');
  const extMatch = safeBase.match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';

  if (bucketKind === 'media') {
    if (!PUBLIC_IMAGE_TYPES.includes(file.type) || !PUBLIC_IMAGE_EXTS.includes(ext)) {
      return NextResponse.json(
        { error: 'صيغة الصورة غير مدعومة (JPG, PNG, WebP, GIF فقط).' },
        { status: 400 }
      );
    }
    const path = `admin/${Date.now()}-${safeBase}`;
    const bytes = await file.arrayBuffer();
    const { error } = await auth.supabase.storage
      .from('product-media-public')
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const { data: pub } = auth.supabase.storage.from('product-media-public').getPublicUrl(path);
    await writeAuditLog(auth.supabase, {
      actor_id: auth.userId,
      action: 'media_uploaded',
      target_table: 'storage.product-media-public',
      target_id: path,
    });
    return NextResponse.json({ url: pub.publicUrl, path });
  }

  if (!PRIVATE_PACKAGE_EXTS.includes(ext)) {
    return NextResponse.json(
      { error: 'صيغة الحزمة غير مدعومة (ZIP, RAR, 7Z, TAR, GZ, PDF فقط).' },
      { status: 400 }
    );
  }
  const path = `packages/${Date.now()}-${safeBase}`;
  const bytes = await file.arrayBuffer();
  const { error } = await auth.supabase.storage
    .from('product-deliverables')
    .upload(path, bytes, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'deliverable_uploaded',
    target_table: 'storage.product-deliverables',
    target_id: path,
  });
  return NextResponse.json({ path });
}
