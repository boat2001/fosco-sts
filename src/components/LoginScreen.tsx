
import React, { useRef, useState } from 'react';
import { useAuth, LoginErrorCode } from '../context/AuthContext';
import {
  ShieldCheck,
  IdCard,
  Lock,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  AlertTriangle,
  WifiOff,
  Loader2,
  Eye,
  EyeOff,
  X
} from 'lucide-react';

const inputBase =
  'block h-12 w-full rounded-xl border bg-white pl-11 pr-4 text-base text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60';

const inputClass = (invalid: boolean) =>
  `${inputBase} ${invalid
    ? 'border-rose-500 hover:border-rose-600 focus:border-rose-600 focus:ring-rose-600/15'
    : 'border-slate-300 hover:border-slate-400 focus:border-emerald-600 focus:ring-emerald-600/15'}`;

const primaryButtonClass =
  'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 active:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60';

type FormAlert = {
  tone: 'error' | 'warning';
  title: string;
  message: string;
  icon?: 'offline';
};

type FieldErrors = { identifier?: string; password?: string };

/** Turns an auth result into a short title + plain-language next step. */
const describeLoginError = (code: LoginErrorCode | undefined, serverMessage?: string): FormAlert => {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return {
        tone: 'error',
        title: 'Incorrect index number/email or password',
        message: 'Check both and try again. Passwords are case-sensitive. If you have forgotten yours, use “Forgot password?”.'
      };
    case 'ACCOUNT_SUSPENDED':
      return { tone: 'error', title: 'Account suspended', message: serverMessage || 'Contact the STS coordinator for assistance.' };
    case 'ACCOUNT_NOT_CONFIRMED':
      return { tone: 'warning', title: 'Account not activated', message: serverMessage || 'Check your email or contact the STS coordinator.' };
    case 'PROFILE_MISSING':
      return { tone: 'warning', title: 'Account not set up', message: serverMessage || 'Contact the STS coordinator.' };
    case 'RATE_LIMITED':
      return { tone: 'warning', title: 'Too many attempts', message: 'For your security, sign-in is paused. Please wait a few minutes and try again.' };
    case 'OFFLINE':
      return { tone: 'warning', title: 'You’re offline', message: 'Reconnect to the internet, then try again.', icon: 'offline' };
    case 'TIMEOUT':
    case 'NETWORK':
    case 'SERVICE_UNAVAILABLE':
      return {
        tone: 'warning',
        title: 'We couldn’t sign you in right now',
        message: 'This is a connection problem, not your password. Please try again in a moment.'
      };
    default:
      return { tone: 'error', title: 'Sign-in failed', message: serverMessage || 'Something went wrong. Please try again.' };
  }
};

