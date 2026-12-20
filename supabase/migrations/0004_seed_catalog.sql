-- ============================================================================
-- ZarnixStore — Migration 0004: Initial Catalog & Settings Seed
-- NOTE: Contains ZERO fake reviews, ZERO fake wallet balances, and ZERO fake
-- payment records or unverified traffic/profit claims.
-- ============================================================================

insert into public.categories (slug, name_ar, description_ar, icon_key, color_from, color_to, sort_order)
values
  ('erp-systems', 'منظومات ERP', 'أنظمة إدارة الموارد والشركات والمحاسبة المتكاملة', 'briefcase', '#6C5CE7', '#3B82F6', 1),
  ('pro-websites', 'مواقع احترافية', 'مواقع شركات ومنصات سريعة ومتجاوبة مع كل الشاشات', 'globe', '#3999F5', '#2563EB', 2),
  ('mobile-apps', 'تطبيقات موبايل', 'تطبيقات Android وiOS جاهزة للتشغيل والتخصيص', 'smartphone', '#5B24DC', '#3999F5', 3),
  ('digital-stores', 'متاجر رقمية', 'حلول بيع المنتجات والملفات الرقمية مع تسليم منظم', 'store', '#E04868', '#FF7B54', 4),
  ('ecommerce', 'متاجر إلكترونية', 'متاجر متكاملة بالمحفظة ولوحة التحكم وإدارة المخزون', 'shopping-cart', '#3B82F6', '#702BE8', 5),
  ('cv-designs', 'سير ذاتية وتصاميم', 'سير ذاتية احترافية وقوالب تصميم قابلة للتعديل', 'file-text', '#7C3AED', '#A855F7', 6)
on conflict (slug) do nothing;

insert into public.banners (placement, kicker_ar, title_ar, subtitle_ar, cta_label_ar, cta_href, image_url, sort_order)
values
  (
    'hero',
    'متجرك الرقمي الأول',
    'حلول رقمية احترافية',
    'تطبيقات · مواقع · متاجر إلكترونية ومنظومات متكاملة',
    'تصفح المتجر',
    '/?tab=categories',
    '/images/hero-zarnix.jpg',
    1
  ),
  (
    'hero',
    'مشاريع جاهزة ومركبة',
    'أطلق متجرك في وقت قياسي',
    'منتجات مركبة على استضافة ودومين جاهز بلوحة تحكم كاملة',
    'استكشف الآن',
    '/?tab=categories&delivery=installed_hosted',
    '/images/miza-store.jpg',
    2
  ),
  (
    'promo_mid',
    '',
    'انطلق بمشروعك الرقمي الآن',
    'مع أفضل الحلول والمنتجات الجاهزة ونقل الملكية الموثق',
    'اكتشف المزيد',
    '/?tab=categories&delivery=existing_live_project',
    '/images/promo-rocket.jpg',
    1
  )
on conflict do nothing;

insert into public.app_settings (key, value)
values
  ('store_public', '{"name":"ZarnixStore","tagline":"كل ما تحتاجه في عالم التطبيقات والويب","currency":"LYD","support_email":"support@zarnixstore.ly","min_deposit_lyd":10,"max_deposit_lyd":5000}'::jsonb),
  ('payments_public', '{"provider":"mypay","enabled_methods":[]}'::jsonb),
  ('policies_public', '{"delivery_notice":"تخضع المشاريع المركبة والقائمة لعملية إعداد ونقل ملكية موثقة من الإدارة ولا تُسجل كتسليم فوري."}'::jsonb)
on conflict (key) do nothing;
