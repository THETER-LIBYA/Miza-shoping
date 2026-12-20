'use client';

import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setIsOnline(navigator.onLine);
    }, 0);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.clearTimeout(syncTimer);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-[#17183F] px-4 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="h-4 w-4 text-[#FFBD35]" />
      <span>وضع عدم الاتصال — يتم عرض البيانات المخزنة</span>
    </div>
  );
}
