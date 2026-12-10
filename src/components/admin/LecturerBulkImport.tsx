import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, CheckCircle2, Download, RefreshCw, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { School, StudyLevel } from '../../types';
import { fetchAdminJson } from '../../utils/adminData';

type LecturerDraft = {
  fullName: string;
  email: string;
  phone: string;
  schoolId: string;
  assignedLevels: StudyLevel[];
  gender: 'Male' | 'Female' | '';
};

type CreatedLecturer = LecturerDraft & {
  id: string;
  email: string;
  password: string;
  schoolName: string;
};

const LEVELS: StudyLevel[] = [100, 200, 300, 400];

export const LecturerBulkImport: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState({ fullName: '', email: '', phone: '', gender: '' });
  const [operationPopup, setOperationPopup] = useState<{ type: 'loading' | 'success' | 'error'; title: string; message: string } | null>(null);
  const [drafts, setDrafts] = useState<LecturerDraft[]>([]);
  const [created, setCreated] = useState<CreatedLecturer[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchAdminJson<{ schools: School[] }>('/api/schools', token)
      .then(data => setSchools(data.schools.filter(school => school.status === 'ACTIVE')))
      .catch(() => setMessage('Unable to load active schools.'));
  }, [token]);

  const previewRows = useMemo(() => drafts.map((draft, index) => {
    const email = draft.email.trim().toLowerCase();
    const duplicateEmail = Boolean(email && drafts.some((other, otherIndex) => otherIndex !== index && other.email.trim().toLowerCase() === email));
    const invalidEmail = Boolean(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    const schoolName = schools.find(school => school.id === draft.schoolId)?.name || '';
    return {
      ...draft,
      schoolName,
      status: !draft.fullName.trim() ? 'Missing name' : invalidEmail ? 'Invalid email' : duplicateEmail ? 'Duplicate email' : !draft.schoolId ? 'Choose school' : !draft.assignedLevels.length ? 'Select level' : 'Ready'
    };
  }), [drafts, schools]);

  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage('');
    setCreated([]);
    setFailures([]);
    setFileName(file.name);
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const foundHeaders = rows.length ? Object.keys(rows[0]) : [];
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');
    const find = (names: string[]) => foundHeaders.find(header => names.includes(normalize(header))) || foundHeaders.find(header => names.some(name => normalize(header).includes(name))) || '';
    setRawRows(rows);
    setHeaders(foundHeaders);
    setMapping({ fullName: find(['lecturername', 'fullname', 'name']), email: find(['email', 'emailaddress']), phone: find(['phone', 'phonenumber', 'mobile']), gender: find(['gender', 'sex']) });
    setDrafts([]);
  };

  const buildPreview = () => {
    if (!rawRows.length || !mapping.fullName) {
      setMessage('Map the lecturer name column before previewing the file.');
      return;
    }
    const activeSchools = schools;
    setDrafts(rawRows.map((row, index) => ({
      fullName: String(row[mapping.fullName] ?? '').trim(),
      email: mapping.email ? String(row[mapping.email] ?? '').trim() : '',
      phone: mapping.phone ? String(row[mapping.phone] ?? '').trim() : '',
      gender: normalizeGender(mapping.gender ? String(row[mapping.gender] ?? '') : ''),
      schoolId: activeSchools.length ? activeSchools[index % activeSchools.length].id : '',
      assignedLevels: []
    })));
    setCreated([]);
    setFailures([]);
    setMessage(activeSchools.length ? '' : 'No active schools are available for assignment.');
  };

  const distributeSchools = () => {
    if (!schools.length) return;
    setDrafts(current => current.map((draft, index) => ({ ...draft, schoolId: schools[index % schools.length].id })));
  };

  const updateDraft = (index: number, patch: Partial<LecturerDraft>) => {
    setDrafts(current => current.map((draft, rowIndex) => rowIndex === index ? { ...draft, ...patch } : draft));
  };

  const toggleLevel = (index: number, level: StudyLevel) => {
    const draft = drafts[index];
    updateDraft(index, { assignedLevels: draft.assignedLevels.includes(level) ? draft.assignedLevels.filter(item => item !== level) : [...draft.assignedLevels, level] });
  };

  const normalizeGender = (value: string): 'Male' | 'Female' | '' => {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'male' || normalized === 'm') return 'Male';
    if (normalized === 'female' || normalized === 'f') return 'Female';
    return '';
  };

  const assignLecturers = async () => {
    if (!drafts.length || previewRows.some(row => row.status !== 'Ready')) {
      setMessage('Resolve every row and select at least one level for each lecturer before assigning.');
      return;
    }
    setLoading(true); setOperationPopup({ type: 'loading', title: 'Creating lecturer accounts', message: 'Please wait while lecturer accounts are being created.' });
    setMessage('');
    try {
      const response = await fetch('/api/admin/lecturer-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ fileName, lecturers: drafts })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to import lecturers.');
      setCreated(data.lecturers || []);
      setFailures(data.failures || []);
      setMessage(data.message || 'Lecturers imported and assigned.');
      setDrafts([]);
      setOperationPopup({ type: 'success', title: 'Lecturers created successfully', message: data.message || 'Lecturer accounts were created successfully.' });
    } catch (error: any) {
      setMessage(error.message || 'Unable to import lecturers.');
      setOperationPopup({ type: 'error', title: 'Lecturer import failed', message: error.message || 'Unable to create lecturer accounts.' });
    } finally {
      setLoading(false);
    }
  };

  const downloadCredentials = () => {
    const worksheet = XLSX.utils.json_to_sheet(created.map(lecturer => ({
      Lecturer: lecturer.fullName,
      School: lecturer.schoolName,
      Levels: lecturer.assignedLevels.map(level => `Level ${level}`).join(', '),
      Email: lecturer.email,
      'Temporary password': lecturer.password
    })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Lecturer Credentials');
    XLSX.writeFile(workbook, 'lecturer-credentials.xlsx');
  };

  return <section className="space-y-5">
    {operationPopup && (
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
        <div className={`w-full max-w-sm rounded-2xl border bg-white p-6 text-center shadow-2xl ${operationPopup.type === 'error' ? 'border-rose-200' : operationPopup.type === 'success' ? 'border-emerald-200' : 'border-sky-200'}`} role="alertdialog" aria-live="polite">
          <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${operationPopup.type === 'error' ? 'bg-rose-100 text-rose-700' : operationPopup.type === 'success' ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}`}>
            {operationPopup.type === 'loading' ? <RefreshCw className="h-7 w-7 animate-spin" /> : operationPopup.type === 'success' ? <CheckCircle2 className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
          </div>
          <h2 className="mt-4 text-lg font-black text-slate-900">{operationPopup.title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{operationPopup.message}</p>
          {operationPopup.type !== 'loading' && <button type="button" onClick={() => setOperationPopup(null)} className="mt-5 w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white">Done</button>}
        </div>
      </div>
    )}
    <header>
      <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Lecturer account import</p>
      <h1 className="mt-1 text-2xl font-black text-slate-900">Import and assign Link Lecturers</h1>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">Assigned lecturers are Link Lecturers. They can assess weekly reports; final presentation scores require promotion to Supervisor.</p>
    </header>

    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-4 text-center hover:border-emerald-400">
        <Upload className="h-6 w-6 text-emerald-600" />
        <span className="mt-2 text-sm font-bold text-slate-700">Choose Excel or CSV file</span>
        <span className="mt-1 text-xs text-slate-400">{fileName || 'Include lecturer name; email and phone are optional'}</span>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={openFile} className="hidden" />
      </label>
      {headers.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {([['fullName', 'Lecturer name'], ['email', 'Email'], ['phone', 'Phone'], ['gender', 'Gender']] as const).map(([field, label]) => <label key={field} className="text-xs font-bold text-slate-600">{label}<select value={mapping[field]} onChange={event => setMapping(current => ({ ...current, [field]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal"><option value="">Not mapped</option>{headers.map(header => <option key={header} value={header}>{header}</option>)}</select></label>)}
        <button type="button" disabled={!schools.length} onClick={buildPreview} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><RefreshCw className="h-4 w-4" />Preview lecturers</button>
      </div>}
    </div>

    {drafts.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div><h2 className="text-sm font-black text-slate-900">Preview and assignments</h2><p className="mt-1 text-xs text-slate-500">Every lecturer needs a school and at least one level.</p></div>
        <button type="button" onClick={distributeSchools} className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-bold text-emerald-800">Spread across active schools</button>
      </div>
      <table className="min-w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-4 py-3">Lecturer</th><th className="px-4 py-3">Email / phone</th><th className="px-4 py-3">Assigned school</th><th className="px-4 py-3">Levels</th><th className="px-4 py-3">Status</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{previewRows.map((row, index) => <tr key={`${row.email}-${index}`}>
          <td className="px-4 py-3 font-bold text-slate-800">{row.fullName || 'Name missing'}</td>
          <td className="px-4 py-3"><span className="block">{row.email || 'Email generated on assignment'}</span><span className="mt-1 block text-slate-500">{row.phone || 'No phone provided'}</span></td>
          <td className="px-4 py-3"><select aria-label={`School for ${row.fullName}`} value={row.schoolId} onChange={event => updateDraft(index, { schoolId: event.target.value })} className="min-w-40 rounded-lg border border-slate-300 px-2 py-2"><option value="">Select school</option>{schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}</select></td>
          <td className="px-4 py-3"><div className="flex flex-wrap gap-2">{LEVELS.map(level => <label key={level} className="flex items-center gap-1 whitespace-nowrap"><input type="checkbox" checked={row.assignedLevels.includes(level)} onChange={() => toggleLevel(index, level)} />{level}</label>)}</div></td>
          <td className="px-4 py-3"><span className={row.status === 'Ready' ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>{row.status}</span></td>
        </tr>)}</tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4">
        <p className="text-xs text-slate-500">{drafts.length} lecturer{drafts.length === 1 ? '' : 's'} in this file</p>
        <button type="button" disabled={loading || previewRows.some(row => row.status !== 'Ready')} onClick={assignLecturers} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />{loading ? 'Creating accounts...' : 'Assign and create accounts'}</button>
      </div>
    </div>}

    {(created.length > 0 || failures.length > 0) && <section className="overflow-x-auto rounded-2xl border border-emerald-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-emerald-50 px-4 py-4"><div><h2 className="text-sm font-black text-emerald-950">Lecturer assignment room</h2><p className="mt-1 text-xs text-emerald-800">Temporary passwords are shown once and are not stored. Each lecturer must change their password after signing in.</p></div>{created.length > 0 && <button type="button" onClick={downloadCredentials} className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 bg-white px-3 py-2 text-xs font-bold text-emerald-800"><Download className="h-4 w-4" />Download credentials</button>}</div>
      {created.length > 0 && <table className="min-w-full text-left text-xs"><thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-4 py-3">Lecturer</th><th className="px-4 py-3">School and levels</th><th className="px-4 py-3">Login email</th><th className="px-4 py-3">Temporary password</th></tr></thead><tbody className="divide-y divide-slate-100">{created.map(lecturer => <tr key={lecturer.id}><td className="px-4 py-3 font-bold">{lecturer.fullName}</td><td className="px-4 py-3">{lecturer.schoolName}<span className="mt-1 block text-slate-500">{lecturer.assignedLevels.map(level => `Level ${level}`).join(', ')}</span></td><td className="px-4 py-3 font-mono">{lecturer.email}</td><td className="px-4 py-3 font-mono font-bold">{lecturer.password}</td></tr>)}</tbody></table>}
      {failures.length > 0 && <div className="border-t border-rose-100 bg-rose-50 px-4 py-3"><h3 className="text-xs font-black text-rose-800">Accounts not created</h3><ul className="mt-2 space-y-1 text-xs text-rose-700">{failures.map((failure, index) => <li key={`${failure}-${index}`}>{failure}</li>)}</ul></div>}
    </section>}

    {message && <div role="status" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />{message}</div>}
  </section>;
};