import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

export const API_BASE =
  typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:8080'
    : '';

let clientPromise: Promise<SupabaseClient> | null = null;

async function resolvePublicConfig(): Promise<{ supabaseUrl: string; supabaseAnonKey: string }> {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const envUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const envKey = env.VITE_SUPABASE_ANON_KEY?.trim() || env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  if (envUrl && envKey) {
    return { supabaseUrl: envUrl, supabaseAnonKey: envKey };
  }

  const res = await fetch(`${API_BASE}/api/auth/config`);
  if (!res.ok) {
    throw new Error('無法載入系統認證設定，請確認伺服器已配置 SUPABASE_URL 與 SUPABASE_ANON_KEY。');
  }
  const cfg = (await res.json()) as { supabaseUrl?: string; supabaseAnonKey?: string };
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    throw new Error('伺服器尚未設定 SUPABASE_URL 或 SUPABASE_ANON_KEY，暫時無法登入。');
  }
  return { supabaseUrl: cfg.supabaseUrl, supabaseAnonKey: cfg.supabaseAnonKey };
}

export function getSupabaseClient(): Promise<SupabaseClient> {
  if (!clientPromise) {
    clientPromise = resolvePublicConfig().then(({ supabaseUrl, supabaseAnonKey }) =>
      createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          storageKey: 'lineage_supabase_auth',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }),
    ).catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

export async function getCurrentSession(): Promise<Session | null> {
  const sb = await getSupabaseClient();
  const { data } = await sb.auth.getSession();
  return data.session ?? null;
}

export async function getAccessToken(forceRefresh = false): Promise<string> {
  const sb = await getSupabaseClient();
  const { data } = await sb.auth.getSession();
  let session = data.session;
  if (!session) {
    throw new Error('請先登入冒險者帳號。');
  }
  const expiresAtMs = (session.expires_at ?? 0) * 1000;
  if (forceRefresh || (expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000)) {
    const refreshed = await sb.auth.refreshSession();
    if (refreshed.data.session) {
      session = refreshed.data.session;
    }
  }
  if (!session?.access_token) {
    throw new Error('登入憑證已過期，請重新登入。');
  }
  return session.access_token;
}

export async function signInWithEmail(email: string, password: string): Promise<Session> {
  const sb = await getSupabaseClient();
  const { data, error } = await sb.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.session) {
    throw new Error(error?.message === 'Invalid login credentials' ? '帳號或密碼錯誤，請重新確認。' : error?.message || '登入失敗，請重試。');
  }
  return data.session;
}

export async function registerWithEmail(email: string, password: string, displayName?: string): Promise<Session> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
      displayName: displayName?.trim() || undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || '註冊失敗，請稍後再試。');
  }
  return signInWithEmail(email, password);
}

export async function signInWithGoogleOAuth(): Promise<void> {
  const sb = await getSupabaseClient();
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) {
    throw new Error(error.message || '無法啟動 Google OAuth 登入。');
  }
}

export async function signOutAuth(): Promise<void> {
  try {
    const sb = await getSupabaseClient();
    await sb.auth.signOut();
  } catch {
    // Ignore sign-out errors if client failed to initialize
  }
}

export function onAuthSessionChanged(cb: (session: Session | null) => void): () => void {
  let active = true;
  let unsubscribe: (() => void) | null = null;

  void getSupabaseClient()
    .then(async (sb) => {
      if (!active) return;
      const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
        if (active) cb(session ?? null);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
      const { data } = await sb.auth.getSession();
      if (active) cb(data.session ?? null);
    })
    .catch(() => {
      if (active) cb(null);
    });

  return () => {
    active = false;
    unsubscribe?.();
  };
}
