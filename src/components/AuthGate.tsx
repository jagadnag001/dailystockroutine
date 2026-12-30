import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import type { AuthUser } from '../engine/authApi';
import {
  changeOwnPasswordApi,
  loginApi,
  registerUserApi,
  setupInitialAdminApi,
} from '../engine/authApi';

interface AuthGateProps {
  loading: boolean;
  needsSetup: boolean;
  envAdminConfigured: boolean;
  currentUser: AuthUser | null;
  notice: string;
  onAuthenticated: (user: AuthUser, setupCompleted?: boolean) => void;
  onSignOut: () => void;
  onClearNotice: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  loading,
  needsSetup,
  envAdminConfigured,
  currentUser,
  notice,
  onAuthenticated,
  onSignOut,
  onClearNotice,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login & Register & Setup fields
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (needsSetup) {
      setUsername((prev) => prev || 'admin');
    }
  }, [needsSetup]);

  // Forced password change fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    onClearNotice();
    setPassword('');
    setConfirmPassword('');
  };

  if (loading) {
    return (
      <div className="auth-gate">
        <div className="auth-card auth-card-loading">
          <div className="auth-brand-row">
            <span className="auth-brand-mark">
              <Sun size={18} />
            </span>
            <div>
              <h1 className="auth-title">Daily Routine Light</h1>
              <p className="auth-subtitle">Checking workspace access...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Case 1: Signed-in user must change temporary password after an admin reset
  if (currentUser && currentUser.mustChangePassword) {
    const handleForcedChange = async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      if (newPassword.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError('New password and confirmation do not match.');
        return;
      }
      setBusy(true);
      try {
        const res = await changeOwnPasswordApi({ currentPassword, newPassword });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        onAuthenticated(res.user);
      } catch {
        setError('Network error while updating password.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="auth-gate">
        <div className="auth-card">
          <div className="auth-brand-row">
            <span className="auth-brand-mark auth-brand-amber">
              <KeyRound size={18} />
            </span>
            <div>
              <h1 className="auth-title">Update Your Password</h1>
              <p className="auth-subtitle">
                Signed in as <strong>@{currentUser.username}</strong>. Your password was reset by an
                administrator — set a new personal password to continue.
              </p>
            </div>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleForcedChange}>
            <label className="auth-field">
              <span>Temporary / Current Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter the password from your admin"
                required
                autoFocus
              />
            </label>

            <label className="auth-field">
              <span>New Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </label>

            <label className="auth-field">
              <span>Confirm New Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                minLength={8}
                required
              />
            </label>

            <div className="auth-actions-row">
              <button type="submit" className="auth-submit-btn" disabled={busy}>
                <Lock size={14} />
                <span>{busy ? 'Updating...' : 'Save New Password & Enter'}</span>
              </button>
              <button type="button" className="auth-secondary-btn" onClick={onSignOut} disabled={busy}>
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Case 2: First-run administrator setup
  if (needsSetup) {
    const handleSetupSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      const cleanUser = username.trim() || 'admin';
      if (password.length < 8) {
        setError('Admin password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setBusy(true);
      try {
        const res = await setupInitialAdminApi({
          username: cleanUser,
          password,
          displayName: displayName.trim() || 'Administrator',
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        onAuthenticated(res.user, true);
      } catch {
        setError('Could not connect to server for initial setup.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="auth-gate">
        <div className="auth-card">
          <div className="auth-brand-row">
            <span className="auth-brand-mark auth-brand-navy">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h1 className="auth-title">First-Run Admin Setup</h1>
              <p className="auth-subtitle">
                Create the administrator account for <strong>Daily Routine Light</strong>. Once
                claimed, this setup screen locks automatically.
              </p>
            </div>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSetupSubmit}>
            <label className="auth-field">
              <span>Admin Username</span>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                required
                autoFocus
              />
              <small className="auth-hint">3–32 characters: letters, numbers, dot, underscore, or dash.</small>
            </label>

            <label className="auth-field">
              <span>Display Name (Optional)</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Administrator"
              />
            </label>

            <label className="auth-field">
              <span>Admin Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                minLength={8}
                required
              />
            </label>

            <label className="auth-field">
              <span>Confirm Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                minLength={8}
                required
              />
            </label>

            <button type="submit" className="auth-submit-btn" disabled={busy}>
              <ShieldCheck size={15} />
              <span>{busy ? 'Creating Admin...' : 'Create Administrator Account'}</span>
            </button>
          </form>

          <p className="auth-footnote">
            Administrators can add users, deny or restore user access at any time, and reset
            passwords from the top bar.
          </p>
        </div>
      </div>
    );
  }

  // Case 3: Standard Sign In / Create Account gate
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    onClearNotice();

    if (mode === 'register') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await loginApi({ username: username.trim(), password })
          : await registerUserApi({
              username: username.trim(),
              password,
              displayName: displayName.trim() || undefined,
            });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(res.user);
    } catch {
      setError('Unable to reach the authentication server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-gate">
      <div className="auth-card">
        <div className="auth-brand-row">
          <span className="auth-brand-mark">
            <Sun size={18} />
          </span>
          <div>
            <h1 className="auth-title">Daily Routine Light</h1>
            <p className="auth-subtitle">
              Sign in with your personal workspace account to access live charts, ratings, and
              flagged setups.
            </p>
          </div>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab-btn${mode === 'login' ? ' active' : ''}`}
            onClick={() => switchMode('login')}
          >
            <LogIn size={13} />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab-btn${mode === 'register' ? ' active' : ''}`}
            onClick={() => switchMode('register')}
          >
            <UserPlus size={13} />
            <span>Create Account</span>
          </button>
        </div>

        {notice && (
          <div className="auth-alert auth-alert-warn" role="status">
            <AlertCircle size={15} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="auth-alert auth-alert-error" role="alert">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        <form className="auth-form" onSubmit={handleAuthSubmit}>
          <label className="auth-field">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={mode === 'login' ? 'Enter your username' : 'e.g. trader.jane'}
              required
              autoFocus
            />
          </label>

          {mode === 'register' && (
            <label className="auth-field">
              <span>Display Name (Optional)</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Jane Doe"
              />
            </label>
          )}

          <label className="auth-field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'login' ? 'Enter your password' : 'At least 8 characters'}
              minLength={mode === 'register' ? 8 : undefined}
              required
            />
          </label>

          {mode === 'register' && (
            <label className="auth-field">
              <span>Confirm Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                minLength={8}
                required
              />
            </label>
          )}

          <button type="submit" className="auth-submit-btn" disabled={busy}>
            {mode === 'login' ? <LogIn size={15} /> : <UserPlus size={15} />}
            <span>
              {busy
                ? mode === 'login'
                  ? 'Signing In...'
                  : 'Creating Account...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </span>
          </button>
        </form>

        <p className="auth-footnote">
          {envAdminConfigured
            ? 'Administrator access is managed via server credentials. Contact your admin if your account is locked or needs a password reset.'
            : 'Need a password reset or account access restored? Ask your workspace administrator.'}
        </p>
      </div>
    </div>
  );
};
