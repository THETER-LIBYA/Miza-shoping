import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let anonBrowserClient: SupabaseClient | null = null;
let authedBrowserClient: SupabaseClient | null = null;
let activeAccessToken: string | null = null;

// Strictly in-memory session storage adapter — zero tokens in localStorage or sessionStorage.
const memoryStore = new Map<string, string>();
const memoryOnlyStorage = {
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memoryStore.set(key, value);
  },
  removeItem: (key: string) => {
    memoryStore.delete(key);
  },
};

export function isSupabasePublicConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function setBrowserAccessToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  const clean = token?.trim() || null;
  if (clean === activeAccessToken) return;

  activeAccessToken = clean;
  if (!clean) {
    authedBrowserClient = null;
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    authedBrowserClient = null;
    return;
  }

  authedBrowserClient = createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${clean}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: memoryOnlyStorage,
    },
  });
  authedBrowserClient.realtime.setAuth(clean);
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  if (authedBrowserClient) return authedBrowserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  if (!anonBrowserClient) {
    anonBrowserClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: memoryOnlyStorage,
      },
    });
  }
  return anonBrowserClient;
}

export function clearInMemoryAuth(): void {
  memoryStore.clear();
  activeAccessToken = null;
  authedBrowserClient = null;
}
