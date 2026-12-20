-- ============================================================================
-- ZarnixStore — Migration 0002: Row-Level Security (RLS) & RBAC Policies
-- Zero client trust on wallets, orders, prices, files, and admin roles.
-- ============================================================================

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  );
$$;

create or replace function public.is_staff(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role in ('support', 'admin', 'super_admin')
  );
$$;

create or replace function public.is_admin(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role in ('admin', 'super_admin')
  );
$$;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_media enable row level security;
alter table public.product_specs enable row level security;
alter table public.product_deliverables enable row level security;
alter table public.banners enable row level security;
alter table public.favorites enable row level security;
alter table public.cart_items enable row level security;
alter table public.reviews enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.wallet_accounts enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.wallet_deposits enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.app_settings enable row level security;

-- PROFILES
create policy "profiles_select_own_or_staff" on public.profiles
  for select using (auth.uid() = id or public.is_staff(auth.uid()));
create policy "profiles_update_own_safe" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and is_blocked = (select is_blocked from public.profiles where id = auth.uid()));
create policy "profiles_admin_update" on public.profiles
  for update using (public.is_admin(auth.uid()));

-- USER ROLES (no self-elevation ever)
create policy "user_roles_select_own_or_admin" on public.user_roles
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));
create policy "user_roles_super_admin_manage" on public.user_roles
  for all using (public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'super_admin'));

-- CATEGORIES (public read active, admin write)
create policy "categories_public_read" on public.categories
  for select using (is_active = true or public.is_admin(auth.uid()));
create policy "categories_admin_manage" on public.categories
  for all using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- PRODUCTS (public read published, admin write; private_storage_path protected via RPC/API)
create policy "products_public_read" on public.products
  for select using ((is_published = true and is_archived = false) or public.is_admin(auth.uid()));
create policy "products_admin_manage" on public.products
  for all using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- PRODUCT MEDIA / SPECS / DELIVERABLES
create policy "product_media_read" on public.product_media
  for select using (
    exists (select 1 from public.products p where p.id = product_id and ((p.is_published and not p.is_archived) or public.is_admin(auth.uid())))
  );
create policy "product_media_admin" on public.product_media
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "product_specs_read" on public.product_specs
  for select using (
    exists (select 1 from public.products p where p.id = product_id and ((p.is_published and not p.is_archived) or public.is_admin(auth.uid())))
  );
create policy "product_specs_admin" on public.product_specs
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "product_deliverables_read" on public.product_deliverables
  for select using (
    exists (select 1 from public.products p where p.id = product_id and ((p.is_published and not p.is_archived) or public.is_admin(auth.uid())))
  );
create policy "product_deliverables_admin" on public.product_deliverables
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- BANNERS
create policy "banners_public_read" on public.banners
  for select using (is_active = true or public.is_admin(auth.uid()));
create policy "banners_admin_manage" on public.banners
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- FAVORITES
create policy "favorites_own_all" on public.favorites
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- CART ITEMS
create policy "cart_items_own_all" on public.cart_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- REVIEWS
create policy "reviews_public_visible" on public.reviews
  for select using (is_visible = true or auth.uid() = user_id or public.is_staff(auth.uid()));
create policy "reviews_insert_own" on public.reviews
  for insert with check (auth.uid() = user_id);
create policy "reviews_admin_manage" on public.reviews
  for update using (public.is_staff(auth.uid()));
create policy "reviews_admin_delete" on public.reviews
  for delete using (public.is_admin(auth.uid()) or auth.uid() = user_id);

-- COUPONS (read by admins only; validated server-side via RPC)
create policy "coupons_admin_all" on public.coupons
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "coupon_redemptions_select" on public.coupon_redemptions
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- WALLET ACCOUNTS (STRICT: read-only for owner & admin, NO client writes!)
create policy "wallet_accounts_select" on public.wallet_accounts
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- WALLET LEDGER (IMMUTABLE: read-only for owner & admin)
create policy "wallet_ledger_select" on public.wallet_ledger
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- WALLET DEPOSITS (read-only for owner & admin; created via Edge Function / Service Role)
create policy "wallet_deposits_select" on public.wallet_deposits
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- PAYMENT TRANSACTIONS & WEBHOOK EVENTS (admin only / service role)
create policy "payment_tx_select" on public.payment_transactions
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));
create policy "webhook_events_admin_select" on public.payment_webhook_events
  for select using (public.is_admin(auth.uid()));

-- ORDERS & ORDER ITEMS (read own or staff; NO client insert/update!)
create policy "orders_select" on public.orders
  for select using (auth.uid() = user_id or public.is_staff(auth.uid()));
create policy "orders_admin_update" on public.orders
  for update using (public.is_admin(auth.uid()));

create policy "order_items_select" on public.order_items
  for select using (
    exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_staff(auth.uid())))
  );
create policy "order_items_admin_update" on public.order_items
  for update using (public.is_admin(auth.uid()));

-- NOTIFICATIONS
create policy "notifications_own_select" on public.notifications
  for select using (auth.uid() = user_id);
create policy "notifications_own_update_read" on public.notifications
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- SUPPORT TICKETS & MESSAGES
create policy "tickets_select" on public.support_tickets
  for select using (auth.uid() = user_id or public.is_staff(auth.uid()));
create policy "tickets_insert_own" on public.support_tickets
  for insert with check (auth.uid() = user_id);
create policy "tickets_staff_update" on public.support_tickets
  for update using (public.is_staff(auth.uid()));

create policy "ticket_messages_select" on public.support_messages
  for select using (
    exists (select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.is_staff(auth.uid())))
  );
create policy "ticket_messages_insert" on public.support_messages
  for insert with check (
    auth.uid() = sender_id and (
      exists (select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.is_staff(auth.uid())))
    )
  );

-- ADMIN AUDIT LOGS (append via server/RPC only, readable by admin)
create policy "audit_logs_admin_select" on public.admin_audit_logs
  for select using (public.is_admin(auth.uid()));

-- APP SETTINGS
create policy "app_settings_public_read" on public.app_settings
  for select using (key in ('store_public', 'payments_public', 'policies_public') or public.is_admin(auth.uid()));
create policy "app_settings_admin_manage" on public.app_settings
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Private Storage Bucket setup (product deliverables — NEVER public!)
insert into storage.buckets (id, name, public)
values ('product-deliverables', 'product-deliverables', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('product-media-public', 'product-media-public', true)
on conflict (id) do nothing;

create policy "public_media_read" on storage.objects
  for select using (bucket_id = 'product-media-public');
create policy "public_media_admin_write" on storage.objects
  for all using (bucket_id = 'product-media-public' and public.is_admin(auth.uid()));
create policy "deliverables_admin_only" on storage.objects
  for all using (bucket_id = 'product-deliverables' and public.is_admin(auth.uid()));
