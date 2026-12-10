import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { School as SchoolType, StudyLevel, User } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson } from '../../utils/adminData';

const LEVELS: StudyLevel[] = [100, 200, 300, 400];

export const StaffManagement: React.FC = () => {
  const { token } = useAuth();
  const [staff, setStaff] = useState<User[]>([]);
  const [lecturers, setLecturers] = useState<User[]>([]);
  const [schools, setSchools] = useState<SchoolType[]>([]);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', schoolId: '', assignedLevels: [] as StudyLevel[] });
  const [editing, setEditing] = useState<User | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [message, setMessage] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<'DELETE' | 'REASSIGN' | null>(null);
  const [bulkSchoolId, setBulkSchoolId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lecturerSelectedIds, setLecturerSelectedIds] = useState<string[]>([]);
  const [lecturerBulkBusy, setLecturerBulkBusy] = useState(false);
  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const usersUrl = `/api/users?fresh=${Date.now()}`;
      const schoolsUrl = `/api/schools?fresh=${Date.now()}`;
      const [usersResponse, schoolResponse] = await Promise.all([
        fetch(usersUrl, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } }),
        fetch(schoolsUrl, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
      ]);
      const [users, schoolData] = await Promise.all([usersResponse.json(), schoolResponse.json()]);
      if (!usersResponse.ok) throw new Error(users.error || 'Unable to load accounts.');
      if (!schoolResponse.ok) throw new Error(schoolData.error || 'Unable to load schools.');
      setStaff((users.users || []).filter((user: User) => (user.role === 'STAFF' || user.role === 'SUPERVISOR') && user.active !== false));
      setLecturers((users.users || []).filter((user: User) => user.role === 'LECTURER' && user.active !== false));
      setSchools(schoolData.schools || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load supervisor data.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load().catch(() => setMessage('Unable to load supervisor data.')); }, [token]);
  const toggle = (level: StudyLevel) => setForm(current => ({ ...current, assignedLevels: current.assignedLevels.includes(level) ? current.assignedLevels.filter(item => item !== level) : [...current.assignedLevels, level] }));
  const toggleLecturerSelected = (id: string) => setLecturerSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  const promoteLecturer = async (lecturer: User) => {
    const schoolId = lecturer.assignedSchoolId || form.schoolId;
    const assignedLevels = lecturer.assignedLevels?.length ? lecturer.assignedLevels : form.assignedLevels;
    if (!schoolId || !assignedLevels.length) { setMessage('Assign a school and levels before promoting this lecturer.'); return; }
    const response = await fetch('/api/staff/promote', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ lecturerId: lecturer.id, schoolIds: [schoolId], assignedLevels }) });
    const data = await response.json();
    setMessage(response.ok ? 'Lecturer promoted to Supervisor successfully.' : data.error || 'Promotion failed.');
    if (response.ok) await load();
  };
  const bulkPromoteLecturers = async () => {
    if (!lecturerSelectedIds.length) return;
    if (!form.schoolId || !form.assignedLevels.length) {
      setMessage('Select a shared school and at least one level before bulk promotion.');
      return;
    }
    if (!window.confirm(`Promote ${lecturerSelectedIds.length} selected lecturer(s) to Supervisor?`)) return;
    setLecturerBulkBusy(true);
    setMessage('');
    try {
      for (const lecturerId of lecturerSelectedIds) {
        const lecturer = lecturers.find(item => item.id === lecturerId);
        if (!lecturer) continue;
        const schoolId = lecturer.assignedSchoolId || form.schoolId;
        const assignedLevels = lecturer.assignedLevels?.length ? lecturer.assignedLevels : form.assignedLevels;
        const response = await fetch('/api/staff/promote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ lecturerId, schoolIds: [schoolId], assignedLevels })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'One or more lecturers could not be promoted.');
      }
      setLecturerSelectedIds([]);
      setMessage('Selected lecturers promoted to Supervisor successfully.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Bulk promotion failed.');
      await load();
    } finally {
      setLecturerBulkBusy(false);
    }
  };
  const create = async (event: React.FormEvent) => { event.preventDefault(); if (!form.schoolId || !form.assignedLevels.length) { setMessage('Select a school and at least one level.'); return; } const response = await fetch('/api/staff', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(form) }); const data = await response.json(); if (!response.ok) { setMessage(data.error || 'Staff creation failed.'); return; } setCredentials({ email: data.email, password: data.password }); setForm({ firstName: '', lastName: '', phone: '', schoolId: '', assignedLevels: [] }); await load(); };
  const remove = async (member: User) => { if (!window.confirm('Are you sure you want to delete this supervisor?')) return; const response = await fetch(`/api/staff/${member.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }); const data = await response.json().catch(() => ({})); setMessage(response.ok ? 'Supervisor deleted.' : (data.error || 'Supervisor deletion failed.')); if (response.ok) await load(); };
  const removeLecturer = async (lecturer: User) => {
    if (!window.confirm(`Permanently delete lecturer ${lecturer.firstName} ${lecturer.lastName}? This action cannot be undone.`)) return;
    try {
      const response = await fetch(`/api/users/${lecturer.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json().catch(() => ({}));
      setMessage(response.ok ? 'Lecturer deleted.' : (data.error || 'Lecturer deletion failed.'));
      if (response.ok) await load();
    } catch {
      setMessage('Lecturer deletion failed. Please try again.');
    }
  };
  const saveEdit = async (event: React.FormEvent) => { event.preventDefault(); if (!editing || !form.schoolId || !form.assignedLevels.length) return; const response = await fetch(`/api/staff/${editing.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ schoolId: form.schoolId, assignedLevels: form.assignedLevels }) }); if (!response.ok) { const data = await response.json(); setMessage(data.error || 'Staff update failed.'); return; } setEditing(null); await load(); };
  const startEdit = (member: User) => { setEditing(member); setForm(current => ({ ...current, schoolId: member.assignedSchoolId || '', assignedLevels: member.assignedLevels || [] })); };
  const toggleSelected = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  const executeBulkAction = async () => {
    if (!selectedIds.length || !bulkMode) return;
    if (bulkMode === 'REASSIGN' && (!bulkSchoolId || !form.assignedLevels.length)) {
      setMessage('Select a destination school and at least one level before reassigning.');
      return;
    }
    if (!window.confirm(bulkMode === 'DELETE' ? `Delete ${selectedIds.length} selected supervisor account(s)?` : `Reassign ${selectedIds.length} selected supervisor account(s)?`)) return;
    setBulkBusy(true);
    setMessage('');
    try {
      for (const id of selectedIds) {
        const response = bulkMode === 'DELETE'
          ? await fetch(`/api/staff/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
          : await fetch(`/api/staff/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ schoolId: bulkSchoolId, assignedLevels: form.assignedLevels }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'One or more selected supervisors could not be updated.');
      }
      setSelectedIds([]);
      setBulkMode(null);
      setBulkSchoolId('');
      setMessage(bulkMode === 'DELETE' ? 'Selected supervisors deleted.' : 'Selected supervisors reassigned.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Bulk supervisor action failed.');
      await load();
    } finally {
      setBulkBusy(false);
    }
  };
  return <section className="space-y-6">
<div>
<p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Access management</p>
<h1 className="mt-1 text-2xl font-black text-slate-900">Supervisor Management</h1>
<p className="mt-1 text-sm text-slate-500">Promote existing lecturers or create and manage supervisor assignments.</p>
</div>{lecturers.length > 0 && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
<div className="flex flex-wrap items-center justify-between gap-3">
<h2 className="text-sm font-black text-emerald-900">Promote lecturer to Supervisor</h2>
<p className="mt-1 text-xs text-emerald-700">Promotion retains the lecturer account and credentials. Select the shared school and levels above, then promote.</p>
</div>{lecturers.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
<label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900">
<input type="checkbox" checked={lecturerSelectedIds.length === lecturers.length} onChange={event => setLecturerSelectedIds(event.target.checked ? lecturers.map(item => item.id) : [])} />Select all lecturers</label>
<button type="button" disabled={lecturerBulkBusy || !lecturerSelectedIds.length} onClick={bulkPromoteLecturers} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{lecturerBulkBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{lecturerBulkBusy ? 'Promoting...' : `Promote ${lecturerSelectedIds.length || ''} selected`}</button>
</div>}<div className="mt-3 divide-y divide-emerald-100">{lecturers.map(lecturer => <div key={lecturer.id} className="flex items-center justify-between gap-3 py-3">
<div className="flex min-w-0 items-center gap-3">
<input type="checkbox" checked={lecturerSelectedIds.includes(lecturer.id)} onChange={() => toggleLecturerSelected(lecturer.id)} aria-label={`Select ${lecturer.firstName} ${lecturer.lastName}`} />
<div>
<p className="text-sm font-bold">{lecturer.firstName} {lecturer.lastName}</p>
<p className="text-xs text-slate-600">{lecturer.email}</p>
</div>
<div className="flex shrink-0 gap-2">
<button type="button" onClick={() => promoteLecturer(lecturer)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Promote to Supervisor</button>
<button type="button" onClick={() => removeLecturer(lecturer)} className="flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100">
<Trash2 className="h-3.5 w-3.5" /> Delete</button>
</div>
</div>
</div>)}</div>
</div>}<div className="grid gap-6 lg:grid-cols-[360px_1fr]">
<form onSubmit={create} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
<h2 className="flex items-center gap-2 text-sm font-black">
<Plus className="h-4 w-4 text-emerald-600" /> Add supervisor</h2>
<div className="mt-5 space-y-3">
<input required value={form.firstName} onChange={event => setForm({ ...form, firstName: event.target.value })} placeholder="First name" className="w-full rounded-xl border px-3 py-2.5 text-sm" />
<input required value={form.lastName} onChange={event => setForm({ ...form, lastName: event.target.value })} placeholder="Last name" className="w-full rounded-xl border px-3 py-2.5 text-sm" />
<input value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} placeholder="Phone (optional)" className="w-full rounded-xl border px-3 py-2.5 text-sm" />
<select required value={form.schoolId} onChange={event => setForm({ ...form, schoolId: event.target.value })} className="w-full rounded-xl border px-3 py-2.5 text-sm">
<option value="">Select assigned school</option>{schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}</select>
<div className="grid grid-cols-2 gap-2">{LEVELS.map(level => <label key={level} className="text-xs">
<input type="checkbox" checked={form.assignedLevels.includes(level)} onChange={() => toggle(level)} /> Level {level}</label>)}</div>{message && <p className="text-xs text-rose-600">{message}</p>}<button className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">Create Supervisor Account</button>
</div>
</form>
<div className="space-y-4">{credentials && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
<h2 className="flex items-center gap-2 text-sm font-black">
<KeyRound className="h-4 w-4" /> Generated credentials</h2>
<p className="mt-2 text-sm">Email: <strong>{credentials.email}</strong>
</p>
<p className="text-sm">Password: <strong>{credentials.password}</strong>
</p>
</div>}<div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
<div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
<h2 className="flex items-center gap-2 text-sm font-black">
<Users className="h-4 w-4 text-emerald-600" /> Existing supervisors</h2>{staff.length > 0 && <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600">
<input type="checkbox" checked={selectedIds.length === staff.length} onChange={event => setSelectedIds(event.target.checked ? staff.map(member => member.id) : [])} />Select all</label>}</div>{selectedIds.length > 0 && <div className="space-y-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
<div className="flex flex-wrap items-center gap-2">
<button type="button" disabled={bulkBusy} onClick={() => setBulkMode(bulkMode === 'DELETE' ? null : 'DELETE')} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">
<Trash2 className="h-3.5 w-3.5" />Delete selected</button>
<button type="button" disabled={bulkBusy} onClick={() => setBulkMode(bulkMode === 'REASSIGN' ? null : 'REASSIGN')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-700 disabled:opacity-50">Reassign selected</button>
</div>{bulkMode === 'REASSIGN' && <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
<select value={bulkSchoolId} onChange={event => setBulkSchoolId(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
<option value="">Select destination school</option>{schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}</select>
<div className="grid grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-white p-2">{LEVELS.map(level => <label key={level} className="text-[11px]">
<input type="checkbox" checked={form.assignedLevels.includes(level)} onChange={() => toggle(level)} /> Level {level}</label>)}</div>
</div>}<div className="flex items-center justify-between gap-3">
<p className="text-xs font-bold text-slate-600">{selectedIds.length} selected</p>{bulkMode && <button type="button" disabled={bulkBusy} onClick={executeBulkAction} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-60 ${bulkMode === 'DELETE' ? 'bg-rose-600' : 'bg-emerald-700'}`}>{bulkBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{bulkBusy ? 'Processing...' : bulkMode === 'DELETE' ? 'Confirm delete' : 'Confirm reassign'}</button>}</div>
</div>}<div>{loading ? <p className="p-5 text-sm text-slate-500">Loading supervisors...</p> : staff.length === 0 ? <p className="p-5 text-sm text-slate-500">No active supervisors.</p> : staff.map(member => editing?.id === member.id ? <form key={member.id} onSubmit={saveEdit} className="space-y-3 bg-emerald-50 px-5 py-4">
<p className="text-sm font-bold">Edit {member.firstName} {member.lastName}</p>
<select value={form.schoolId} onChange={event => setForm({ ...form, schoolId: event.target.value })} className="w-full rounded-xl border px-3 py-2 text-sm">
<option value="">Select school</option>{schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}</select>
<button className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Save</button>
</form> : <div key={member.id} className="flex items-center justify-between gap-3 px-5 py-4">
<div className="flex min-w-0 items-center gap-3">
<input type="checkbox" checked={selectedIds.includes(member.id)} onChange={() => toggleSelected(member.id)} aria-label={`Select ${member.firstName} ${member.lastName}`} />
<div>
<p className="text-sm font-bold">{member.firstName} {member.lastName}</p>
<p className="text-xs text-slate-500">{member.assignedSchoolName || 'No school'} · {(member.assignedLevels || []).join(', ')}</p>
</div>
</div>
<div className="flex shrink-0 gap-2">
<button type="button" onClick={() => startEdit(member)} className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold">
<Pencil className="h-3.5 w-3.5" /> Edit</button>
<button type="button" onClick={() => remove(member)} className="flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600">
<Trash2 className="h-3.5 w-3.5" /> Delete</button>
</div>
</div>)}</div>
</div>
</div>
</div>
</section>;
};
