import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, Lock, Mail, Sparkles } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';
import { PrivacyNoticeTrigger } from '../components/PrivacyNoticeModal';
import { useAuth } from '../context/AuthContext';
import { isNativeMobileShell } from '../lib/apiBase';
import {
  checkGoogleProviderEnabled,
  formatAuthError,
  isEmailNotConfirmedError,
  PASSWORD_RULE_HINT,
  validatePassword,
} from '../lib/authHelpers';

function useGoogleAuthAvailable(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    // Native one-tap is later. Do not start a browser or deep-link OAuth flow.
    if (isNativeMobileShell()) return;
    let active = true;
    void checkGoogleProviderEnabled().then((ok) => {
      if (active) setEnabled(ok);
    });
    return () => {
      active = false;
    };
  }, []);
  return enabled;
}

export const LoginPage: React.FC = () => {
  const { loginWithEmail, loginWithGoogle, sendResetEmail, resendConfirmationForEmail } = useAuth();
  const googleEnabled = useGoogleAuthAvailable();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendSent, setResendSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUnconfirmedEmail(null);
    setResendSent(false);
    setBusy(true);
    try {
      await loginWithEmail(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      if (isEmailNotConfirmedError(err)) {
        setUnconfirmedEmail(email.trim());
      }
      setError(formatAuthError(err, 'Unable to sign in. Check your email and password.'));
    } finally {
      setBusy(false);
    }
  };

  const handleResendConfirmation = async () => {
    const target = (unconfirmedEmail || email).trim();
    if (!target) return;
    setResending(true);
    setError(null);
    try {
      await resendConfirmationForEmail(target);
      setResendSent(true);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to resend confirmation email right now.'));
    } finally {
      setResending(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle(); // the browser now goes to Google and comes back signed in
    } catch (err) {
      setError(formatAuthError(err, 'Google sign-in could not complete.'));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      setError('Enter your email address first so we can send a reset link.');
      return;
    }
    setError(null);
    try {
      await sendResetEmail(email);
      setResetSent(true);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to send reset email.'));
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 items-stretch">
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-[#171310] text-white p-10 flex-col justify-between">
        <img
          src="/src/assets/images/welcome_nigerian_market_1795900704327.jpg"
          alt="Warm sunlit Nigerian market ingredients"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/35" />

        <div className="relative z-10">
          <Link to="/welcome" className="inline-flex items-center gap-2 text-xs font-semibold text-white/85 hover:text-white">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Showcase</span>
          </Link>
        </div>

        <div className="relative z-10 space-y-4">
          <p className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
            Welcome Back to Your Kitchen
          </p>
          <h2 className="font-editorial text-3xl font-bold leading-tight">
            Your saved pantry, meal history, and custom color universe await.
          </h2>
          <p className="text-sm text-white/80 leading-relaxed">
            Sign in with your ChowKart email to pick up your grocery basket right where you left off.
          </p>
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-md mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <Link to="/welcome">
              <ChowKartLogo variant="header" />
            </Link>
            <Link to="/register" className="text-xs font-semibold text-[var(--ck-primary)] hover:underline">
              New here? Create account
            </Link>
          </div>

          <div className="ck-panel rounded-[2rem] overflow-hidden">
            <div className="ck-woven-rule" />
            <div className="p-6 sm:p-8 space-y-5">
              <div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold">Sign in to ChowKart</h1>
                <p className="text-xs text-[var(--ck-text-muted)] mt-1">
                  Access your personal pantry, saved plans, and Chowie history.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[var(--ck-danger)] p-3.5 text-xs font-medium space-y-2"
                  style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
                >
                  <p>{error}</p>
                  {unconfirmedEmail && (
                    <button
                      type="button"
                      disabled={resending}
                      onClick={() => void handleResendConfirmation()}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg border border-current text-xs font-semibold hover:opacity-85 disabled:opacity-60"
                    >
                      {resending ? 'Resending…' : 'Resend confirmation email'}
                    </button>
                  )}
                </div>
              )}

              {resendSent && (
                <div
                  role="status"
                  className="rounded-2xl border border-[var(--ck-primary)] p-3.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
                >
                  Confirmation email re-sent to {unconfirmedEmail || email}. Open the link in your inbox (or Spam folder) to finish verifying your account.
                </div>
              )}

              {resetSent && (
                <div
                  role="status"
                  className="rounded-2xl border border-[var(--ck-primary)] p-3.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
                >
                  Password reset instructions have been sent to {email}.
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-10 pr-4 py-2.5 text-sm min-h-[46px]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-semibold">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleReset()}
                      className="text-xs font-semibold text-[var(--ck-primary)] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-10 pr-4 py-2.5 text-sm min-h-[46px]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="ck-btn-lift w-full py-3 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[48px]"
                >
                  {busy ? 'Signing in…' : 'Sign in with Email'}
                </button>
              </form>

              {googleEnabled && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[var(--ck-border)]" />
                    <span className="px-3 text-[11px] uppercase tracking-wider text-[var(--ck-text-muted)]">or</span>
                    <div className="flex-grow border-t border-[var(--ck-border)]" />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                    className="ck-btn-lift w-full py-3 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-sm font-semibold min-h-[48px]"
                  >
                    Continue with Google
                  </button>
                </>
              )}

              <p className="text-[11px] text-center text-[var(--ck-text-muted)]">
                Your data is protected under Nigeria&apos;s NDPA 2023.{' '}
                <PrivacyNoticeTrigger label="Quick Summary" className="font-semibold text-[var(--ck-primary)] hover:underline" />
                {' · '}
                <Link to="/privacy" className="font-semibold text-[var(--ck-primary)] hover:underline">
                  Privacy Policy
                </Link>
                {' · '}
                <Link to="/terms" className="font-semibold text-[var(--ck-primary)] hover:underline">
                  Terms of Service
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { registerWithEmail, loginWithGoogle, resendConfirmationForEmail } = useAuth();
  const googleEnabled = useGoogleAuthAvailable();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [confirmSentTo, setConfirmSentTo] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    setError(null);
    setResendNote(null);
    setBusy(true);
    try {
      const { needsEmailConfirmation } = await registerWithEmail(fullName, email, password);
      if (needsEmailConfirmation) setConfirmSentTo(email.trim());
      else navigate('/onboarding');
    } catch (err) {
      setError(formatAuthError(err, 'Unable to create your account.'));
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (!confirmSentTo) return;
    setResending(true);
    setError(null);
    try {
      await resendConfirmationForEmail(confirmSentTo);
      setResendNote(`Confirmation link re-sent to ${confirmSentTo}.`);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to resend confirmation email right now.'));
    } finally {
      setResending(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle(); // the browser now goes to Google and comes back signed in
    } catch (err) {
      setError(formatAuthError(err, 'Google sign-up could not complete.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 items-stretch">
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-[#171310] text-white p-10 flex-col justify-between">
        <img
          src="/src/assets/images/atelier_nigerian_table_1795903312032.jpg"
          alt="Exquisite Nigerian meal spread"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/35" />

        <div className="relative z-10">
          <Link to="/welcome" className="inline-flex items-center gap-2 text-xs font-semibold text-white/85 hover:text-white">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Showcase</span>
          </Link>
        </div>

        <div className="relative z-10 space-y-5">
          <p className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
            Personal Kitchen Account
          </p>
          <h2 className="font-editorial text-3xl font-bold leading-tight">
            Register properly with your email so nothing you build is ever lost.
          </h2>
          <ul className="space-y-3 text-sm text-white/85">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Permanent pantry inventory & meal-plan history tied securely to your email.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>Unlock your custom glossy color universe right after registration.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Nationwide Nigerian markets & major supermarkets across all 36 states + FCT.</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-md mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <Link to="/welcome">
              <ChowKartLogo variant="header" />
            </Link>
            <Link to="/login" className="text-xs font-semibold text-[var(--ck-primary)] hover:underline">
              Already registered? Sign in
            </Link>
          </div>

          <div className="ck-panel rounded-[2rem] overflow-hidden">
            <div className="ck-woven-rule" />
            <div className="p-6 sm:p-8 space-y-5">
              <div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold">Create Your Kitchen Account</h1>
                <p className="text-xs text-[var(--ck-text-muted)] mt-1">
                  Sign up with your email to save your pantry, Naira budget history, and choose your glossy theme color next.
                </p>
              </div>

              {confirmSentTo && (
                <div
                  role="status"
                  className="rounded-2xl border border-[var(--ck-primary)] p-3.5 text-xs font-medium space-y-2"
                  style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
                >
                  <p>
                    Almost there! We sent a confirmation link to {confirmSentTo}. Check your inbox (and Spam folder) and
                    open it on this device to sign in.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={resending}
                      onClick={() => void handleResend()}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg border border-current text-xs font-semibold hover:opacity-85 disabled:opacity-60"
                    >
                      {resending ? 'Resending…' : 'Resend confirmation link'}
                    </button>
                    {resendNote && <span className="text-[11px]">{resendNote}</span>}
                  </div>
                </div>
              )}
              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[var(--ck-danger)] p-3.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-semibold mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Chidinma Okafor"
                    className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[46px]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold mb-1.5">
                    Email Address <span className="text-[var(--ck-primary)]">(Required to save history)</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[46px]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold mb-1.5">
                    Password ({PASSWORD_RULE_HINT})
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a secure password"
                    className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-2.5 text-sm min-h-[46px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="ck-btn-lift w-full py-3 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[48px]"
                >
                  {busy ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Creating your kitchen…
                    </span>
                  ) : (
                    'Create Account & Style My App'
                  )}
                </button>
              </form>

              {googleEnabled && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[var(--ck-border)]" />
                    <span className="px-3 text-[11px] uppercase tracking-wider text-[var(--ck-text-muted)]">or</span>
                    <div className="flex-grow border-t border-[var(--ck-border)]" />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                    className="ck-btn-lift w-full py-3 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-sm font-semibold min-h-[48px]"
                  >
                    Sign up with Google
                  </button>
                </>
              )}

              <p className="text-[11px] text-center text-[var(--ck-text-muted)]">
                By creating an account, you agree to our{' '}
                <Link to="/terms" className="font-semibold text-[var(--ck-primary)] hover:underline">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="font-semibold text-[var(--ck-primary)] hover:underline">
                  Privacy Policy
                </Link>{' '}
                (<PrivacyNoticeTrigger label="NDPA summary" className="font-semibold text-[var(--ck-primary)] hover:underline" />).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
