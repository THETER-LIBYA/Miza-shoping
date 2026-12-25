'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WifiOff, X } from 'lucide-react';

async function checkRealConnectivity(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  try {
    await fetch('/api/status', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const checkingRef = useRef(false);
  const mountedRef = useRef(true);

  const verifyConnection = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    try {
      const reachable = await checkRealConnectivity();
      if (!mountedRef.current) return;
      if (reachable) {
        setIsOffline(false);
        setDismissed(false);
      } else {
        setIsOffline(true);
      }
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const handleOfflineEvent = () => {
      // Android Chrome + VPN/DNS often fires false `offline` events even when internet works.
      // Verify against our server before showing the banner.
      void verifyConnection();
    };

    const handleOnlineEvent = () => {
      setIsOffline(false);
      setDismissed(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !navigator.onLine) {
        void verifyConnection();
      }
    };

    const initialTimer = window.setTimeout(() => {
      if (!navigator.onLine) {
        void verifyConnection();
      }
    }, 0);

    window.addEventListener('online', handleOnlineEvent);
    window.addEventListener('offline', handleOfflineEvent);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialTimer);
      window.removeEventListener('online', handleOnlineEvent);
      window.removeEventListener('offline', handleOfflineEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [verifyConnection]);

  useEffect(() => {
    if (!isOffline) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void verifyConnection();
      }
    }, 8000);
    return () => window.clearInterval(interval);
  }, [isOffline, verifyConnection]);

  if (!isOffline || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-[#17183F] px-4 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#FFBD35]" />
      <span className="whitespace-nowrap">لا يوجد اتصال بالإنترنت حالياً</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="إغلاق التنبيه"
        className="mr-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
