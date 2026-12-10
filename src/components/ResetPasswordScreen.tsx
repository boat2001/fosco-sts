import { browserStorage } from '../utils/browserCompatibility';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';

export const ResetPasswordScreen: React.FC = () => {
  const { setActiveView } = useAuth();
  const tokens = useRef<{ accessToken: string; refreshToken: string } | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [isInvalid, setIsInvalid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const isRecovery = params.get('type') === 'recovery';
    if (accessToken && refreshToken && isRecovery) {
      tokens.current = { accessToken, refreshToken };
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } else {
      setIsInvalid(true);
    }
    setIsChecking(false);
  }, []);

  const returnToLogin = () => {
    browserStorage.removeItem('sts_user_id');
    browserStorage.removeItem('sts_token');
    window.history.replaceState(null, '', '/');
    setActiveView('LOGIN');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tokens.current) {
      setIsInvalid(true);
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setErrorMessage('Your password must be between 8 and 128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('The passwords do not match.');
      return;
    }

    setIsSaving(true);
    setErrorMessage('');
    try {
      const response = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tokens.current, newPassword: password })
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || 'This reset link is invalid or expired. Request a new link and try again.');
        if (response.status === 400 && /invalid or expired/i.test(data.error || '')) {
          tokens.current = null;
          setIsInvalid(true);
        }
        return;
      }
      tokens.current = null;
      setPassword('');
      setConfirmPassword('');
      setIsComplete(true);
    } catch {
      setErrorMessage('Unable to reset your password right now. Check your connection and try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-[70vh] px-4 py-12 flex items-center justify-center">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lg sm:p-8">
        <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
          {isComplete ? <CheckCircle2 className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
        </div>
        <h1 className="text-xl font-black text-slate-900">{isComplete ? 'Password updated' : 'Create a new password'}</h1>
        {isChecking ? <p className="mt-3 text-sm text-slate-600">Verifying your recovery link...</p> : isComplete ? (
          <>
            <p className="mt-2 text-sm text-slate-600">Your password has been changed. Sign in using your new password.</p>
            <button type="button" onClick={returnToLogin} className="mt-6 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">Return to sign in</button>
          </>
        ) : isInvalid ? (
          <>
            <p className="mt-2 flex items-start gap-2 text-sm text-rose-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />This recovery link is invalid, expired or already used. Request a new link.</p>
            <button type="button" onClick={returnToLogin} className="mt-6 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">Return to sign in</button>
          </>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            {errorMessage && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{errorMessage}</p>}
            <label className="block text-xs font-bold text-slate-700">New password
              <input autoComplete="new-password" type="password" required minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-500" />
            </label>
            <label className="block text-xs font-bold text-slate-700">Confirm new password
              <input autoComplete="new-password" type="password" required minLength={8} maxLength={128} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-emerald-500" />
            </label>
            <button type="submit" disabled={isSaving} className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{isSaving ? 'Updating...' : 'Update password'}</button>
          </form>
        )}
      </section>
    </div>
  );
};