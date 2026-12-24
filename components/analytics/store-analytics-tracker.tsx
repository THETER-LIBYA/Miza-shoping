'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '@/context/store-context';

function getOrCreateSessionState(): { sid: string; isReturning: boolean } {
  const sessionKey = 'miza_vs_id';
  const returningKey = 'miza_v_seen';
  let isReturning = false;

  try {
    const existingSession = window.sessionStorage.getItem(sessionKey);
    const seenBefore = window.localStorage.getItem(returningKey) === '1';
    if (!existingSession) {
      isReturning = seenBefore;
      window.localStorage.setItem(returningKey, '1');
      window.sessionStorage.setItem('miza_vs_ret', isReturning ? '1' : '0');
    } else {
      isReturning = window.sessionStorage.getItem('miza_vs_ret') === '1';
    }

    if (existingSession && existingSession.length >= 10) {
      return { sid: existingSession, isReturning };
    }

    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(sessionKey, random);
    return { sid: random, isReturning };
  } catch {
    return {
      sid: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`,
      isReturning: false,
    };
  }
}

export function StoreAnalyticsTracker() {
  const pathname = usePathname();
  const { activeTab } = useStore();
  const sidRef = useRef<string>('');
  const returningRef = useRef<boolean>(false);
  const lastTrackedRef = useRef<string>('');

  const virtualPath =
    pathname === '/' ? (activeTab === 'home' ? '/' : `/tab/${activeTab}`) : pathname;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/offline')) return;

    if (!sidRef.current) {
      const state = getOrCreateSessionState();
      sidRef.current = state.sid;
      returningRef.current = state.isReturning;
    }

    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source');
    const utmCampaign = params.get('utm_campaign');
    const isInitialForView = lastTrackedRef.current !== virtualPath;

    const sendEvent = (heartbeat: boolean) => {
      if (document.visibilityState === 'hidden') return;
      const body = JSON.stringify({
        path: virtualPath,
        sid: sidRef.current,
        referrer: document.referrer || null,
        utm_source: utmSource || null,
        utm_campaign: utmCampaign || null,
        is_returning: returningRef.current,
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

    if (isInitialForView) {
      lastTrackedRef.current = virtualPath;
      sendEvent(false);
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendEvent(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = window.setInterval(() => sendEvent(true), 35_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [pathname, virtualPath]);

  return null;
}
