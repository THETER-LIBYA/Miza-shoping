-- ============================================================================
-- ZarnixStore — Migration 0001: Complete Core PostgreSQL Schema
-- Backend: Supabase PostgreSQL exclusively (No Firebase)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------- Enums ----------
do $$ begin
  create type public.app_role as enum ('customer', 'support', 'admin', 'super_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.delivery_type as enum (
    'full_source_package',
    'installed_hosted',
    'existing_live_project'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'processing',
    'preparing',
    'ready_for_delivery',
    'delivered',
    'cancelled',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.wallet_tx_type as enum (
    'deposit',
    'purchase',
    'refund',
    'admin_credit',
    'admin_debit'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.deposit_status as enum (
    'pending',
    'successful',
    'failed',
    'expired',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

-- ---------- Helper: updated_at trigger ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- 1. Profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text unique,
  email text,
  avatar_url text,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- 2. User Roles (RBAC) ----------
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null default 'customer',
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(user_id, role)
);
create index if not exists idx_user_roles_user on public.user_roles(user_id);

-- ---------- 3. Categories ----------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  description_ar text,
  icon_key text not null default 'globe',
  icon_url text,
  color_from text not null default '#702BE8',
  color_to text not null default '#3999F5',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_categories_active_sort on public.categories(is_active, sort_order);

-- ---------- 4. Products ----------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  category_id uuid references public.categories(id) on delete set null,
  title_ar text not null,
  subtitle_ar text not null default '',
  short_description_ar text not null default '',
  description_ar text not null default '',
  badge_label_ar text,
  badge_tone text default 'purple',
  delivery_type public.delivery_type not null default 'full_source_package',
  is_unique_asset boolean not null default false,
  is_sold boolean not null default false,
  allow_multiple_qty boolean not null default false,
  instant_delivery boolean not null default true,
  price_lyd numeric(12,2) not null check (price_lyd >= 0),
  original_price_lyd numeric(12,2) check (original_price_lyd is null or original_price_lyd >= 0),
  thumbnail_url text not null default '',
  live_demo_url text,
  video_preview_url text,
  hosting_duration_months int,
  domain_included boolean not null default false,
  renewal_included boolean not null default false,
  license_summary_ar text,
  transfer_checklist_ar text[] not null default '{}',
  rating_avg numeric(3,2) not null default 0 check (rating_avg >= 0 and rating_avg <= 5),
  reviews_count int not null default 0 check (reviews_count >= 0),
  sales_count int not null default 0 check (sales_count >= 0),
  is_featured boolean not null default false,
  is_best_seller boolean not null default false,
  is_published boolean not null default false,
  is_archived boolean not null default false,
  private_storage_path text,
  install_guide_path text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_published on public.products(is_published, is_archived, created_at desc);
create index if not exists idx_products_delivery_type on public.products(delivery_type);
create index if not exists idx_products_bestseller on public.products(is_best_seller, sales_count desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ---------- 5. Product Media ----------
create table if not exists public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  media_type text not null check (media_type in ('image', 'video', 'logo')),
  url text not null,
  caption_ar text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_product_media_product on public.product_media(product_id, sort_order);

-- ---------- 6. Product Technical Specs ----------
create table if not exists public.product_specs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  spec_label text not null,
  spec_value text not null,
  icon_key text default 'cpu',
  sort_order int not null default 0
);
create index if not exists idx_product_specs_product on public.product_specs(product_id, sort_order);

-- ---------- 7. Product Deliverables & Features ----------
create table if not exists public.product_deliverables (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  kind text not null default 'deliverable' check (kind in ('feature', 'deliverable', 'highlight')),
  label_ar text not null,
  icon_key text default 'check',
  sort_order int not null default 0
);
create index if not exists idx_product_deliverables_product on public.product_deliverables(product_id, sort_order);

-- ---------- 8. Banners / CMS Content ----------
create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  placement text not null check (placement in ('hero', 'promo_mid')),
  kicker_ar text,
  title_ar text not null,
  subtitle_ar text,
  cta_label_ar text,
  cta_href text,
  image_url text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- 9. Favorites ----------
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, product_id)
);
create index if not exists idx_favorites_user on public.favorites(user_id);

-- ---------- 10. Cart Items ----------
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity int not null default 1 check (quantity >= 1 and quantity <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, product_id)
);
create index if not exists idx_cart_items_user on public.cart_items(user_id);

-- ---------- 11. Reviews ----------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating >= 1 and rating <= 5),
  comment_ar text not null,
  is_verified_purchase boolean not null default false,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  unique(product_id, user_id)
);
create index if not exists idx_reviews_product on public.reviews(product_id, is_visible, created_at desc);

