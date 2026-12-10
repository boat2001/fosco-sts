import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface PreviewRow {
  id: string;
  index_number: string;
  full_name: string;
  programme_category: string;
  programme_name: string;
  level: number;
  proposed_school_name: string;
  status: 'READY' | 'INVALID' | 'DUPLICATE' | 'EXISTING' | 'FAILED';
  reason?: string;
}

const academicYears = (() => {
  const currentYear = new Date().getFullYear();
  return Array.from({ length: 5 }, (_, index) => {
    const startYear = currentYear - 2 + index;
    return `${startYear}/${startYear + 1}`;
  });
})();

export const StudentBulkImport: React.FC = () => {
  const { token } = useAuth();
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState({ fullName: '', indexNumber: '', gender: '', departmentName: '', programmeCategory: '', programmeName: '' });
  const [operationPopup, setOperationPopup] = useState<{ type: 'loading' | 'success' | 'error'; title: string; message: string } | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<number | ''>('');
  const [selectedAcademicYear, setSelectedAcademicYear] = useState('');
  const [preview, setPreview] = useState<{ batchId: string; summary: Record<string, number>; rows: PreviewRow[] } | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [importCompleted, setImportCompleted] = useState(false);
  const [assignmentCompleted, setAssignmentCompleted] = useState(false);

  const mappedStudents = useMemo(() => rawRows.map(row => ({
    fullName: mapping.fullName ? String(row[mapping.fullName] ?? '') : '',
    indexNumber: mapping.indexNumber ? String(row[mapping.indexNumber] ?? '') : '',
    departmentName: mapping.departmentName ? String(row[mapping.departmentName] ?? '') : '',
    programmeCategory: mapping.programmeCategory ? String(row[mapping.programmeCategory] ?? '') : '',
    programmeName: mapping.programmeName ? String(row[mapping.programmeName] ?? '') : '',
    gender: mapping.gender ? String(row[mapping.gender] ?? '').trim() : '',
    level: selectedLevel ? Number(selectedLevel) : undefined
  })), [rawRows, mapping, selectedLevel]);

  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage(''); setPreview(null); setImportCompleted(false); setAssignmentCompleted(false); setFileName(file.name);
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const foundHeaders = rows.length ? Object.keys(rows[0]) : [];
    setRawRows(rows); setHeaders(foundHeaders);
    const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^a-z]/g, '');
    const find = (names: string[]) =>
      foundHeaders.find(header => names.includes(normalizeHeader(header))) ||
      foundHeaders.find(header => names.some(name => normalizeHeader(header).includes(name))) ||
      '';
    setMapping({
      fullName: find(['studentfullname', 'fullname', 'studentname', 'name']),
      indexNumber: find(['indexnumber', 'indexno', 'studentid', 'index']),
      departmentName: find(['departmentname', 'department', 'faculty']),
      programmeCategory: find(['programmecategory', 'category']),
      programmeName: find(['programmename', 'programme', 'program', 'course']),
      gender: find(['gender', 'sex'])
    });
  };

  const previewImport = async () => {
    if (!rawRows.length) return;
    if (!mapping.fullName || !mapping.indexNumber) { setMessage('Map at least the student name and index number columns.'); return; }
    if (!selectedLevel || !selectedAcademicYear) { setMessage('Select the student level and academic year before previewing.'); return; }
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/admin/student-import/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ fileName, level: Number(selectedLevel), academicYear: selectedAcademicYear, students: mappedStudents })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to preview import.');
      setPreview(data);
    } catch (error: any) { setMessage(error.message); }
    finally { setLoading(false); }
  };

  const confirmImport = async () => {
    if (!preview) return;
    setLoading(true); setMessage('');
    setOperationPopup({ type: 'loading', title: 'Creating student accounts', message: 'Please wait while uploaded student accounts are being created.' });
    try {
      const response = await fetch('/api/admin/student-import/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ batchId: preview.batchId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to complete import.');
      setMessage(data.message || 'Import completed.');
      setPreview(current => current ? {
        ...current,
        summary: { ...current.summary, created: data.summary?.created || 0, failed: data.summary?.failed || 0 }
      } : current);
      setImportCompleted(Number(data.summary?.created) > 0);
      setOperationPopup({ type: 'success', title: 'Accounts created successfully', message: data.message || 'Student accounts were created successfully.' });
    } catch (error: any) {
      setMessage(error.message);
      setOperationPopup({ type: 'error', title: 'Account creation failed', message: error.message || 'Unable to create student accounts.' });
    } finally {
      setLoading(false);
    }
  };

  const assignImportedStudents = async () => {
    if (!preview || !importCompleted) return;
    setLoading(true); setMessage('');
    setOperationPopup({ type: 'loading', title: 'Distributing students', message: 'Please wait while students are being assigned to active schools.' });
    try {
      const response = await fetch('/api/admin/student-import/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ batchId: preview.batchId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to assign imported students.');
      setMessage(data.message || 'Imported students have been assigned to active schools.');
      setAssignmentCompleted(true);
      setOperationPopup({ type: 'success', title: 'Distribution completed', message: data.message || 'Imported students were assigned successfully.' });
    } catch (error: any) {
      setMessage(error.message);
      setOperationPopup({ type: 'error', title: 'Distribution failed', message: error.message || 'Unable to assign imported students.' });
    } finally {
      setLoading(false);
    }
  };

  const mappingFields: Array<[keyof typeof mapping, string]> = [
    ['fullName', 'Student name'],
    ['indexNumber', 'Index number'],
    ['gender', 'Gender'],
    ['departmentName', 'Department'],
    ['programmeCategory', 'Programme category'],
    ['programmeName', 'Programme']
  ];

  return (
    <section className="space-y-5">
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
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Student account import</p>
        <h1 className="mt-1 text-2xl font-black text-slate-900">Upload and distribute students</h1>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-4 text-center hover:border-emerald-400">
          <Upload className="h-6 w-6 text-emerald-600" />
          <span className="mt-2 text-sm font-bold text-slate-700">Choose Excel or CSV file</span>
          <span className="mt-1 text-xs text-slate-400">{fileName || 'No file selected'}</span>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={openFile} className="hidden" />
        </label>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">
            Student level
            <select
              value={selectedLevel}
              onChange={event => {
                setSelectedLevel(event.target.value ? Number(event.target.value) : '');
                setPreview(null);
                setImportCompleted(false);
                setAssignmentCompleted(false);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal"
            >
              <option value="">Select level</option>
              {[100, 200, 300, 400].map(level => <option key={level} value={level}>Level {level}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">
            Academic year
            <select
              value={selectedAcademicYear}
              onChange={event => {
                setSelectedAcademicYear(event.target.value);
                setPreview(null);
                setImportCompleted(false);
                setAssignmentCompleted(false);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal"
            >
              <option value="">Select academic year</option>
              {academicYears.map(year => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
        </div>
        {headers.length > 0 && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {mappingFields.map(([key, label]) => (
              <label key={key} className="text-xs font-bold text-slate-600">
                {label}
                <select
                  value={mapping[key]}
                  onChange={event => setMapping(current => ({ ...current, [key]: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal"
                >
                  <option value="">Not mapped</option>
                  {headers.map(header => <option key={header} value={header}>{header}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        {headers.length > 0 && (
          <button
            type="button"
            disabled={loading}
            onClick={previewImport}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Preview distribution
          </button>
        )}
      </div>

      {preview && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(preview.summary).map(([key, value]) => (
              <div key={key} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10px] font-bold uppercase text-slate-400">{key}</p>
                <p className="mt-1 text-xl font-black text-slate-800">{value}</p>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Index</th>
                  <th className="px-4 py-3">Programme</th>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Proposed school</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map(row => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-bold text-slate-800">{row.full_name}</td>
                    <td className="px-4 py-3 font-mono">{row.index_number}</td>
                    <td className="px-4 py-3">{row.programme_name || row.programme_category || '—'}</td>
                    <td className="px-4 py-3">{row.level || '—'}</td>
                    <td className="px-4 py-3">{row.proposed_school_name || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-lg px-2 py-1 font-bold ${row.status === 'READY' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {row.status}{row.reason ? ` · ${row.reason}` : ''}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={loading || preview.summary.ready === 0 || importCompleted}
              onClick={confirmImport}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirm and create accounts
            </button>
            {importCompleted && (
              <button
                type="button"
                disabled={loading || assignmentCompleted}
                onClick={assignImportedStudents}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-5 py-3 text-xs font-bold text-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {assignmentCompleted ? 'Students assigned' : 'Assign imported students to schools'}
              </button>
            )}
          </div>
        </div>
      )}
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          {message}
        </div>
      )}
    </section>
  );
};
