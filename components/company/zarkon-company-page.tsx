'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShoppingBag,
} from 'lucide-react';
import {
  DEFAULT_ZARKON_PAGE_CONTENT,
  buildPhoneHref,
  buildWhatsappHref,
  type ZarkonPageContent,
} from '@/lib/zarkon-page';

export function ZarkonCompanyPage({
  content = DEFAULT_ZARKON_PAGE_CONTENT,
}: {
  content?: ZarkonPageContent;
}) {
  const phoneHref = buildPhoneHref(content.phoneDisplay);
  const whatsappHref = buildWhatsappHref(content.whatsappDigits);
  const emailHref = `mailto:${content.email}`;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [projectType, setProjectType] = useState<string>(content.projectTypes[0] ?? '');
  const [details, setDetails] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [officeImgError, setOfficeImgError] = useState(false);
  const [deskImgError, setDeskImgError] = useState(false);

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanDetails = details.trim();

    if (cleanName.length < 2) {
      setErrorMsg('يرجى إدخال اسمك الكامل.');
      return;
    }
    const digitsOnly = cleanPhone.replace(/\D/g, '');
    if (digitsOnly.length < 9 || digitsOnly.length > 15) {
      setErrorMsg('يرجى إدخال رقم هاتف صحيح للتواصل معك.');
      return;
    }
    if (cleanDetails.length < 10) {
      setErrorMsg('يرجى كتابة نبذة مختصرة عن مشروعك (10 أحرف على الأقل).');
      return;
    }

    setErrorMsg(null);
    const formatted = [
      `طلب مشروع جديد — ${content.brandEn}`,
      `الاسم: ${cleanName}`,
      `رقم الهاتف: ${cleanPhone}`,
      `نوع الخدمة: ${projectType}`,
      `التفاصيل: ${cleanDetails}`,
    ].join('\n');

    setSubmittedMessage(formatted);
  };

  const whatsappInquiryUrl = submittedMessage
    ? `${whatsappHref}?text=${encodeURIComponent(submittedMessage)}`
    : `${whatsappHref}?text=${encodeURIComponent(
        `السلام عليكم، أرغب في الاستفسار عن خدمات ${content.nameAr}.`
      )}`;

  const emailInquiryUrl = submittedMessage
    ? `${emailHref}?subject=${encodeURIComponent(
        `طلب مشروع: ${projectType} — ${name.trim()}`
      )}&body=${encodeURIComponent(submittedMessage)}`
    : `${emailHref}?subject=${encodeURIComponent(
        `استفسار — ${content.nameAr}`
      )}`;

  return (
    <div dir="rtl" className="min-h-dvh bg-[#F7F5FC] text-[#17183F]">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#17183F]/8 bg-white/92 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Wordmark */}
          <Link
            href="/zarkon"
            className="max-w-[58vw] truncate text-base font-black tracking-tight text-[#17183F] whitespace-nowrap shrink-0 sm:max-w-none sm:text-xl"
            title={content.brandEn}
          >
            {content.brandEn}
          </Link>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="أقسام الشركة"
            className="hidden md:flex items-center gap-7 text-sm font-bold text-[#525272]"
          >
            <a
              href="#about"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#17183F]"
            >
              من نحن
            </a>
            <a
              href="#services"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#17183F]"
            >
              خدماتنا
            </a>
            <a
              href="#process"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#17183F]"
            >
              آلية العمل
            </a>
            <a
              href="#contact"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#17183F]"
            >
              تواصل معنا
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#17183F] px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#2A2B5E] whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>متجر ميزا شوب</span>
          </Link>
        </div>
      </header>

      <main>
        {/* Hero Split Section */}
        <section className="mx-auto max-w-6xl px-4 pt-8 pb-10 sm:px-6 sm:pt-12 lg:px-8">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col justify-center lg:col-span-6"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#656583]">
                <span>{content.cityAr}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">تأسست {content.foundedYear}</span>
                {content.streetAr && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{content.streetAr}</span>
                  </>
                )}
              </div>

              <h1 className="mt-4 max-w-2xl text-[clamp(2rem,4vw,3.1rem)] font-black leading-[1.18] text-[#17183F] text-balance">
                {content.nameAr}
              </h1>

              <p className="mt-4 max-w-xl text-base leading-[1.75] text-[#4E4E70]">
                {content.taglineAr} {content.heroBodyAr}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <a
                  href="#contact"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#702BE8] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-[#5B21C8] active:scale-[0.98] whitespace-nowrap"
                >
                  <span>اطلب استشارة لمشروعك</span>
                  <ArrowLeft className="h-4 w-4" />
                </a>
                <Link
                  href="/"
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 px-2 py-2 text-sm font-extrabold text-[#17183F] underline decoration-[#702BE8]/35 underline-offset-8 transition hover:text-[#702BE8] whitespace-nowrap"
                >
                  <span>تصفح المنتجات الجاهزة</span>
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="relative h-full min-h-[260px] w-full overflow-hidden rounded-3xl border border-[#17183F]/10 bg-gradient-to-br from-[#EDE9FA] via-[#E4E7FB] to-[#D8DFF6] sm:min-h-[360px]">
                {!officeImgError ? (
                  <Image
                    src={content.officeImage}
                    alt={content.nameAr}
                    fill
                    priority
                    unoptimized={content.officeImage.startsWith('http')}
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    referrerPolicy="no-referrer"
                    onError={() => setOfficeImgError(true)}
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center p-8 text-center">
                    <p className="text-3xl font-black tracking-tight text-[#17183F]">
                      {content.brandEn}
                    </p>
                    <p className="mt-2 text-sm font-bold text-[#525272]">
                      {content.nameAr}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>

          {/* Full-width 4-column Company Facts Row below hero split */}
          <div className="mt-8 grid grid-cols-1 divide-y divide-[#17183F]/10 rounded-2xl border border-[#17183F]/10 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x lg:divide-x-reverse">
            <div className="px-5 py-4 sm:border-b sm:border-[#17183F]/10 lg:border-b-0">
              <p className="text-xs font-bold text-[#656583]">سنة التأسيس</p>
              <p className="mt-1 text-lg font-black text-[#17183F] tabular-nums">
                {content.foundedYear}
              </p>
            </div>
            <div className="px-5 py-4 sm:border-b sm:border-[#17183F]/10 sm:border-r lg:border-b-0 lg:border-r-0">
              <p className="text-xs font-bold text-[#656583]">المقر الرئيسي</p>
              <p className="mt-1 text-sm font-extrabold text-[#17183F]">
                {[content.streetAr, content.landmarkAr].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-bold text-[#656583]">الهاتف المباشر</p>
              <a
                href={phoneHref}
                dir="ltr"
                className="mt-1 inline-block text-base font-black text-[#17183F] hover:text-[#702BE8] tabular-nums"
              >
                {content.phoneDisplay}
              </a>
            </div>
            <div className="px-5 py-4 sm:border-r sm:border-[#17183F]/10 lg:border-r-0">
              <p className="text-xs font-bold text-[#656583]">البريد الرسمي</p>
              <a
                href={emailHref}
                dir="ltr"
                className="mt-1 inline-block text-base font-black text-[#17183F] hover:text-[#702BE8]"
              >
                {content.email}
              </a>
            </div>
          </div>
        </section>

        {/* 01. About Section */}
        <section id="about" className="border-t border-[#17183F]/8 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-4">
                <h2 className="text-2xl font-black text-[#17183F] sm:text-3xl">
                  01. من نحن
                </h2>
                <p className="mt-2 text-sm font-bold text-[#656583]">
                  {content.aboutSubtitleAr}
                </p>
              </div>
              <div className="space-y-4 text-[15px] leading-[1.85] text-[#3F3F5E] lg:col-span-8">
                <p>{content.aboutParagraph1Ar}</p>
                {content.aboutParagraph2Ar && <p>{content.aboutParagraph2Ar}</p>}
              </div>
            </div>
          </div>
        </section>

        {/* 02. Asymmetric Services Bento Grid */}
        <section id="services" className="border-t border-[#17183F]/8 bg-[#F7F5FC]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-black text-[#17183F] sm:text-3xl">
                  02. خدماتنا وحلولنا التقنية
                </h2>
                <p className="mt-2 max-w-xl text-sm text-[#525272]">
                  {content.servicesSubtitleAr}
                </p>
              </div>
              <a
                href="#contact"
                className="text-sm font-extrabold text-[#702BE8] hover:underline whitespace-nowrap shrink-0"
              >
                ناقش متطلبات مشروعك
              </a>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {content.services.map((svc) =>
                svc.featured ? (
                  <div
                    key={svc.index}
                    className="grid grid-cols-1 overflow-hidden rounded-3xl border border-[#17183F]/10 bg-white md:col-span-2 lg:grid-cols-12"
                  >
                    <div className="flex flex-col justify-between p-6 sm:p-7 lg:col-span-7">
                      <div>
                        <p className="text-xs font-extrabold text-[#702BE8] tabular-nums">
                          {svc.index}
                        </p>
                        <h3 className="mt-2 text-xl font-black text-[#17183F]">{svc.title}</h3>
                        <p className="mt-3 text-sm leading-[1.8] text-[#4E4E70]">{svc.summary}</p>
                      </div>
                      <p className="mt-6 border-t border-[#17183F]/8 pt-4 text-xs font-bold text-[#656583]">
                        {svc.deliverables}
                      </p>
                    </div>
                    <div className="relative min-h-[220px] bg-gradient-to-br from-[#EAE6FB] to-[#D9E3F8] lg:col-span-5">
                      {!deskImgError ? (
                        <Image
                          src={content.deskImage}
                          alt={svc.title}
                          fill
                          unoptimized={content.deskImage.startsWith('http')}
                          sizes="(max-width: 1024px) 100vw, 40vw"
                          referrerPolicy="no-referrer"
                          onError={() => setDeskImgError(true)}
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center p-6 text-sm font-bold text-[#4E4E70]">
                          {content.brandEn}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    key={svc.index}
                    className="flex flex-col justify-between rounded-3xl border border-[#17183F]/10 bg-white p-6"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[#702BE8] tabular-nums">
                        {svc.index}
                      </p>
                      <h3 className="mt-2 text-lg font-black text-[#17183F] leading-snug">
                        {svc.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-[1.75] text-[#4E4E70]">{svc.summary}</p>
                    </div>
                    <p className="mt-5 border-t border-[#17183F]/8 pt-3.5 text-xs font-bold text-[#656583]">
                      {svc.deliverables}
                    </p>
                  </div>
                )
              )}
            </div>
          </div>
        </section>

        {/* 03. Execution Process */}
        <section id="process" className="border-t border-[#17183F]/8 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="text-2xl font-black text-[#17183F] sm:text-3xl">
              03. كيف ننفّذ مشروعك
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#525272]">
              {content.processSubtitleAr}
            </p>

            <div className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {content.process.map((item) => (
                <div key={item.step} className="border-t border-[#17183F]/15 pt-5">
                  <p className="text-2xl font-black text-[#702BE8] tabular-nums">{item.step}</p>
                  <h3 className="mt-3 text-base font-black text-[#17183F]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-[1.75] text-[#525272]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Store Bridge Banner */}
        <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#17183F] p-7 text-white sm:p-10 md:flex-row md:items-center">
            <div className="max-w-xl">
              <p className="text-xs font-bold text-[#C6B2FF]">
                {content.bridgeEyebrowAr}
              </p>
              <h2 className="mt-2 text-2xl font-black leading-snug sm:text-[28px]">
                {content.bridgeTitleAr}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                {content.bridgeBodyAr}
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-extrabold text-[#17183F] transition hover:bg-[#EFEAFE] whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 text-[#702BE8]" />
              <span>دخول متجر ميزا شوب</span>
            </Link>
          </div>
        </section>

        {/* 04. Contact & Validated Inquiry Form */}
        <section id="contact" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Official Company Contact Info */}
            <div className="space-y-6 lg:col-span-5">
              <div>
                <h2 className="text-2xl font-black text-[#17183F] sm:text-3xl">
                  04. تواصل معنا
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#525272]">
                  يسعدنا استقبالك في مقر الشركة بطرابلس أو التواصل المباشر عبر الهاتف والبريد
                  الإلكتروني لبحث متطلبات مشروعك.
                </p>
              </div>

              <div className="divide-y divide-[#17183F]/10 border-y border-[#17183F]/10 text-sm">
                <div className="flex items-start gap-3 py-4">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#702BE8]" />
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#17183F]">العنوان</p>
                    <p className="mt-0.5 text-[#525272]">{content.addressAr}</p>
                    <a
                      href={content.mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#702BE8] hover:underline"
                    >
                      <span>عرض الموقع على الخريطة</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 py-4">
                  <Phone className="mt-0.5 h-5 w-5 shrink-0 text-[#702BE8]" />
                  <div>
                    <p className="font-extrabold text-[#17183F]">الهاتف</p>
                    <a
                      href={phoneHref}
                      dir="ltr"
                      className="mt-0.5 inline-block text-base font-black text-[#17183F] hover:text-[#702BE8] tabular-nums"
                    >
                      {content.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 py-4">
                  <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#702BE8]" />
                  <div>
                    <p className="font-extrabold text-[#17183F]">البريد الإلكتروني</p>
                    <a
                      href={emailHref}
                      dir="ltr"
                      className="mt-0.5 inline-block text-base font-black text-[#17183F] hover:text-[#702BE8]"
                    >
                      {content.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 py-4">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#702BE8]" />
                  <div>
                    <p className="font-extrabold text-[#17183F]">أوقات العمل</p>
                    <p className="mt-0.5 text-[#525272]">{content.workingHoursAr}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#17183F]/15 bg-white px-4 py-2 text-xs font-extrabold text-[#17183F] transition hover:border-[#702BE8] hover:text-[#702BE8]"
                >
                  <MessageCircle className="h-4 w-4 text-[#0E7A58]" />
                  <span>مراسلة عبر واتساب</span>
                </a>
                <a
                  href={phoneHref}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#17183F]/15 bg-white px-4 py-2 text-xs font-extrabold text-[#17183F] transition hover:border-[#702BE8] hover:text-[#702BE8]"
                >
                  <Phone className="h-4 w-4 text-[#702BE8]" />
                  <span>اتصال مباشر</span>
                </a>
              </div>
            </div>

            {/* Project Request Form */}
            <div className="lg:col-span-7">
              <div className="rounded-3xl border border-[#17183F]/10 bg-white p-6 sm:p-8">
                <h3 className="text-xl font-black text-[#17183F]">طلب مشروع أو عرض سعر</h3>
                <p className="mt-1 text-xs text-[#656583]">
                  املأ التفاصيل التالية لتجهيز طلبك وإرساله مباشرة إلى فريق {content.brandEn} عبر
                  واتساب أو البريد الرسمي.
                </p>

                {submittedMessage ? (
                  <div className="mt-6 space-y-4 rounded-2xl border border-[#1DBB87]/30 bg-[#E5F8F1]/65 p-5">
                    <div className="flex items-start gap-2.5 text-[#0E7A58]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                      <div>
                        <p className="text-sm font-black">تم تجهيز طلبك بنجاح</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#0E7A58]/90">
                          اختر وسيلة الإرسال المباشر لإيصال التفاصيل إلى فريق زاركون فوراً:
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 pt-1">
                      <a
                        href={whatsappInquiryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0E7A58] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0B6247]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>إرسال عبر واتساب</span>
                      </a>
                      <a
                        href={emailInquiryUrl}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#17183F] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#2A2B5E]"
                      >
                        <Mail className="h-4 w-4" />
                        <span>إرسال عبر البريد</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedMessage(null);
                          setName('');
                          setPhone('');
                          setDetails('');
                        }}
                        className="inline-flex min-h-[44px] items-center px-3 py-2 text-xs font-bold text-[#525272] hover:text-[#17183F]"
                      >
                        تعديل الطلب
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleInquirySubmit} noValidate className="mt-6 space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="block text-xs font-extrabold text-[#17183F]">
                        الاسم الكامل
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="مثال: أحمد سالم"
                          className="mt-1.5 w-full rounded-xl border border-[#17183F]/15 bg-[#F9F8FD] px-3.5 py-3 text-sm font-medium text-[#17183F] outline-none transition focus:border-[#702BE8] focus:bg-white"
                        />
                      </label>
                      <label className="block text-xs font-extrabold text-[#17183F]">
                        رقم الهاتف
                        <input
                          type="tel"
                          dir="ltr"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="091 000 0000"
                          className="mt-1.5 w-full rounded-xl border border-[#17183F]/15 bg-[#F9F8FD] px-3.5 py-3 text-left text-sm font-medium text-[#17183F] outline-none transition focus:border-[#702BE8] focus:bg-white tabular-nums"
                        />
                      </label>
                    </div>

                    <label className="block text-xs font-extrabold text-[#17183F]">
                      نوع الخدمة المطلوبة
                      <select
                        value={projectType}
                        onChange={(e) => setProjectType(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#17183F]/15 bg-[#F9F8FD] px-3.5 py-3 text-sm font-medium text-[#17183F] outline-none transition focus:border-[#702BE8] focus:bg-white"
                      >
                        {content.projectTypes.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-extrabold text-[#17183F]">
                      تفاصيل مختصرة عن المشروع
                      <textarea
                        rows={4}
                        required
                        value={details}
                        onChange={(e) => setDetails(e.target.value)}
                        placeholder="اشرح فكرة مشروعك، الأهداف الأساسية، وأي موعد إطلاق متوقع..."
                        className="mt-1.5 w-full resize-none rounded-xl border border-[#17183F]/15 bg-[#F9F8FD] px-3.5 py-3 text-sm font-medium text-[#17183F] outline-none transition focus:border-[#702BE8] focus:bg-white"
                      />
                    </label>

                    {errorMsg && (
                      <p className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
                        {errorMsg}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#702BE8] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-[#5B21C8] active:scale-[0.98]"
                    >
                      <Send className="h-4 w-4" />
                      <span>تجهيز وإرسال الطلب</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Corporate Footer */}
      <footer className="border-t border-[#17183F]/10 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-[#656583] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-1">
            <p className="text-sm font-black text-[#17183F]">
              {content.brandEn} — {content.nameAr}
            </p>
            <p>{content.addressAr} · تأسست {content.foundedYear}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-bold">
            <Link href="/" className="hover:text-[#17183F]">
              متجر ميزا شوب
            </Link>
            <a href={phoneHref} dir="ltr" className="hover:text-[#17183F] tabular-nums">
              {content.phoneDisplay}
            </a>
            <a href={emailHref} dir="ltr" className="hover:text-[#17183F]">
              {content.email}
            </a>
            <span className="tabular-nums">© {new Date().getFullYear()}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
