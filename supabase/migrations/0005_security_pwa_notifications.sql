-- ============================================================================
-- ZarnixStore — Migration 0005: Hardened Security, WebAuthn Passkeys,
-- Web Push Notifications, Rate Limiting & Immutable Financial Controls
-- ============================================================================

create extension if not exists pgcrypto;

alter table public.profiles
  add column if not exists last_login_at timestamptz,
  add column if not exists security_version integer not null default 1;

create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0 check (counter >= 0),
  device_type text not null default 'singleDevice',
  backed_up boolean not null default false,
  transports text[] not null default '{}',
  device_name text not null default 'جهاز موثوق',
  aaguid text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists idx_user_passkeys_user on public.user_passkeys(user_id) where revoked_at is null;
create index if not exists idx_user_passkeys_cred on public.user_passkeys(credential_id) where revoked_at is null;

create table if not exists public.auth_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  challenge text not null unique,
  purpose text not null check (purpose in ('register', 'login', 'step_up_wallet', 'step_up_admin', 'step_up_security')),
  ip_hash text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_challenges_lookup on public.auth_challenges(challenge, purpose) where consumed_at is null;
create index if not exists idx_auth_challenges_expires on public.auth_challenges(expires_at);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  device_label text not null default 'متصفح الويب',
  user_agent text,
  is_active boolean not null default true,
  last_success_at timestamptz,
  failure_count integer not null default 0 check (failure_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subs_user on public.push_subscriptions(user_id) where is_active = true;

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push_enabled boolean not null default true,
  orders_enabled boolean not null default true,
  wallet_enabled boolean not null default true,
  security_enabled boolean not null default true,
  promos_enabled boolean not null default true,
  sound_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  biometric_lock_enabled boolean not null default false,
  require_biometric_for_wallet boolean not null default false,
  require_biometric_for_admin boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  ip_hash text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_events_user on public.security_events(user_id, created_at desc);
create index if not exists idx_security_events_severity on public.security_events(severity, created_at desc);
create index if not exists idx_security_events_type on public.security_events(event_type, created_at desc);

create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  hits integer not null default 0 check (hits >= 0),
  window_start timestamptz not null default now(),
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_passkeys enable row level security;
alter table public.auth_challenges enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.security_events enable row level security;
alter table public.rate_limit_buckets enable row level security;

revoke all on table public.auth_challenges from anon, authenticated;
revoke all on table public.rate_limit_buckets from anon, authenticated;
revoke insert, update, delete on table public.security_events from anon, authenticated;
revoke insert, update, delete on table public.wallet_ledger from anon, authenticated;
revoke insert, update, delete on table public.wallet_accounts from anon, authenticated;
revoke insert, update, delete on table public.wallet_deposits from anon, authenticated;
revoke insert, update, delete on table public.payment_transactions from anon, authenticated;
revoke insert, update, delete on table public.payment_webhook_events from anon, authenticated;
revoke insert, update, delete on table public.admin_audit_logs from anon, authenticated;
revoke insert, update, delete on table public.user_passkeys from anon, authenticated;

drop policy if exists "passkeys_select_own" on public.user_passkeys;
create policy "passkeys_select_own" on public.user_passkeys
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

drop policy if exists "push_subs_select_own" on public.push_subscriptions;
create policy "push_subs_select_own" on public.push_subscriptions
  for select using (auth.uid() = user_id);
drop policy if exists "push_subs_delete_own" on public.push_subscriptions;
create policy "push_subs_delete_own" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

drop policy if exists "notif_prefs_select_own" on public.notification_preferences;
create policy "notif_prefs_select_own" on public.notification_preferences
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));
drop policy if exists "notif_prefs_update_own" on public.notification_preferences;
create policy "notif_prefs_update_own" on public.notification_preferences
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
drop policy if exists "notif_prefs_insert_own" on public.notification_preferences;
create policy "notif_prefs_insert_own" on public.notification_preferences
  for insert with check (auth.uid() = user_id);

drop policy if exists "security_events_select_own_or_admin" on public.security_events;
create policy "security_events_select_own_or_admin" on public.security_events
  for select using (auth.uid() = user_id or public.is_admin(auth.uid()));

drop policy if exists "notifications_own_delete" on public.notifications;
create policy "notifications_own_delete" on public.notifications
  for delete using (auth.uid() = user_id);

create or replace function public.prevent_immutable_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'IMMUTABLE_RECORD: % rows cannot be modified or deleted', tg_table_name;
end;
$$;

drop trigger if exists trg_wallet_ledger_immutable on public.wallet_ledger;
create trigger trg_wallet_ledger_immutable
  before update or delete on public.wallet_ledger
  for each row execute function public.prevent_immutable_mutation();

