import { SUPABASE, config } from './config.ts';

/** Server-side calls to Supabase with the service role key (bypasses RLS, so every caller checks access itself). */

export interface AuthUser {
  id: string;
  admin: boolean;
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${config.supabaseUrl}${path}`, {
    ...init,
    headers: {
      apikey: config.supabaseServiceKey,
      // New-style secret keys (sb_secret_...) aren't JWTs and go in apikey only; legacy service_role keys go in both.
      ...(config.supabaseServiceKey.startsWith('sb_') ? {} : { Authorization: `Bearer ${config.supabaseServiceKey}` }),
      ...(init.headers ?? {}),
    },
  });
}

const tokenCache = new Map<string, { user: AuthUser | null; until: number }>();

/** Checks a user's access token with Supabase Auth. Cached for a minute. */
export async function userFromToken(token: string): Promise<AuthUser | null> {
  if (!SUPABASE) return null;
  const hit = tokenCache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: config.supabaseServiceKey, Authorization: `Bearer ${token}` },
  });
  let user: AuthUser | null = null;
  if (res.ok) {
    const body = (await res.json()) as { id?: string };
    if (body.id) {
      const prof = await rest<{ role: string }[]>(`profiles?id=eq.${body.id}&select=role`);
      user = { id: body.id, admin: prof[0]?.role === 'admin' };
    }
  }
  if (tokenCache.size > 5000) tokenCache.clear();
  tokenCache.set(token, { user, until: Date.now() + 60_000 });
  return user;
}

export async function rest<T>(query: string): Promise<T> {
  const res = await call(`/rest/v1/${query}`);
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

export async function insert(table: string, row: Record<string, unknown>): Promise<void> {
  const res = await call(`/rest/v1/${table}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function download(bucket: string, objectPath: string): Promise<Buffer> {
  const safe = objectPath.split('/').map(encodeURIComponent).join('/');
  const res = await call(`/storage/v1/object/${bucket}/${safe}`);
  if (!res.ok) throw new Error(`Could not download ${bucket}/${objectPath} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
