'use client';

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';

const CSRF_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'ZarnixStore',
};

function buildAuthHeaders(accessToken?: string | null): Record<string, string> {
  return accessToken
    ? { ...CSRF_HEADERS, Authorization: `Bearer ${accessToken}` }
    : { ...CSRF_HEADERS };
}

export async function checkBiometricSupport(): Promise<{
  supported: boolean;
  platformAvailable: boolean;
}> {
  if (typeof window === 'undefined') {
    return { supported: false, platformAvailable: false };
  }
  const supported = browserSupportsWebAuthn();
  if (!supported) return { supported: false, platformAvailable: false };
  try {
    const platformAvailable = await platformAuthenticatorIsAvailable();
    return { supported: true, platformAvailable };
  } catch {
    return { supported: true, platformAvailable: false };
  }
}

export async function registerBiometricPasskey(
  deviceName?: string,
  accessToken?: string | null
): Promise<{ ok: boolean; error?: string; device?: { id: string; device_name: string } }> {
  try {
    const support = await checkBiometricSupport();
    if (!support.supported) {
      return { ok: false, error: 'متصفحك الحالي لا يدعم البصمة (WebAuthn). استخدم متصفحاً حديثاً عبر HTTPS.' };
    }

    const headers = buildAuthHeaders(accessToken);
    const optRes = await fetch('/api/auth/passkey/register/options', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ preferPlatform: support.platformAvailable }),
    });
    const optData = (await optRes.json().catch(() => ({}))) as {
      options?: PublicKeyCredentialCreationOptionsJSON;
      error?: string;
    };
    if (!optRes.ok || !optData.options) {
      return { ok: false, error: optData.error || 'تعذر تجهيز تسجيل البصمة.' };
    }

    const attResp = await startRegistration({ optionsJSON: optData.options });

    const verRes = await fetch('/api/auth/passkey/register/verify', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        response: attResp,
        challenge: optData.options.challenge,
        deviceName: deviceName || detectDeviceLabel(),
      }),
    });
    const verData = (await verRes.json().catch(() => ({}))) as {
      verified?: boolean;
      error?: string;
      device?: { id: string; device_name: string };
    };
    if (!verRes.ok || !verData.verified) {
      return { ok: false, error: verData.error || 'فشل تأكيد البصمة على الخادم.' };
    }
    return { ok: true, device: verData.device };
  } catch (err) {
    return { ok: false, error: formatWebAuthnError(err) };
  }
}

export async function loginWithBiometricPasskey(phone?: string): Promise<{
  ok: boolean;
  accessToken?: string;
  error?: string;
}> {
  try {
    const optRes = await fetch('/api/auth/passkey/login/options', {
      method: 'POST',
      credentials: 'include',
      headers: CSRF_HEADERS,
      body: JSON.stringify(phone ? { phone } : {}),
    });
    const optData = (await optRes.json()) as {
      options?: PublicKeyCredentialRequestOptionsJSON;
      error?: string;
    };
    if (!optRes.ok || !optData.options) {
      return { ok: false, error: optData.error || 'تعذر بدء الدخول بالبصمة.' };
    }

    const assertion = await startAuthentication({ optionsJSON: optData.options });

    const verRes = await fetch('/api/auth/passkey/login/verify', {
      method: 'POST',
      credentials: 'include',
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        response: assertion,
        challenge: optData.options.challenge,
      }),
    });
    const verData = (await verRes.json()) as {
      ok?: boolean;
      access_token?: string;
      error?: string;
    };
    if (!verRes.ok || !verData.ok) {
      return { ok: false, error: verData.error || 'تعذر تسجيل الدخول بالبصمة.' };
    }
    return { ok: true, accessToken: verData.access_token };
  } catch (err) {
    return { ok: false, error: formatWebAuthnError(err) };
  }
}

export async function verifyBiometricStepUp(
  purpose: 'wallet' | 'admin' | 'security',
  accessToken?: string | null
): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    const headers = buildAuthHeaders(accessToken);
    const optRes = await fetch('/api/auth/passkey/step-up/options', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ purpose }),
    });
    const optData = (await optRes.json().catch(() => ({}))) as {
      options?: PublicKeyCredentialRequestOptionsJSON;
      error?: string;
      code?: string;
    };
    if (!optRes.ok || !optData.options) {
      return {
        ok: false,
        error: optData.error || 'تعذر تجهيز التحقق بالبصمة.',
        code: optData.code,
      };
    }

    const assertion = await startAuthentication({ optionsJSON: optData.options });

    const verRes = await fetch('/api/auth/passkey/step-up/verify', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        response: assertion,
        purpose,
        challenge: optData.options.challenge,
      }),
    });
    const verData = (await verRes.json().catch(() => ({}))) as { verified?: boolean; error?: string };
    if (!verRes.ok || !verData.verified) {
      return { ok: false, error: verData.error || 'فشل التحقق بالبصمة.' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatWebAuthnError(err) };
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeBrowserToPush(
  vapidPublicKey: string
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, error: 'متصفحك لا يدعم إشعارات الويب الفورية.' };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, error: 'تم رفض إذن الإشعارات من المتصفح.' };
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
    }

    const res = await fetch('/api/notifications/push/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        deviceLabel: detectDeviceLabel(),
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'تعذر حفظ اشتراك الإشعارات.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر تفعيل الإشعارات الفورية في هذه البيئة.' };
  }
}

export async function unsubscribeBrowserFromPush(): Promise<{ ok: boolean }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: true };
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return { ok: true };
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await fetch('/api/notifications/push/subscribe', {
      method: 'DELETE',
      credentials: 'include',
      headers: CSRF_HEADERS,
      body: JSON.stringify({ endpoint }),
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Autoplay policy may block sound before user interaction
  }
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'جهاز موثوق';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'هاتف Android';
  if (/Mac/i.test(ua)) return 'جهاز Mac';
  if (/Windows/i.test(ua)) return 'جهاز Windows';
  return 'متصفح موثوق';
}

function formatWebAuthnError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: string }).name);
    if (name === 'NotAllowedError') {
      return 'تم إلغاء عملية البصمة أو انتهت المهلة. تأكد من تفعيل قفل الشاشة/البصمة في هاتفك.';
    }
    if (name === 'AbortError') {
      return 'تم إيقاف طلب البصمة. يمكنك المحاولة مجدداً.';
    }
    if (name === 'InvalidStateError') {
      return 'هذا الجهاز مسجل بالفعل في حسابك.';
    }
    if (name === 'NotSupportedError' || name === 'ConstraintError') {
      return 'هذا الجهاز أو المتصفح لا يدعم مفتاح المرور المطلوب. جرّب Chrome أو Safari المحدّث.';
    }
    if (name === 'SecurityError') {
      return 'تتطلب البصمة فتح الموقع عبر اتصال HTTPS آمن وعلى نطاقه الرسمي.';
    }
    if (name === 'TypeError') {
      return 'تعذر الاتصال بخدمة البصمة. تحقق من اتصال الإنترنت وأعد المحاولة.';
    }
  }
  return 'تعذر إتمام التحقق بالبصمة على هذا الجهاز.';
}
