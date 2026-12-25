'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '@/context/store-context';

const VISITOR_ID_KEY = 'miza_vid';
const FIRST_DAY_KEY = 'miza_v_first_day';
export const IGNORE_ANALYTICS_KEY = 'miza_ignore_analytics';

function todayLibyaDate(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Tripoli',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC+2
  }
  return new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
}

function shouldSkipAnalytics(): boolean {
  try {
    if (navigator.webdriver) return true;
    const host = window.location.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    ) {
      return true;
    }
    if (window.localStorage.getItem(IGNORE_ANALYTICS_KEY) === '1') return true;
    if (/(?:^|;\s*)miza_ignore_analytics=1(?:;|$)/.test(document.cookie)) return true;
  } catch {
    // Ignore storage access errors
  }
  return false;
}

function getOrCreateVisitorState(): { sid: string; isReturning: boolean } {
  const today = todayLibyaDate();
  const generateSid = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

  try {
    let sid = window.localStorage.getItem(VISITOR_ID_KEY);
    if (!sid || sid.length < 10) {
      sid = generateSid();
      window.localStorage.setItem(VISITOR_ID_KEY, sid);
    }

    let firstDay = window.localStorage.getItem(FIRST_DAY_KEY);
    if (!firstDay) {
      firstDay = today;
      window.localStorage.setItem(FIRST_DAY_KEY, firstDay);
    }

    return { sid, isReturning: firstDay !== today };
  } catch {
    // Fallback to sessionStorage in restricted in-app browsers so one visit isn't split into multiple uniques
    try {
      let sid = window.sessionStorage.getItem(VISITOR_ID_KEY);
      if (!sid || sid.length < 10) {
        sid = generateSid();
        window.sessionStorage.setItem(VISITOR_ID_KEY, sid);
      }
      return { sid, isReturning: false };
    } catch {
      return { sid: generateSid(), isReturning: false };
    }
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
    if (shouldSkipAnalytics()) return;

    if (!sidRef.current) {
      const state = getOrCreateVisitorState();
      sidRef.current = state.sid;
      returningRef.current = state.isReturning;
    }

    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source');
    const utmCampaign = params.get('utm_campaign');
    const isInitialForView = lastTrackedRef.current !== virtualPath;

    const sendEvent = (heartbeat: boolean) => {
      if (document.visibilityState === 'hidden') return;
      if (shouldSkipAnalytics()) return;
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
