import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { requireStaff } from '@/lib/admin-auth';
import type { DeliveryType } from '@/types/zarnix';

export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  brief: z.string().trim().min(5, 'اكتب وصفاً مختصراً لا يقل عن 5 أحرف.').max(2500),
  preferred_duration_ar: z.string().trim().max(80).optional().default(''),
  preferred_price_lyd: z.number().min(0).max(500000).nullable().optional(),
  categories: z
    .array(
      z.object({
        id: z.string().max(120),
        name_ar: z.string().max(120),
      })
    )
    .max(50)
    .optional()
    .default([]),
});

const PRODUCT_DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    title_ar: { type: 'string', description: 'اسم المنتج التسويقي الجذاب بالعربية (3 إلى 7 كلمات).' },
    subtitle_ar: { type: 'string', description: 'عنوان فرعي احترافي موجز بالعربية.' },
    slug: { type: 'string', description: 'رابط إنجليزي قصير بصيغة kebab-case بدون مسافات مثل perfume-store-pro.' },
    category_id: { type: 'string', description: 'معرف التصنيف الأنسب من القائمة المرسلة إن وجد، أو نص فارغ.' },
    badge_label_ar: { type: 'string', description: 'شارة قصيرة من كلمتين مثل: جاهز للتنفيذ أو الأكثر طلباً أو تسليم سريع.' },
    badge_tone: { type: 'string', enum: ['purple', 'green', 'gold', 'blue', 'violet'] },
    short_description_ar: { type: 'string', description: 'وصف قصير متوافق مع السيو (70 إلى 155 حرفاً) يظهر في بطاقة المنتج.' },
    description_ar: { type: 'string', description: 'وصف تسويقي شامل ومقنع بالعربية مقسم إلى فقرات واضحة يشرح الفائدة وطريقة العمل.' },
    delivery_type: { type: 'string', enum: ['full_source_package', 'installed_hosted', 'existing_live_project'] },
    price_lyd: { type: 'number', description: 'السعر المقترح بالدينار الليبي (LYD).' },
    original_price_lyd: { type: 'number', description: 'السعر قبل الخصم بالدينار الليبي أعلى من السعر الحالي بنسبة 15-30%، أو 0 إذا لا يوجد خصم.' },
    hosting_duration_months: { type: 'number', description: 'عدد أشهر الاستضافة المشمولة (مثلاً 12 للمتاجر والمواقع المركّبة، أو 0).' },
    domain_included: { type: 'boolean' },
    renewal_included: { type: 'boolean' },
    delivery_duration_ar: { type: 'string', description: 'مدة التسليم المتوقعة بالعربية مثل: خلال 3 أيام عمل أو خلال أسبوع عمل.' },
    instant_delivery: { type: 'boolean' },
    is_unique_asset: { type: 'boolean' },
    allow_multiple_qty: { type: 'boolean' },
    is_featured: { type: 'boolean' },
    is_best_seller: { type: 'boolean' },
    require_buyer_submission: { type: 'boolean' },
    post_purchase_instructions_ar: {
      type: 'string',
      description: 'تعليمات مرقمة واضحة للعميل بعد الدفع (إنشاء حساب Gmail جديد، اسم الدومين، الشعار، الألوان، بيانات التواصل).',
    },
    license_summary_ar: { type: 'string', description: 'ملخص ترخيص الاستخدام بالعربية.' },
    transfer_checklist_ar: {
      type: 'array',
      items: { type: 'string' },
      description: 'قائمة من 4 إلى 6 خطوات تسليم أو نقل ملكية.',
    },
    specs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          spec_label: { type: 'string' },
          spec_value: { type: 'string' },
        },
        required: ['spec_label', 'spec_value'],
      },
      description: 'من 5 إلى 8 مواصفات تقنية (مثل الواجهة، لوحة التحكم، قاعدة البيانات، الدفع، التوافق، اللغة، الدعم).',
    },
    deliverables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['deliverable', 'feature', 'highlight'] },
          label_ar: { type: 'string' },
        },
        required: ['kind', 'label_ar'],
      },
      description: 'من 8 إلى 12 عنصراً متنوعاً بين deliverable (مخرجات التسليم)، feature (المميزات)، وhighlight (نقاط سريعة).',
    },
  },
  required: [
    'title_ar',
    'subtitle_ar',
    'slug',
    'badge_label_ar',
    'badge_tone',
    'short_description_ar',
    'description_ar',
    'delivery_type',
    'price_lyd',
    'delivery_duration_ar',
    'require_buyer_submission',
    'post_purchase_instructions_ar',
    'license_summary_ar',
    'transfer_checklist_ar',
    'specs',
    'deliverables',
  ],
};

