import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChowKartLogo } from '../components/ChowKartLogo';
import { useAuth } from '../context/AuthContext';
import { PasswordField } from '../components/PasswordField';
import { validatePassword } from '../lib/authHelpers';

/** Where the "reset your password" email link lands (Supabase recovery session). */
export const ResetPasswordPage: React.FC = () => {
  const { user, passwordRecovery, authReady, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const canReset = Boolean(user) && (passwordRecovery || done);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updatePassword(password);
      setDone(true);
      setTimeout(() => navigate('/home'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <Link to="/welcome">
          <ChowKartLogo variant="header" />
        </Link>
        <div className="ck-panel rounded-3xl p-6 space-y-4">
          <h1 className="font-editorial text-2xl font-bold">Choose a new password</h1>

          {!authReady ? (
            <p className="text-sm text-[var(--ck-text-muted)]">Checking your reset link…</p>
          ) : !canReset ? (
            <div className="space-y-3 text-sm">
              <p>This reset link has expired or was already used.</p>
              <Link to="/login" className="font-semibold text-[var(--ck-primary)] hover:underline">
                Back to sign in to request a new one
              </Link>
            </div>
          ) : done ? (
            <p role="status" className="text-sm font-medium text-[var(--ck-primary)]">
              Password changed. Taking you to your kitchen…
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <PasswordField
                id="reset-password"
                label="New password"
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                showChecklist
              />
              <PasswordField
                id="reset-confirm"
                label="Type it again"
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
              />
              {error && (
                <p role="alert" className="text-xs font-medium text-[var(--ck-danger)]">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px] disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Save new password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
