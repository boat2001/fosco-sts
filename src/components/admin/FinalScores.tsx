import React, { useEffect, useState } from 'react';
import { Download, FileText, LoaderCircle, Search, Send, Trophy } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AttendanceRecord, PresentationResult, StudyLevel, User } from '../../types';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';

interface FinalScoreRow {
  student: User;
  attendanceScore: number;
  weeklyScore: number;
  presentationScore: number;
  presentationMaximum: number;
  completedWeeklyWeeks: number;
  totalScore: number;
}

interface WeeklyAssessmentRow {
  student_id: string;
  academic_year: string;
  week_number: number;
  score: number;
  status: string;
}

const LEVELS: StudyLevel[] = [100, 200, 300, 400];

const buildRows = (students: User[], attendance: AttendanceRecord[], results: PresentationResult[], weeklyAssessments: WeeklyAssessmentRow[], level: StudyLevel): FinalScoreRow[] =>
  students.filter(student => student.level === level && student.status === 'APPROVED').map(student => {
    const attendanceScore = attendance.filter(record => record.studentId === student.id && record.status !== 'REJECTED').reduce((sum, record) => sum + (Number(record.marksAwarded) || 0), 0);
    const studentResults = results.filter(result => result.studentId === student.id);
    const presentationScore = studentResults.reduce((sum, result) => sum + (Number(result.totalMark) || 0), 0);
    const presentationMaximum = studentResults.reduce((sum, result) => sum + (Number(result.maximumMark) || 0), 0);
    const allStudentWeeks = weeklyAssessments.filter(entry => entry.student_id === student.id && entry.status === 'SUBMITTED');
    const academicYear = student.academicYear || allStudentWeeks.map(entry => entry.academic_year).sort().slice(-1)[0];
    const submittedWeeks = allStudentWeeks.filter(entry => entry.academic_year === academicYear);
    const uniqueSubmittedWeeks = new Map<number, number>();
    submittedWeeks.forEach(entry => uniqueSubmittedWeeks.set(Number(entry.week_number), Number(entry.score) || 0));
    const completedWeeklyWeeks = uniqueSubmittedWeeks.size;
    const weeklyRawTotal = Array.from(uniqueSubmittedWeeks.values()).reduce((sum, score) => sum + score, 0);
    const weeklyTotal = weeklyRawTotal / 2;
    return { student, attendanceScore, weeklyScore: weeklyTotal, presentationScore, presentationMaximum, completedWeeklyWeeks, totalScore: attendanceScore + weeklyTotal + presentationScore };
  });

