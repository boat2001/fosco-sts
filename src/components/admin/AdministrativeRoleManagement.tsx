import React, { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, ShieldCheck, GraduationCap, Trash2, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { User } from '../../types';

interface Props {
  role: 'STS_COORDINATOR' | 'LECTURER';
}

export const AdministrativeRoleManagement: React.FC<Props> = ({ role }) => {
  const { token } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const title = role === 'STS_COORDINATOR' ? 'STS Coordinators' : 'Lecturers';

  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await fetch('/api/users', { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load accounts.');
      setUsers((data.users || []).filter((user: User) => user.role === role && user.active !== false));
    } catch (error: any) { setMessage(error.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); setSelectedIds([]); }, [token, role]);

  const createAccount = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setMessage('');
    try {
      const response = await fetch('/api/admin/administrative-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role, firstName, lastName, email, phone, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create account.');
      setMessage(data.message || 'Account created.');
      setFirstName(''); setLastName(''); setEmail(''); setPhone(''); setPassword('');
      await load();
    } catch (error: any) { setMessage(error.message); }
    finally { setSaving(false); }
  };

  const deactivate = async (user: User) => {
    if (!window.confirm(`Deactivate ${user.firstName} ${user.lastName}?`)) return;
    setMessage('');
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ adminName: 'System Administrator' })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to deactivate account.');
      await load();
    } catch (error: any) { setMessage(error.message); }
  };

  const bulkDelete = async () => {
    if (!selectedIds.length) return;
    if (!window.confirm(`Permanently delete ${selectedIds.length} selected ${role === 'STS_COORDINATOR' ? 'coordinator' : 'lecturer'} account(s)? This cannot be undone.`)) return;
    setSaving(true);
    setMessage('');
    try {
      for (const id of selectedIds) {
        const response = await fetch(`/api/users/${id}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ adminName: 'System Administrator' })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'One or more selected accounts could not be deleted.');
      }
      setSelectedIds([]);
      setMessage('Selected accounts deleted successfully.');
      await load();
    } catch (error: any) {
      setMessage(error.message);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleSelected = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);

  const countLabel = useMemo(() => `${users.length} active${selectedIds.length ? ` · ${selectedIds.length} selected` : ''}`, [users.length, selectedIds.length]);

  return <section className="space-y-5">
    <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Administrative accounts</p><h1 className="mt-1 text-2xl font-black text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">Create and deactivate role-specific accounts from the production database.</p></div><button type="button" onClick={load} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button></div>
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <form onSubmit={createAccount} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">{role === 'STS_COORDINATOR' ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <GraduationCap className="h-4 w-4 text-emerald-600" />}Create account</h2>
        <div className="mt-4 space-y-3">
          <input required value={firstName} onChange={event => setFirstName(event.target.value)} placeholder="First name" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          <input required value={lastName} onChange={event => setLastName(event.target.value)} placeholder="Last name" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          <input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="Email address" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          <input value={phone} onChange={event => setPhone(event.target.value)} placeholder="Phone number" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          <input required type="password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="Temporary password" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
        </div>
        {message && <p className="mt-3 text-xs font-bold text-slate-600">{message}</p>}
        <button disabled={saving} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"><Plus className="h-4 w-4" />{saving ? 'Creating...' : 'Create account'}</button>
      </form>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4"><div><h2 className="text-sm font-black text-slate-900">Account list</h2><p className="mt-1 text-xs text-slate-500">{countLabel}</p></div><div className="flex items-center gap-2"><label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={users.length > 0 && selectedIds.length === users.length} onChange={event => setSelectedIds(event.target.checked ? users.map(user => user.id) : [])} />Select all</label><button type="button" disabled={!selectedIds.length || saving} onClick={bulkDelete} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}{saving ? 'Processing...' : 'Delete / Resign selected'}</button></div></div>
        {loading ? <p className="p-5 text-sm text-slate-500">Loading accounts...</p> : users.length === 0 ? <p className="p-5 text-sm text-slate-500">No accounts are registered for this role.</p> : <div className="divide-y divide-slate-100">{users.map(user => <div key={user.id} className="flex items-center justify-between gap-3 px-5 py-4"><div className="flex min-w-0 items-center gap-3"><input type="checkbox" checked={selectedIds.includes(user.id)} onChange={() => toggleSelected(user.id)} aria-label={`Select ${user.firstName} ${user.lastName}`} /><div className="min-w-0"><p className="text-sm font-bold text-slate-900">{user.firstName} {user.middleName || ''} {user.lastName}</p><p className="mt-1 truncate text-xs text-slate-500">{user.email}{user.phone ? ` · ${user.phone}` : ''}</p></div></div><button type="button" onClick={() => deactivate(user)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" />Deactivate</button></div>)}</div>}
      </div>
    </div>
  </section>;
};