-- ---------- 12. Coupons ----------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  min_order_lyd numeric(12,2) not null default 0,
  max_discount_lyd numeric(12,2),
  usage_limit int,
  usage_count int not null default 0,
  applies_to_category_id uuid references public.categories(id) on delete set null,
  applies_to_product_id uuid references public.products(id) on delete set null,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- 13. Wallet Accounts ----------
create table if not exists public.wallet_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  currency text not null default 'LYD' check (currency = 'LYD'),
  balance numeric(14,2) not null default 0 check (balance >= 0),
  total_deposited numeric(14,2) not null default 0 check (total_deposited >= 0),
  total_spent numeric(14,2) not null default 0 check (total_spent >= 0),
  updated_at timestamptz not null default now()
);

-- ---------- 14. Immutable Wallet Ledger ----------
create table if not exists public.wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallet_accounts(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  tx_type public.wallet_tx_type not null,
  amount numeric(14,2) not null check (amount > 0),
  direction text not null check (direction in ('credit', 'debit')),
  balance_after numeric(14,2) not null check (balance_after >= 0),
  reference_key text not null unique,
  source text not null,
  description_ar text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_wallet_ledger_user on public.wallet_ledger(user_id, created_at desc);

-- ---------- 15. Wallet Deposits ----------
create table if not exists public.wallet_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_lyd numeric(12,2) not null check (amount_lyd > 0),
  currency text not null default 'LYD' check (currency = 'LYD'),
  payment_method text not null,
  status public.deposit_status not null default 'pending',
  provider text not null default 'mypay',
  provider_reference text unique,
  checkout_url text,
  idempotency_key text not null unique,
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_wallet_deposits_user on public.wallet_deposits(user_id, created_at desc);
create index if not exists idx_wallet_deposits_status on public.wallet_deposits(status);

-- ---------- 16. Payment Transactions (MyPay) ----------
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid references public.wallet_deposits(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null default 'mypay',
  provider_tx_id text unique,
  payment_method text not null,
  amount_lyd numeric(12,2) not null check (amount_lyd > 0),
  currency text not null default 'LYD',
  status text not null,
  raw_response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- 17. Payment Webhook Events (Idempotency & Audit) ----------
create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mypay',
  event_id text not null unique,
  signature_valid boolean not null,
  payload jsonb not null,
  processed boolean not null default false,
  processing_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------- 18. Orders ----------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  subtotal_lyd numeric(12,2) not null check (subtotal_lyd >= 0),
  discount_lyd numeric(12,2) not null default 0 check (discount_lyd >= 0),
  total_lyd numeric(12,2) not null check (total_lyd >= 0),
  coupon_id uuid references public.coupons(id) on delete set null,
  status public.order_status not null default 'processing',
  wallet_ledger_ref text unique,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_orders_user on public.orders(user_id, created_at desc);
create index if not exists idx_orders_status on public.orders(status, created_at desc);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------- 19. Order Items & Delivery Payload ----------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  title_snapshot text not null,
  delivery_type public.delivery_type not null,
  unit_price_lyd numeric(12,2) not null check (unit_price_lyd >= 0),
  quantity int not null default 1 check (quantity >= 1),
  delivery_status public.order_status not null default 'processing',
  delivery_url text,
  live_site_url text,
  hosting_started_at timestamptz,
  hosting_expires_at timestamptz,
  admin_access_notes text,
  storage_file_path text,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_order_items_order on public.order_items(order_id);

-- ---------- 20. Coupon Redemptions ----------
create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete cascade,
  discount_lyd numeric(12,2) not null,
  created_at timestamptz not null default now(),
  unique(coupon_id, order_id)
);

-- ---------- 21. Notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title_ar text not null,
  body_ar text not null,
  category text not null default 'general',
  action_href text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications(user_id, is_read, created_at desc);

-- ---------- 22. Support Tickets & Messages ----------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  subject_ar text not null,
  status public.ticket_status not null default 'open',
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_support_tickets_user on public.support_tickets(user_id, created_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  is_staff_reply boolean not null default false,
  message_body text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_support_messages_ticket on public.support_messages(ticket_id, created_at asc);

-- ---------- 23. Admin Audit Logs (Append-only) ----------
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_table text not null,
  target_id text,
  reason text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_created on public.admin_audit_logs(created_at desc);

-- ---------- 24. App Settings ----------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Enable Realtime on notifications & wallet_accounts
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.wallet_accounts;
exception when duplicate_object then null; end $$;
