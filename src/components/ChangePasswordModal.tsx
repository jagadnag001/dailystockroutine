import React, { useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Lock, X } from 'lucide-react';
import type { AuthUser } from '../engine/authApi';
import { changeOwnPasswordApi } from '../engine/authApi';

interface ChangePasswordModalProps {
  open: boolean;
  currentUser: AuthUser;
  onClose: () => void;
  onUpdated: (user: AuthUser) => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  open,
  currentUser,
  onClose,
  onUpdated,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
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
      onUpdated(res.user);
      onClose();
    } catch {
      setError('Unable to reach server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Change Password"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pw-modal">
        <div className="admin-modal-hdr">
          <div className="admin-modal-title-wrap">
            <span className="auth-brand-mark">
              <KeyRound size={15} />
            </span>
            <div>
              <h2 className="admin-modal-title">Change Password</h2>
              <p className="admin-modal-sub">Signed in as @{currentUser.username}</p>
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Close">
            <X size={13} />
          </button>
        </div>

        <div className="admin-modal-body">
          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span>Current Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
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
                placeholder="Minimum 8 characters"
                minLength={8}
                required
              />
            </label>

            <label className="auth-field">
              <span>Confirm New Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
              />
            </label>

            <div className="auth-actions-row">
              <button type="submit" className="auth-submit-btn" disabled={busy}>
                <Lock size={14} />
                <span>{busy ? 'Updating...' : 'Update Password'}</span>
              </button>
              <button type="button" className="auth-secondary-btn" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
