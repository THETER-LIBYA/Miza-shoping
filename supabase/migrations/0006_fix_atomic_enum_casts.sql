-- ============================================================================
-- Migration 0006: Fix explicit enum casts in atomic_admin_wallet_adjust
-- Fixes PostgreSQL error:
--   column "tx_type" is of type wallet_tx_type but expression is of type text
-- ============================================================================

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
  v_tx_type public.wallet_tx_type;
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
    v_tx_type := 'admin_credit'::public.wallet_tx_type;
  elsif p_direction = 'debit' then
    if v_wallet.balance < p_amount then
      raise exception 'INSUFFICIENT_BALANCE';
    end if;
    v_new_balance := v_wallet.balance - p_amount;
    v_tx_type := 'admin_debit'::public.wallet_tx_type;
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
    v_tx_type,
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
