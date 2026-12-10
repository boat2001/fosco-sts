import React, { useState } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const FirstLoginPasswordPrompt: React.FC = () => {
  const { token, refreshUser } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    if (newPassword.length < 8) { setMessage('Use at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setMessage('New passwords do not match.'); return; }
    setSaving(true);
    try {
      const response = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.error || 'Unable to change password.'); return; }
      await refreshUser();
    } catch { setMessage('Unable to change password.'); }
    finally { setSaving(false); }
  };

  return <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm"><form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700"><LockKeyhole className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Security check</p><h2 className="text-lg font-black text-slate-900">Change your password</h2></div></div><p className="mt-3 text-sm text-slate-500">This account is using an administrator-assigned password. Create a new password before continuing.</p><div className="mt-5 space-y-3"><input required type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} placeholder="Current default password" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /><input required type="password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="New password" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /><input required type="password" minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Confirm new password" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></div>{message && <p className="mt-3 text-xs font-bold text-rose-600">{message}</p>}<button disabled={saving} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-xs font-bold text-white disabled:opacity-60"><ShieldCheck className="h-4 w-4" />{saving ? 'Saving...' : 'Change password'}</button></form></div>;
};
