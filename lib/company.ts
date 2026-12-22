export const ZARKON_COMPANY = {
  brandEn: 'ZARKON',
  nameAr: 'شركة زاركون لتقنية المعلومات',
  shortAr: 'زاركون لتقنية المعلومات',
  storeNameAr: 'MIZA - ميزا شوب',
  taglineAr: 'نبني المنصات الرقمية والأنظمة البرمجية التي تعتمد عليها أعمالك يومياً.',
  foundedYear: 2023,
  cityAr: 'طرابلس، ليبيا',
  addressAr: 'طرابلس، شارع عمر المختار، بالقرب من ميدان الشهداء',
  streetAr: 'شارع عمر المختار',
  landmarkAr: 'بالقرب من ميدان الشهداء',
  phoneDisplay: '0913004448',
  phoneIntl: '+218913004448',
  phoneHref: 'tel:+218913004448',
  whatsappDigits: '218913004448',
  whatsappHref: 'https://wa.me/218913004448',
  email: 'info@ZARKON.ly',
  emailHref: 'mailto:info@ZARKON.ly',
  workingHoursAr: 'السبت – الخميس · 9:00 ص – 5:00 م',
  mapsHref:
    'https://www.google.com/maps/search/?api=1&query=%D8%B4%D8%A7%D8%B1%D8%B9+%D8%B9%D9%85%D8%B1+%D8%A7%D9%84%D9%85%D8%AE%D8%AA%D8%A7%D8%B1+%D9%85%D9%8A%D8%AF%D8%A7%D9%86+%D8%A7%D9%84%D8%B4%D9%87%D8%AF%D8%A7%D8%A1+%D8%B7%D8%B1%D8%A7%D8%A8%D9%84%D8%B3',
  officeImage: '/images/zarkon/zarkon-tripoli-office.jpg',
  deskImage: '/images/zarkon/zarkon-engineering-desk.jpg',
} as const;

export interface ZarkonService {
  index: string;
  title: string;
  summary: string;
  deliverables: string;
  featured?: boolean;
}

export const ZARKON_SERVICES: ZarkonService[] = [
  {
    index: '01',
    title: 'تطوير المتاجر الإلكترونية والمنصات الرقمية',
    summary:
      'تصميم وبرمجة منصات بيع متكاملة سريعة الاستجابة مع لوحة تحكم عربية واضحة، إدارة طلبات ومخزون، وتجربة شراء مهيأة للهاتف أولاً.',
    deliverables: 'متجر متكامل · لوحة إدارة · تحسين سرعة وظهور',
    featured: true,
  },
  {
    index: '02',
    title: 'تطبيقات الجوال (Android و iOS)',
    summary:
      'بناء تطبيقات عملية للتوصيل والمبيعات والحجوزات والخدمات مع إشعارات فورية ومزامنة مباشرة مع خوادم آمنة.',
    deliverables: 'واجهات حديثة · ربط API · نشر على المتاجر',
  },
  {
    index: '03',
    title: 'منظومات المبيعات والمحاسبة (ERP / POS)',
    summary:
      'أنظمة إدارة نقاط البيع والمستودعات والفواتير والتقارير المالية لتنظيم حركة الفروع ومراقبة الأداء بدقة.',
    deliverables: 'مبيعات ومخازن · تقارير يومية · صلاحيات موظفين',
  },
  {
    index: '04',
    title: 'ربط بوابات الدفع والرسائل الليبية',
    summary:
      'تكامل برمجي موثق مع خدمات الدفع المحلي (MyPay وغيرها) وخدمات رسائل التحقق (Resala SMS OTP) لحماية المعاملات والحسابات.',
    deliverables: 'تحقق من التوقيع · مطابقة مالية · حماية ضد التكرار',
  },
  {
    index: '05',
    title: 'تطوير وتحديث المشاريع القائمة',
    summary:
      'فحص المواقع والأنظمة الحالية، إصلاح الأعطال البرمجية، تحسين الأداء والأمان، وإعادة بناء الواجهات دون تعطيل العمل.',
    deliverables: 'مراجعة شاملة · ترقية الأمان · تسريع الأداء',
  },
  {
    index: '06',
    title: 'الاستضافة والدعم الفني المستمر',
    summary:
      'إعداد بيئات الاستضافة السحابية، النسخ الاحتياطي المنتظم، ومرافقة فنية مستمرة بعد الإطلاق لضمان استقرار مشروعك.',
    deliverables: 'إعداد خوادم · متابعة فنية · تحديثات دورية',
  },
];

export const ZARKON_PROCESS = [
  {
    step: '01',
    title: 'دراسة الفكرة والمتطلبات',
    desc: 'نجلس معك لفهم طبيعة عملك والوظائف المطلوبة ونضع نطاقاً واضحاً للمدة والتكلفة.',
  },
  {
    step: '02',
    title: 'التصميم وتجربة المستخدم',
    desc: 'نصمم واجهات واضحة متوافقة مع الهوية التجارية وسهلة الاستخدام على الهاتف والحاسوب.',
  },
  {
    step: '03',
    title: 'البرمجة والربط والاختبار',
    desc: 'ننفّذ النظام بأحدث التقنيات ونربط الدفع والرسائل مع اختبار كل مسار قبل التسليم.',
  },
  {
    step: '04',
    title: 'الإطلاق والدعم الفني',
    desc: 'ننشر المشروع على بيئة الإنتاج وندرب فريقك ونبقى معك للصيانة والتطوير المستمر.',
  },
] as const;

export const ZARKON_PROJECT_TYPES = [
  'متجر إلكتروني مخصّص',
  'تطبيق جوال (Android / iOS)',
  'منظومة مبيعات أو ERP / POS',
  'موقع تعريفي لشركة',
  'ربط بوابة دفع أو رسائل SMS',
  'تطوير أو صيانة مشروع قائم',
] as const;
