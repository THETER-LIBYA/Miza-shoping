import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import {
  isOnboardingRequiredByDefault,
  loadProductDeliveryConfigMap,
  saveProductDeliveryConfigEntry,
} from '@/lib/delivery-onboarding';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';

const safeUrlString = z
  .string()
  .max(600)
  .refine((v) => !v.trim() || isSafeRelativeOrHttpUrl(v), { message: 'الرابط غير صالح' });

const mediaItemSchema = z.object({
  media_type: z.enum(['image', 'video', 'logo']),
  url: safeUrlString.refine((v) => v.trim().length > 0),
  caption_ar: z.string().max(180).nullable().optional(),
});

const specItemSchema = z.object({
  spec_label: z.string().min(1).max(80),
  spec_value: z.string().min(1).max(160),
  icon_key: z.string().max(40).optional(),
});

const deliverableItemSchema = z.object({
  kind: z.enum(['feature', 'deliverable', 'highlight']),
  label_ar: z.string().min(1).max(180),
  icon_key: z.string().max(40).optional(),
});

const productSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(2).max(120).regex(/^[a-z0-9-]+$/),
  category_id: z.string().uuid().nullable().optional(),
  title_ar: z.string().min(2).max(160),
  subtitle_ar: z.string().max(180).default(''),
  short_description_ar: z.string().max(400).default(''),
  description_ar: z.string().max(4000).default(''),
  badge_label_ar: z.string().max(40).nullable().optional(),
  badge_tone: z.enum(['purple', 'green', 'gold', 'blue', 'violet']).optional(),
  delivery_type: z.enum(['full_source_package', 'installed_hosted', 'existing_live_project']),
  is_unique_asset: z.boolean().default(false),
  is_sold: z.boolean().default(false),
  allow_multiple_qty: z.boolean().default(false),
  instant_delivery: z.boolean().default(true),
  price_lyd: z.number().nonnegative(),
  original_price_lyd: z.number().nonnegative().nullable().optional(),
  thumbnail_url: safeUrlString.default(''),
  live_demo_url: safeUrlString.nullable().optional(),
  video_preview_url: safeUrlString.nullable().optional(),
  hosting_duration_months: z.number().int().positive().nullable().optional(),
  domain_included: z.boolean().default(false),
  renewal_included: z.boolean().default(false),
  license_summary_ar: z.string().max(600).nullable().optional(),
  transfer_checklist_ar: z.array(z.string().max(200)).optional(),
  is_featured: z.boolean().default(false),
  is_best_seller: z.boolean().default(false),
  is_published: z.boolean().default(false),
  is_archived: z.boolean().default(false),
  private_storage_path: z.string().max(500).nullable().optional(),
  install_guide_path: z.string().max(500).nullable().optional(),
  delivery_duration_ar: z.string().max(120).nullable().optional(),
  post_purchase_instructions_ar: z.string().max(2500).nullable().optional(),
  require_buyer_submission: z.boolean().optional(),
  allow_setup_choice: z.boolean().optional(),
  setup_price_lyd: z.number().nonnegative().max(100000).optional(),
  setup_title_ar: z.string().max(120).nullable().optional(),
  setup_duration_ar: z.string().max(120).nullable().optional(),
  download_title_ar: z.string().max(120).nullable().optional(),
  download_duration_ar: z.string().max(120).nullable().optional(),
  media: z.array(mediaItemSchema).optional(),
  specs: z.array(specItemSchema).optional(),
  deliverables_all: z.array(deliverableItemSchema).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;
  const [{ data, error }, deliveryConfigMap] = await Promise.all([
    auth.supabase
      .from('products')
      .select('*, product_media(*), product_specs(*), product_deliverables(*)')
      .order('created_at', { ascending: false }),
    loadProductDeliveryConfigMap(auth.supabase),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const sortByOrder = <T extends { sort_order?: number | null }>(arr?: T[] | null) =>
    [...(arr ?? [])].sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

  const items = (data ?? []).map((p) => {
    const cfg = deliveryConfigMap[p.id];
    return {
      ...p,
      delivery_duration_ar: cfg?.delivery_duration_ar ?? '',
      post_purchase_instructions_ar: cfg?.post_purchase_instructions_ar ?? '',
      require_buyer_submission:
        cfg?.require_buyer_submission ?? isOnboardingRequiredByDefault(p.delivery_type),
      allow_setup_choice: Boolean(cfg?.allow_setup_choice),
      setup_price_lyd: Number(cfg?.setup_price_lyd ?? 0),
      setup_title_ar: cfg?.setup_title_ar ?? '',
      setup_duration_ar: cfg?.setup_duration_ar ?? '',
      download_title_ar: cfg?.download_title_ar ?? '',
      download_duration_ar: cfg?.download_duration_ar ?? '',
      product_media: sortByOrder(p.product_media),
      product_specs: sortByOrder(p.product_specs),
      product_deliverables: sortByOrder(p.product_deliverables),
    };
  });

  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const parsed = productSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات المنتج غير مكتملة أو غير صالحة.' }, { status: 400 });
  }
  const {
    id: _ignore,
    media,
    specs,
    deliverables_all,
    delivery_duration_ar,
    post_purchase_instructions_ar,
    require_buyer_submission,
    allow_setup_choice,
    setup_price_lyd,
    setup_title_ar,
    setup_duration_ar,
    download_title_ar,
    download_duration_ar,
    ...payload
  } = parsed.data;
  void _ignore;

  const { data, error } = await auth.supabase
    .from('products')
    .insert({ ...payload, created_by: auth.userId })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const isExistingProject = data.delivery_type === 'existing_live_project';
  const normalizedAllowChoice = !isExistingProject && Boolean(allow_setup_choice);
  const normalizedDownloadDur =
    download_duration_ar?.trim() ||
    (data.delivery_type === 'full_source_package'
      ? data.instant_delivery
        ? 'تسليم فوري بعد الدفع'
        : 'خلال 24 ساعة عمل'
      : '');
  const normalizedDeliveryDur = isExistingProject
    ? delivery_duration_ar?.trim() || 'خلال 3 - 5 أيام عمل'
    : normalizedAllowChoice && data.delivery_type === 'full_source_package'
      ? normalizedDownloadDur
      : delivery_duration_ar?.trim() || '';

  await saveProductDeliveryConfigEntry(
    auth.supabase,
    data.id,
    {
      delivery_duration_ar: normalizedDeliveryDur,
      post_purchase_instructions_ar: post_purchase_instructions_ar ?? '',
      require_buyer_submission: isExistingProject
        ? true
        : (require_buyer_submission ?? isOnboardingRequiredByDefault(data.delivery_type)),
      allow_setup_choice: normalizedAllowChoice,
      setup_price_lyd: normalizedAllowChoice ? (setup_price_lyd ?? 0) : 0,
      setup_title_ar: normalizedAllowChoice ? (setup_title_ar ?? '') : '',
      setup_duration_ar: normalizedAllowChoice ? (setup_duration_ar ?? '') : '',
      download_title_ar: normalizedAllowChoice ? (download_title_ar ?? '') : '',
      download_duration_ar: normalizedAllowChoice ? normalizedDownloadDur : '',
    },
    auth.userId
  );

  if (media?.length) {
    const { error: mediaErr } = await auth.supabase.from('product_media').insert(
      media.map((m, idx) => ({
        product_id: data.id,
        media_type: m.media_type,
        url: m.url.trim(),
        caption_ar: m.caption_ar ?? null,
        sort_order: idx,
      }))
    );
    if (mediaErr) return NextResponse.json({ error: mediaErr.message }, { status: 400 });
  }
  if (specs?.length) {
    const { error: specErr } = await auth.supabase.from('product_specs').insert(
      specs.map((s, idx) => ({
        product_id: data.id,
        spec_label: s.spec_label,
        spec_value: s.spec_value,
        icon_key: s.icon_key ?? 'cpu',
        sort_order: idx,
      }))
    );
    if (specErr) return NextResponse.json({ error: specErr.message }, { status: 400 });
  }
  if (deliverables_all?.length) {
    const { error: delErr } = await auth.supabase.from('product_deliverables').insert(
      deliverables_all.map((d, idx) => ({
        product_id: data.id,
        kind: d.kind,
        label_ar: d.label_ar,
        icon_key: d.icon_key ?? 'check',
        sort_order: idx,
      }))
    );
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'product_created',
    target_table: 'products',
    target_id: data.id,
    after_state: { title_ar: data.title_ar, slug: data.slug, price_lyd: data.price_lyd },
  });
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof raw?.id === 'string' ? raw.id : '';
  if (!id) return NextResponse.json({ error: 'معرّف المنتج مطلوب.' }, { status: 400 });
  const parsed = productSchema.partial().safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'بيانات التعديل غير صالحة.' }, { status: 400 });
  const {
    id: _ignore,
    media,
    specs,
    deliverables_all,
    delivery_duration_ar,
    post_purchase_instructions_ar,
    require_buyer_submission,
    allow_setup_choice,
    setup_price_lyd,
    setup_title_ar,
    setup_duration_ar,
    download_title_ar,
    download_duration_ar,
    ...updates
  } = parsed.data;
  void _ignore;

  const { data, error } =
    Object.keys(updates).length > 0
      ? await auth.supabase.from('products').update(updates).eq('id', id).select().single()
      : await auth.supabase.from('products').select().eq('id', id).single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (
    delivery_duration_ar !== undefined ||
    post_purchase_instructions_ar !== undefined ||
    require_buyer_submission !== undefined ||
    allow_setup_choice !== undefined ||
    setup_price_lyd !== undefined ||
    setup_title_ar !== undefined ||
    setup_duration_ar !== undefined ||
    download_title_ar !== undefined ||
    download_duration_ar !== undefined
  ) {
    const isExistingProject = data?.delivery_type === 'existing_live_project';
    const nextAllowChoice = isExistingProject ? false : allow_setup_choice;
    const syncedDeliveryDur =
      nextAllowChoice && data?.delivery_type === 'full_source_package' && download_duration_ar
        ? download_duration_ar
        : delivery_duration_ar;

    await saveProductDeliveryConfigEntry(
      auth.supabase,
      id,
      {
        ...(syncedDeliveryDur !== undefined
          ? { delivery_duration_ar: syncedDeliveryDur ?? '' }
          : {}),
        ...(post_purchase_instructions_ar !== undefined
          ? { post_purchase_instructions_ar: post_purchase_instructions_ar ?? '' }
          : {}),
        ...(isExistingProject
          ? { require_buyer_submission: true }
          : require_buyer_submission !== undefined
            ? { require_buyer_submission }
            : {}),
        ...(nextAllowChoice !== undefined ? { allow_setup_choice: nextAllowChoice } : {}),
        ...(isExistingProject
          ? { setup_price_lyd: 0 }
          : setup_price_lyd !== undefined
            ? { setup_price_lyd }
            : {}),
        ...(setup_title_ar !== undefined ? { setup_title_ar: setup_title_ar ?? '' } : {}),
        ...(setup_duration_ar !== undefined
          ? { setup_duration_ar: setup_duration_ar ?? '' }
          : {}),
        ...(download_title_ar !== undefined
          ? { download_title_ar: download_title_ar ?? '' }
          : {}),
        ...(download_duration_ar !== undefined
          ? { download_duration_ar: download_duration_ar ?? '' }
          : {}),
      },
      auth.userId
    );
  }

  if (media !== undefined) {
    await auth.supabase.from('product_media').delete().eq('product_id', id);
    if (media.length > 0) {
      const { error: mediaErr } = await auth.supabase.from('product_media').insert(
        media.map((m, idx) => ({
          product_id: id,
          media_type: m.media_type,
          url: m.url.trim(),
          caption_ar: m.caption_ar ?? null,
          sort_order: idx,
        }))
      );
      if (mediaErr) return NextResponse.json({ error: mediaErr.message }, { status: 400 });
    }
  }
  if (specs !== undefined) {
    await auth.supabase.from('product_specs').delete().eq('product_id', id);
    if (specs.length > 0) {
      const { error: specErr } = await auth.supabase.from('product_specs').insert(
        specs.map((s, idx) => ({
          product_id: id,
          spec_label: s.spec_label,
          spec_value: s.spec_value,
          icon_key: s.icon_key ?? 'cpu',
          sort_order: idx,
        }))
      );
      if (specErr) return NextResponse.json({ error: specErr.message }, { status: 400 });
    }
  }
  if (deliverables_all !== undefined) {
    await auth.supabase.from('product_deliverables').delete().eq('product_id', id);
    if (deliverables_all.length > 0) {
      const { error: delErr } = await auth.supabase.from('product_deliverables').insert(
        deliverables_all.map((d, idx) => ({
          product_id: id,
          kind: d.kind,
          label_ar: d.label_ar,
          icon_key: d.icon_key ?? 'check',
          sort_order: idx,
        }))
      );
      if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
    }
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'product_updated',
    target_table: 'products',
    target_id: id,
    after_state: updates,
  });
  return NextResponse.json({ item: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  const restore = req.nextUrl.searchParams.get('restore') === '1';
  if (!id) return NextResponse.json({ error: 'معرّف المنتج مطلوب.' }, { status: 400 });

  const { error } = await auth.supabase
    .from('products')
    .update(restore ? { is_archived: false } : { is_archived: true, is_published: false })
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: restore ? 'product_restored' : 'product_archived',
    target_table: 'products',
    target_id: id,
  });
  return NextResponse.json({ ok: true });
}
