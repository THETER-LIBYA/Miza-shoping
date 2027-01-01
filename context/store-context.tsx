'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AccountSection,
  AppTab,
  Banner,
  CartEntry,
  Category,
  FulfillmentChoice,
  IntegrationStatus,
  NotificationItem,
  Order,
  Product,
  UserProfile,
  WalletAccount,
  WalletLedgerEntry,
} from '@/types/zarnix';
import {
  INITIAL_BANNERS,
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
} from '@/lib/catalog-data';
import {
  clearInMemoryAuth,
  getSupabaseBrowserClient,
  setBrowserAccessToken,
} from '@/lib/supabase/client';
import { clearServiceWorkerCaches } from '@/components/pwa/sw-registrar';
import { playNotificationChime } from '@/lib/biometrics-client';
import { DEFAULT_PUBLIC_SETTINGS, type PublicStoreSettings } from '@/lib/public-settings';
import type { PublicProductDeliveryMeta } from '@/lib/delivery-onboarding';
import { DEFAULT_VISITOR_GEO, type DisplayCurrency, type VisitorGeoInfo } from '@/lib/geo';
import { formatMoneyByCurrency } from '@/lib/format';
import {
  applyDocumentLang,
  COPY,
  detectDeviceLang,
  getStoredLang,
  saveStoredLang,
  type AppLang,
  type CopyDictionary,
} from '@/lib/i18n';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface StoreContextValue {
  // Catalog & live public settings
  categories: Category[];
  products: Product[];
  banners: Banner[];
  catalogLoading: boolean;
  refreshCatalog: () => Promise<void>;
  storeSettings: PublicStoreSettings;
  deliveryMeta: Record<string, PublicProductDeliveryMeta>;
  refreshSettings: () => Promise<void>;
  geo: VisitorGeoInfo;
  currency: DisplayCurrency;
  isInternational: boolean;
  lydPerUsd: number;
  formatPrice: (amountLyd: number) => string;
  lang: AppLang;
  isRtl: boolean;
  setLang: (lang: AppLang) => void;
  t: CopyDictionary;

  // Navigation state (App Shell)
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  accountSection: AccountSection;
  setAccountSection: (section: AccountSection) => void;
  selectedCategoryId: string | null;
  setSelectedCategoryId: (id: string | null) => void;
  selectedDeliveryFilter: string | null;
  setSelectedDeliveryFilter: (val: string | null) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;

  // Cart & Favorites
  cart: CartEntry[];
  favorites: string[];
  addToCart: (
    product: Product,
    fulfillmentChoice?: FulfillmentChoice,
    setupPriceLyd?: number
  ) => void;
  removeFromCart: (productId: string) => void;
  updateCartQty: (productId: string, qty: number) => void;
  clearCart: () => void;
  toggleFavorite: (productId: string) => void;
  isFavorite: (productId: string) => boolean;
  cartCount: number;
  cartSubtotal: number;

  // Auth & User Data (REAL Supabase only, zero fake login!)
  user: UserProfile | null;
  accessToken: string | null;
  wallet: WalletAccount | null;
  ledger: WalletLedgerEntry[];
  orders: Order[];
  notifications: NotificationItem[];
  unreadNotifications: number;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  applySession: (
    accessToken: string,
    userId?: string
  ) => Promise<{ user: UserProfile | null; profileIncomplete: boolean }>;
  signOut: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;

  // Integration readiness
  status: IntegrationStatus;

  // Toast
  toast: ToastState | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const DEFAULT_STATUS: IntegrationStatus = {
  supabaseConfigured: false,
  resalaConfigured: false,
  mypayConfigured: false,
  enabledPaymentMethods: [],
  missingEnvVars: [],
};

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [banners, setBanners] = useState<Banner[]>(INITIAL_BANNERS);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [storeSettings, setStoreSettings] = useState<PublicStoreSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [deliveryMeta, setDeliveryMeta] = useState<Record<string, PublicProductDeliveryMeta>>({});
  const [geo, setGeo] = useState<VisitorGeoInfo>(DEFAULT_VISITOR_GEO);
  const [lang, setLangState] = useState<AppLang>('ar');
  const lastSyncRef = useRef<number>(0);

  useEffect(() => {
    const initial = getStoredLang() ?? detectDeviceLang();
    if (initial === 'ar') {
      applyDocumentLang('ar');
      return;
    }
    const timer = window.setTimeout(() => {
      setLangState(initial);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    applyDocumentLang(lang);
  }, [lang]);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    saveStoredLang(next);
    applyDocumentLang(next);
  }, []);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [accountSection, setAccountSection] = useState<AccountSection>('overview');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedDeliveryFilter, setSelectedDeliveryFilter] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [wallet, setWallet] = useState<WalletAccount | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [status, setStatus] = useState<IntegrationStatus>(DEFAULT_STATUS);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ message, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 3600);
    },
    []
  );

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as PublicStoreSettings & {
        deliveryMeta?: Record<string, PublicProductDeliveryMeta>;
        geo?: VisitorGeoInfo;
      };
      if (data && data.store && data.payments && data.policies) {
        setStoreSettings({
          store: data.store,
          payments: data.payments,
          policies: data.policies,
          features: data.features ?? DEFAULT_PUBLIC_SETTINGS.features,
          zarkon: data.zarkon ?? DEFAULT_PUBLIC_SETTINGS.zarkon,
        });
      }
      if (data?.deliveryMeta && typeof data.deliveryMeta === 'object') {
        setDeliveryMeta(data.deliveryMeta);
      }
      if (
        data?.geo &&
        (data.geo.currency === 'LYD' || data.geo.currency === 'USD') &&
        typeof data.geo.lydPerUsd === 'number' &&
        data.geo.lydPerUsd > 0
      ) {
        setGeo({
          countryCode: String(data.geo.countryCode || 'LY').toUpperCase(),
          isInternational: Boolean(data.geo.isInternational),
          currency: data.geo.currency,
          lydPerUsd: data.geo.lydPerUsd,
        });
      }
    } catch {
      // Keep current/default settings on transient network error
    }
  }, []);

  // Zero browser storage: cart & favorites remain strictly in React memory for maximum security.
  // Fetch server readiness status (no secrets exposed) and public store settings
  useEffect(() => {
    fetch('/api/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setStatus(data as IntegrationStatus);
      })
      .catch(() => {});
    const t = window.setTimeout(() => {
      void refreshSettings();
    }, 0);
    return () => window.clearTimeout(t);
  }, [refreshSettings]);

  const loadUserRecords = useCallback(
    async (
      uid: string,
      tokenOverride?: string | null
    ): Promise<{ user: UserProfile | null; profileIncomplete: boolean }> => {
      if (tokenOverride) {
        setBrowserAccessToken(tokenOverride);
      }

      const headers: Record<string, string> = {
        'X-Requested-With': 'ZarnixStore',
      };
      if (tokenOverride) {
        headers.Authorization = `Bearer ${tokenOverride}`;
      }

      try {
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          headers,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            user?: UserProfile;
            wallet?: WalletAccount | null;
            ledger?: WalletLedgerEntry[];
            orders?: Order[];
            notifications?: NotificationItem[];
          };
          if (data.user) {
            setUser(data.user);
          }
          if (data.wallet !== undefined) setWallet(data.wallet);
          if (Array.isArray(data.ledger)) setLedger(data.ledger);
          if (Array.isArray(data.orders)) setOrders(data.orders);
          if (Array.isArray(data.notifications)) setNotifications(data.notifications);
          return {
            user: data.user ?? null,
            profileIncomplete: Boolean(data.user?.profile_incomplete),
          };
        }
      } catch {
        // Fallback below using authenticated browser client
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { user: null, profileIncomplete: false };

      const [profileRes, rolesRes, walletRes, ledgerRes, ordersRes, notifRes] =
        await Promise.all([
          supabase.from('profiles').select('id, full_name, phone, email').eq('id', uid).maybeSingle(),
          supabase.from('user_roles').select('role').eq('user_id', uid),
          supabase.from('wallet_accounts').select('*').eq('user_id', uid).maybeSingle(),
          supabase
            .from('wallet_ledger')
            .select('*')
            .eq('user_id', uid)
            .order('created_at', { ascending: false })
            .limit(40),
          supabase
            .from('orders')
            .select('*, order_items(*)')
            .eq('user_id', uid)
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('notifications')
            .select('*')
            .eq('user_id', uid)
            .order('created_at', { ascending: false })
            .limit(30),
        ]);

      let resolvedUser: UserProfile | null = null;
      if (profileRes.data) {
        const cleanEmail =
          profileRes.data.email && !profileRes.data.email.endsWith('@phone.miza.local')
            ? profileRes.data.email
            : undefined;
        const rawName = profileRes.data.full_name?.trim() || '';
        const profileIncomplete = !rawName || rawName === 'عميل ميزا شوب';
        resolvedUser = {
          id: profileRes.data.id,
          full_name: profileIncomplete ? 'عميل ميزا شوب' : rawName,
          phone: profileRes.data.phone || '',
          email: cleanEmail,
          roles: (rolesRes.data ?? []).map((r) => r.role),
          profile_incomplete: profileIncomplete,
        };
        setUser(resolvedUser);
      }
      if (walletRes.data) {
        setWallet({
          id: walletRes.data.id,
          user_id: walletRes.data.user_id,
          currency: 'LYD',
          balance: Number(walletRes.data.balance ?? 0),
          total_deposited: Number(walletRes.data.total_deposited ?? 0),
          total_spent: Number(walletRes.data.total_spent ?? 0),
        });
      }
      if (ledgerRes.data) setLedger(ledgerRes.data as WalletLedgerEntry[]);
      if (ordersRes.data) {
        setOrders(
          ordersRes.data.map((o) => ({
            ...o,
            items: (o as unknown as { order_items: Order['items'] }).order_items ?? [],
          })) as Order[]
        );
      }
      if (notifRes.data) setNotifications(notifRes.data as NotificationItem[]);
      return {
        user: resolvedUser,
        profileIncomplete: Boolean(resolvedUser?.profile_incomplete),
      };
    },
    []
  );

  const fetchCatalogRows = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return null;
    const [catRes, bnRes, prodRes] = await Promise.all([
      supabase.from('categories').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('banners').select('*').eq('is_active', true).order('sort_order'),
      supabase
        .from('products')
        .select('*, product_media(*), product_specs(*), product_deliverables(*)')
        .eq('is_published', true)
        .eq('is_archived', false)
        .order('created_at', { ascending: false }),
    ]);

    const byOrder = <T extends { sort_order?: number | null }>(rows?: T[] | null): T[] =>
      [...(rows ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    const nextCategories = catRes.data ? (catRes.data as Category[]) : null;
    const nextBanners = bnRes.data ? (bnRes.data as Banner[]) : null;
    const nextProducts = prodRes.data
      ? prodRes.data.map((p) => {
          const raw = p as Record<string, unknown>;
          const dels = byOrder(raw.product_deliverables as Array<Product['deliverables'][number] & { sort_order?: number }>);
          return {
            ...p,
            media: byOrder(raw.product_media as Array<Product['media'][number] & { sort_order?: number }>),
            specs: byOrder(raw.product_specs as Array<Product['specs'][number] & { sort_order?: number }>),
            deliverables: dels.filter((d) => d.kind === 'deliverable'),
            features: dels.filter((d) => d.kind === 'feature'),
            highlights: dels
              .filter((d) => d.kind === 'highlight')
              .map((d) => ({ label_ar: d.label_ar, icon_key: d.icon_key })),
          } as Product;
        })
      : null;

    return { nextCategories, nextBanners, nextProducts };
  }, []);

  const loadCatalog = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setCatalogLoading(true);
    try {
      const result = await fetchCatalogRows();
      if (result?.nextCategories) setCategories(result.nextCategories);
      if (result?.nextBanners) setBanners(result.nextBanners);
      if (result?.nextProducts) setProducts(result.nextProducts);
    } finally {
      setCatalogLoading(false);
    }
  }, [fetchCatalogRows]);

  // Load live Supabase catalog & session if configured
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    fetchCatalogRows()
      .then((result) => {
        if (cancelled || !result) return;
        if (result.nextCategories) setCategories(result.nextCategories);
        if (result.nextBanners) setBanners(result.nextBanners);
        if (result.nextProducts) setProducts(result.nextProducts);
      })
      .catch(() => {});

    // Restore session strictly from HttpOnly server cookies (zero browser storage)
    fetch('/api/auth/session', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'ZarnixStore' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean; access_token?: string; user?: { id: string } } | null) => {
        if (!cancelled && data?.authenticated && data.access_token && data.user?.id) {
          setBrowserAccessToken(data.access_token);
          setAccessToken(data.access_token);
          void loadUserRecords(data.user.id, data.access_token);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [fetchCatalogRows, loadUserRecords]);

  // Keep storefront synced with Admin changes when user switches back to this tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSyncRef.current < 20_000) return;
      lastSyncRef.current = now;
      void refreshSettings();
      void loadCatalog();
      if (user?.id) {
        void loadUserRecords(user.id);
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED' && user?.id) {
        void loadUserRecords(user.id);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [refreshSettings, loadCatalog, loadUserRecords, user?.id]);

  // Realtime notifications & wallet updates when signed in
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user?.id) return;

    const channel = supabase
      .channel(`zarnix-user-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          playNotificationChime();
          const title = (payload.new as { title_ar?: string } | null)?.title_ar;
          if (title) showToast(title, 'info');
          void loadUserRecords(user.id);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => void loadUserRecords(user.id)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wallet_accounts', filter: `user_id=eq.${user.id}` },
        () => void loadUserRecords(user.id)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, loadUserRecords, showToast]);

  const applySession = useCallback(
    async (
      newAccessToken: string,
      userId?: string
    ): Promise<{ user: UserProfile | null; profileIncomplete: boolean }> => {
      setBrowserAccessToken(newAccessToken);
      setAccessToken(newAccessToken);
      if (userId) {
        return await loadUserRecords(userId, newAccessToken);
      }
      const res = await fetch('/api/auth/session', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'ZarnixStore' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated?: boolean;
          access_token?: string;
          user?: { id: string };
        };
        if (data.authenticated && data.user?.id) {
          return await loadUserRecords(data.user.id, data.access_token || newAccessToken);
        }
      }
      return { user: null, profileIncomplete: false };
    },
    [loadUserRecords]
  );

  const signOut = useCallback(async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'ZarnixStore' },
    }).catch(() => {});
    clearInMemoryAuth();
    await clearServiceWorkerCaches();
    setUser(null);
    setAccessToken(null);
    setWallet(null);
    setLedger([]);
    setOrders([]);
    setNotifications([]);
    showToast('تم تسجيل الخروج بنجاح', 'info');
  }, [showToast]);

  const refreshUserData = useCallback(async () => {
    if (user) await loadUserRecords(user.id, accessToken);
  }, [user, accessToken, loadUserRecords]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ZarnixStore',
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      }
    },
    [accessToken]
  );

  const addToCart = useCallback(
    (
      product: Product,
      fulfillmentChoice?: FulfillmentChoice,
      setupPriceLyd?: number
    ) => {
      if (product.is_unique_asset && product.is_sold) {
        showToast('هذا المشروع القائم تم بيعه بالفعل.', 'error');
        return;
      }
      const cleanSetupFee =
        fulfillmentChoice === 'full_setup' ? Math.max(0, Number(setupPriceLyd ?? 0)) : 0;
      setCart((prev) => {
        const exists = prev.find((i) => i.product.id === product.id);
        if (exists) {
          if (
            fulfillmentChoice !== undefined &&
            (exists.fulfillmentChoice !== fulfillmentChoice ||
              (exists.setupPriceLyd ?? 0) !== cleanSetupFee)
          ) {
            showToast(
              fulfillmentChoice === 'full_setup'
                ? 'تم تحديث الخيار إلى: تركيب وتشغيل كامل'
                : 'تم تحديث الخيار إلى: تحميل ملفات المشروع فقط',
              'success'
            );
            return prev.map((i) =>
              i.product.id === product.id
                ? { ...i, fulfillmentChoice, setupPriceLyd: cleanSetupFee }
                : i
            );
          }
          if (!product.allow_multiple_qty || product.is_unique_asset) {
            showToast('المنتج مضاف بالفعل إلى السلة', 'info');
            return prev;
          }
          showToast('تمت زيادة الكمية في السلة', 'success');
          return prev.map((i) =>
            i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
          );
        }
        showToast(`تمت إضافة "${product.title_ar}" إلى السلة`, 'success');
        return [
          ...prev,
          { product, quantity: 1, fulfillmentChoice, setupPriceLyd: cleanSetupFee },
        ];
      });
    },
    [showToast]
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const updateCartQty = useCallback((productId: string, qty: number) => {
    if (qty < 1) return;
    setCart((prev) =>
      prev.map((i) =>
        i.product.id === productId && i.product.allow_multiple_qty && !i.product.is_unique_asset
          ? { ...i, quantity: Math.min(20, qty) }
          : i
      )
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleFavorite = useCallback(
    (productId: string) => {
      setFavorites((prev) => {
        const exists = prev.includes(productId);
        showToast(exists ? 'تمت الإزالة من المفضلة' : 'تمت الإضافة إلى المفضلة', 'info');
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
    },
    [showToast]
  );

  const isFavorite = useCallback(
    (productId: string) => favorites.includes(productId),
    [favorites]
  );

  const cartCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );
  const cartSubtotal = useMemo(
    () =>
      cart.reduce((acc, item) => {
        const extra =
          item.fulfillmentChoice === 'full_setup'
            ? Math.max(0, Number(item.setupPriceLyd ?? 0))
            : 0;
        return acc + (item.product.price_lyd + extra) * item.quantity;
      }, 0),
    [cart]
  );
  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );
  const formatPrice = useCallback(
    (amountLyd: number) => formatMoneyByCurrency(amountLyd, geo.currency, geo.lydPerUsd),
    [geo.currency, geo.lydPerUsd]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      categories,
      products,
      banners,
      catalogLoading,
      refreshCatalog: loadCatalog,
      storeSettings,
      deliveryMeta,
      refreshSettings,
      geo,
      currency: geo.currency,
      isInternational: geo.isInternational,
      lydPerUsd: geo.lydPerUsd,
      formatPrice,
      lang,
      isRtl: lang === 'ar',
      setLang,
      t: COPY[lang],
      activeTab,
      setActiveTab,
      accountSection,
      setAccountSection,
      selectedCategoryId,
      setSelectedCategoryId,
      selectedDeliveryFilter,
      setSelectedDeliveryFilter,
      searchOpen,
      setSearchOpen,
      cart,
      favorites,
      addToCart,
      removeFromCart,
      updateCartQty,
      clearCart,
      toggleFavorite,
      isFavorite,
      cartCount,
      cartSubtotal,
      user,
      accessToken,
      wallet,
      ledger,
      orders,
      notifications,
      unreadNotifications,
      authModalOpen,
      setAuthModalOpen,
      applySession,
      signOut,
      refreshUserData,
      markNotificationRead,
      status,
      toast,
      showToast,
    }),
    [
      categories,
      products,
      banners,
      catalogLoading,
      loadCatalog,
      storeSettings,
      deliveryMeta,
      refreshSettings,
      geo,
      formatPrice,
      lang,
      setLang,
      activeTab,
      accountSection,
      selectedCategoryId,
      selectedDeliveryFilter,
      searchOpen,
      cart,
      favorites,
      addToCart,
      removeFromCart,
      updateCartQty,
      clearCart,
      toggleFavorite,
      isFavorite,
      cartCount,
      cartSubtotal,
      user,
      accessToken,
      wallet,
      ledger,
      orders,
      notifications,
      unreadNotifications,
      authModalOpen,
      applySession,
      signOut,
      refreshUserData,
      markNotificationRead,
      status,
      toast,
      showToast,
    ]
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
      {toast && (
        <div className="fixed top-4 left-1/2 z-[80] -translate-x-1/2 px-4 w-full max-w-md pointer-events-none pt-safe">
          <div
            className={`mx-auto w-fit max-w-full rounded-2xl px-4 py-2.5 text-xs font-bold text-white shadow-xl backdrop-blur-md ${
              toast.tone === 'success'
                ? 'bg-[#1DBB87]'
                : toast.tone === 'error'
                ? 'bg-[#E04868]'
                : 'bg-[#17183F]'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
