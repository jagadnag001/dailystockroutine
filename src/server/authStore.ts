import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';

export type UserRole = 'admin' | 'user';
export type UserStatus = 'active' | 'denied';

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  passwordHash: string;
  salt: string;
  tokenVersion: number;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  isEnvAdmin?: boolean;
}

export interface AuthStoreOptions {
  usersFilePath: string;
  sessionSecret?: string;
  envAdminUsername?: string;
  envAdminPassword?: string;
  tokenTtlMs?: number;
}

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const USER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 128;
const DEFAULT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const MAX_LOGIN_FAILURES = 10;

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsername(raw: string): { ok: true; username: string } | { ok: false; error: string } {
  const username = normalizeUsername(raw);
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      error: 'Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).',
    };
  }
  return { ok: true, username };
}

export function validatePassword(raw: string): { ok: true; password: string } | { ok: false; error: string } {
  const password = String(raw || '');
  if (password.length < MIN_PASSWORD_LEN || password.length > MAX_PASSWORD_LEN) {
    return {
      ok: false,
      error: `Password must be between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters.`,
    };
  }
  return { ok: true, password };
}

export function validateDisplayName(raw: string, fallback: string): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 48);
  return cleaned || fallback;
}

export function hashPassword(password: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf-8');
  const bb = Buffer.from(b, 'utf-8');
  if (ba.length !== bb.length) {
    // Compare against itself to avoid short-circuit timing leak, then return false
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export function sanitizeUser(u: StoredUser, isEnvAdmin = false): PublicUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    ...(isEnvAdmin ? { isEnvAdmin: true } : {}),
  };
}

/** Resolve a per-user state JSON path strictly confined inside `baseDir` */
export function resolveUserStatePath(baseDir: string, userId: string): string {
  if (!USER_ID_RE.test(userId)) {
    throw new Error('Invalid user ID for state storage');
  }
  const resolvedBase = resolve(baseDir);
  const candidate = resolve(resolvedBase, `routine_state_${userId}.json`);
  if (!candidate.startsWith(resolvedBase + sep)) {
    throw new Error('Resolved path escapes base directory');
  }
  return candidate;
}

interface TokenPayload {
  uid: string;
  tv: number;
  sid: string;
  exp: number;
}

export class AuthStore {
  private readonly usersFilePath: string;
  private readonly sessionSecret: Buffer;
  private readonly envAdminUsername: string;
  private readonly envAdminPassword: string;
  private readonly tokenTtlMs: number;

  private users = new Map<string, StoredUser>();
  private revokedSessions = new Map<string, number>();
  private loginFailures = new Map<string, { count: number; resetAt: number }>();

  constructor(opts: AuthStoreOptions) {
    this.usersFilePath = opts.usersFilePath;
    this.sessionSecret = opts.sessionSecret
      ? Buffer.from(opts.sessionSecret, 'utf-8')
      : randomBytes(32);
    this.envAdminUsername = normalizeUsername(opts.envAdminUsername || 'admin') || 'admin';
    this.envAdminPassword = String(opts.envAdminPassword || '').trim();
    this.tokenTtlMs = opts.tokenTtlMs ?? DEFAULT_TOKEN_TTL_MS;
    this.loadFromDisk();
    this.syncEnvAdminIfConfigured();
  }

  private loadFromDisk(): void {
    try {
      if (!existsSync(this.usersFilePath)) return;
      const parsed = JSON.parse(readFileSync(this.usersFilePath, 'utf-8')) as {
        users?: StoredUser[];
      };
      if (!parsed || !Array.isArray(parsed.users)) return;
      for (const u of parsed.users) {
        if (u && typeof u.id === 'string' && typeof u.username === 'string' && u.passwordHash && u.salt) {
          this.users.set(u.id, {
            ...u,
            username: normalizeUsername(u.username),
            role: u.role === 'admin' ? 'admin' : 'user',
            status: u.status === 'denied' ? 'denied' : 'active',
            tokenVersion: typeof u.tokenVersion === 'number' ? u.tokenVersion : 1,
            mustChangePassword: Boolean(u.mustChangePassword),
          });
        }
      }
    } catch {
      // Ignore corrupt users file on boot
    }
  }

