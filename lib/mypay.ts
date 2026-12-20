import crypto from 'node:crypto';
import {
  ALL_MYPAY_METHODS,
  normalizeMyPayGatewayAlias,
  type MyPayMethodMeta,
} from '@/lib/mypay-methods';

export { ALL_MYPAY_METHODS, normalizeMyPayGatewayAlias, type MyPayMethodMeta };

export function getMyPayBaseUrl(): string | null {
  const raw = process.env.MYPAY_BASE_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

export function getEnabledMyPayMethods(): string[] {
  const raw = process.env.MYPAY_ENABLED_METHODS ?? '';
  const valid = new Set(ALL_MYPAY_METHODS.map((m) => m.id));
  const unique = new Set<string>();
  for (const part of raw.split(',')) {
    const normalized = normalizeMyPayGatewayAlias(part);
    if (normalized && valid.has(normalized)) {
      unique.add(normalized);
    }
  }
  return Array.from(unique);
}

export function isMyPayConfigured(): boolean {
  return Boolean(
    getMyPayBaseUrl() &&
      process.env.MYPAY_CLIENT_ID &&
      process.env.MYPAY_CLIENT_SECRET &&
      process.env.MYPAY_WEBHOOK_SECRET
  );
}

export interface MyPayTokenResponse {
  message?: { code?: number; success?: string[]; error?: string[] };
  data?: { access_token?: string; expire_time?: number };
  access_token?: string;
  token?: string;
  type?: string;
}

/**
 * Official MyPay Authentication Flow:
 * Each access_token is tied to ONE payment session (one POST /payment/create call)
 * and is valid for 600 seconds. Never cache or reuse tokens across different orders.
 */
export async function createMyPayAccessToken(): Promise<string> {
  const baseUrl = getMyPayBaseUrl();
  const clientId = process.env.MYPAY_CLIENT_ID;
  const secretId = process.env.MYPAY_CLIENT_SECRET;

  if (!baseUrl || !clientId || !secretId) {
    throw new Error('MYPAY_NOT_CONFIGURED');
  }

  const res = await fetch(`${baseUrl}/authentication/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      secret_id: secretId,
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error('MYPAY_AUTH_FAILED');
  }

  const json = (await res.json()) as MyPayTokenResponse;
  const token = json.data?.access_token ?? json.access_token ?? json.token;
  if (!token) {
    throw new Error('MYPAY_TOKEN_MISSING');
  }

  return token;
}

export interface MyPayPaymentStatusData {
  status: 'created' | 'pending' | 'success' | 'expired' | 'cancelled' | 'failed' | string;
  token?: string;
  custom?: string;
  amount?: number | string;
  currency?: string;
  gateway?: string;
  transaction_id?: string | null;
  trx_ref?: string | null;
  environment?: string;
  updated_at?: string;
}

/**
 * Official MyPay Payment Status (Reconciliation):
 * GET /payment/status?token=...&custom=...
 * Authenticated via HTTP Basic Auth: base64(client_id:secret_id).
 */
export async function fetchMyPayPaymentStatus(params: {
  token?: string | null;
  custom?: string | null;
}): Promise<{ ok: boolean; statusCode: number; data?: MyPayPaymentStatusData; error?: string }> {
  const baseUrl = getMyPayBaseUrl();
  const clientId = process.env.MYPAY_CLIENT_ID;
  const secretId = process.env.MYPAY_CLIENT_SECRET;

  if (!baseUrl || !clientId || !secretId) {
    return { ok: false, statusCode: 503, error: 'MYPAY_NOT_CONFIGURED' };
  }

  const query = new URLSearchParams();
  if (params.token?.trim()) query.set('token', params.token.trim());
  if (params.custom?.trim()) query.set('custom', params.custom.trim());
  if (!query.toString()) {
    return { ok: false, statusCode: 400, error: 'MISSING_TOKEN_OR_CUSTOM' };
  }

  const basicCreds = Buffer.from(`${clientId}:${secretId}`, 'utf8').toString('base64');
  const res = await fetch(`${baseUrl}/payment/status?${query.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${basicCreds}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  let json: {
    data?: MyPayPaymentStatusData;
    message?: { error?: string[] };
    type?: string;
  } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    return { ok: false, statusCode: res.status, error: 'MYPAY_INVALID_RESPONSE' };
  }

  if (!res.ok || !json.data) {
    return {
      ok: false,
      statusCode: res.status,
      error: json.message?.error?.[0] ?? 'MYPAY_STATUS_ENQUIRY_FAILED',
    };
  }

  return { ok: true, statusCode: res.status, data: json.data };
}

export function verifyMyPaySignature(rawBody: string, signatureHeader: string): boolean {
  const secret = process.env.MYPAY_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const a = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
