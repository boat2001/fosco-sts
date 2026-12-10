import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const SystemSettings: React.FC = () => {
  const { token } = useAuth();
  const [defaultPassword, setDefaultPassword] = useState('STS@2026');
  const [showDefaultPassword, setShowDefaultPassword] = useState(false);
  const [mustChange, setMustChange] = useState(true);
  const [minimumPerLevel, setMinimumPerLevel] = useState(13);
  const [overflowPerLevel, setOverflowPerLevel] = useState(14);
  const [balanceDistribution, setBalanceDistribution] = useState(true);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch('/api/admin/system-settings', { headers: { Authorization: `Bearer ${token}` } })
      .then(response => response.json())
      .then(data => {
        const account = data.settings?.student_default_password;
        const distribution = data.settings?.student_distribution;
        if (account) {
          setDefaultPassword(account.password || 'STS@2026');
          setMustChange(account.mustChangeOnFirstLogin !== false);
        }
        if (distribution) {
          setMinimumPerLevel(Number(distribution.minimumPerLevel) || 13);
          setOverflowPerLevel(Number(distribution.overflowPerLevel) || 14);
          setBalanceDistribution(distribution.balanceDistribution !== false);
        }
      })
      .catch(() => setMessage('Unable to load settings.'));
  }, [token]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage('');
    if (saving) return;
    if (defaultPassword.length < 8) { setMessage('The default password must contain at least 8 characters.'); return; }
    if (overflowPerLevel < minimumPerLevel) { setMessage('Overflow capacity cannot be lower than the minimum capacity.'); return; }
    setSaving(true);
    try {
      const response = await fetch('/api/admin/system-settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ settings: {
          student_default_password: { password: defaultPassword, mustChangeOnFirstLogin: mustChange },
          student_distribution: { enabled: true, minimumPerLevel, overflowPerLevel, balanceDistribution }
        } })
      });
      const data = await response.json();
      setMessage(response.ok ? 'System settings saved.' : data.error || 'Unable to save settings.');
    } catch { setMessage('Unable to save settings.'); }
    finally { setSaving(false); }
  };

  return <section className="space-y-5">
    <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">System configuration</p><h1 className="mt-1 text-2xl font-black text-slate-900">System Settings</h1></div>
    <form onSubmit={save} className="grid gap-5 lg:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-600" /><h2 className="text-sm font-black text-slate-900">Student account security</h2></div>
        <label className="mt-5 block text-xs font-bold text-slate-600">Default student password<span className="relative mt-1 block"><input required type={showDefaultPassword ? 'text' : 'password'} minLength={8} value={defaultPassword} onChange={event => setDefaultPassword(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 pr-11 text-sm" /><button type="button" onClick={() => setShowDefaultPassword(visible => !visible)} aria-label={showDefaultPassword ? 'Hide default student password' : 'Show default student password'} className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-emerald-700">{showDefaultPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></span></label>
        <label className="mt-4 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={mustChange} onChange={event => setMustChange(event.target.checked)} /> Prompt student to change password on first login</label>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-black text-slate-900">Student distribution</h2>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-slate-600">Minimum per level<input type="number" min={1} max={100} value={minimumPerLevel} onChange={event => setMinimumPerLevel(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></label>
          <label className="text-xs font-bold text-slate-600">Overflow per level<input type="number" min={1} max={100} value={overflowPerLevel} onChange={event => setOverflowPerLevel(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></label>
        </div>
        <label className="mt-4 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={balanceDistribution} onChange={event => setBalanceDistribution(event.target.checked)} /> Balance students across eligible schools</label>
      </div>
      <div className="lg:col-span-2"><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-xs font-bold text-white disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {saving ? 'Saving...' : 'Save settings'}</button>{message && <p className="mt-3 text-xs font-bold text-slate-600">{message}</p>}</div>
    </form>
  </section>;
};