export const FinalScores: React.FC = () => {
  const { token } = useAuth();
  const [level, setLevel] = useState<StudyLevel | ''>('');
  const [rows, setRows] = useState<FinalScoreRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('Select a level to view final scores.');

  useEffect(() => {
    if (!level || !token) {
      setRows([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const cacheKey = `/api/final-scores/${level}`;
      const cached = getCachedAdminData<{ students: User[]; history: AttendanceRecord[]; results: PresentationResult[]; weeklyAssessments?: WeeklyAssessmentRow[] }>(cacheKey);
      if (cached) setRows(buildRows(cached.students, cached.history, cached.results, cached.weeklyAssessments || [], level));
      setLoading(true);
      setMessage('Loading final scores...');
      try {
        const [studentsData, attendanceData, resultsData, weeklyData] = await Promise.all([
          fetchAdminJson<{ students: User[] }>(`/api/students?level=${level}`, token),
          fetchAdminJson<{ history: AttendanceRecord[] }>(`/api/attendance/history?level=${level}`, token),
          fetchAdminJson<{ results: PresentationResult[] }>(`/api/presentation-results?level=${level}`, token),
          fetchAdminJson<{ assessments: WeeklyAssessmentRow[] }>(`/api/weekly-report-assessments?level=${level}`, token)
        ]);
        const nextRows = buildRows(studentsData.students || [], attendanceData.history || [], resultsData.results || [], weeklyData.assessments || [], level);
        if (!cancelled) {
          setRows(nextRows);
          setMessage(nextRows.length ? `${nextRows.length} approved students found.` : 'No approved students found for this level.');
        }
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : 'Unable to load final scores.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [level, token]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredRows = normalizedSearch
    ? rows.filter(row => {
        const name = `${row.student.firstName || ''} ${row.student.middleName || ''} ${row.student.lastName || ''}`.trim().toLowerCase();
        const indexNumber = (row.student.indexNumber || '').toLowerCase();
        return name.includes(normalizedSearch) || indexNumber.includes(normalizedSearch);
      })
    : rows;

  const printList = () => window.print();
  const sendList = async () => {
    if (!level || !token) return;
    setMessage('Sending final-score list...');
    try {
      const response = await fetch('/api/final-scores/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ level }) });
      const data = await response.json().catch(() => ({}));
      setMessage(response.ok ? data.message : data.error || 'Unable to send final-score list.');
    } catch { setMessage('Network error. The list was not sent.'); }
  };

  return (
    <section className="space-y-6 print:bg-white">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Results control</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900">STS Final Scores</h1>
          <p className="mt-1 text-sm text-slate-500">Attendance, completed weekly reports, and supervisor presentation score.</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" onClick={printList} disabled={!rows.length} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50"><Download className="h-4 w-4" /> Download / Print PDF</button>
          <button type="button" onClick={sendList} disabled={!rows.length} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" /> Send list to Assessment Officer</button>
        </div>
      </header>
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm print:hidden sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <label htmlFor="final-score-level" className="text-sm font-bold text-slate-700">Student level</label>
          <select id="final-score-level" value={level} onChange={event => { setLevel(event.target.value ? Number(event.target.value) as StudyLevel : ''); setSearch(''); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select level</option>
            {LEVELS.map(item => <option key={item} value={item}>Level {item}</option>)}
          </select>
        </div>
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} disabled={!level} placeholder="Search student name or index number" className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm disabled:bg-slate-100" />
        </div>
        {loading && <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" />}
      </div>
      <p className="text-sm text-slate-500 print:hidden">{message}</p>
      {filteredRows.length > 0 && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm print:border-0 print:shadow-none">
        <div className="hidden p-4 print:block"><h2 className="text-xl font-black">STS Final Scores: Level {level}</h2><p className="text-sm text-slate-500">Official results list</p></div>
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-emerald-950 text-xs uppercase tracking-wide text-white"><tr><th className="p-4">Student</th><th className="p-4">Index number</th><th className="p-4">Programme</th><th className="p-4 text-right">Attendance</th><th className="p-4 text-right">Weekly / 15</th><th className="p-4 text-right">Presentation</th><th className="p-4 text-right">Total</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{filteredRows.map(row => <tr key={row.student.id}><td className="p-4 font-bold text-slate-900">{row.student.firstName} {row.student.lastName}</td><td className="p-4 font-mono text-xs text-slate-600">{row.student.indexNumber || '-'}</td><td className="p-4 text-slate-600">{row.student.programmeName || '-'}</td><td className="p-4 text-right font-semibold">{row.attendanceScore}</td><td className="p-4 text-right font-semibold">{row.weeklyScore.toFixed(1)}{row.completedWeeklyWeeks < 6 ? ` (${row.completedWeeklyWeeks}/6 weeks)` : ''}</td><td className="p-4 text-right font-semibold">{row.presentationScore}{row.presentationMaximum ? ` / ${row.presentationMaximum}` : ''}</td><td className="p-4 text-right font-black text-emerald-700">{row.totalScore}</td></tr>)}</tbody>
        </table>
        <div className="flex items-center gap-2 border-t border-slate-200 p-4 text-sm font-bold text-slate-700"><Trophy className="h-4 w-4 text-amber-500" /> {filteredRows.length} student{filteredRows.length === 1 ? '' : 's'} · combined scores ready for assessment processing</div>
      </div>}
      {!loading && level && rows.length > 0 && filteredRows.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500"><Search className="mx-auto mb-3 h-8 w-8 text-slate-300" />No student matches “{search}”.</div>}
      {!loading && level && !rows.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500"><FileText className="mx-auto mb-3 h-8 w-8 text-slate-300" />No final-score records are available for this level.</div>}
    </section>
  );
};
