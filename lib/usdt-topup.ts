import type { SupabaseClient } from '@supabase/supabase-js';

export const USDT_CONFIG_KEY = 'usdt_topup_config';
export const USDT_REQUEST_PREFIX = 'usdt_req_';

export type UsdtNetwork = 'TRC20' | 'BEP20';
export type UsdtRequestStatus = 'pending' | 'processing' | 'approved' | 'rejected';

export interface UsdtTopupConfig {
  enabled: boolean;
  trc20_address: string;
  bep20_address: string;
  rate_lyd_per_usdt: number;
  min_usdt: number;
  max_usdt: number;
  instructions_ar: string;
  updated_at?: string;
}

export interface UsdtTopupRequestRecord {
  id: string;
  user_id: string;
  network: UsdtNetwork;
  amount_usdt: number;
  rate_lyd_per_usdt: number;
  estimated_lyd: number;
  credited_lyd?: number | null;
  wallet_address_used: string;
  tx_hash: string;
  sender_wallet?: string | null;
  note?: string | null;
  status: UsdtRequestStatus;
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  credited_at?: string | null;
  ledger_ref?: string | null;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_USDT_CONFIG: UsdtTopupConfig = {
  enabled: false,
  trc20_address: '',
  bep20_address: '',
  rate_lyd_per_usdt: 6.0,
  min_usdt: 50,
  max_usdt: 25000,
  instructions_ar:
    'أرسل مبلغ USDT بدقة عبر الشبكة المختارة فقط، ثم أدخل معرّف العملية (TxID). تتم المراجعة وشحن محفظتك بالدينار الليبي فور التأكد من وصول التحويل.',
};

export const USDT_NETWORK_META: Record<
  UsdtNetwork,
  {
    id: UsdtNetwork;
    name: string;
    shortLabel: string;
    chainLabel: string;
    badgeCls: string;
    warningAr: string;
  }
> = {
  TRC20: {
    id: 'TRC20',
    name: 'TRON (TRC20)',
    shortLabel: 'TRC20 · TRON',
    chainLabel: 'شبكة ترون (TRC20)',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    warningAr: 'تأكد من اختيار شبكة TRON (TRC20) فقط عند الإرسال. الإرسال على شبكة أخرى قد يسبب فقدان الرصيد.',
  },
  BEP20: {
    id: 'BEP20',
    name: 'BNB Smart Chain (BEP20)',
    shortLabel: 'BEP20 · BNB',
    chainLabel: 'شبكة بينانس الذكية (BEP20)',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    warningAr:
      'تأكد من اختيار شبكة BNB Smart Chain (BEP20) فقط عند الإرسال. الإرسال على شبكة أخرى قد يسبب فقدان الرصيد.',
  },
};

export function isValidTrc20Address(addr: string): boolean {
  return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr.trim());
}

export function isValidBep20Address(addr: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(addr.trim());
}

export function isValidUsdtAddress(network: UsdtNetwork, addr: string): boolean {
  const clean = addr.trim();
  if (!clean) return false;
  return network === 'TRC20' ? isValidTrc20Address(clean) : isValidBep20Address(clean);
}

export function normalizeUsdtConfig(raw: unknown): UsdtTopupConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_USDT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const rateRaw = Number(obj.rate_lyd_per_usdt);
  const minRaw = Number(obj.min_usdt);
  const maxRaw = Number(obj.max_usdt);

  const rate = Number.isFinite(rateRaw) && rateRaw > 0 && rateRaw <= 100 ? Number(rateRaw.toFixed(4)) : DEFAULT_USDT_CONFIG.rate_lyd_per_usdt;
  const minUsdt = Number.isFinite(minRaw) && minRaw >= 1 && minRaw <= 50000 ? Number(minRaw.toFixed(2)) : DEFAULT_USDT_CONFIG.min_usdt;
  const maxUsdt =
    Number.isFinite(maxRaw) && maxRaw >= minUsdt && maxRaw <= 500000
      ? Number(maxRaw.toFixed(2))
      : Math.max(minUsdt, DEFAULT_USDT_CONFIG.max_usdt);

  return {
    enabled: Boolean(obj.enabled),
    trc20_address: typeof obj.trc20_address === 'string' ? obj.trc20_address.trim() : '',
    bep20_address: typeof obj.bep20_address === 'string' ? obj.bep20_address.trim() : '',
    rate_lyd_per_usdt: rate,
    min_usdt: minUsdt,
    max_usdt: maxUsdt,
    instructions_ar:
      typeof obj.instructions_ar === 'string' && obj.instructions_ar.trim().length > 0
        ? obj.instructions_ar.trim().slice(0, 600)
        : DEFAULT_USDT_CONFIG.instructions_ar,
    updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : undefined,
  };
}

export function normalizeUsdtRequest(raw: unknown): UsdtTopupRequestRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.user_id !== 'string') return null;
  const network: UsdtNetwork = o.network === 'BEP20' ? 'BEP20' : 'TRC20';
  const status: UsdtRequestStatus =
    o.status === 'processing' || o.status === 'approved' || o.status === 'rejected'
      ? o.status
      : 'pending';
  return {
    id: o.id,
    user_id: o.user_id,
    network,
    amount_usdt: Number(o.amount_usdt ?? 0),
    rate_lyd_per_usdt: Number(o.rate_lyd_per_usdt ?? 0),
    estimated_lyd: Number(o.estimated_lyd ?? 0),
    credited_lyd: o.credited_lyd !== undefined && o.credited_lyd !== null ? Number(o.credited_lyd) : null,
    wallet_address_used: typeof o.wallet_address_used === 'string' ? o.wallet_address_used : '',
    tx_hash: typeof o.tx_hash === 'string' ? o.tx_hash : '',
    sender_wallet: typeof o.sender_wallet === 'string' ? o.sender_wallet : null,
    note: typeof o.note === 'string' ? o.note : null,
    status,
    admin_note: typeof o.admin_note === 'string' ? o.admin_note : null,
    reviewed_by: typeof o.reviewed_by === 'string' ? o.reviewed_by : null,
    reviewed_at: typeof o.reviewed_at === 'string' ? o.reviewed_at : null,
    credited_at: typeof o.credited_at === 'string' ? o.credited_at : null,
    ledger_ref: typeof o.ledger_ref === 'string' ? o.ledger_ref : null,
    created_at: typeof o.created_at === 'string' ? o.created_at : new Date().toISOString(),
    updated_at: typeof o.updated_at === 'string' ? o.updated_at : new Date().toISOString(),
  };
}

export async function loadUsdtConfig(supabase: SupabaseClient): Promise<UsdtTopupConfig> {
  const { data } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', USDT_CONFIG_KEY)
    .maybeSingle();
  return normalizeUsdtConfig(data?.value);
}

export function usdtRequestKey(id: string): string {
  return `${USDT_REQUEST_PREFIX}${id}`;
}

export function getUsdtAddressForNetwork(config: UsdtTopupConfig, network: UsdtNetwork): string {
  return network === 'TRC20' ? config.trc20_address.trim() : config.bep20_address.trim();
}
