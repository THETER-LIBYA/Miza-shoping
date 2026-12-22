'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

function getOrCreateSessionId(): string {
  const key = 'miza_vs_id';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && existing.length >= 10) return existing;
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(key, random);
    return random;
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function StoreAnalyticsTracker() {
  const pathname = usePathname();
  const sidRef = useRef<string>('');
  const lastPathRef = useRef<string>('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/offline')) return;

    if (!sidRef.current) {
      sidRef.current = getOrCreateSessionId();
    }

    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source');
    const utmCampaign = params.get('utm_campaign');
    const isInitialForPath = lastPathRef.current !== pathname;
    lastPathRef.current = pathname;

    const sendEvent = (heartbeat: boolean) => {
      if (document.visibilityState !== 'visible') return;
      const body = JSON.stringify({
        path: pathname,
        sid: sidRef.current,
        referrer: document.referrer || null,
        utm_source: utmSource || null,
        utm_campaign: utmCampaign || null,
        heartbeat,
      });
      if (navigator.sendBeacon && heartbeat) {
        const blob = new Blob([body], { type: 'application/json' });
        navigator.sendBeacon('/api/analytics/track', blob);
        return;
      }
      void fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    };

    if (isInitialForPath) {
      sendEvent(false);
    }

    const interval = window.setInterval(() => sendEvent(true), 60_000);
    return () => window.clearInterval(interval);
  }, [pathname]);

  return null;
}