  private saveToDisk(): void {
    const dir = dirname(this.usersFilePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const payload = { users: Array.from(this.users.values()) };
    writeFileSync(this.usersFilePath, JSON.stringify(payload, null, 2), 'utf-8');
  }

  private syncEnvAdminIfConfigured(): void {
    if (!this.envAdminPassword) return;
    const existing = this.findByUsername(this.envAdminUsername);
    const { hash, salt } = hashPassword(this.envAdminPassword);
    if (existing) {
      existing.role = 'admin';
      existing.status = 'active';
      existing.passwordHash = hash;
      existing.salt = salt;
      existing.mustChangePassword = false;
      this.saveToDisk();
      return;
    }
    const adminUser: StoredUser = {
      id: `env_${this.envAdminUsername}`,
      username: this.envAdminUsername,
      displayName: 'Administrator',
      role: 'admin',
      status: 'active',
      passwordHash: hash,
      salt,
      tokenVersion: 1,
      mustChangePassword: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    this.users.set(adminUser.id, adminUser);
    this.saveToDisk();
  }

  private findByUsername(username: string): StoredUser | undefined {
    const target = normalizeUsername(username);
    for (const u of this.users.values()) {
      if (u.username === target) return u;
    }
    return undefined;
  }

  hasAdmin(): boolean {
    if (this.envAdminPassword) return true;
    for (const u of this.users.values()) {
      if (u.role === 'admin') return true;
    }
    return false;
  }

  needsInitialSetup(): boolean {
    return !this.hasAdmin();
  }

  isEnvAdminConfigured(): boolean {
    return Boolean(this.envAdminPassword);
  }

  private isEnvAdminUser(u: StoredUser): boolean {
    return Boolean(this.envAdminPassword && u.username === this.envAdminUsername);
  }

  private issueToken(user: StoredUser): string {
    const payload: TokenPayload = {
      uid: user.id,
      tv: user.tokenVersion,
      sid: randomUUID(),
      exp: Date.now() + this.tokenTtlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = createHmac('sha256', this.sessionSecret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  private pruneRevokedSessions(): void {
    const now = Date.now();
    for (const [sid, exp] of this.revokedSessions.entries()) {
      if (exp <= now) this.revokedSessions.delete(sid);
    }
  }

  verifyToken(token: string):
    | { ok: true; user: PublicUser; sid: string }
    | { ok: false; code: 'INVALID_TOKEN' | 'EXPIRED' | 'ACCOUNT_DENIED' | 'SESSION_REVOKED' } {
    if (!token || typeof token !== 'string') {
      return { ok: false, code: 'INVALID_TOKEN' };
    }
    const parts = token.split('.');
    if (parts.length !== 2) return { ok: false, code: 'INVALID_TOKEN' };
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');
    if (!constantTimeStringEqual(sig, expectedSig)) {
      return { ok: false, code: 'INVALID_TOKEN' };
    }
    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    } catch {
      return { ok: false, code: 'INVALID_TOKEN' };
    }
    if (!payload?.uid || !payload?.sid || typeof payload.exp !== 'number') {
      return { ok: false, code: 'INVALID_TOKEN' };
    }
    if (payload.exp <= Date.now()) {
      return { ok: false, code: 'EXPIRED' };
    }
    this.pruneRevokedSessions();
    if (this.revokedSessions.has(payload.sid)) {
      return { ok: false, code: 'SESSION_REVOKED' };
    }
    const user = this.users.get(payload.uid);
    if (!user) return { ok: false, code: 'INVALID_TOKEN' };
    if (user.status === 'denied') {
      return { ok: false, code: 'ACCOUNT_DENIED' };
    }
    if (user.tokenVersion !== payload.tv) {
      return { ok: false, code: 'SESSION_REVOKED' };
    }
    return {
      ok: true,
      user: sanitizeUser(user, this.isEnvAdminUser(user)),
      sid: payload.sid,
    };
  }

  revokeSession(token: string): void {
    const parts = String(token || '').split('.');
    if (parts.length !== 2) return;
    try {
      const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as TokenPayload;
      if (payload?.sid) {
        this.revokedSessions.set(payload.sid, Math.max(Date.now() + 60_000, payload.exp || 0));
      }
    } catch {
      // Ignore malformed token
    }
  }

  private checkThrottle(throttleKey: string): string | null {
    const entry = this.loginFailures.get(throttleKey);
    if (!entry) return null;
    if (Date.now() > entry.resetAt) {
      this.loginFailures.delete(throttleKey);
      return null;
    }
    if (entry.count >= MAX_LOGIN_FAILURES) {
      return 'Too many failed sign-in attempts. Please wait a few minutes and try again.';
    }
    return null;
  }

  private recordFailure(throttleKey: string): void {
    const now = Date.now();
    const cur = this.loginFailures.get(throttleKey);
    if (!cur || now > cur.resetAt) {
      this.loginFailures.set(throttleKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      cur.count += 1;
    }
  }

  private clearFailure(throttleKey: string): void {
    this.loginFailures.delete(throttleKey);
  }

  /** One-time first-run admin bootstrap (locks automatically once any admin exists or env admin is set) */
  setupInitialAdmin(input: {
    username: string;
    password: string;
    displayName?: string;
  }): { ok: true; user: PublicUser; token: string } | { ok: false; status: number; error: string } {
    if (!this.needsInitialSetup()) {
      return { ok: false, status: 409, error: 'Admin account is already configured.' };
    }
    const uCheck = validateUsername(input.username || 'admin');
    if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error };
    const pCheck = validatePassword(input.password);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };
    if (this.findByUsername(uCheck.username)) {
      return { ok: false, status: 409, error: 'That username is already taken.' };
    }

    const { hash, salt } = hashPassword(pCheck.password);
    const nowIso = new Date().toISOString();
    const admin: StoredUser = {
      id: `usr_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      username: uCheck.username,
      displayName: validateDisplayName(input.displayName || '', 'Administrator'),
      role: 'admin',
      status: 'active',
      passwordHash: hash,
      salt,
      tokenVersion: 1,
      mustChangePassword: false,
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    this.users.set(admin.id, admin);
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(admin), token: this.issueToken(admin) };
  }

  /** Self-registration always creates a standard 'user' account */
  registerUser(input: {
    username: string;
    password: string;
    displayName?: string;
  }): { ok: true; user: PublicUser; token: string } | { ok: false; status: number; error: string } {
    if (this.needsInitialSetup()) {
      return {
        ok: false,
        status: 409,
        error: 'Initial admin setup is required before registering user accounts.',
      };
    }
    const uCheck = validateUsername(input.username);
    if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error };
    const pCheck = validatePassword(input.password);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };
    if (this.findByUsername(uCheck.username)) {
      return { ok: false, status: 409, error: 'Username already exists. Please choose another.' };
    }

    const { hash, salt } = hashPassword(pCheck.password);
    const nowIso = new Date().toISOString();
    const user: StoredUser = {
      id: `usr_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      username: uCheck.username,
      displayName: validateDisplayName(input.displayName || '', uCheck.username),
      role: 'user',
      status: 'active',
      passwordHash: hash,
      salt,
      tokenVersion: 1,
      mustChangePassword: false,
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    this.users.set(user.id, user);
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(user), token: this.issueToken(user) };
  }

  login(
    usernameRaw: string,
    passwordRaw: string,
    clientIp = 'local',
  ): { ok: true; user: PublicUser; token: string } | { ok: false; status: number; error: string } {
    const username = normalizeUsername(usernameRaw);
    const password = String(passwordRaw || '');
    const throttleKey = `${clientIp}::${username}`;
    const throttled = this.checkThrottle(throttleKey);
    if (throttled) {
      return { ok: false, status: 429, error: throttled };
    }

    if (!username || !password) {
      return { ok: false, status: 400, error: 'Username and password are required.' };
    }

    const user = this.findByUsername(username);
    if (!user) {
      this.recordFailure(throttleKey);
      return { ok: false, status: 401, error: 'Invalid username or password.' };
    }

    // Configured env admin password always overrides any claimed fallback hash
    const valid = this.isEnvAdminUser(user)
      ? constantTimeStringEqual(password, this.envAdminPassword)
      : verifyPassword(password, user.salt, user.passwordHash);

    if (!valid) {
      this.recordFailure(throttleKey);
      return { ok: false, status: 401, error: 'Invalid username or password.' };
    }

    if (user.status === 'denied') {
      return {
        ok: false,
        status: 403,
        error: 'Access denied by administrator. Contact your admin to restore access.',
      };
    }

    this.clearFailure(throttleKey);
    user.lastLoginAt = new Date().toISOString();
    this.saveToDisk();
    return {
      ok: true,
      user: sanitizeUser(user, this.isEnvAdminUser(user)),
      token: this.issueToken(user),
    };
  }

  changeOwnPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): { ok: true; user: PublicUser; token: string } | { ok: false; status: number; error: string } {
    const user = this.users.get(userId);
    if (!user) return { ok: false, status: 404, error: 'User not found.' };
    if (this.isEnvAdminUser(user)) {
      return {
        ok: false,
        status: 400,
        error: 'Environment-configured admin password is managed via server secrets (ADMIN_PASSWORD).',
      };
    }
    if (!verifyPassword(String(currentPassword || ''), user.salt, user.passwordHash)) {
      return { ok: false, status: 401, error: 'Current password is incorrect.' };
    }
    const pCheck = validatePassword(newPassword);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };

    const { hash, salt } = hashPassword(pCheck.password);
    user.passwordHash = hash;
    user.salt = salt;
    user.mustChangePassword = false;
    user.tokenVersion += 1;
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(user), token: this.issueToken(user) };
  }

