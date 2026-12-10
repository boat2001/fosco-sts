import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, LockKeyhole, RefreshCw, Save, Search, SlidersHorizontal, UnlockKeyhole } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { OutProgrammeSchoolControl } from '../../utils/outProgramme';

type ControlEntry = {
  school: { id: string; name: string; district?: string; departmentName: string; status: 'ACTIVE' | 'INACTIVE' };
  control: OutProgrammeSchoolControl;
  assignedJhs: number;
  assignedPri: number;
};

type ProgrammeOption = { id: string; name: string; departmentId: string };

export const OutProgrammeControlRoom: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<ControlEntry[]>([]);
  const [programmes, setProgrammes] = useState<ProgrammeOption[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingSchoolId, setSavingSchoolId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadControls = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/out-programme/controls', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load schools.');
      setSchools(data.schools || []);
      setProgrammes(data.programmes || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load the control room.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadControls(); }, [token]);

  const updateSchool = (schoolId: string, update: Partial<OutProgrammeSchoolControl>) => {
    setSchools(current => current.map(entry => entry.school.id === schoolId
      ? { ...entry, control: { ...entry.control, ...update } }
      : entry));
  };

  const saveControl = async (entry: ControlEntry) => {
    setSavingSchoolId(entry.school.id);
    setMessage('');
    setError('');
    try {
      const response = await fetch(`/api/admin/out-programme/controls/${entry.school.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(entry.control)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save these controls.');
      setMessage(`Controls saved for ${entry.school.name}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save these controls.');
    } finally {
      setSavingSchoolId(null);
    }
  };

  const visibleSchools = schools.filter(({ school }) =>
    `${school.name} ${school.district || ''} ${school.departmentName}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-emerald-800">
            <SlidersHorizontal className="h-5 w-5" />
            <span className="text-xs font-bold uppercase tracking-widest">Level 300 · Second Semester</span>
          </div>
          <h1 className="mt-1 text-2xl font-black text-slate-950">Out Programme Control Room</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Set JHS and PRI student limits, eligible programmes, and school availability. These controls do not change school records.</p>
        </div>
        <button type="button" onClick={() => void loadControls()} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-md border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-auto">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh
        </button>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a school" className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
        </div>
        <p className="text-xs font-semibold text-slate-500">{visibleSchools.length} of {schools.length} schools</p>
      </div>

      {(message || error) && <div role={error ? 'alert' : 'status'} className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
        {error ? <AlertCircle className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" />}{error || message}
      </div>}

      {loading ? <div className="py-16 text-center text-sm font-medium text-slate-500">Loading schools…</div> : visibleSchools.length === 0 ? <div className="border-y border-slate-200 py-12 text-center text-sm text-slate-500">No schools match this search.</div> : (
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {visibleSchools.map(entry => {
            const selectedCount = entry.control.allowedProgrammeIds.length;
            return (
              <article key={entry.school.id} className="grid gap-4 py-5 lg:grid-cols-[minmax(220px,1.15fr)_minmax(230px,1fr)_minmax(220px,1fr)_auto] lg:items-start">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-slate-900">{entry.school.name}</h2>
                  <p className="mt-1 text-xs text-slate-500">{entry.school.district || entry.school.departmentName}</p>
                  <p className="mt-2 text-xs font-semibold text-slate-600">Level 300 placements</p>
                  <p className="mt-1 text-xs text-slate-500">JHS {entry.assignedJhs} / {entry.control.capacityJhs} · PRI {entry.assignedPri} / {entry.control.capacityPri}</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-bold text-slate-700">JHS places
                    <input type="number" min="0" max="5000" value={entry.control.capacityJhs} onChange={event => updateSchool(entry.school.id, { capacityJhs: Number(event.target.value) })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
                  </label>
                  <label className="text-xs font-bold text-slate-700">PRI places
                    <input type="number" min="0" max="5000" value={entry.control.capacityPri} onChange={event => updateSchool(entry.school.id, { capacityPri: Number(event.target.value) })} className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
                  </label>
                </div>

                <details className="group min-w-0">
                  <summary className="flex h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    <span>Programmes · {selectedCount} selected</span><span className="text-slate-400 group-open:rotate-180">⌄</span>
                  </summary>
                  <div className="mt-2 max-h-52 space-y-1 overflow-y-auto rounded-md border border-slate-200 bg-white p-2">
                    {programmes.map(programme => {
                      const checked = entry.control.allowedProgrammeIds.includes(programme.id);
                      return <label key={programme.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                        <input type="checkbox" checked={checked} onChange={() => updateSchool(entry.school.id, { allowedProgrammeIds: checked
                          ? entry.control.allowedProgrammeIds.filter(id => id !== programme.id)
                          : [...entry.control.allowedProgrammeIds, programme.id] })} className="mt-0.5 accent-emerald-700" />
                        <span>{programme.name}</span>
                      </label>;
                    })}
                  </div>
                </details>

                <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-end">
                  <button type="button" onClick={() => updateSchool(entry.school.id, { locked: !entry.control.locked })} aria-pressed={entry.control.locked} className={`inline-flex h-10 items-center gap-2 rounded-md border px-3 text-xs font-bold ${entry.control.locked ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                    {entry.control.locked ? <LockKeyhole className="h-4 w-4" /> : <UnlockKeyhole className="h-4 w-4" />}{entry.control.locked ? 'Locked' : 'Open'}
                  </button>
                  <button type="button" onClick={() => void saveControl(entry)} disabled={savingSchoolId === entry.school.id} className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-3 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50">
                    {savingSchoolId === entry.school.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{savingSchoolId === entry.school.id ? 'Saving' : 'Save controls'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};