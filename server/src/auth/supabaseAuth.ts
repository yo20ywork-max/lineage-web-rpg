import { getSupabaseAdmin } from '../db/supabaseClient.js';

export interface VerifiedAuthUser {
  uid: string;
  email?: string;
  name?: string;
}

export function getGmEmails(): Set<string> {
  const raw = process.env.GM_EMAILS?.trim();
  const source = raw && raw.length > 0 ? raw : 'yo20ywork@gmail.com';
  return new Set(
    source
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isGmEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return getGmEmails().has(email.trim().toLowerCase());
}

export async function verifySupabaseAccessToken(accessToken: string): Promise<VerifiedAuthUser> {
  const token = accessToken.trim();
  if (!token) {
    throw new Error('auth/missing-token');
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) {
    const err = new Error(error?.message || 'Invalid or expired Supabase access token');
    (err as Error & { code?: string }).code = error?.code || 'auth/invalid-token';
    throw err;
  }

  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName = meta.name ?? meta.full_name ?? meta.display_name ?? meta.preferred_username;

  return {
    uid: data.user.id,
    email: data.user.email ?? undefined,
    name: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : undefined,
  };
}
