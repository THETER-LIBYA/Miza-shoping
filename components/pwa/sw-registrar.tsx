'use client';

import { useEffect, useState } from 'react';
import { DownloadCloud, RefreshCw, X } from 'lucide-react';

export async function clearServiceWorkerCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.active?.postMessage({ type: 'CLEAR_PRIVATE_CACHES' });
    }
  } catch {
    // ignore preview restriction errors
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function ServiceWorkerRegistrar() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissedInstall, setDismissedInstall] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('caches' in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('zarnixstore-static') || k === 'miza-static-v3')
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => undefined);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
      let reloading = false;
      const handleControllerChange = () => {
        if (!reloading) {
          reloading = true;
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          void reg.update().catch(() => undefined);
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(installing);
              }
            });
          });
        })
        .catch(() => {
          // Silent fallback on restricted preview environments
        });

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      };
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleUpdate = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt().catch(() => undefined);
    setInstallPrompt(null);
  };

  if (waitingWorker) {
    return (
      <div
        dir="rtl"
        className="fixed bottom-20 left-4 right-4 z-[70] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-slate-900 px-4 py-3 text-white shadow-2xl md:bottom-6"
      >
        <div className="flex items-center gap-2.5 text-xs font-bold">
          <RefreshCw className="h-4 w-4 text-violet-300" />
          <span>يتوفر تحديث جديد وآمن للتطبيق</span>
        </div>
        <button
          type="button"
          onClick={handleUpdate}
          className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500"
        >
          تحديث الآن
        </button>
      </div>
    );
  }

  if (installPrompt && !dismissedInstall) {
    return (
      <div
        dir="rtl"
        className="fixed bottom-24 left-4 right-4 z-[60] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-white/95 px-4 py-3 shadow-xl shadow-violet-900/10 backdrop-blur md:bottom-6"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <DownloadCloud className="h-4 w-4" />
          </div>
          <div className="text-right">
            <p className="text-xs font-black text-slate-900">ثبّت تطبيق MIZA - ميزا شوب</p>
            <p className="text-[11px] text-slate-500">وصول أسرع، إشعارات فورية، وحماية بالبصمة</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleInstall}
            className="rounded-xl bg-gradient-to-l from-[#702BE8] to-[#9844F8] px-3 py-1.5 text-xs font-bold text-white"
          >
            تثبيت
          </button>
          <button
            type="button"
            onClick={() => setDismissedInstall(true)}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