drop trigger if exists trg_admin_audit_immutable on public.admin_audit_logs;
create trigger trg_admin_audit_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_immutable_mutation();

drop trigger if exists trg_security_events_immutable on public.security_events;
create trigger trg_security_events_immutable
  before update or delete on public.security_events
  for each row execute function public.prevent_immutable_mutation();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_wallet_balance_non_negative') then
    alter table public.wallet_accounts add constraint chk_wallet_balance_non_negative check (balance >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_wallet_totals_non_negative') then
    alter table public.wallet_accounts add constraint chk_wallet_totals_non_negative check (total_deposited >= 0 and total_spent >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_ledger_amount_positive') then
    alter table public.wallet_ledger add constraint chk_ledger_amount_positive check (amount > 0 and balance_after >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_deposit_amount_bounds') then
    alter table public.wallet_deposits add constraint chk_deposit_amount_bounds check (amount_lyd >= 10 and amount_lyd <= 5000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_order_totals_non_negative') then
    alter table public.orders add constraint chk_order_totals_non_negative check (subtotal_lyd >= 0 and discount_lyd >= 0 and total_lyd >= 0);
  end if;
exception
  when others then
    raise notice 'Constraint check skipped: %', sqlerrm;
end $$;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = _user_id
      and ur.role = _role
      and p.is_blocked = false
  );
$$;

create or replace function public.is_staff(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = _user_id
      and ur.role in ('support', 'admin', 'super_admin')
      and p.is_blocked = false
  );
$$;

create or replace function public.is_admin(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = _user_id
      and ur.role in ('admin', 'super_admin')
      and p.is_blocked = false
  );
$$;

create or replace function public.check_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer,
  p_block_seconds integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_row public.rate_limit_buckets%rowtype;
  v_retry_after integer := 0;
begin
  if p_bucket_key is null or length(trim(p_bucket_key)) = 0 then
    return jsonb_build_object('allowed', false, 'retry_after', 60);
  end if;

  insert into public.rate_limit_buckets (bucket_key, hits, window_start, updated_at)
  values (p_bucket_key, 0, v_now, v_now)
  on conflict (bucket_key) do nothing;

  select * into v_row
  from public.rate_limit_buckets
  where bucket_key = p_bucket_key
  for update;

  if v_row.blocked_until is not null and v_row.blocked_until > v_now then
    v_retry_after := greatest(1, ceil(extract(epoch from (v_row.blocked_until - v_now)))::int);
    return jsonb_build_object('allowed', false, 'retry_after', v_retry_after, 'hits', v_row.hits, 'blocked', true);
  end if;

  if v_now - v_row.window_start > make_interval(secs => greatest(1, p_window_seconds)) then
    update public.rate_limit_buckets
    set hits = 1,
        window_start = v_now,
        blocked_until = null,
        updated_at = v_now
    where bucket_key = p_bucket_key;
    return jsonb_build_object('allowed', true, 'remaining', greatest(0, p_max_hits - 1), 'hits', 1);
  end if;

  if v_row.hits >= p_max_hits then
    update public.rate_limit_buckets
    set blocked_until = v_now + make_interval(secs => greatest(30, p_block_seconds)),
        updated_at = v_now
    where bucket_key = p_bucket_key;
    return jsonb_build_object('allowed', false, 'retry_after', greatest(30, p_block_seconds), 'hits', v_row.hits, 'blocked', true);
  end if;

  update public.rate_limit_buckets
  set hits = hits + 1,
      updated_at = v_now
  where bucket_key = p_bucket_key;

  return jsonb_build_object('allowed', true, 'remaining', greatest(0, p_max_hits - (v_row.hits + 1)), 'hits', v_row.hits + 1);
end;
$$;

revoke execute on function public.check_rate_limit(text, integer, integer, integer) from public, anon, authenticated;

create or replace function public.cleanup_expired_security_records()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_challenges int := 0;
  v_buckets int := 0;
begin
  delete from public.auth_challenges where expires_at < now() - interval '1 hour';
  get diagnostics v_challenges = row_count;

  delete from public.rate_limit_buckets where updated_at < now() - interval '24 hours';
  get diagnostics v_buckets = row_count;

  return jsonb_build_object('deleted_challenges', v_challenges, 'deleted_buckets', v_buckets);
end;
$$;

revoke execute on function public.cleanup_expired_security_records() from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, phone, email, full_name)
  values (
    new.id,
    new.phone,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', '')
  )
  on conflict (id) do update
    set phone = coalesce(excluded.phone, public.profiles.phone),
        email = coalesce(excluded.email, public.profiles.email);

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;

  insert into public.wallet_accounts (user_id, currency, balance)
  values (new.id, 'LYD', 0)
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

insert into public.notification_preferences (user_id)
select id from auth.users
on conflict (user_id) do nothing;
