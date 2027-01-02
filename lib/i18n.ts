export type AppLang = 'ar' | 'en';

export const LANG_STORAGE_KEY = 'miza_lang';

export function detectDeviceLang(): AppLang {
  if (typeof navigator === 'undefined') return 'ar';
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];
  const primary = (candidates[0] ?? '').trim().toLowerCase();
  if (!primary || primary.startsWith('ar')) return 'ar';
  return 'en';
}

export function getStoredLang(): AppLang | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (val === 'ar' || val === 'en') return val;
    return null;
  } catch {
    return null;
  }
}

export function saveStoredLang(lang: AppLang): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors (private mode / restricted WebView)
  }
}

export function applyDocumentLang(lang: AppLang): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

export function formatLocalizedDate(iso: string, lang: AppLang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function getDeliveryShortLabel(type: string, lang: AppLang): string {
  if (lang === 'ar') {
    if (type === 'full_source_package') return 'كود مصدري كامل';
    if (type === 'installed_hosted') return 'منتج جاهز ومركب';
    if (type === 'existing_live_project') return 'مشروع قائم للبيع';
    return 'تسليم رقمي';
  }
  if (type === 'full_source_package') return 'Full Source Code';
  if (type === 'installed_hosted') return 'Ready & Hosted';
  if (type === 'existing_live_project') return 'Live Project';
  return 'Digital Delivery';
}

export const COPY = {
  ar: {
    // Bottom nav & header
    navHome: 'الرئيسية',
    navCategories: 'الأقسام',
    navCart: 'السلة',
    navFavorites: 'المفضلة',
    navAccount: 'حسابي',
    mainNavLabel: 'التنقل الرئيسي',
    notificationsLabel: 'الإشعارات',
    searchLabel: 'بحث',
    switchLangLabel: 'EN',
    switchLangAria: 'تبديل اللغة إلى الإنجليزية',
    footerAbout: 'عن الشركة وخدماتنا',
    footerFounded: 'تأسست',

    // Home tab
    latestProducts: 'أحدث المنتجات',
    viewAll: 'عرض الكل',
    browseStore: 'تصفح المتجر',
    discoverMore: 'اكتشف المزيد',
    trustSecurityTitle: 'شراء آمن وموثوق',
    trustSecuritySub: 'حماية قاعدة البيانات والصلاحيات',
    trustDeliveryTitle: 'تسليم رقمي منظم',
    trustDeliverySub: 'فوري للمنتجات التي تدعمه',
    trustSupportTitle: 'دعم فني متخصص',
    trustSupportSub: 'تذاكر دعم لمتابعة طلباتك',
    trustPaymentTitle: 'طرق دفع متعددة',
    trustPaymentUsdtTitle: 'دفع عالمي عبر USDT',
    trustPaymentUsdtSub: 'شحن مباشر عبر TRC20 و BEP20',
    trustPaymentLocalFallback: 'وسائل دفع محلية بالدينار الليبي',
    zarkonDevelopedBy: 'تطوير وتشغيل',
    zarkonLearnMore: 'تعرف على الشركة',
    zarkonCustomProject: 'اطلب مشروعاً مخصّصاً',
    dbUpdatingTitle: 'تحديث مجدول لخدمات الطلب والدفع',
    dbUpdatingSub:
      'يمكنك تصفح كافة المنتجات والمواصفات حالياً، وستعود خدمات إتمام الطلب وشحن المحفظة للعمل خلال لحظات.',

    // Product card
    soldBadge: 'تم البيع',
    bestSellerBadge: 'الأكثر مبيعاً',
    discountLabel: 'خصم',
    availableWithSetup: 'متاح مع تركيب',
    productDetails: 'تفاصيل المنتج',
    exclusiveOneOfOne: 'نسخة واحدة · 1/1',
    exclusiveCardLine: 'نسخة حصرية لمشترٍ واحد فقط',
    exclusiveBadge1of1: '1/1',
    exclusiveStripShort: 'حصري لمشترٍ واحد فقط · يُغلق البيع تلقائياً فور الشراء',
    exclusiveOwnNow: 'امتلكه الآن',
    exclusiveSoldOutLabel: 'تم البيع لمشترٍ واحد',
    exclusiveGuaranteeTitle: 'بيع حصري لمشترٍ واحد فقط (1/1)',
    exclusiveGuaranteeBody:
      'هذا المشروع متاح للشراء مرة واحدة فقط وتنتقل ملكيته كاملةً لمشترٍ واحد. فور إتمام الدفع يُقفل البيع تلقائياً ويُوسَم كـ «تم البيع» ولن يُعرض مجدداً.',
    exclusivePillar1Title: 'نسخة واحدة فقط',
    exclusivePillar1Sub: 'لا يُعاد بيعه أبداً',
    exclusivePillar2Title: 'نقل ملكية كامل',
    exclusivePillar2Sub: 'إدارة وتشغيل باسمك',
    exclusivePillar3Title: 'إغلاق تلقائي',
    exclusivePillar3Sub: 'يُقفل فور إتمام الدفع',
    exclusiveSoldCardTitle: 'تم بيع هذه النسخة الحصرية',
    exclusiveSoldCardBody:
      'تم نقل ملكية هذا المشروع إلى مشتريه الوحيد ولم يعد متاحاً للشراء. تواصل مع الدعم إذا كنت ترغب في تطوير مشروع مماثل خاص بك.',

    // Categories
    categoriesTitle: 'أقسام المتجر والحلول',
    categoriesSub: 'استعرض المنتجات حسب التصنيف أو نموذج التسليم',
    allCategories: 'جميع الأقسام',
    allDeliveryTypes: 'كل أنواع التسليم',
    deliverySource: 'كود مصدري كامل',
    deliveryHosted: 'منتج جاهز ومركب',
    deliveryLive: 'مشروع قائم للبيع',
    sortDefault: 'الترتيب الافتراضي',
    sortPriceAsc: 'الأقل سعراً',
    sortPriceDesc: 'الأعلى سعراً',
    noCategoryProducts: 'لا توجد منتجات ضمن هذا التصنيف حالياً',
    noCategoryProductsSub: 'جرّب اختيار قسم آخر أو إزالة فلتر نوع التسليم.',
    showAllProducts: 'عرض كل المنتجات',

    // Favorites
    favoritesTitle: 'المفضلة',
    favoritesSub: 'المنتجات والمشاريع التي حفظتها للعودة إليها لاحقاً',
    favoritesEmptyTitle: 'قائمة المفضلة فارغة',
    favoritesEmptySub: 'اضغط على أيقونة القلب في أي منتج لإضافته هنا.',
    browseProducts: 'استعراض المنتجات',

    // Search
    searchPlaceholder: 'ابحث عن تطبيق، متجر، موقع، منظومة POS...',
    close: 'إغلاق',
    all: 'الكل',
    sourceShort: 'كود مصدري',
    hostedShort: 'جاهز ومركب',
    liveShort: 'مشروع قائم',
    discounts: 'الخصومات',
    bestSeller: 'الأكثر مبيعاً',
    maxPrice: 'السعر الأقصى',
    sortNewest: 'الأحدث',
    sortRating: 'الأعلى تقييماً',
    noSearchResults: 'لا توجد منتجات مطابقة لبحثك',
    noSearchResultsSub: 'جرّب كلمات أخرى أو إزالة فلاتر التسليم.',

    // Cart
    cartTitle: 'سلة التسوق',
    cartEmptyTitle: 'سلة التسوق فارغة',
    cartEmptySub: 'استعرض المنتجات والحلول الرقمية وأضف ما يناسب مشروعك إلى السلة.',
    browseStoreNow: 'تصفح المتجر الآن',
    clearCart: 'تفريغ السلة',
    uniqueAsset: 'نسخة واحدة فقط',
    fullSetupChoice: 'تركيب وتشغيل كامل',
    downloadOnlyChoice: 'تحميل ملفات المشروع فقط',
    deliveryTime: 'مدة التسليم',
    remove: 'إزالة',
    couponPlaceholder: 'لديك كوبون خصم؟',
    apply: 'تطبيق',
    couponApplied: 'تم تطبيق الكوبون',
    removeCoupon: 'إزالة الكوبون',
    subtotal: 'المجموع الفرعي',
    couponDiscount: 'خصم الكوبون',
    totalDue: 'الإجمالي المطلوب',
    walletBalanceLabel: 'رصيد محفظتك الحالي',
    notSignedIn: 'غير مسجل',
    profileIncompleteHint: 'بيانات حسابك غير مكتملة (اختياري):',
    profileIncompleteSub: 'أضف اسمك وبريدك ليظهرا بشكل صحيح في الطلب —',
    addNow: 'إضافة الآن',
    insufficientUsdt: 'رصيدك غير كافٍ — اشحن عبر USDT',
    insufficientLocal: 'رصيدك غير كافٍ — اشحن المحفظة',
    checkoutWallet: 'إتمام الشراء من المحفظة',
    signInToCheckout: 'تسجيل الدخول لإتمام الشراء',

    // Account
    visitorTitle: 'زائر ميزا شوب',
    visitorSub: 'سجّل دخولك للوصول للمحفظة وطلباتك',
    signIn: 'دخول',
    signOut: 'تسجيل الخروج',
    completeProfileTitle: 'أكمل بياناتك الشخصية (اختياري)',
    completeProfileSub: 'أضف اسمك وبريدك الإلكتروني لتظهر بياناتك الصحيحة في الطلبات والفواتير.',
    walletOf: 'محفظة',
    topUpBalance: 'شحن الرصيد',
    menuOrders: 'مشترياتي وطلباتي',
    menuDownloads: 'التحميلات والملفات',
    menuDownloadsEmpty: 'ملفات المشاريع المشتراة',
    menuWallet: 'المحفظة والسجل المالي',
    menuWalletSubUsdt: 'شحن مباشر عبر USDT (USD)',
    menuWalletSubLocal: 'شحن إلكتروني فوري (LYD)',
    menuFavorites: 'المفضلة',
    menuFavoritesSub: 'المنتجات المحفوظة',
    menuNotifications: 'الإشعارات',
    menuNotificationsEmpty: 'لا توجد جديدة',
    menuSecurity: 'الأمان والبصمة',
    menuSecuritySub: 'Passkeys، قفل التطبيق وحماية المحفظة',
    menuSupport: 'الدعم الفني',
    menuSupportSub: 'تواصل معنا لأي استفسار',
    menuProfile: 'تعديل البيانات الشخصية',
    menuProfileSub: 'الاسم والبريد الإلكتروني',
    menuPolicies: 'سياسة الخصوصية والشروط',
    menuPoliciesSub: 'ضوابط التسليم والملكية',
    ordersSuffix: 'طلبات',
    unreadSuffix: 'غير مقروءة',
    readyToDownloadSuffix: 'مشروع جاهز للتنزيل',

    // Wallet Panel
    availableBalanceUsd: 'الرصيد المتاح (USD)',
    availableBalanceLyd: 'الرصيد المتاح (LYD)',
    totalDeposited: 'إجمالي الإيداعات',
    totalSpent: 'إجمالي المشتريات',
    topUpViaUsdtBtn: 'شحن المحفظة عبر USDT (TRC20 / BEP20)',
    usdtTempUnavailable: 'خدمة الشحن عبر USDT غير متاحة مؤقتاً. تواصل مع الدعم المباشر.',
    topUpElectronicBtn: 'شحن المحفظة إلكترونياً',
    topUpUsdtLargeBtn: 'شحن مبلغ كبير (USDT · TRON / BNB)',
    walletDepositRequests: 'طلبات شحن المحفظة',
    usdtRequestsTitle: 'طلبات شحن عبر USDT',
    usdtRequestsTitleLocal: 'طلبات شحن المبالغ الكبيرة (USDT)',
    verifyBtn: 'تحقق',
    statusApproved: 'تم الشحن',
    statusRejected: 'مرفوض',
    statusPending: 'قيد المراجعة',
    addedLabel: 'المُضاف',
    estimatedLabel: 'التقديري',
    adminNotePrefix: 'الإدارة',
    ledgerTitle: 'سجل الحركات المالية',
    ledgerSignInPrompt: 'سجّل دخولك لعرض رصيدك وسجل معاملاتك المالية الحقيقية.',
    ledgerEmpty: 'لا توجد حركات مالية مسجلة حتى الآن.',
    afterTx: 'بعد الحركة',
    txDetailsTitle: 'تفاصيل المعاملة',
    txType: 'النوع',
    txAmount: 'المبلغ',
    txBalanceAfter: 'الرصيد بعد الحركة',
    txReference: 'المرجع',
    txSource: 'المصدر',
    txDate: 'التاريخ',

    // USDT Modal
    usdtModalTitleIntl: 'شحن المحفظة عبر USDT',
    usdtModalTitleLocal: 'شحن مبلغ كبير عبر USDT',
    usdtModalNotReady: 'خدمة شحن USDT قيد التجهيز',
    usdtModalNotReadySub: 'لم يتم إضافة عناوين محافظ الاستقبال من لوحة التحكم بعد.',
    usdtSuccessTitle: 'تم استلام طلب الشحن بنجاح',
    usdtSuccessSubIntl:
      'طلبك الآن قيد المراجعة من الإدارة. فور التأكد من وصول التحويل سيُضاف الرصيد لمحفظتك بالدولار (USD) تلقائياً ويصلك إشعار فوري.',
    usdtSuccessSubLocal:
      'طلبك الآن قيد المراجعة من الإدارة. فور التأكد من وصول التحويل سيُشحن رصيدك بالدينار الليبي تلقائياً ويصلك إشعار فوري.',
    networkLabel: 'الشبكة',
    sentAmountLabel: 'المبلغ المرسل',
    estimatedCreditLabel: 'المعادل التقديري',
    txHashLabel: 'معرّف التحويل',
    backToWallet: 'حسناً، العودة للمحفظة',
    step1Network: '1. اختر شبكة التحويل',
    lowFeesFast: 'رسوم منخفضة · سريع',
    bscLabel: 'شبكة بينانس الذكية',
    disabledLabel: 'غير مفعّلة',
    limitLabel: 'الحد',
    rateLabel: 'سعر الصرف',
    creditRateUsd: '1 USDT = 1 USD',
    scanQrLabel: 'امسح الباركود من محفظتك للإرسال',
    receiveAddressLabel: 'عنوان محفظة الاستقبال',
    addressCopied: 'تم نسخ العنوان',
    copyAddress: 'نسخ عنوان المحفظة',
    sentConfirmBtn: 'قمت بالتحويل — إرسال بيانات المراجعة',
    selectedNetwork: 'الشبكة المختارة',
    transferredAmountUsdt: 'المبلغ المُحوَّل بـ USDT *',
    estimatedWalletCredit: 'الرصيد التقديري الذي سيُضاف لمحفظتك:',
    txIdInputLabel: 'معرّف التحويل (TxID / Transaction Hash) *',
    txIdPlaceholder: 'ألصق معرّف العملية من محفظتك',
    senderWalletLabel: 'عنوان المحفظة المُرسِل منها (اختياري)',
    senderWalletPlaceholder: 'يساعد في تسريع التحقق',
    extraNoteLabel: 'ملاحظة إضافية (اختياري)',
    submitUsdtRequest: 'إرسال طلب المراجعة',
    backToAddress: 'رجوع لعنوان المحفظة',
  },
  en: {
    // Bottom nav & header
    navHome: 'Home',
    navCategories: 'Categories',
    navCart: 'Cart',
    navFavorites: 'Favorites',
    navAccount: 'Account',
    mainNavLabel: 'Main Navigation',
    notificationsLabel: 'Notifications',
    searchLabel: 'Search',
    switchLangLabel: 'عربي',
    switchLangAria: 'Switch language to Arabic',
    footerAbout: 'About & Services',
    footerFounded: 'Founded',

    // Home tab
    latestProducts: 'Latest Products',
    viewAll: 'View All',
    browseStore: 'Browse Store',
    discoverMore: 'Explore More',
    trustSecurityTitle: 'Secure Checkout',
    trustSecuritySub: 'Protected database & permissions',
    trustDeliveryTitle: 'Organized Delivery',
    trustDeliverySub: 'Instant for eligible products',
    trustSupportTitle: 'Dedicated Support',
    trustSupportSub: 'Support tickets for your orders',
    trustPaymentTitle: 'Multiple Payments',
    trustPaymentUsdtTitle: 'Global USDT Payment',
    trustPaymentUsdtSub: 'Direct top-up via TRC20 & BEP20',
    trustPaymentLocalFallback: 'Local payment methods in LYD',
    zarkonDevelopedBy: 'Built & operated by',
    zarkonLearnMore: 'About the Company',
    zarkonCustomProject: 'Request Custom Project',
    dbUpdatingTitle: 'Scheduled service update',
    dbUpdatingSub:
      'You can browse all products right now. Checkout and wallet services will be back shortly.',

    // Product card
    soldBadge: 'Sold',
    bestSellerBadge: 'Best Seller',
    discountLabel: 'OFF',
    availableWithSetup: 'Setup available',
    productDetails: 'Product Details',
    exclusiveOneOfOne: '1 of 1 Exclusive',
    exclusiveCardLine: 'Exclusive to 1 buyer only',
    exclusiveBadge1of1: '1/1',
    exclusiveStripShort: 'Single buyer only · Auto-locks immediately after purchase',
    exclusiveOwnNow: 'Own It Now',
    exclusiveSoldOutLabel: 'Sold to 1 Buyer',
    exclusiveGuaranteeTitle: 'Exclusive 1-of-1 Sale — Single Buyer Only',
    exclusiveGuaranteeBody:
      'This project can be purchased once only with full ownership transfer to one buyer. Right after payment completes, it locks automatically as Sold and is never resold.',
    exclusivePillar1Title: '1 of 1 Only',
    exclusivePillar1Sub: 'Never resold again',
    exclusivePillar2Title: 'Full Ownership',
    exclusivePillar2Sub: 'Transferred in your name',
    exclusivePillar3Title: 'Auto-Locked',
    exclusivePillar3Sub: 'Closes after payment',
    exclusiveSoldCardTitle: 'This Exclusive Project Is Sold',
    exclusiveSoldCardBody:
      'Ownership has been transferred to its single buyer and it is no longer available. Contact support if you would like a custom-built similar project.',

    // Categories
    categoriesTitle: 'Categories & Solutions',
    categoriesSub: 'Browse products by category or delivery model',
    allCategories: 'All Categories',
    allDeliveryTypes: 'All Delivery Types',
    deliverySource: 'Full Source Code',
    deliveryHosted: 'Ready & Hosted',
    deliveryLive: 'Live Project for Sale',
    sortDefault: 'Default Sort',
    sortPriceAsc: 'Price: Low to High',
    sortPriceDesc: 'Price: High to Low',
    noCategoryProducts: 'No products in this category yet',
    noCategoryProductsSub: 'Try another category or clear the delivery filter.',
    showAllProducts: 'Show All Products',

    // Favorites
    favoritesTitle: 'Favorites',
    favoritesSub: 'Products and projects saved for later',
    favoritesEmptyTitle: 'Your favorites list is empty',
    favoritesEmptySub: 'Tap the heart icon on any product to save it here.',
    browseProducts: 'Browse Products',

    // Search
    searchPlaceholder: 'Search apps, stores, websites, POS systems...',
    close: 'Close',
    all: 'All',
    sourceShort: 'Source Code',
    hostedShort: 'Ready & Hosted',
    liveShort: 'Live Project',
    discounts: 'Discounts',
    bestSeller: 'Best Seller',
    maxPrice: 'Max price',
    sortNewest: 'Newest',
    sortRating: 'Top Rated',
    noSearchResults: 'No matching products found',
    noSearchResultsSub: 'Try different keywords or clear filters.',

    // Cart
    cartTitle: 'Shopping Cart',
    cartEmptyTitle: 'Your cart is empty',
    cartEmptySub: 'Explore our digital products and add what fits your project.',
    browseStoreNow: 'Browse Store',
    clearCart: 'Clear Cart',
    uniqueAsset: 'Unique (1 copy)',
    fullSetupChoice: 'Full setup & launch',
    downloadOnlyChoice: 'Download project files only',
    deliveryTime: 'Delivery time',
    remove: 'Remove',
    couponPlaceholder: 'Have a promo code?',
    apply: 'Apply',
    couponApplied: 'Coupon applied',
    removeCoupon: 'Remove coupon',
    subtotal: 'Subtotal',
    couponDiscount: 'Coupon discount',
    totalDue: 'Total Due',
    walletBalanceLabel: 'Wallet balance',
    notSignedIn: 'Not signed in',
    profileIncompleteHint: 'Profile incomplete (optional):',
    profileIncompleteSub: 'Add your name & email for accurate orders —',
    addNow: 'Add now',
    insufficientUsdt: 'Insufficient balance — Top up via USDT',
    insufficientLocal: 'Insufficient balance — Top up wallet',
    checkoutWallet: 'Pay with Wallet',
    signInToCheckout: 'Sign In to Checkout',

    // Account
    visitorTitle: 'MIZA Guest',
    visitorSub: 'Sign in to access your wallet and orders',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    completeProfileTitle: 'Complete your profile (optional)',
    completeProfileSub: 'Add your name and email so they appear correctly on orders.',
    walletOf: 'Wallet',
    topUpBalance: 'Top Up',
    menuOrders: 'My Orders',
    menuDownloads: 'Downloads & Files',
    menuDownloadsEmpty: 'Purchased project files',
    menuWallet: 'Wallet & Ledger',
    menuWalletSubUsdt: 'Direct top-up via USDT (USD)',
    menuWalletSubLocal: 'Instant electronic top-up (LYD)',
    menuFavorites: 'Favorites',
    menuFavoritesSub: 'Saved products',
    menuNotifications: 'Notifications',
    menuNotificationsEmpty: 'All caught up',
    menuSecurity: 'Security & Passkeys',
    menuSecuritySub: 'Passkeys, app lock & wallet protection',
    menuSupport: 'Support',
    menuSupportSub: 'Contact us anytime',
    menuProfile: 'Edit Profile',
    menuProfileSub: 'Name & email address',
    menuPolicies: 'Privacy & Terms',
    menuPoliciesSub: 'Delivery & ownership terms',
    ordersSuffix: 'orders',
    unreadSuffix: 'unread',
    readyToDownloadSuffix: 'ready to download',

    // Wallet Panel
    availableBalanceUsd: 'Available Balance (USD)',
    availableBalanceLyd: 'Available Balance (LYD)',
    totalDeposited: 'Total Deposited',
    totalSpent: 'Total Spent',
    topUpViaUsdtBtn: 'Top up via USDT (TRC20 / BEP20)',
    usdtTempUnavailable: 'USDT top-up is temporarily unavailable. Please contact support.',
    topUpElectronicBtn: 'Top Up Electronically',
    topUpUsdtLargeBtn: 'Large Top-Up (USDT · TRON / BNB)',
    walletDepositRequests: 'Wallet Deposit Requests',
    usdtRequestsTitle: 'USDT Top-Up Requests',
    usdtRequestsTitleLocal: 'Large USDT Top-Up Requests',
    verifyBtn: 'Verify',
    statusApproved: 'Credited',
    statusRejected: 'Rejected',
    statusPending: 'Pending Review',
    addedLabel: 'Credited',
    estimatedLabel: 'Estimated',
    adminNotePrefix: 'Admin',
    ledgerTitle: 'Transaction History',
    ledgerSignInPrompt: 'Sign in to view your balance and transaction history.',
    ledgerEmpty: 'No transactions yet.',
    afterTx: 'Balance after',
    txDetailsTitle: 'Transaction Details',
    txType: 'Type',
    txAmount: 'Amount',
    txBalanceAfter: 'Balance After',
    txReference: 'Reference',
    txSource: 'Source',
    txDate: 'Date',

    // USDT Modal
    usdtModalTitleIntl: 'Top Up Wallet via USDT',
    usdtModalTitleLocal: 'Large Top-Up via USDT',
    usdtModalNotReady: 'USDT top-up is being prepared',
    usdtModalNotReadySub: 'Receiving wallet addresses have not been configured yet.',
    usdtSuccessTitle: 'Top-up request received',
    usdtSuccessSubIntl:
      'Your request is now under review. Once the transfer is confirmed, your wallet will be credited in USD automatically.',
    usdtSuccessSubLocal:
      'Your request is now under review. Once confirmed, your wallet balance will be credited automatically.',
    networkLabel: 'Network',
    sentAmountLabel: 'Amount Sent',
    estimatedCreditLabel: 'Estimated Credit',
    txHashLabel: 'Transaction Hash',
    backToWallet: 'Done, Back to Wallet',
    step1Network: '1. Select transfer network',
    lowFeesFast: 'Low fees · Fast',
    bscLabel: 'BNB Smart Chain',
    disabledLabel: 'Disabled',
    limitLabel: 'Limit',
    rateLabel: 'Rate',
    creditRateUsd: '1 USDT = 1 USD',
    scanQrLabel: 'Scan QR code from your wallet to send',
    receiveAddressLabel: 'Receiving wallet address',
    addressCopied: 'Address copied',
    copyAddress: 'Copy wallet address',
    sentConfirmBtn: 'I have sent it — Submit for review',
    selectedNetwork: 'Selected network',
    transferredAmountUsdt: 'Amount sent in USDT *',
    estimatedWalletCredit: 'Estimated balance to be credited:',
    txIdInputLabel: 'Transaction ID (TxID / Hash) *',
    txIdPlaceholder: 'Paste transaction hash from your wallet',
    senderWalletLabel: 'Sender wallet address (optional)',
    senderWalletPlaceholder: 'Helps speed up verification',
    extraNoteLabel: 'Additional note (optional)',
    submitUsdtRequest: 'Submit review request',
    backToAddress: 'Back to wallet address',
  },
} as const;

export type CopyDictionary = { [K in keyof (typeof COPY)['ar']]: string };
