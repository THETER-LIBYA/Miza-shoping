-- ============================================================================
-- ZarnixStore — Migration 0003: Atomic Financial RPCs & Triggers
-- All wallet credits, debits, purchases, and rating aggregations happen atomically.
-- ============================================================================

-- 1. Provision profile, customer role, and zero-balance LYD wallet on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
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

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Recalculate real product ratings from visible reviews
create or replace function public.recalc_product_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_product uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p
  set rating_avg = coalesce((
        select round(avg(r.rating)::numeric, 2)
        from public.reviews r
        where r.product_id = target_product and r.is_visible = true
      ), 0),
      reviews_count = (
        select count(*)
        from public.reviews r
        where r.product_id = target_product and r.is_visible = true
      )
  where p.id = target_product;
  return null;
end;
$$;

drop trigger if exists trg_reviews_recalc on public.reviews;
create trigger trg_reviews_recalc
  after insert or update or delete on public.reviews
  for each row execute function public.recalc_product_rating();

-- 3. Idempotent Atomic Deposit Credit (called ONLY by service role / webhook)
create or replace function public.atomic_credit_deposit(
  p_deposit_id uuid,
  p_provider_tx_id text,
  p_paid_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deposit public.wallet_deposits%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_new_balance numeric(14,2);
  v_ref text;
begin
  if upper(p_currency) <> 'LYD' then
    raise exception 'CURRENCY_MISMATCH';
  end if;

  select * into v_deposit
  from public.wallet_deposits
  where id = p_deposit_id
  for update;

  if not found then
    raise exception 'DEPOSIT_NOT_FOUND';
  end if;

  if v_deposit.status = 'successful' then
    return jsonb_build_object('status', 'already_processed', 'deposit_id', v_deposit.id);
  end if;

  if round(v_deposit.amount_lyd, 2) <> round(p_paid_amount, 2) then
    raise exception 'AMOUNT_MISMATCH';
  end if;

  select * into v_wallet
  from public.wallet_accounts
  where user_id = v_deposit.user_id
  for update;

  if not found then
    insert into public.wallet_accounts (user_id, currency, balance)
    values (v_deposit.user_id, 'LYD', 0)
    returning * into v_wallet;
  end if;

  v_new_balance := v_wallet.balance + v_deposit.amount_lyd;
  v_ref := 'dep_' || v_deposit.id::text;

  update public.wallet_accounts
  set balance = v_new_balance,
      total_deposited = total_deposited + v_deposit.amount_lyd,
      updated_at = now()
  where id = v_wallet.id;

  insert into public.wallet_ledger (
    wallet_id, user_id, tx_type, amount, direction, balance_after,
    reference_key, source, description_ar, metadata
  ) values (
    v_wallet.id, v_deposit.user_id, 'deposit'::public.wallet_tx_type, v_deposit.amount_lyd, 'credit', v_new_balance,
    v_ref, 'mypay_webhook',
    'شحن المحفظة عبر ' || v_deposit.payment_method,
    jsonb_build_object('deposit_id', v_deposit.id, 'provider_tx_id', p_provider_tx_id)
  );

  update public.wallet_deposits
  set status = 'successful',
      provider_reference = coalesce(p_provider_tx_id, provider_reference),
      credited_at = now(),
      updated_at = now()
  where id = v_deposit.id;

  insert into public.notifications (user_id, title_ar, body_ar, category, action_href)
  values (
    v_deposit.user_id,
    'تم شحن محفظتك بنجاح',
    'تمت إضافة ' || v_deposit.amount_lyd::text || ' د.ل إلى رصيد محفظتك.',
    'wallet',
    '/?tab=account&section=wallet'
  );

  return jsonb_build_object(
    'status', 'credited',
    'deposit_id', v_deposit.id,
    'new_balance', v_new_balance
  );
end;
$$;

revoke execute on function public.atomic_credit_deposit(uuid, text, numeric, text) from public, anon, authenticated;

-- 4. Atomic Wallet Purchase (single transaction: validate price, unique asset, coupon, balance, create order, ledger)
create or replace function public.atomic_wallet_purchase(
  p_user_id uuid,
  p_items jsonb, -- [{"product_id":"uuid","quantity":1}]
  p_coupon_code text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallet_accounts%rowtype;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty int;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_coupon public.coupons%rowtype;
  v_order_id uuid;
  v_order_number text;
  v_ledger_ref text;
  v_new_balance numeric(14,2);
  v_line_status public.order_status;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.orders where wallet_ledger_ref = 'ord_' || p_idempotency_key
  ) then
    select id, order_number, total_lyd into v_order_id, v_order_number, v_total
    from public.orders where wallet_ledger_ref = 'ord_' || p_idempotency_key;
    return jsonb_build_object('status', 'already_processed', 'order_id', v_order_id, 'order_number', v_order_number);
  end if;

  -- Verify user not blocked
  if exists (select 1 from public.profiles where id = p_user_id and is_blocked = true) then
    raise exception 'ACCOUNT_BLOCKED';
  end if;

  -- Lock wallet
  select * into v_wallet
  from public.wallet_accounts
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND';
  end if;

  -- Pass 1: Validate products & compute server-authoritative subtotal
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce((v_item->>'quantity')::int, 1));
    select * into v_prod
    from public.products
    where id = (v_item->>'product_id')::uuid
      and is_published = true
      and is_archived = false
    for update;

    if not found then
      raise exception 'PRODUCT_UNAVAILABLE';
    end if;

    if v_prod.is_unique_asset and (v_prod.is_sold or v_qty > 1) then
      raise exception 'UNIQUE_ASSET_ALREADY_SOLD';
    end if;

    if not v_prod.allow_multiple_qty then
      v_qty := 1;
    end if;

    v_subtotal := v_subtotal + (v_prod.price_lyd * v_qty);
  end loop;

  -- Optional coupon validation
  if p_coupon_code is not null and trim(p_coupon_code) <> '' then
    select * into v_coupon
    from public.coupons
    where upper(code) = upper(trim(p_coupon_code))
      and is_active = true
    for update;

    if found then
      if (v_coupon.starts_at is null or now() >= v_coupon.starts_at)
         and (v_coupon.ends_at is null or now() <= v_coupon.ends_at)
         and (v_coupon.usage_limit is null or v_coupon.usage_count < v_coupon.usage_limit)
         and v_subtotal >= v_coupon.min_order_lyd then
        if v_coupon.discount_type = 'percent' then
          v_discount := round((v_subtotal * v_coupon.discount_value / 100.0), 2);
          if v_coupon.max_discount_lyd is not null then
            v_discount := least(v_discount, v_coupon.max_discount_lyd);
          end if;
        else
          v_discount := least(v_subtotal, v_coupon.discount_value);
        end if;
      end if;
    end if;
  end if;

  v_total := greatest(0, v_subtotal - v_discount);

  if v_wallet.balance < v_total then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  v_order_number := 'ZX-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_ledger_ref := 'ord_' || coalesce(p_idempotency_key, gen_random_uuid()::text);
  v_new_balance := v_wallet.balance - v_total;

  -- Deduct wallet atomically
  update public.wallet_accounts
  set balance = v_new_balance,
      total_spent = total_spent + v_total,
      updated_at = now()
  where id = v_wallet.id;

  -- Create order
  insert into public.orders (
    order_number, user_id, subtotal_lyd, discount_lyd, total_lyd,
    coupon_id, status, wallet_ledger_ref
  ) values (
    v_order_number, p_user_id, v_subtotal, v_discount, v_total,
    v_coupon.id, 'processing', v_ledger_ref
  )
  returning id into v_order_id;

  -- Create order items & mark unique projects sold
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid;
    v_qty := case when v_prod.allow_multiple_qty then greatest(1, coalesce((v_item->>'quantity')::int, 1)) else 1 end;

    -- Existing live projects & installed hosted NEVER auto-mark as delivered
    v_line_status := case
      when v_prod.delivery_type = 'full_source_package' and v_prod.instant_delivery then 'ready_for_delivery'::public.order_status
      else 'processing'::public.order_status
    end;

    insert into public.order_items (
      order_id, product_id, title_snapshot, delivery_type,
      unit_price_lyd, quantity, delivery_status, live_site_url, storage_file_path
    ) values (
      v_order_id, v_prod.id, v_prod.title_ar, v_prod.delivery_type,
      v_prod.price_lyd, v_qty, v_line_status, v_prod.live_demo_url, v_prod.private_storage_path
    );

    update public.products
    set sales_count = sales_count + v_qty,
        is_sold = case when is_unique_asset then true else is_sold end
    where id = v_prod.id;
  end loop;

  if v_coupon.id is not null and v_discount > 0 then
    update public.coupons set usage_count = usage_count + 1 where id = v_coupon.id;
    insert into public.coupon_redemptions (coupon_id, user_id, order_id, discount_lyd)
    values (v_coupon.id, p_user_id, v_order_id, v_discount);
  end if;

  -- Immutable ledger record
  insert into public.wallet_ledger (
    wallet_id, user_id, tx_type, amount, direction, balance_after,
    reference_key, source, description_ar, metadata
  ) values (
    v_wallet.id, p_user_id, 'purchase'::public.wallet_tx_type, v_total, 'debit', v_new_balance,
    v_ledger_ref, 'wallet_checkout',
    'شراء طلب رقم ' || v_order_number,
    jsonb_build_object('order_id', v_order_id)
  );

  -- Clear user's cart
  delete from public.cart_items where user_id = p_user_id;

  -- Notification
  insert into public.notifications (user_id, title_ar, body_ar, category, action_href)
  values (
    p_user_id,
    'تمت عملية الشراء بنجاح',
    'تم إنشاء طلبك رقم ' || v_order_number || ' بقيمة ' || v_total::text || ' د.ل.',
    'order',
    '/?tab=account&section=orders'
  );

  return jsonb_build_object(
    'status', 'success',
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_lyd', v_total,
    'new_balance', v_new_balance
  );