export const LoginScreen: React.FC = () => {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [alert, setAlert] = useState<FormAlert | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const recoveryRef = useRef<HTMLInputElement>(null);

  const resetFeedback = () => {
    setAlert(null);
    setFieldErrors({});
  };

  const switchMode = (recovery: boolean) => {
    resetFeedback();
    setRecoveryMessage('');
    setIsRecoveryMode(recovery);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors: FieldErrors = {};
    if (!identifier.trim()) errors.identifier = 'Enter your index number or email.';
    if (!password) errors.password = 'Enter your password.';
    if (errors.identifier || errors.password) {
      setAlert(null);
      setFieldErrors(errors);
      (errors.identifier ? identifierRef : passwordRef).current?.focus();
      return;
    }

    setIsLoading(true);
    resetFeedback();
    try {
      const res = await login(identifier.trim(), password);
      if (res.success || res.code === 'CANCELLED' || res.code === 'IN_PROGRESS') return;

      setAlert(describeLoginError(res.code, res.error));
      if (res.code === 'INVALID_CREDENTIALS') {
        setFieldErrors({ identifier: ' ', password: ' ' });
        setPassword('');
        window.setTimeout(() => passwordRef.current?.focus(), 0);
      }
    } catch {
      setAlert(describeLoginError('UNKNOWN'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!identifier.trim()) {
      setAlert(null);
      setFieldErrors({ identifier: 'Enter your index number or email.' });
      recoveryRef.current?.focus();
      return;
    }
    setIsLoading(true);
    resetFeedback();
    setRecoveryMessage('');
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20000);
      let response: Response;
      try {
        response = await fetch('/api/auth/password-recovery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: identifier.trim() }),
          signal: controller.signal
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAlert({
          tone: response.status === 429 ? 'warning' : 'error',
          title: response.status === 429 ? 'Too many requests' : 'Request could not be completed',
          message: data.error || 'Password recovery is temporarily unavailable. Please try again later.'
        });
      } else {
        setRecoveryMessage(data.message || 'If an account matches, recovery instructions will be sent to its registered email.');
      }
    } catch (error: any) {
      setAlert(
        !navigator.onLine
          ? describeLoginError('OFFLINE')
          : error?.name === 'AbortError'
          ? describeLoginError('TIMEOUT')
          : describeLoginError('NETWORK')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const trackCapsLock = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === 'function') setCapsLockOn(event.getModifierState('CapsLock'));
  };

  const identifierMessage = fieldErrors.identifier?.trim();
  const passwordMessage = fieldErrors.password?.trim();

  const alertBox = alert && (
    <div
      role="alert"
      aria-live="assertive"
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${
        alert.tone === 'error' ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'
      }`}
    >
      {alert.icon === 'offline' ? (
        <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
      ) : alert.tone === 'error' ? (
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
      ) : (
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${alert.tone === 'error' ? 'text-rose-900' : 'text-amber-900'}`}>{alert.title}</p>
        <p className={`mt-0.5 text-sm leading-5 ${alert.tone === 'error' ? 'text-rose-800' : 'text-amber-800'}`}>{alert.message}</p>
      </div>
      <button
        type="button"
        onClick={() => setAlert(null)}
        aria-label="Dismiss message"
        className={`-m-1 rounded-lg p-1 ${alert.tone === 'error' ? 'text-rose-500 hover:bg-rose-100' : 'text-amber-600 hover:bg-amber-100'}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  const fieldError = (id: string, message?: string) =>
    message ? (
      <p id={id} className="flex items-center gap-1.5 text-sm text-rose-700">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {message}
      </p>
    ) : null;

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 lg:py-6">
      <div className="relative w-full max-w-[28rem] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 lg:flex lg:max-w-4xl">
        {/* Banner Header */}
        <header className="relative bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 px-6 pb-10 pt-10 text-center text-white sm:px-10 sm:pb-12 sm:pt-12 lg:flex lg:w-[42%] lg:shrink-0 lg:flex-col lg:items-center lg:justify-center lg:px-10 lg:py-10">
          <div className="mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-2xl border border-white/20 bg-white/10 p-2.5 shadow-lg backdrop-blur-md sm:h-28 sm:w-28 lg:mb-6 lg:h-32 lg:w-32">
            <img
              src="/logo.png"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/logo.png';
              }}
              alt="Foso College of Education crest"
              className="h-full w-full object-contain drop-shadow-md"
            />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            Foso College of Education
          </h1>
          <p className="mt-2 text-sm font-bold uppercase tracking-[0.2em] text-emerald-300">
            STS Management System
          </p>
        </header>

        {/* Form Body */}
        <div className="px-6 py-8 sm:px-10 sm:py-10 lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:px-12 lg:py-10">
          {isRecoveryMode ? (
          <form onSubmit={handleRecoverySubmit} noValidate className="space-y-6" aria-busy={isLoading}>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Reset your password</h2>
              <p className="mt-1.5 text-sm leading-6 text-slate-500">
                Enter your index number or email and we will send reset instructions to the email registered to your account.
              </p>
            </div>

            {alertBox}

            <div className="space-y-2">
              <label htmlFor="recovery-identifier" className="block text-sm font-semibold text-slate-800">
                Index number/email
              </label>
              <div className="relative">
                <IdCard className={`pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 ${identifierMessage ? 'text-rose-500' : 'text-slate-400'}`} aria-hidden="true" />
                <input
                  ref={recoveryRef}
                  id="recovery-identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={isLoading}
                  value={identifier}
                  onChange={e => { setIdentifier(e.target.value); setFieldErrors({}); }}
                  placeholder="e.g. FSCE/JHS/25/0001 or name@example.com"
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  aria-describedby={identifierMessage ? 'recovery-identifier-error' : undefined}
                  className={inputClass(Boolean(fieldErrors.identifier))}
                />
              </div>
              {fieldError('recovery-identifier-error', identifierMessage)}
            </div>
            {recoveryMessage && (
              <div role="status" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <h3 className="font-bold">Check your email</h3>
                <p>If an account matches, a password recovery link has been sent to its registered email address.</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Open the STS password recovery email.</li>
                  <li>Click its recovery link to create a new password.</li>
                  <li>Return here and sign in with the new password.</li>
                </ol>
                <p className="text-emerald-800">If the email does not arrive, check your Spam or Junk folder.</p>
              </div>
            )}
            <button type="submit" disabled={isLoading} className={primaryButtonClass}>
              {isLoading ? <><Loader2 className="h-5 w-5 animate-spin" /><span>Sending…</span></> : 'Send reset instructions'}
            </button>
            <button
              type="button"
              onClick={() => switchMode(false)}
              className="flex w-full items-center justify-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </button>
          </form>
          ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-6" aria-busy={isLoading}>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign in</h2>
              <p className="mt-1.5 text-sm text-slate-500">Use your index number or email and password.</p>
            </div>

            {alertBox}

            <div className="space-y-2">
              <label htmlFor="login-identifier" className="block text-sm font-semibold text-slate-800">
                Index number/email
              </label>
              <div className="relative">
                <IdCard className={`pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 ${fieldErrors.identifier ? 'text-rose-500' : 'text-slate-400'}`} aria-hidden="true" />
                <input
                  ref={identifierRef}
                  id="login-identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={isLoading}
                  value={identifier}
                  onChange={e => {
                    setIdentifier(e.target.value);
                    setFieldErrors(current => ({ ...current, identifier: undefined }));
                  }}
                  placeholder="e.g. FSCE/JHS/25/0001 or name@example.com"
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  aria-describedby={identifierMessage ? 'login-identifier-error' : undefined}
                  className={inputClass(Boolean(fieldErrors.identifier))}
                />
              </div>
              {fieldError('login-identifier-error', identifierMessage)}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-semibold text-slate-800">Password</label>
                <button
                  type="button"
                  onClick={() => switchMode(true)}
                  className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className={`pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 ${fieldErrors.password ? 'text-rose-500' : 'text-slate-400'}`} aria-hidden="true" />
                <input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={isLoading}
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    setFieldErrors(current => ({ ...current, password: undefined }));
                  }}
                  onKeyDown={trackCapsLock}
                  onKeyUp={trackCapsLock}
                  onBlur={() => setCapsLockOn(false)}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={[passwordMessage ? 'login-password-error' : '', capsLockOn ? 'login-capslock' : ''].filter(Boolean).join(' ') || undefined}
                  className={`${inputClass(Boolean(fieldErrors.password))} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(value => !value)}
                  className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              {fieldError('login-password-error', passwordMessage)}
              {capsLockOn && (
                <p id="login-capslock" className="flex items-center gap-1.5 text-sm text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Caps Lock is on.
                </p>
              )}
            </div>

            <button type="submit" disabled={isLoading} className={primaryButtonClass}>
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Secure sign-in for registered STS users
            </p>
          </form>
          )}
        </div>
      </div>
    </div>
  );
};
