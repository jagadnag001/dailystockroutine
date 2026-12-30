import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, AuthUserRole } from '../engine/authApi';
import {
  adminCreateUserApi,
  adminDeleteUserApi,
  adminListUsersApi,
  adminResetPasswordApi,
  adminSetUserAccessApi,
} from '../engine/authApi';

interface AdminUsersModalProps {
  open: boolean;
  currentUser: AuthUser;
  onClose: () => void;
  onToast: (msg: string) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export const AdminUsersModal: React.FC<AdminUsersModalProps> = ({
  open,
  currentUser,
  onClose,
  onToast,
}) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create user form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AuthUserRole>('user');
  const [creating, setCreating] = useState(false);

  // Per-row actions
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminListUsersApi();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUsers(res.users);
    } catch {
      setError('Could not load user directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadUsers();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loadUsers, onClose]);

  if (!open) return null;

  const activeCount = users.filter((u) => u.status === 'active').length;
  const deniedCount = users.filter((u) => u.status === 'denied').length;
  const adminCount = users.filter((u) => u.role === 'admin').length;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('Initial password must be at least 8 characters.');
      return;
    }
    setCreating(true);
    try {
      const res = await adminCreateUserApi({
        username: newUsername.trim(),
        password: newPassword,
        displayName: newDisplayName.trim() || undefined,
        role: newRole,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('user');
      onToast(`Created account @${res.user.username}`);
    } catch {
      setError('Could not create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleAccess = async (target: AuthUser) => {
    const nextStatus = target.status === 'active' ? 'denied' : 'active';
    setBusyUserId(target.id);
    setError('');
    try {
      const res = await adminSetUserAccessApi(target.id, nextStatus);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      onToast(
        nextStatus === 'denied'
          ? `Denied access for @${target.username} (active sessions revoked)`
          : `Restored access for @${target.username}`,
      );
    } catch {
      setError('Could not update user access.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSubmitResetPassword = async (target: AuthUser) => {
    if (resetPasswordValue.length < 8) {
      setError('Reset password must be at least 8 characters.');
      return;
    }
    setBusyUserId(target.id);
    setError('');
    try {
      const res = await adminResetPasswordApi(target.id, resetPasswordValue);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      setResetTargetId(null);
      setResetPasswordValue('');
      onToast(`Password reset for @${target.username} (sessions revoked)`);
    } catch {
      setError('Could not reset password.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (target: AuthUser) => {
    setBusyUserId(target.id);
    setError('');
    try {
      const res = await adminDeleteUserApi(target.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setDeleteConfirmId(null);
      onToast(`Removed user @${target.username}`);
    } catch {
      setError('Could not delete user.');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="User Access Management"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="admin-modal">
        <div className="admin-modal-hdr">
          <div className="admin-modal-title-wrap">
            <span className="auth-brand-mark auth-brand-navy">
              <Users size={16} />
            </span>
            <div>
              <h2 className="admin-modal-title">User Access &amp; Passwords</h2>
              <p className="admin-modal-sub">
                {users.length} total · {activeCount} active · {deniedCount} denied · {adminCount}{' '}
                {adminCount === 1 ? 'admin' : 'admins'}
              </p>
            </div>
          </div>

          <div className="admin-modal-hdr-actions">
            <button
              type="button"
              className="btn"
              onClick={() => void loadUsers()}
              disabled={loading}
              title="Refresh user list"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn" onClick={onClose} aria-label="Close user manager">
              <X size={13} />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="admin-modal-body">
          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {/* Create User Bar */}
          <form className="admin-add-card" onSubmit={handleCreateUser}>
            <div className="admin-section-lbl">
              <UserPlus size={13} />
              <span>Add New User Account</span>
            </div>
            <div className="admin-add-grid">
              <input
                type="text"
                className="admin-inp"
                placeholder="Username (e.g. alex)"
                aria-label="New user username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                required
              />
              <input
                type="text"
                className="admin-inp"
                placeholder="Display name (optional)"
                aria-label="New user display name"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
              />
              <input
                type="password"
                className="admin-inp"
                placeholder="Initial password (8+ chars)"
                aria-label="New user password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
              />
              <select
                className="admin-inp"
                aria-label="New user role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AuthUserRole)}
              >
                <option value="user">Standard User</option>
                <option value="admin">Administrator</option>
              </select>
              <button type="submit" className="btn active" disabled={creating}>
                <UserPlus size={12} />
                <span>{creating ? 'Adding...' : 'Add User'}</span>
              </button>
            </div>
          </form>

          {/* Users Table */}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last Sign In</th>
                  <th style={{ textAlign: 'right' }}>Admin Controls</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const locked = isSelf || Boolean(u.isEnvAdmin);
                  const isBusy = busyUserId === u.id;
                  const isResetting = resetTargetId === u.id;
                  const isConfirmingDelete = deleteConfirmId === u.id;

                  return (
                    <React.Fragment key={u.id}>
                      <tr className={u.status === 'denied' ? 'admin-row-denied' : ''}>
                        <td>
                          <div className="admin-user-cell">
                            <span className="admin-user-name">{u.displayName}</span>
                            <span className="admin-user-handle">
                              @{u.username}
                              {isSelf && <span className="admin-tag-you">You</span>}
                              {u.isEnvAdmin && <span className="admin-tag-env">Env Secret</span>}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className={`admin-badge ${u.role === 'admin' ? 'badge-admin' : 'badge-user'}`}>
                            {u.role === 'admin' && <Shield size={10} />}
                            <span>{u.role === 'admin' ? 'Admin' : 'User'}</span>
                          </span>
                        </td>
                        <td>
                          <div className="admin-status-stack">
                            <span
                              className={`admin-badge ${u.status === 'active' ? 'badge-active' : 'badge-denied'}`}
                            >
                              {u.status === 'active' ? <CheckCircle2 size={10} /> : <Ban size={10} />}
                              <span>{u.status === 'active' ? 'Active' : 'Denied'}</span>
                            </span>
                            {u.mustChangePassword && (
                              <span className="admin-badge badge-reset">Reset Pending</span>
                            )}
                          </div>
                        </td>
                        <td className="admin-date-cell">{formatDateTime(u.lastLoginAt)}</td>
                        <td>
                          <div className="admin-row-actions">
                            {!u.isEnvAdmin && (
                              <button
                                type="button"
                                className="btn"
                                disabled={isBusy}
                                onClick={() => {
                                  if (isResetting) {
                                    setResetTargetId(null);
                                    setResetPasswordValue('');
                                  } else {
                                    setResetTargetId(u.id);
                                    setResetPasswordValue('');
                                    setDeleteConfirmId(null);
                                  }
                                }}
                                title="Set a new temporary password and sign user out of active sessions"
                              >
                                <KeyRound size={11} />
                                <span>Reset Password</span>
                              </button>
                            )}

                            <button
                              type="button"
                              className={`btn ${u.status === 'active' ? 'btn-danger-outline' : 'btn-emerald'}`}
                              disabled={locked || isBusy}
                              onClick={() => void handleToggleAccess(u)}
                              title={
                                locked
                                  ? 'Cannot deny your own account or environment admin'
                                  : u.status === 'active'
                                    ? 'Immediately revoke sessions and block login'
                                    : 'Allow this user to sign in again'
                              }
                            >
                              {u.status === 'active' ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                              <span>{u.status === 'active' ? 'Deny Access' : 'Restore Access'}</span>
                            </button>

                            {!locked && !isConfirmingDelete && (
                              <button
                                type="button"
                                className="btn"
                                disabled={isBusy}
                                onClick={() => {
                                  setDeleteConfirmId(u.id);
                                  setResetTargetId(null);
                                }}
                                title="Delete user account"
                                aria-label={`Delete ${u.username}`}
                              >
                                <Trash2 size={11} />
                              </button>
                            )}

                            {!locked && isConfirmingDelete && (
                              <span className="admin-inline-confirm">
                                <button
                                  type="button"
                                  className="btn btn-danger-solid"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteUser(u)}
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={isBusy}
                                  onClick={() => setDeleteConfirmId(null)}
                                >
                                  Cancel
                                </button>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isResetting && (
                        <tr className="admin-reset-row">
                          <td colSpan={5}>
                            <div className="admin-reset-bar">
                              <span className="admin-reset-lbl">
                                New temporary password for <strong>@{u.username}</strong>:
                              </span>
                              <input
                                type="password"
                                className="admin-inp"
                                placeholder="Minimum 8 characters"
                                aria-label={`New password for ${u.username}`}
                                value={resetPasswordValue}
                                onChange={(e) => setResetPasswordValue(e.target.value)}
                                minLength={8}
                                autoFocus
                              />
                              <button
                                type="button"
                                className="btn active"
                                disabled={isBusy || resetPasswordValue.length < 8}
                                onClick={() => void handleSubmitResetPassword(u)}
                              >
                                <KeyRound size={11} />
                                <span>{isBusy ? 'Saving...' : 'Save Reset'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn"
                                disabled={isBusy}
                                onClick={() => {
                                  setResetTargetId(null);
                                  setResetPasswordValue('');
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
