export type AuthUserRole = 'admin' | 'user';
export type AuthUserStatus = 'active' | 'denied';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: AuthUserRole;
  status: AuthUserStatus;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  isEnvAdmin?: boolean;
}

export interface AuthStatusResponse {
  ok: boolean;
  needsSetup: boolean;
  envAdminConfigured: boolean;
}

// Keep the Bearer session token strictly in JS memory (never in localStorage or sessionStorage)
let memoryBearerToken: string | null = null;
let onSessionInvalidated: ((reason: string) => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return memoryBearerToken;
}

export function setSessionInvalidatedHandler(fn: ((reason: string) => void) | null): void {
  onSessionInvalidated = fn;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }
  const res = await fetch(input, { ...init, headers });

  if ((res.status === 401 || res.status === 403) && memoryBearerToken) {
    try {
      const cloned = res.clone();
      const body = (await cloned.json()) as { code?: string; error?: string };
      if (
        body?.code === 'ACCOUNT_DENIED' ||
        body?.code === 'SESSION_REVOKED' ||
        body?.code === 'EXPIRED' ||
        body?.code === 'INVALID_TOKEN' ||
        body?.code === 'UNAUTHORIZED'
      ) {
        memoryBearerToken = null;
        onSessionInvalidated?.(
          body.error || 'Your session is no longer active. Please sign in again.',
        );
      }
    } catch {
      // Non-JSON error response
    }
  }
  return res;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const r = await fetch('/api/auth/status');
  if (!r.ok) {
    throw new Error('Could not reach authentication service.');
  }
  return (await r.json()) as AuthStatusResponse;
}

export async function setupInitialAdminApi(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ ok: true; user: AuthUser; token: string } | { ok: false; error: string }> {
  const r = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; token?: string; error?: string };
  if (!r.ok || !data.ok || !data.user || !data.token) {
    return { ok: false, error: data.error || 'Admin setup failed.' };
  }
  setAuthToken(data.token);
  return { ok: true, user: data.user, token: data.token };
}

export async function loginApi(payload: {
  username: string;
  password: string;
}): Promise<{ ok: true; user: AuthUser; token: string } | { ok: false; error: string }> {
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; token?: string; error?: string };
  if (!r.ok || !data.ok || !data.user || !data.token) {
    return { ok: false, error: data.error || 'Sign in failed.' };
  }
  setAuthToken(data.token);
  return { ok: true, user: data.user, token: data.token };
}

export async function registerUserApi(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ ok: true; user: AuthUser; token: string } | { ok: false; error: string }> {
  const r = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; token?: string; error?: string };
  if (!r.ok || !data.ok || !data.user || !data.token) {
    return { ok: false, error: data.error || 'Registration failed.' };
  }
  setAuthToken(data.token);
  return { ok: true, user: data.user, token: data.token };
}

export async function logoutApi(): Promise<void> {
  try {
    if (memoryBearerToken) {
      await authFetch('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setAuthToken(null);
  }
}

export async function changeOwnPasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true; user: AuthUser; token: string } | { ok: false; error: string }> {
  const r = await authFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; token?: string; error?: string };
  if (!r.ok || !data.ok || !data.user || !data.token) {
    return { ok: false, error: data.error || 'Could not update password.' };
  }
  setAuthToken(data.token);
  return { ok: true, user: data.user, token: data.token };
}

// ==================== ADMIN USER MANAGEMENT APIs ====================

export async function adminListUsersApi(): Promise<
  { ok: true; users: AuthUser[] } | { ok: false; error: string }
> {
  const r = await authFetch('/api/admin/users');
  const data = (await r.json()) as { ok: boolean; users?: AuthUser[]; error?: string };
  if (!r.ok || !data.ok || !Array.isArray(data.users)) {
    return { ok: false, error: data.error || 'Failed to load users.' };
  }
  return { ok: true, users: data.users };
}

export async function adminCreateUserApi(payload: {
  username: string;
  password: string;
  displayName?: string;
  role: AuthUserRole;
}): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const r = await authFetch('/api/admin/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; error?: string };
  if (!r.ok || !data.ok || !data.user) {
    return { ok: false, error: data.error || 'Could not create user.' };
  }
  return { ok: true, user: data.user };
}

export async function adminSetUserAccessApi(
  userId: string,
  status: AuthUserStatus,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const r = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/access`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; error?: string };
  if (!r.ok || !data.ok || !data.user) {
    return { ok: false, error: data.error || 'Could not update user access.' };
  }
  return { ok: true, user: data.user };
}

export async function adminResetPasswordApi(
  userId: string,
  newPassword: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const r = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newPassword, requireChangeOnLogin: true }),
  });
  const data = (await r.json()) as { ok: boolean; user?: AuthUser; error?: string };
  if (!r.ok || !data.ok || !data.user) {
    return { ok: false, error: data.error || 'Could not reset password.' };
  }
  return { ok: true, user: data.user };
}

export async function adminDeleteUserApi(
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  const data = (await r.json()) as { ok: boolean; error?: string };
  if (!r.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not delete user.' };
  }
  return { ok: true };
}
