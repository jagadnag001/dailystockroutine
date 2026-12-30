import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthStore, resolveUserStatePath } from './authStore';

function makeTempStore(extra?: { envAdminUsername?: string; envAdminPassword?: string }) {
  const dir = mkdtempSync(join(tmpdir(), 'folio-auth-test-'));
  const usersFilePath = join(dir, 'users.json');
  const store = new AuthStore({
    usersFilePath,
    sessionSecret: 'unit-test-signing-key-32-bytes-long',
    ...extra,
  });
  return {
    dir,
    usersFilePath,
    store,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('first-run admin bootstrap creates admin, hashes password, and locks against repeat setup', () => {
  const ctx = makeTempStore();
  try {
    assert.equal(ctx.store.needsInitialSetup(), true);

    const setup = ctx.store.setupInitialAdmin({
      username: 'BossAdmin',
      password: 'AdminPassword123',
      displayName: 'Desk Lead',
    });
    assert.equal(setup.ok, true);
    if (!setup.ok) return;
    assert.equal(setup.user.username, 'bossadmin');
    assert.equal(setup.user.role, 'admin');
    assert.equal(setup.user.status, 'active');
    assert.equal(ctx.store.needsInitialSetup(), false);

    // Repeat setup must be rejected
    const second = ctx.store.setupInitialAdmin({
      username: 'hacker',
      password: 'AnotherPassword123',
    });
    assert.equal(second.ok, false);
    if (!second.ok) assert.equal(second.status, 409);

    // Token verifies cleanly
    const verified = ctx.store.verifyToken(setup.token);
    assert.equal(verified.ok, true);
  } finally {
    ctx.cleanup();
  }
});

test('user registration, login, admin deny-access, and immediate session revocation work end to end', () => {
  const ctx = makeTempStore();
  try {
    const admin = ctx.store.setupInitialAdmin({
      username: 'admin',
      password: 'AdminPassword123',
    });
    assert.equal(admin.ok, true);
    if (!admin.ok) return;

    const reg = ctx.store.registerUser({
      username: 'trader_one',
      password: 'UserPass123!',
      displayName: 'Trader One',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.equal(reg.user.role, 'user');
    assert.equal(reg.user.status, 'active');

    // User token works before denial
    assert.equal(ctx.store.verifyToken(reg.token).ok, true);

    // Admin cannot deny self
    const selfDeny = ctx.store.adminSetAccess(admin.user.id, admin.user.id, 'denied');
    assert.equal(selfDeny.ok, false);

    // Admin denies trader_one
    const denied = ctx.store.adminSetAccess(admin.user.id, reg.user.id, 'denied');
    assert.equal(denied.ok, true);
    if (denied.ok) assert.equal(denied.user.status, 'denied');

    // Existing session token is immediately invalidated
    const checkDeniedToken = ctx.store.verifyToken(reg.token);
    assert.equal(checkDeniedToken.ok, false);
    if (!checkDeniedToken.ok) assert.equal(checkDeniedToken.code, 'ACCOUNT_DENIED');

    // Subsequent login is blocked with 403
    const blockedLogin = ctx.store.login('trader_one', 'UserPass123!');
    assert.equal(blockedLogin.ok, false);
    if (!blockedLogin.ok) assert.equal(blockedLogin.status, 403);

    // Admin restores access -> user can log in again
    const restored = ctx.store.adminSetAccess(admin.user.id, reg.user.id, 'active');
    assert.equal(restored.ok, true);
    const loginAgain = ctx.store.login('trader_one', 'UserPass123!');
    assert.equal(loginAgain.ok, true);
  } finally {
    ctx.cleanup();
  }
});

test('admin password reset invalidates old password and active sessions, and user can update password', () => {
  const ctx = makeTempStore();
  try {
    const admin = ctx.store.setupInitialAdmin({
      username: 'admin',
      password: 'AdminPassword123',
    });
    assert.equal(admin.ok, true);
    if (!admin.ok) return;

    const created = ctx.store.adminCreateUser({
      username: 'analyst',
      password: 'TempPassword1',
      displayName: 'Market Analyst',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const login1 = ctx.store.login('analyst', 'TempPassword1');
    assert.equal(login1.ok, true);
    if (!login1.ok) return;
    assert.equal(login1.user.mustChangePassword, true);

    // Admin resets password
    const reset = ctx.store.adminResetPassword(created.user.id, 'ResetPass999!');
    assert.equal(reset.ok, true);

    // Old token is revoked immediately and old password fails
    const stale = ctx.store.verifyToken(login1.token);
    assert.equal(stale.ok, false);
    assert.equal(ctx.store.login('analyst', 'TempPassword1').ok, false);

    // New password logs in with mustChangePassword flag
    const login2 = ctx.store.login('analyst', 'ResetPass999!');
    assert.equal(login2.ok, true);
    if (!login2.ok) return;
    assert.equal(login2.user.mustChangePassword, true);

    // User changes own password -> clears mustChangePassword & rotates token
    const changed = ctx.store.changeOwnPassword(
      created.user.id,
      'ResetPass999!',
      'MyPersonalSecret99',
    );
    assert.equal(changed.ok, true);
    if (!changed.ok) return;
    assert.equal(changed.user.mustChangePassword, false);
    assert.equal(ctx.store.verifyToken(login2.token).ok, false);
    assert.equal(ctx.store.verifyToken(changed.token).ok, true);
  } finally {
    ctx.cleanup();
  }
});

test('environment-configured ADMIN_PASSWORD skips first-run setup and overrides fallback hash', () => {
  const ctx = makeTempStore({
    envAdminUsername: 'superadmin',
    envAdminPassword: 'EnvSecretPassword!9',
  });
  try {
    assert.equal(ctx.store.needsInitialSetup(), false);
    assert.equal(ctx.store.isEnvAdminConfigured(), true);
    const login = ctx.store.login('superadmin', 'EnvSecretPassword!9');
    assert.equal(login.ok, true);
    if (login.ok) {
      assert.equal(login.user.role, 'admin');
      assert.equal(login.user.isEnvAdmin, true);
    }
    assert.equal(ctx.store.login('superadmin', 'WrongPass123').ok, false);
  } finally {
    ctx.cleanup();
  }
});

test('resolveUserStatePath strictly confines files inside base directory', () => {
  const safe = resolveUserStatePath('/tmp/data', 'usr_abc12345');
  assert.ok(safe.endsWith('routine_state_usr_abc12345.json'));
  assert.throws(() => resolveUserStatePath('/tmp/data', '../etc/passwd'));
  assert.throws(() => resolveUserStatePath('/tmp/data', 'bad/id'));
});
