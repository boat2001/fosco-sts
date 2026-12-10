import { createRequestId } from '../../utils/browserCompatibility';
import React, { useRef, useState } from 'react';
import { KeyRound, Loader2, Trash2, UserPlus, Users } from 'lucide-react';
import { User } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';

export const AssessmentOfficerManagement: React.FC = () => {
  const { token } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [officers, setOfficers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const requestId = useRef(createRequestId());

  const loadOfficers = async () => {
    if (!token) return;
    const cached = getCachedAdminData<{ users: User[] }>('/api/users');
    if (cached) setOfficers(cached.users.filter(entry => entry.role === 'ASSESSMENT_OFFICER' && entry.active !== false));
    setIsLoading(!cached);
    try {
      const data = await fetchAdminJson<{ users: User[] }>('/api/users', token);
      setOfficers(data.users.filter(entry => entry.role === 'ASSESSMENT_OFFICER' && entry.active !== false));
    } catch { setMessage('Unable to load assessment officers. Check your connection. Retrying automatically...'); }
    finally { setIsLoading(false); }
  };

  React.useEffect(() => { loadOfficers().catch(() => setMessage('Unable to load assessment officers.')); }, [token]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage(''); setCredentials(null); setSaving(true);
    try {
      const response = await fetch('/api/assessment-officers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': requestId.current, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ firstName, lastName, phone }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error || 'Account creation failed.'); return; }
      setCredentials({ email: data.email, password: data.password }); setFirstName(''); setLastName(''); setPhone(''); requestId.current = createRequestId(); setMessage('Assessment Officer account created.'); await loadOfficers();
    } catch { setMessage('Network error. Please try again.'); } finally { setSaving(false); }
  };

  const remove = async (officer: User) => {
    if (!window.confirm('Are you sure you want to delete this assessment officer?')) return;
    setDeletingId(officer.id);
    setMessage('');
    try {
      const response = await fetch(`/api/assessment-officers/${officer.id}`, { method: 'DELETE', headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = await response.json().catch(() => ({}));
      setMessage(response.ok ? 'Assessment officer deleted.' : (data.error || 'Assessment officer deletion failed.'));
      if (response.ok) await loadOfficers();
    } catch {
      setMessage('Network error. Assessment officer deletion could not be completed.');
    } finally {
      setDeletingId(null);
    }
  };

  return <section className="mx-auto max-w-xl space-y-6"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Access management</p><h1 className="mt-1 text-2xl font-black text-slate-900">Assessment Officer</h1><p className="mt-1 text-sm text-slate-500">Create credentials for final-score review and PDF download.</p></div><form onSubmit={create} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="flex items-center gap-2 text-sm font-black"><UserPlus className="h-4 w-4 text-emerald-600" /> Create account</h2><div className="mt-5 space-y-3"><input required value={firstName} onChange={event => setFirstName(event.target.value)} placeholder="First name" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /><input required value={lastName} onChange={event => setLastName(event.target.value)} placeholder="Last name" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /><input value={phone} onChange={event => setPhone(event.target.value)} placeholder="Phone (optional)" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />{message && <p className="text-xs font-semibold text-slate-600">{message}</p>}<button disabled={saving} className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">{saving ? 'Creating...' : 'Create Assessment Officer'}</button></div></form>{credentials && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="flex items-center gap-2 text-sm font-black text-amber-900"><KeyRound className="h-4 w-4" /> Login credentials</h2><p className="mt-3 text-sm text-amber-900">Email: <strong>{credentials.email}</strong></p><p className="mt-1 text-sm text-amber-900">Password: <strong>{credentials.password}</strong></p></div>}<div className="rounded-2xl border border-slate-200 bg-white shadow-sm"><h2 className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 text-sm font-black"><Users className="h-4 w-4 text-emerald-600" /> Existing assessment officers</h2>{isLoading ? <p className="p-5 text-sm text-slate-500">Loading assessment officers...</p> : officers.length ? officers.map(officer => <div key={officer.id} className="border-b border-slate-100 px-5 py-4 last:border-0"><p className="text-sm font-bold">{officer.firstName} {officer.lastName}</p><p className="text-xs text-slate-500">{officer.email} · {officer.phone || 'No phone'} · {officer.active === false ? 'Inactive' : 'Active'}</p></div>) : <p className="p-5 text-sm text-slate-500">No assessment officers have been created.</p>}</div></section>;
};
