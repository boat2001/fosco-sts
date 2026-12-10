import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, History, Loader2, RefreshCw, Search, XCircle } from 'lucide-react';
import { AttendanceRecord, StudyLevel, User } from '../../types';
import { useAuth } from '../../context/AuthContext';

interface AttendanceActivityProps {
  initialMode?: 'CHECK_IN' | 'CHECK_OUT' | 'HISTORY';
}

export const AttendanceActivity: React.FC<AttendanceActivityProps> = ({ initialMode = 'CHECK_IN' }) => {
  const { token } = useAuth();
  const [mode, setMode] = useState<'CHECK_IN' | 'CHECK_OUT' | 'HISTORY'>(initialMode);
  const [historyType, setHistoryType] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [level, setLevel] = useState<StudyLevel>(100);
  const [week, setWeek] = useState(1);
  const [students, setStudents] = useState<User[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  const load = async () => {
    if (!token) return;
    setLoading(true);
    setMessage('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [studentResponse, historyResponse] = await Promise.all([
        fetch('/api/students', { headers }),
        fetch('/api/attendance/history', { headers })
      ]);
      const [studentData, historyData] = await Promise.all([
        studentResponse.json().catch(() => ({})),
        historyResponse.json().catch(() => ({}))
      ]);
      if (!studentResponse.ok) throw new Error(studentData.error || 'Unable to load students.');
      if (!historyResponse.ok) throw new Error(historyData.error || 'Unable to load attendance.');
      setStudents(studentData.students || []);
      setRecords(historyData.history || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load attendance activity.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [token]);
  useEffect(() => { setMode(initialMode); }, [initialMode]);

  const today = new Date().toISOString().slice(0, 10);
  const levelStudents = useMemo(() => students.filter(student => student.status === 'APPROVED' && student.level === level), [students, level]);

  const rows = useMemo(() => levelStudents.map(student => {
    const studentRecords = records.filter(record => record.studentId === student.id);
    const isHistory = mode === 'HISTORY';
    const activityRecords = studentRecords.filter(record => {
      if (isHistory) {
        if (record.date === today) return false;
        if (record.weekNumber && record.weekNumber !== week) return false;
        return true;
      }
      return record.date === today;
    });
    const record = activityRecords[0];

    if (mode === 'CHECK_OUT' || (mode === 'HISTORY' && historyType === 'CHECK_OUT')) {
      if (record?.checkOutTimestamp || record?.checkOutStatus === 'COMPLETED') {
        return { student, status: 'Success' as const, detail: record.checkOutTimestamp ? new Date(record.checkOutTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Checked out' };
      }
      if (record?.status === 'REJECTED' || record?.status === 'ABSENT') {
        return { student, status: 'Failed' as const, detail: record.rejectionReason || 'Check-out not completed' };
      }
      return { student, status: 'Pending' as const, detail: record ? 'Waiting for check-out' : 'No check-out record' };
    }

    if (record?.checkInTimestamp || ['PRESENT', 'LATE', 'COMPLETED', 'CHECKED_IN', 'CHECKED_OUT'].includes(record?.status || '')) {
      return { student, status: 'Success' as const, detail: record.checkInTimestamp ? new Date(record.checkInTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : record.status };
    }
    if (record?.status === 'REJECTED' || record?.status === 'ABSENT') {
      return { student, status: 'Failed' as const, detail: record.rejectionReason || 'Check-in rejected or absent' };
    }
    return { student, status: 'Pending' as const, detail: record ? 'Waiting for check-in' : 'No check-in record' };
  }), [levelStudents, records, mode, historyType, week, today]);

  const counts = useMemo(() => ({
    success: rows.filter(row => row.status === 'Success').length,
    pending: rows.filter(row => row.status === 'Pending').length,
    failed: rows.filter(row => row.status === 'Failed').length
  }), [rows]);

  const isHistory = mode === 'HISTORY';
  const historyRecords = useMemo(() => {
    const levelStudentIds = new Set(levelStudents.map(student => student.id));
    const query = historySearch.trim().toLowerCase();
    return records
      .filter(record => {
        if (!levelStudentIds.has(record.studentId)) return false;
        if (record.weekNumber && record.weekNumber !== week) return false;
        return !query || `${record.studentName} ${record.schoolName} ${record.date} ${record.status} ${record.weekNumber || ''}`.toLowerCase().includes(query);
      })
      .sort((left, right) => Date.parse(right.checkInTimestamp || right.timestamp) - Date.parse(left.checkInTimestamp || left.timestamp));
  }, [levelStudents, records, week, historySearch]);

  const historyCompletedCount = historyRecords.filter(record => historyType === 'CHECK_IN'
    ? ['PRESENT', 'LATE', 'COMPLETED', 'CHECKED_IN', 'CHECKED_OUT'].includes(record.status)
    : Boolean(record.checkOutTimestamp || record.checkOutStatus === 'COMPLETED')).length;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Attendance activity</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900">{isHistory ? 'Attendance History' : mode === 'CHECK_OUT' ? 'Today Check-outs' : 'Today Check-ins'}</h1>
          <p className="mt-1 text-sm text-slate-500">Approved students are shown with their current check-in or check-out status.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <button type="button" onClick={() => setMode('CHECK_IN')} className={`rounded-xl px-4 py-2 text-xs font-bold ${mode === 'CHECK_IN' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'}`}>Live Check-in</button>
        <button type="button" onClick={() => setMode('CHECK_OUT')} className={`rounded-xl px-4 py-2 text-xs font-bold ${mode === 'CHECK_OUT' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'}`}>Live Check-out</button>
        <button type="button" onClick={() => setMode('HISTORY')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${isHistory ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'}`}><History className="h-4 w-4" />History</button>
        {isHistory && <div className="ml-auto flex gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="History activity type">
          <button type="button" onClick={() => setHistoryType('CHECK_IN')} aria-pressed={historyType === 'CHECK_IN'} className={`rounded-lg px-3 py-2 text-xs font-bold ${historyType === 'CHECK_IN' ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'}`}>Check-in</button>
          <button type="button" onClick={() => setHistoryType('CHECK_OUT')} aria-pressed={historyType === 'CHECK_OUT'} className={`rounded-lg px-3 py-2 text-xs font-bold ${historyType === 'CHECK_OUT' ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'}`}>Check-out</button>
        </div>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-bold text-slate-600">Level<select value={level} onChange={event => setLevel(Number(event.target.value) as StudyLevel)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium">{[100, 200, 300, 400].map(item => <option key={item} value={item}>Level {item}</option>)}</select></label>
        {isHistory && <label className="text-xs font-bold text-slate-600">Week<select value={week} onChange={event => setWeek(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium">{[1, 2, 3, 4, 5, 6].map(item => <option key={item} value={item}>Week {item}</option>)}</select></label>}
        {isHistory && <label className="text-xs font-bold text-slate-600 sm:col-span-2">Search history<div className="relative mt-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input value={historySearch} onChange={event => setHistorySearch(event.target.value)} placeholder="Student, school, date or status" className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm font-medium" /></div></label>}
      </div>

      {message && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">{message}</div>}

      {isHistory ? <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Sessions</p><p className="mt-1 text-2xl font-black text-slate-900">{historyRecords.length}</p></div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-[10px] font-bold uppercase text-emerald-700">{historyType === 'CHECK_IN' ? 'Recorded check-ins' : 'Completed check-outs'}</p><p className="mt-1 text-2xl font-black text-emerald-950">{historyCompletedCount}</p></div>
          <div className="col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:col-span-1"><p className="text-[10px] font-bold uppercase text-amber-700">Needs follow-up</p><p className="mt-1 text-2xl font-black text-amber-950">{historyRecords.length - historyCompletedCount}</p></div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {loading ? <div className="flex items-center justify-center gap-2 p-10 text-sm font-bold text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Loading attendance history...</div> : historyRecords.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No attendance sessions match these filters.</p> : <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500"><th className="px-4 py-3">Student</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Session</th><th className="px-4 py-3">{historyType === 'CHECK_IN' ? 'Check-in time' : 'Check-out time'}</th><th className="px-4 py-3">{historyType === 'CHECK_IN' ? 'Attendance status' : 'Check-out status'}</th><th className="px-4 py-3 text-right">Marks</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{historyRecords.map(record => {
                const activityTime = historyType === 'CHECK_IN' ? record.checkInTimestamp || record.timestamp : record.checkOutTimestamp;
                const activityStatus = historyType === 'CHECK_IN'
                  ? record.status
                  : record.checkOutTimestamp || record.checkOutStatus === 'COMPLETED' ? 'COMPLETED' : record.checkOutStatus === 'PENDING' ? 'PENDING' : 'NOT RECORDED';
                return <tr key={record.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><p className="font-bold text-slate-900">{record.studentName}</p><p className="mt-0.5 text-[10px] text-slate-500">{students.find(student => student.id === record.studentId)?.indexNumber || 'Student'}</p></td>
                  <td className="px-4 py-3 font-medium text-slate-700">{record.schoolName}</td>
                  <td className="px-4 py-3 text-slate-600"><p>{record.date}</p><p className="mt-0.5 text-[10px] text-slate-400">Week {record.weekNumber || '—'}</p></td>
                  <td className="px-4 py-3 font-mono text-slate-700">{activityTime ? new Date(activityTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${activityStatus === 'PRESENT' || activityStatus === 'LATE' || activityStatus === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : activityStatus === 'REJECTED' || activityStatus === 'ABSENT' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{activityStatus}</span></td>
                  <td className="px-4 py-3 text-right font-bold text-slate-700">{record.marksAwarded}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        </div>
      </> : <>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-[10px] font-bold uppercase text-emerald-700">Success</p><p className="mt-1 text-2xl font-black text-emerald-950">{counts.success}</p></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase text-amber-700">Pending</p><p className="mt-1 text-2xl font-black text-amber-950">{counts.pending}</p></div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3"><p className="text-[10px] font-bold uppercase text-rose-700">Failed</p><p className="mt-1 text-2xl font-black text-rose-950">{counts.failed}</p></div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? <div className="flex items-center justify-center gap-2 p-10 text-sm font-bold text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Loading attendance...</div> : rows.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No approved students found for Level {level}.</p> : <div className="divide-y divide-slate-100">{rows.map(({ student, status, detail }) => <div key={student.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-bold text-slate-900">{student.firstName} {student.middleName || ''} {student.lastName}</p><p className="text-xs text-slate-500">{student.indexNumber || student.email}</p></div><div className="text-right"><span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${status === 'Success' ? 'bg-emerald-50 text-emerald-700' : status === 'Failed' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{status === 'Success' ? <CheckCircle2 className="h-3.5 w-3.5" /> : status === 'Failed' ? <XCircle className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}{status}</span><p className="mt-1 text-[10px] text-slate-500">{detail}</p></div></div>)}</div>}
      </div>
      </>}
    </section>
  );
};