end;
$$;

revoke execute on function public.atomic_wallet_purchase(uuid, jsonb, text, text) from public, anon, authenticated;

-- 5. Admin Audited Wallet Adjustment
create or replace function public.atomic_admin_wallet_adjust(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_direction text, -- 'credit' or 'debit'
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallet_accounts%rowtype;
  v_new_balance numeric(14,2);
  v_ref text;
begin
  if not public.is_admin(p_actor_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  if p_reason is null or length(trim(p_reason)) < 5 then
    raise exception 'REASON_REQUIRED';
  end if;

  select * into v_wallet from public.wallet_accounts where user_id = p_target_user_id for update;
  if not found then
    insert into public.wallet_accounts (user_id, currency, balance)
    values (p_target_user_id, 'LYD', 0) returning * into v_wallet;
  end if;

  if p_direction = 'credit' then
    v_new_balance := v_wallet.balance + p_amount;
  elsif p_direction = 'debit' then
    if v_wallet.balance < p_amount then
      raise exception 'INSUFFICIENT_BALANCE';
    end if;
    v_new_balance := v_wallet.balance - p_amount;
  else
    raise exception 'INVALID_DIRECTION';
  end if;

  v_ref := 'adm_' || gen_random_uuid()::text;

  update public.wallet_accounts
  set balance = v_new_balance,
      total_deposited = case when p_direction = 'credit' then total_deposited + p_amount else total_deposited end,
      updated_at = now()
  where id = v_wallet.id;

  insert into public.wallet_ledger (
    wallet_id, user_id, tx_type, amount, direction, balance_after,
    reference_key, source, description_ar, created_by
  ) values (
    v_wallet.id, p_target_user_id,
    case when p_direction = 'credit' then 'admin_credit'::public.wallet_tx_type else 'admin_debit'::public.wallet_tx_type end,
    p_amount, p_direction, v_new_balance,
    v_ref, 'admin_adjustment', p_reason, p_actor_id
  );

  insert into public.admin_audit_logs (
    actor_id, action, target_table, target_id, reason, before_state, after_state
  ) values (
    p_actor_id, 'wallet_' || p_direction, 'wallet_accounts', v_wallet.id::text, p_reason,
    jsonb_build_object('balance', v_wallet.balance),
    jsonb_build_object('balance', v_new_balance, 'amount', p_amount)
  );

  return jsonb_build_object('status', 'ok', 'new_balance', v_new_balance, 'reference', v_ref);
end;
$$;

revoke execute on function public.atomic_admin_wallet_adjust(uuid, uuid, text, numeric, text) from public, anon, authenticated;