function cleanSlug(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const cleaned = s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (cleaned.length >= 3) return cleaned;
  return `miza-project-${Math.random().toString(36).slice(2, 6)}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'يرجى كتابة وصف مختصر للمنتج.' },
      { status: 400 }
    );
  }

  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير مفعّل على الخادم. أضفه في إعدادات البيئة (Settings > Secrets) ثم أعد المحاولة.',
      },
      { status: 503 }
    );
  }

  const { brief, preferred_duration_ar, preferred_price_lyd, categories } = parsed.data;
  const allowedCategoryIds = new Set(categories.map((c) => c.id));
  const categoryListText =
    categories.length > 0
      ? categories.map((c) => `- id: "${c.id}" | name: "${c.name_ar}"`).join('\n')
      : 'لا توجد تصنيفات متاحة (أعد category_id نصاً فارغاً).';

  const systemInstruction = `أنت مدير منتجات وخبير تسويق رقمي ومعماري برمجيات أول في شركة زاركون لتقنية المعلومات (ZARKON) التي تشغّل متجر MIZA - ميزا شوب في ليبيا.
مهمتك: تحليل وصف مختصر من مدير المتجر وتعبئة جميع حقول بطاقة المنتج الرقمي باللغة العربية الاحترافية المقنعة والواضحة والمناسبة للسوق الليبي.

القواعد المهمة:
1. الأسعار بالدينار الليبي (LYD) وبواقعية للسوق الليبي. إذا حدد المدير سعراً مفضلاً، التزم به واجعل original_price_lyd أعلى منه بنسبة 15% إلى 25% أو 0.
2. إذا ذكر المدير مدة تنفيذ (مثل 3 أيام أو أسبوع أو أسبوعين)، اجعل delivery_duration_ar مطابقاً لها، واضبط delivery_type على "installed_hosted" (مركب على استضافة) أو "full_source_package" إذا طلب كوداً مصدرياً فورياً، واضبط instant_delivery على false طالما هناك مدة تنفيذ.
3. للمنتجات التي تتطلب تجهيزاً أو استضافة أو دومين (delivery_type = installed_hosted أو existing_live_project): اضبط require_buyer_submission على true، واكتب post_purchase_instructions_ar بخطوات مرقمة عملية (مثل إنشاء حساب Gmail جديد مخصص للمشروع، كتابة اسم الدومين المقترح، إرسال الشعار والألوان وبيانات التواصل).
4. اختر category_id بدقة من قائمة التصنيفات المتاحة فقط.
5. اكتب short_description_ar متوافقاً مع SEO (70 إلى 155 حرفاً).
6. أضف 5 إلى 8 مواصفات تقنية دقيقة (specs)، و8 إلى 12 بنداً متنوعاً بين deliverable وfeature وhighlight (deliverables).
7. يجب أن يكون slug بالإنجليزية بصيغة kebab-case قصيرة ومعبّرة.`;

  const userPrompt = [
    `وصف المنتج المختصر من المدير:\n${brief}`,
    preferred_duration_ar ? `مدة التسليم المفضلة: ${preferred_duration_ar}` : '',
    typeof preferred_price_lyd === 'number' && preferred_price_lyd > 0
      ? `السعر المقترح من المدير (LYD): ${preferred_price_lyd}`
      : '',
    `التصنيفات المتاحة في المتجر:\n${categoryListText}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: userPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PRODUCT_DRAFT_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'لم يرجع نموذج الذكاء الاصطناعي بيانات كافية. حاول توضيح الوصف أكثر.' },
        { status: 502 }
      );
    }

    let rawJson: Record<string, unknown>;
    try {
      rawJson = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: 'تعذر قراءة الاستجابة المنظمة من الذكاء الاصطناعي. أعد المحاولة.' },
        { status: 502 }
      );
    }

    const validDeliveryTypes: DeliveryType[] = [
      'full_source_package',
      'installed_hosted',
      'existing_live_project',
    ];
    const deliveryType = validDeliveryTypes.includes(rawJson.delivery_type as DeliveryType)
      ? (rawJson.delivery_type as DeliveryType)
      : 'installed_hosted';

    const validBadgeTones = ['purple', 'green', 'gold', 'blue', 'violet'] as const;
    const badgeTone = validBadgeTones.includes(rawJson.badge_tone as (typeof validBadgeTones)[number])
      ? (rawJson.badge_tone as (typeof validBadgeTones)[number])
      : 'purple';

    const rawCatId = typeof rawJson.category_id === 'string' ? rawJson.category_id.trim() : '';
    const categoryId = allowedCategoryIds.has(rawCatId) ? rawCatId : '';

    const rawPrice = Number(rawJson.price_lyd);
    const priceLyd =
      typeof preferred_price_lyd === 'number' && preferred_price_lyd > 0
        ? Math.round(preferred_price_lyd)
        : Number.isFinite(rawPrice) && rawPrice > 0
          ? Math.round(rawPrice)
          : 500;

    const rawOrigPrice = Number(rawJson.original_price_lyd);
    const originalPriceLyd =
      Number.isFinite(rawOrigPrice) && rawOrigPrice > priceLyd ? Math.round(rawOrigPrice) : null;

    const rawHosting = Number(rawJson.hosting_duration_months);
    const hostingDurationMonths =
      Number.isFinite(rawHosting) && rawHosting >= 1 ? Math.min(60, Math.round(rawHosting)) : null;

    const transferChecklist = Array.isArray(rawJson.transfer_checklist_ar)
      ? rawJson.transfer_checklist_ar
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 200))
          .slice(0, 10)
      : [];

    const specs = Array.isArray(rawJson.specs)
      ? rawJson.specs
          .filter((x): x is { spec_label?: unknown; spec_value?: unknown } => Boolean(x && typeof x === 'object'))
          .map((s) => ({
            spec_label: String(s.spec_label ?? '').trim().slice(0, 80),
            spec_value: String(s.spec_value ?? '').trim().slice(0, 140),
          }))
          .filter((s) => s.spec_label && s.spec_value)
          .slice(0, 12)
      : [];

    const validKinds = ['deliverable', 'feature', 'highlight'] as const;
    const deliverables = Array.isArray(rawJson.deliverables)
      ? rawJson.deliverables
          .filter((x): x is { kind?: unknown; label_ar?: unknown } => Boolean(x && typeof x === 'object'))
          .map((d) => ({
            kind: validKinds.includes(d.kind as (typeof validKinds)[number])
              ? (d.kind as (typeof validKinds)[number])
              : 'feature',
            label_ar: String(d.label_ar ?? '').trim().slice(0, 180),
            icon_key: 'check',
          }))
          .filter((d) => d.label_ar)
          .slice(0, 16)
      : [];

    const draft = {
      title_ar: String(rawJson.title_ar ?? '').trim().slice(0, 120),
      subtitle_ar: String(rawJson.subtitle_ar ?? '').trim().slice(0, 160),
      slug: cleanSlug(rawJson.slug),
      category_id: categoryId,
      badge_label_ar: String(rawJson.badge_label_ar ?? '').trim().slice(0, 40),
      badge_tone: badgeTone,
      short_description_ar: String(rawJson.short_description_ar ?? '').trim().slice(0, 260),
      description_ar: String(rawJson.description_ar ?? '').trim().slice(0, 4000),
      delivery_type: deliveryType,
      price_lyd: priceLyd,
      original_price_lyd: originalPriceLyd,
      hosting_duration_months: hostingDurationMonths,
      domain_included: Boolean(rawJson.domain_included),
      renewal_included: Boolean(rawJson.renewal_included),
      delivery_duration_ar:
        preferred_duration_ar || String(rawJson.delivery_duration_ar ?? '').trim().slice(0, 80),
      instant_delivery: deliveryType === 'full_source_package' ? Boolean(rawJson.instant_delivery) : false,
      is_unique_asset: deliveryType === 'existing_live_project' ? true : Boolean(rawJson.is_unique_asset),
      allow_multiple_qty:
        deliveryType === 'existing_live_project' ? false : Boolean(rawJson.allow_multiple_qty),
      is_featured: Boolean(rawJson.is_featured),
      is_best_seller: Boolean(rawJson.is_best_seller),
      require_buyer_submission:
        typeof rawJson.require_buyer_submission === 'boolean'
          ? rawJson.require_buyer_submission
          : deliveryType !== 'full_source_package',
      post_purchase_instructions_ar: String(rawJson.post_purchase_instructions_ar ?? '')
        .trim()
        .slice(0, 2000),
      license_summary_ar: String(rawJson.license_summary_ar ?? '').trim().slice(0, 300),
      transfer_checklist_ar: transferChecklist,
      specs,
      deliverables,
    };

    return NextResponse.json({ ok: true, draft }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 500;
    const message = err instanceof Error ? err.message : '';

    if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
      return NextResponse.json(
        { error: 'مفتاح GEMINI_API_KEY غير صالح أو يفتقر للصلاحية. راجع Settings > Secrets.' },
        { status: 403 }
      );
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
      return NextResponse.json(
        { error: 'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. انتظر قليلاً وأعد المحاولة.' },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: 'تعذر توليد تفاصيل المنتج بالذكاء الاصطناعي حالياً. حاول مرة أخرى.' },
      { status: 502 }
    );
  }
}
