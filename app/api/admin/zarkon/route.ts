import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import {
  ZARKON_PAGE_SETTING_KEY,
  loadZarkonPageContent,
  normalizeZarkonPageContent,
} from '@/lib/zarkon-page';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const content = await loadZarkonPageContent(auth.supabase);
  return NextResponse.json({ content }, { headers: { 'Cache-Control': 'no-store' } });
}

const serviceSchema = z.object({
  index: z.string().max(10).optional(),
  title: z.string().trim().min(2).max(140),
  summary: z.string().trim().max(500),
  deliverables: z.string().trim().max(200),
  featured: z.boolean().optional().default(false),
});

const processSchema = z.object({
  step: z.string().max(10).optional(),
  title: z.string().trim().min(2).max(120),
  desc: z.string().trim().max(400),
});

const contentSchema = z.object({
  showInHome: z.boolean().optional().default(true),
  showInFooter: z.boolean().optional().default(true),
  brandEn: z.string().trim().min(1).max(40),
  nameAr: z.string().trim().min(2).max(120),
  storeNameAr: z.string().trim().min(2).max(120),
  foundedYear: z.number().int().min(1990).max(2100),
  cityAr: z.string().trim().min(2).max(80),
  streetAr: z.string().trim().max(120),
  landmarkAr: z.string().trim().max(120),
  addressAr: z.string().trim().min(3).max(220),
  phoneDisplay: z.string().trim().min(5).max(40),
  whatsappDigits: z.string().trim().min(5).max(25),
  email: z.string().trim().email().max(120),
  workingHoursAr: z.string().trim().max(120),
  mapsHref: z.string().trim().max(600),
  taglineAr: z.string().trim().min(4).max(280),
  heroBodyAr: z.string().trim().min(10).max(550),
  officeImage: z.string().trim().max(600),
  deskImage: z.string().trim().max(600),
  aboutSubtitleAr: z.string().trim().max(200),
  aboutParagraph1Ar: z.string().trim().min(10).max(900),
  aboutParagraph2Ar: z.string().trim().max(900),
  servicesSubtitleAr: z.string().trim().max(300),
  processSubtitleAr: z.string().trim().max(300),
  bridgeEyebrowAr: z.string().trim().max(160),
  bridgeTitleAr: z.string().trim().max(200),
  bridgeBodyAr: z.string().trim().max(500),
  services: z.array(serviceSchema).min(1).max(12),
  process: z.array(processSchema).min(1).max(8),
  projectTypes: z.array(z.string().trim().min(2).max(120)).min(1).max(20),
});

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const parsed = contentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'تأكد من تعبئة الحقول المطلوبة بشكل صحيح (بما فيها البريد الإلكتروني وخدمة واحدة على الأقل).' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const normalized = normalizeZarkonPageContent({
    ...parsed.data,
    updated_at: nowIso,
  });

  const { error } = await auth.supabase.from('app_settings').upsert(
    {
      key: ZARKON_PAGE_SETTING_KEY,
      value: normalized,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'zarkon_page_updated',
    target_table: 'app_settings',
    target_id: ZARKON_PAGE_SETTING_KEY,
    after_state: {
      nameAr: normalized.nameAr,
      servicesCount: normalized.services.length,
      showInHome: normalized.showInHome,
      showInFooter: normalized.showInFooter,
    },
  });

  revalidatePath('/zarkon');
  revalidatePath('/');

  return NextResponse.json({ ok: true, content: normalized });
}
