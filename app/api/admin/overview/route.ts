import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;

  const daysParam = Number(req.nextUrl.searchParams.get('days') || '14');
  const days = [7, 14, 30].includes(daysParam) ? daysParam : 14;

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [
    ordersRes,
    orderItemsRes,
    usersRes,
    productsRes,
    walletsRes,
    depositsRes,
    recentOrdersRes,
    auditRes,
    ticketsRes,
    reviewsRes,
    couponsRes,
    bannersRes,
    recentUsersRes,
    categoriesRes,
    usdtRowsRes,
    liveChatRowsRes,
  ] = await Promise.all([
    supabase.from('orders').select('id, total_lyd, status, created_at'),
    supabase.from('order_items').select('order_id, product_id, title_snapshot, delivery_type, quantity, unit_price_lyd'),
    supabase.from('profiles').select('id, is_blocked', { count: 'exact' }),
    supabase.from('products').select('id, delivery_type, is_published, is_archived, is_sold'),
    supabase.from('wallet_accounts').select('balance'),
    supabase.from('wallet_deposits').select('amount_lyd, status, created_at'),
    supabase
      .from('orders')
      .select('id, order_number, total_lyd, status, created_at, profiles(full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('admin_audit_logs')
      .select('id, action, target_table, target_id, reason, created_at, profiles(full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(12),
    supabase.from('support_tickets').select('id, status'),
    supabase.from('reviews').select('id, is_visible'),
    supabase.from('coupons').select('id, is_active'),
    supabase.from('banners').select('id, is_active'),
    supabase
      .from('profiles')
      .select('id, full_name, phone, created_at, is_blocked')
      .order('created_at', { ascending: false })
      .limit(6),
    supabase.from('categories').select('id', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('app_settings').select('value').like('key', 'usdt_req_%').limit(500),
    supabase.from('app_settings').select('value').like('key', 'live_chat_%').limit(300),
  ]);

  const orders = ordersRes.data ?? [];
  const validOrders = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'refunded');
  const validOrderIds = new Set(validOrders.map((o) => o.id));
  const totalSales = validOrders.reduce((s, o) => s + Number(o.total_lyd ?? 0), 0);
  const todaySales = validOrders
    .filter((o) => o.created_at >= startOfDay)
    .reduce((s, o) => s + Number(o.total_lyd ?? 0), 0);
  const monthSales = validOrders
    .filter((o) => o.created_at >= startOfMonth)
    .reduce((s, o) => s + Number(o.total_lyd ?? 0), 0);

  // Build real daily sales & order count series
  const dayBuckets = new Map<string, { sales: number; orders: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, { sales: 0, orders: 0 });
  }
  for (const ord of validOrders) {
    const key = String(ord.created_at).slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.sales += Number(ord.total_lyd ?? 0);
      bucket.orders += 1;
    }
  }
  const salesSeries = Array.from(dayBuckets.entries()).map(([date, val]) => ({
    date: date.slice(5),
    sales: Number(val.sales.toFixed(2)),
    orders: val.orders,
  }));

  // Orders by status breakdown
  const statusMap = new Map<string, number>();
  for (const o of orders) {
    statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
  }
  const ordersByStatus = Array.from(statusMap.entries()).map(([status, count]) => ({
    status,
    count,
  }));

  // Products by delivery type breakdown
  const activeProducts = (productsRes.data ?? []).filter((p) => !p.is_archived);
  const deliveryMap = new Map<string, number>([
    ['full_source_package', 0],
    ['installed_hosted', 0],
    ['existing_live_project', 0],
  ]);
  for (const p of activeProducts) {
    deliveryMap.set(p.delivery_type, (deliveryMap.get(p.delivery_type) ?? 0) + 1);
  }
  const deliveryBreakdown = Array.from(deliveryMap.entries()).map(([delivery_type, count]) => ({
    delivery_type,
    count,
  }));

  // Real best-selling products aggregation (excluding cancelled/refunded orders)
  const prodAgg = new Map<string, { title: string; units: number; revenue: number }>();
  for (const item of orderItemsRes.data ?? []) {
    if (!validOrderIds.has(item.order_id)) continue;
    const cur = prodAgg.get(item.product_id) ?? {
      title: item.title_snapshot,
      units: 0,
      revenue: 0,
    };
    cur.units += Number(item.quantity ?? 1);
    cur.revenue += Number(item.quantity ?? 1) * Number(item.unit_price_lyd ?? 0);
    prodAgg.set(item.product_id, cur);
  }
  const topProducts = Array.from(prodAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const totalWalletBalance = (walletsRes.data ?? []).reduce(
    (s, w) => s + Number(w.balance ?? 0),
    0
  );
  const deposits = depositsRes.data ?? [];
  const successfulDeposits = deposits
    .filter((d) => d.status === 'successful')
    .reduce((s, d) => s + Number(d.amount_lyd ?? 0), 0);
  const pendingDeposits = deposits.filter((d) => d.status === 'pending').length;

  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'processing' || o.status === 'preparing'
  ).length;
  const openTicketsCount = (ticketsRes.data ?? []).filter(
    (t) => t.status === 'open' || t.status === 'in_progress'
  ).length;
  const hiddenReviewsCount = (reviewsRes.data ?? []).filter((r) => !r.is_visible).length;
  const activeCouponsCount = (couponsRes.data ?? []).filter((c) => c.is_active).length;
  const activeBannersCount = (bannersRes.data ?? []).filter((b) => b.is_active).length;
  const blockedUsersCount = (usersRes.data ?? []).filter((u) => u.is_blocked).length;

  return NextResponse.json({
    configured: true,
    roles: auth.roles,
    days,
    stats: {
      totalSales,
      todaySales,
      monthSales,
      ordersCount: orders.length,
      pendingOrdersCount,
      usersCount: usersRes.count ?? (usersRes.data?.length ?? 0),
      blockedUsersCount,
      productsCount: activeProducts.length,
      publishedProductsCount: activeProducts.filter((p) => p.is_published).length,
      totalWalletBalance,
      successfulDeposits,
      pendingDeposits,
      pendingUsdtCount: (usdtRowsRes.data ?? []).filter((r) => {
        const v = r.value as { status?: string } | null;
        return v?.status === 'pending' || v?.status === 'processing';
      }).length,
      openTicketsCount,
      unreadLiveChatsCount: (liveChatRowsRes.data ?? []).filter((r) => {
        const v = r.value as { unread_for_admin?: number } | null;
        return Number(v?.unread_for_admin ?? 0) > 0;
      }).length,
      hiddenReviewsCount,
      activeCouponsCount,
      activeBannersCount,
      categoriesCount: categoriesRes.count ?? 0,
      avgOrderValue: validOrders.length > 0 ? totalSales / validOrders.length : 0,
    },
    salesSeries,
    ordersByStatus,
    deliveryBreakdown,
    topProducts,
    recentOrders: recentOrdersRes.data ?? [],
    recentUsers: recentUsersRes.data ?? [],
    auditLogs: auditRes.data ?? [],
  });
}
