import { NextRequest, NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const { pathname } = req.nextUrl;

  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('X-DNS-Prefetch-Control', 'off');
  res.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), usb=(), serial=(), payment=(self), publickey-credentials-get=(self), publickey-credentials-create=(self)'
  );

  const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  let supabaseWs = '';
  try {
    if (supabaseOrigin) {
      const u = new URL(supabaseOrigin);
      supabaseWs = `wss://${u.host} https://${u.host}`;
    }
  } catch {
    // ignore invalid env URL
  }
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: https: ${supabaseOrigin}`.trim(),
    `connect-src 'self' https: wss: ${supabaseWs}`.trim(),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
  ].join('; ');
  res.headers.set('Content-Security-Policy', csp);

  if (pathname.startsWith('/admin') || pathname.startsWith('/api/')) {
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.headers.set('Pragma', 'no-cache');
    res.headers.set('Expires', '0');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  }

  return res;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|pwa-.*\\.png|apple-touch-icon.png|icon.svg|images/).*)',
  ],
};
