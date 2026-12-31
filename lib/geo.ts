export type DisplayCurrency = 'LYD' | 'USD';

export interface VisitorGeoInfo {
  countryCode: string;
  isInternational: boolean;
  currency: DisplayCurrency;
  lydPerUsd: number;
}

export const DEFAULT_VISITOR_GEO: VisitorGeoInfo = {
  countryCode: 'LY',
  isInternational: false,
  currency: 'LYD',
  lydPerUsd: 6.0,
};

function sanitizeIsoCountry(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  if (code === 'XX' || code === 'T1') return null;
  return code;
}

/**
 * Extracts visitor ISO-3166 alpha-2 country code from edge headers injected by Vercel or Cloudflare.
 * Returns null when unavailable (e.g., localhost development).
 */
export function resolveVisitorCountryCode(headers: Headers): string | null {
  const candidates = [
    headers.get('x-vercel-ip-country'),
    headers.get('cf-ipcountry'),
    headers.get('x-country-code'),
  ];
  for (const raw of candidates) {
    const clean = sanitizeIsoCountry(raw);
    if (clean) return clean;
  }
  return null;
}

/**
 * Treats Libya (`LY`) and unknown/local development headers as domestic (`true`).
 * Any confirmed non-Libyan ISO country code (`DZ`, `EG`, `TN`, `NG`, etc.) returns `false`.
 */
export function isVisitorInLibya(countryCode: string | null): boolean {
  if (!countryCode) return true;
  return countryCode === 'LY';
}

export function buildVisitorGeoInfo(
  headers: Headers,
  lydPerUsdRaw: number
): VisitorGeoInfo {
  const countryCode = resolveVisitorCountryCode(headers);
  const inLibya = isVisitorInLibya(countryCode);
  const safeRate =
    Number.isFinite(lydPerUsdRaw) && lydPerUsdRaw > 0 && lydPerUsdRaw <= 100
      ? Number(lydPerUsdRaw.toFixed(4))
      : DEFAULT_VISITOR_GEO.lydPerUsd;

  return {
    countryCode: countryCode ?? 'LY',
    isInternational: !inLibya,
    currency: inLibya ? 'LYD' : 'USD',
    lydPerUsd: safeRate,
  };
}