  // ==================== ADMIN OPERATIONS ====================

  listUsers(): PublicUser[] {
    return Array.from(this.users.values())
      .map((u) => sanitizeUser(u, this.isEnvAdminUser(u)))
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return a.username.localeCompare(b.username);
      });
  }

  adminCreateUser(input: {
    username: string;
    password: string;
    displayName?: string;
    role?: UserRole;
  }): { ok: true; user: PublicUser } | { ok: false; status: number; error: string } {
    const uCheck = validateUsername(input.username);
    if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error };
    const pCheck = validatePassword(input.password);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };
    if (this.findByUsername(uCheck.username)) {
      return { ok: false, status: 409, error: `Username "${uCheck.username}" already exists.` };
    }

    const role: UserRole = input.role === 'admin' ? 'admin' : 'user';
    const { hash, salt } = hashPassword(pCheck.password);
    const user: StoredUser = {
      id: `usr_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      username: uCheck.username,
      displayName: validateDisplayName(input.displayName || '', uCheck.username),
      role,
      status: 'active',
      passwordHash: hash,
      salt,
      tokenVersion: 1,
      mustChangePassword: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    this.users.set(user.id, user);
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(user) };
  }

  adminSetAccess(
    actorUserId: string,
    targetUserId: string,
    status: UserStatus,
  ): { ok: true; user: PublicUser } | { ok: false; status: number; error: string } {
    if (status !== 'active' && status !== 'denied') {
      return { ok: false, status: 400, error: 'Status must be "active" or "denied".' };
    }
    if (actorUserId === targetUserId && status === 'denied') {
      return { ok: false, status: 400, error: 'You cannot deny access to your own admin account.' };
    }
    const target = this.users.get(targetUserId);
    if (!target) return { ok: false, status: 404, error: 'User not found.' };
    if (this.isEnvAdminUser(target) && status === 'denied') {
      return { ok: false, status: 400, error: 'Cannot deny the environment-configured admin account.' };
    }

    target.status = status;
    // Immediately invalidate active sessions whenever access changes
    target.tokenVersion += 1;
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(target, this.isEnvAdminUser(target)) };
  }

  adminResetPassword(
    targetUserId: string,
    newPassword: string,
    requireChangeOnLogin = true,
  ): { ok: true; user: PublicUser } | { ok: false; status: number; error: string } {
    const target = this.users.get(targetUserId);
    if (!target) return { ok: false, status: 404, error: 'User not found.' };
    if (this.isEnvAdminUser(target)) {
      return {
        ok: false,
        status: 400,
        error: 'Environment-configured admin password is controlled by ADMIN_PASSWORD.',
      };
    }
    const pCheck = validatePassword(newPassword);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };

    const { hash, salt } = hashPassword(pCheck.password);
    target.passwordHash = hash;
    target.salt = salt;
    target.mustChangePassword = requireChangeOnLogin;
    // Invalidate all existing sessions for this user immediately
    target.tokenVersion += 1;
    this.saveToDisk();
    return { ok: true, user: sanitizeUser(target) };
  }

  adminDeleteUser(
    actorUserId: string,
    targetUserId: string,
  ): { ok: true } | { ok: false; status: number; error: string } {
    if (actorUserId === targetUserId) {
      return { ok: false, status: 400, error: 'You cannot delete your own account.' };
    }
    const target = this.users.get(targetUserId);
    if (!target) return { ok: false, status: 404, error: 'User not found.' };
    if (this.isEnvAdminUser(target)) {
      return { ok: false, status: 400, error: 'Cannot delete the environment-configured admin account.' };
    }
    this.users.delete(targetUserId);
    this.saveToDisk();
    return { ok: true };
  }
}
