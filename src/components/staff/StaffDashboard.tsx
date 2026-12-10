import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Eye, EyeOff, Home, LockKeyhole, LogOut, School, UserRound, UsersRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { PresentationAssessment, StudyLevel, User } from '../../types';
import { PortalSidebar, PortalNavSection } from '../admin/PortalSidebar';

type StaffSection = 'HOME' | 'STUDENTS' | 'SCORES' | 'GUIDE' | 'PROFILE';

const STAFF_NAV: PortalNavSection<StaffSection>[] = [
  {
    items: [
      { id: 'HOME', label: 'Home', icon: Home },
      { id: 'STUDENTS', label: 'Students', icon: UsersRound },
      { id: 'SCORES', label: 'Scoring', icon: ClipboardCheck }
    ]
  },
  {
    title: 'More',
    items: [
      { id: 'GUIDE', label: 'Assessment guide', icon: School },
      { id: 'PROFILE', label: 'Profile', icon: UserRound }
    ]
  }
];

type StaffDashboardProps = {
  navOpen: boolean;
  onCloseNavigation: () => void;
};

export const StaffDashboard: React.FC<StaffDashboardProps> = ({ navOpen, onCloseNavigation }) => {
  const { user, token, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [visiblePassword, setVisiblePassword] = useState<'current' | 'new' | 'confirm' | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<StudyLevel | ''>('');
  const [students, setStudents] = useState<User[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<User | null>(null);
  const [assessment, setAssessment] = useState<PresentationAssessment | null>(null);
  const [itemMarks, setItemMarks] = useState<Record<string, number>>({});
  const [assessmentMessage, setAssessmentMessage] = useState('');
  const [assessmentMode, setAssessmentMode] = useState<'NONE' | 'WEEKLY' | 'PRESENTATION'>('NONE');
  const [activeWeek, setActiveWeek] = useState(1);
  const [weeklyScores, setWeeklyScores] = useState<Record<number, { score: number; comment: string }>>({});
  const [weeklyMessage, setWeeklyMessage] = useState('');
  const [activeSection, setActiveSection] = useState<StaffSection>('HOME');

  if (!user) return null;

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      setMessage('Use at least 8 characters and make both new passwords match.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const data = await response.json();
      setMessage(response.ok ? 'Password changed successfully.' : data.error || 'Password change failed.');
      if (response.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setMessage('Password change failed. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const levels = (user.assignedLevels || []) as StudyLevel[];

  useEffect(() => {
    if (!user.id) return;
    const query = selectedLevel ? `?level=${selectedLevel}` : '';
    fetch(`/api/staff/${user.id}/students${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(response => response.json())
      .then(data => setStudents(data.students || []))
      .catch(() => setStudents([]));
  }, [user.id, selectedLevel, token]);

  const openAssessment = async (student: User) => {
    setAssessmentMessage('');
    setWeeklyMessage('');
    setWeeklyScores({});
    setSelectedStudent(student);
    const weeklyResponse = await fetch(`/api/weekly-report-assessments?studentId=${encodeURIComponent(student.id)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const weeklyData = await weeklyResponse.json();
    if (weeklyResponse.ok) {
      const savedScores = Object.fromEntries((weeklyData.assessments || []).map((entry: any) => [Number(entry.week_number), { score: Number(entry.score), comment: entry.comment || '' }]));
      setWeeklyScores(savedScores);
    } else {
      setWeeklyMessage(weeklyData.error || 'Unable to load saved weekly scores.');
    }
    if (user.role === 'LECTURER') {
      setAssessment(null);
      setItemMarks({});
      setAssessmentMode('WEEKLY');
      return;
    }
    const response = await fetch('/api/presentation-assessments', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const data = await response.json();
    const studentLevel = Number(student.level);
    const matching = (data.assessments || []).find((entry: PresentationAssessment) => Number(entry.level) === studentLevel);
    setAssessment(matching || null);
    setItemMarks({});
    if (!matching) setAssessmentMessage('No active assessment is configured for this student level.');
  };

  const submitAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedStudent || !assessment) return;
    for (const item of assessment.items) {
      const mark = itemMarks[item.id];
      if (mark === undefined || mark === null || !Number.isFinite(mark)) {
        setAssessmentMessage(`Enter a mark for ${item.title}.`);
        return;
      }
      if (mark < 0 || mark > item.maximumMark) {
        setAssessmentMessage(`Mark for ${item.title} cannot exceed ${item.maximumMark}.`);
        return;
      }
    }
    const response = await fetch('/api/presentation-results', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ studentId: selectedStudent.id, assessmentId: assessment.id, itemMarks }) });
    const data = await response.json();
    setAssessmentMessage(response.ok ? 'Presentation marks submitted.' : data.error || 'Unable to submit marks.');
  };

  const assessmentTotal = (assessment?.items || []).reduce((sum, item) => sum + (Number(itemMarks[item.id]) || 0), 0);
  const rawWeeklyScore = Object.values(weeklyScores).reduce((sum, entry) => sum + (Number(entry?.score) || 0), 0);
  const completedWeeks = Object.keys(weeklyScores).filter(key => weeklyScores[Number(key)]?.score !== undefined).length;
  const convertedWeeklyScore = completedWeeks === 6 ? rawWeeklyScore / 2 : null;
  const combinedScore = convertedWeeklyScore === null ? null : convertedWeeklyScore + assessmentTotal;

  const saveWeeklyScore = async () => {
    const entry = weeklyScores[activeWeek];
    if (!selectedStudent || !entry || entry.score < 0 || entry.score > 5) {
      setWeeklyMessage('Enter a weekly score between 0 and 5 before saving.');
      return;
    }
    try {
      const response = await fetch('/api/weekly-report-assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ studentId: selectedStudent.id, academicYear: selectedStudent.academicYear, weekNumber: activeWeek, score: Number(entry.score), comment: entry.comment || '' })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save weekly score.');
      setWeeklyScores(current => ({ ...current, [activeWeek]: { score: Number(entry.score), comment: entry.comment || '' } }));
      setWeeklyMessage(`Week ${activeWeek} saved and sent to the Coordinator.`);
    } catch (error: any) {
      setWeeklyMessage(error.message || 'Unable to save weekly score.');
    }
  };

  return (
    <section className="min-h-screen bg-slate-50 lg:flex">
      <PortalSidebar<StaffSection>
        title={user.role === 'LECTURER' ? 'Link Lecturer' : 'Supervisor'}
        sections={STAFF_NAV}
        activeTab={activeSection}
        onSelect={setActiveSection}
        mobileOpen={navOpen}
        onCloseMobile={onCloseNavigation}
      />
      <div className="min-w-0 flex-1 px-4 py-8 pb-28 sm:px-6 lg:px-8 lg:pb-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col justify-between gap-4 rounded-2xl bg-emerald-950 p-6 text-white shadow-lg sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">{user.role === 'LECTURER' ? 'Link Lecturer Workspace' : 'Supervisor Workspace'}</p>
            <h1 className="mt-1 text-2xl font-black">Welcome, {user.firstName} {user.lastName}</h1>
            <p className="mt-1 text-sm text-emerald-100">{user.role === 'LECTURER' ? 'Weekly report assessment for your assigned school and levels' : 'Assigned student access and presentation assessment'}</p>
          </div>
          <div className="flex gap-2"><button type="button" onClick={() => setActiveSection('GUIDE')} className="rounded-xl bg-yellow-300 px-4 py-2 text-xs font-black text-emerald-950">READ ASSESSMENT GUIDE</button><button onClick={logout} className="flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold hover:bg-white/20">
            <LogOut className="h-4 w-4" /> Logout
          </button></div>
        </header>

        {activeSection === 'HOME' && <div className="space-y-5"><div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm"><p className="text-xs font-black uppercase tracking-widest text-emerald-600">{user.role === 'LECTURER' ? 'LINK LECTURER DASHBOARD' : 'WELCOME TO YOUR STS SUPERVISOR DASHBOARD'}</p>{user.role === 'LECTURER' ? <><h2 className="mt-2 text-xl font-black text-slate-900">Link Lecturer Assignment</h2><p className="mt-3 text-sm leading-7 text-slate-700">You are a Link Lecturer at {user.assignedSchoolName || 'your assigned school'} for {levels.length ? levels.map(level => `Level ${level}`).join(', ') : 'your assigned levels'}. You can review your assigned students and score their weekly reports. Final presentation scores are available after promotion to Supervisor.</p></> : <><h2 className="mt-2 text-xl font-black text-slate-900">Congratulations!</h2><p className="mt-3 text-sm leading-7 text-slate-700">You have been appointed as an STS Supervisor for the final presentation assessment. Following the six-week STS school observation period, you can review assigned students, assess their weekly reports and evaluate final presentations using the official FOSCO rubric.</p><p className="mt-3 text-sm leading-7 text-slate-700">Please conduct every assessment fairly, accurately and according to the official assessment criteria. Your submitted records will be securely made available to the appropriate STS Coordinator.</p></>}</div><div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="flex items-center gap-2 text-sm font-black text-slate-900"><School className="h-4 w-4 text-emerald-600" /> My Assigned Schools</h2><p className="mt-4 text-xs font-bold uppercase text-slate-400">Assigned school</p><p className="mt-1 text-sm font-semibold text-slate-800">{user.assignedSchoolName || 'Not assigned'}</p><p className="mt-4 text-xs font-bold uppercase text-slate-400">Approved levels</p><div className="mt-2 flex flex-wrap gap-2">{levels.length ? levels.map(level => <span key={level} className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Level {level}</span>) : <span className="text-sm text-slate-500">No levels assigned</span>}</div></div></div>}

        {activeSection === 'STUDENTS' && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><h2 className="text-sm font-black text-slate-900">Assigned students</h2><select value={selectedLevel} onChange={event => setSelectedLevel(event.target.value ? Number(event.target.value) as StudyLevel : '')} className="rounded-xl border border-slate-300 px-3 py-2 text-xs"><option value="">All assigned levels</option>{levels.map(level => <option key={level} value={level}>Level {level}</option>)}</select></div><div className="mt-4 divide-y divide-slate-100">{students.length === 0 ? <p className="py-4 text-sm text-slate-500">No assigned students found.</p> : students.map(student => <button type="button" key={student.id} onClick={() => { openAssessment(student); setActiveSection('SCORES'); }} className="block w-full py-3 text-left hover:bg-slate-50"><p className="text-sm font-bold">{student.firstName} {student.lastName}</p><p className="mt-1 text-xs text-slate-500">{student.indexNumber || 'No index number'} · {student.programmeName || 'No programme'} · Level {student.level}</p></button>)}</div></div>}

        {activeSection === 'SCORES' && selectedStudent && <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm"><div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Student assessment profile</p><h2 className="mt-1 text-lg font-black">{selectedStudent.firstName} {selectedStudent.lastName}</h2><p className="text-xs text-slate-500">{selectedStudent.indexNumber} · {selectedStudent.programmeName} · Level {selectedStudent.level} · {user.assignedSchoolName}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setAssessmentMode('WEEKLY'); setWeeklyMessage(''); }} className={`rounded-xl px-3 py-2 text-xs font-bold ${assessmentMode === 'WEEKLY' ? 'bg-emerald-700 text-white' : 'bg-emerald-600 text-white'}`}>MARK WEEKLY REPORT</button>{user.role !== 'LECTURER' && <button type="button" onClick={() => setAssessmentMode('PRESENTATION')} className={`rounded-xl px-3 py-2 text-xs font-bold ${assessmentMode === 'PRESENTATION' ? 'bg-amber-500 text-emerald-950' : 'bg-amber-400 text-emerald-950'}`}>ASSESS FINAL PRESENTATION</button>}<button type="button" onClick={() => { setSelectedStudent(null); setAssessmentMode('NONE'); setActiveSection('STUDENTS'); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">Back</button></div></div>

{assessmentMode === 'WEEKLY' && <div className="mt-6 space-y-5"><div><div className="flex items-center justify-between"><h3 className="text-sm font-black">Six-week report assessment</h3><span className="text-xs font-bold text-emerald-700">{completedWeeks}/6 weeks completed</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${completedWeeks / 6 * 100}%` }} /></div></div><div className="grid gap-2 sm:grid-cols-6">{[1,2,3,4,5,6].map(week => <button key={week} type="button" onClick={() => { setActiveWeek(week); setWeeklyMessage(''); }} className={`rounded-xl border px-2 py-3 text-xs font-bold ${activeWeek === week ? 'border-emerald-600 bg-emerald-600 text-white' : weeklyScores[week] ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600'}`}><span className="block">Week {week}</span><span className="mt-1 block opacity-80">{weeklyScores[week] ? 'Completed' : 'Pending'}</span></button>)}</div><div className="grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-slate-200 p-4"><p className="text-xs font-bold uppercase text-slate-500">Week {activeWeek} score</p><label className="mt-3 block text-sm font-bold">Mark awarded out of 5<input type="number" min="0" max="5" step="0.5" value={weeklyScores[activeWeek]?.score ?? ''} onChange={event => setWeeklyScores(current => ({ ...current, [activeWeek]: { score: Number(event.target.value), comment: current[activeWeek]?.comment || '' } }))} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5" /></label><label className="mt-4 block text-sm font-bold">Optional comment<textarea value={weeklyScores[activeWeek]?.comment || ''} onChange={event => setWeeklyScores(current => ({ ...current, [activeWeek]: { score: current[activeWeek]?.score ?? 0, comment: event.target.value } }))} rows={3} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5" /></label><button type="button" onClick={saveWeeklyScore} className="mt-4 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">Save Week {activeWeek}</button>{weeklyMessage && <p className="mt-3 text-xs font-semibold text-slate-600" role="status">{weeklyMessage}</p>}</div><div className="rounded-xl border border-slate-200 p-4"><p className="text-xs font-bold uppercase text-slate-500">Weekly report evidence</p><p className="mt-2 text-xs text-slate-500">Capture the report or upload an existing image.</p><input type="file" accept="image/*" capture="environment" onChange={event => setWeeklyMessage(event.target.files?.[0] ? `Evidence selected: ${event.target.files[0].name}` : '')} className="mt-3 block w-full text-xs" /></div></div><div className="rounded-xl bg-slate-950 p-4 text-white"><p className="text-xs font-bold text-emerald-300">Weekly report calculation</p><p className="mt-2 text-sm">Raw score: <strong>{rawWeeklyScore}/30</strong></p>{convertedWeeklyScore === null ? <p className="mt-1 text-xs text-slate-300">Complete all six weeks to calculate the 15-mark conversion.</p> : <p className="mt-1 text-sm font-black text-yellow-300">Converted weekly score: {convertedWeeklyScore}/15</p>}</div></div>}

{assessmentMode === 'PRESENTATION' && <form onSubmit={submitAssessment} className="mt-6 max-w-3xl space-y-3"><h3 className="text-sm font-black">{assessment?.title || 'FINAL PRESENTATION RUBRIC'} — {assessment?.totalMaximumMark ?? 30} MARKS</h3>{assessment ? assessment.items.map(item => <label key={item.id} className="block rounded-xl border border-slate-200 p-3 text-sm"><span className="font-black text-slate-900">{item.title} <span className="text-xs text-emerald-700">/ {item.maximumMark} marks</span></span><input required type="number" min="0" max={item.maximumMark} step="0.5" value={itemMarks[item.id] ?? ''} onChange={event => { const raw = event.target.value; setItemMarks(current => { const next = { ...current }; if (raw === '') { delete next[item.id]; } else { const parsed = Number(raw); if (Number.isFinite(parsed)) next[item.id] = Math.min(Math.max(parsed, 0), item.maximumMark); } return next; }); }} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" placeholder={`Enter a mark from 0 to ${item.maximumMark}`} /></label>) : <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">No active assessment is configured for this student level.</p>}<p className="rounded-xl bg-emerald-50 px-3 py-3 text-sm font-black text-emerald-800">Final presentation total: {assessmentTotal} / {assessment?.totalMaximumMark ?? 30}</p>{combinedScore !== null && <p className="rounded-xl bg-slate-950 px-3 py-3 text-sm font-black text-yellow-300">Combined supervisor score: {combinedScore}/45</p>}<textarea placeholder="Supervisor remarks" rows={3} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /><button disabled={!assessment} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">SUBMIT ASSESSMENT TO COORDINATOR</button>{assessmentMessage && <p className="text-xs font-semibold text-slate-600">{assessmentMessage}</p>}</form>}

{assessmentMode === 'NONE' && <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">Choose <strong>MARK WEEKLY REPORT</strong> or <strong>ASSESS FINAL PRESENTATION</strong> to begin.</p>}</div>}

        {activeSection === 'GUIDE' && <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><p className="text-xs font-black uppercase tracking-widest text-emerald-600">Supervisor Assessment Guide</p><h2 className="mt-1 text-xl font-black">Seven steps to a complete assessment</h2><ol className="mt-5 grid gap-3 md:grid-cols-2">{['Understand your assignment and assigned schools','Select a school and the appropriate student level','Select a student to open the assessment profile','Use MARK WEEKLY REPORT to assess six weeks at 0–5 marks each','Use ASSESS FINAL PRESENTATION and the official FOSCO rubric','Review the converted weekly score, presentation total and combined score','Submit to the Coordinator and keep the submitted record for audit'].map((step,index) => <li key={step} className="rounded-xl border border-slate-200 p-4"><span className="mr-2 inline-grid h-7 w-7 place-items-center rounded-full bg-emerald-600 text-xs font-black text-white">{index+1}</span><span className="text-sm font-bold text-slate-700">{step}</span></li>)}</ol><div className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"><strong>Scoring example:</strong> Week scores 4 + 5 + 4 + 3 + 5 + 4 = 25/30; converted weekly score = 25 ÷ 2 = 12.5/15. Presentation remains 30 marks; combined supervisor score = 12.5 + presentation total out of 45.</div></div>}

        {activeSection === 'PROFILE' && <form onSubmit={changePassword} className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="flex items-center gap-2 text-sm font-black text-slate-900"><LockKeyhole className="h-4 w-4 text-emerald-600" /> Change password</h2><div className="mt-5 space-y-4">{([['current', currentPassword, setCurrentPassword, 'Current password', false], ['new', newPassword, setNewPassword, 'New password', true], ['confirm', confirmPassword, setConfirmPassword, 'Confirm new password', true]] as const).map(([kind, value, setter, placeholder, requiredLength]) => <div key={kind} className="relative"><input required minLength={requiredLength ? 8 : undefined} type={visiblePassword === kind ? 'text' : 'password'} value={value} onChange={event => setter(event.target.value)} placeholder={placeholder} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 pr-10 text-sm" /><button type="button" onClick={() => setVisiblePassword(visiblePassword === kind ? null : kind)} className="absolute right-3 top-2.5 text-slate-400" aria-label={visiblePassword === kind ? 'Hide password' : 'Show password'}>{visiblePassword === kind ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>)}{message && <p className="text-xs font-semibold text-slate-600">{message}</p>}<button disabled={isSaving} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">{isSaving ? 'Saving...' : 'Change Password'}</button></div></form>}

        <nav className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-xl items-center justify-around rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-xl backdrop-blur print:hidden lg:hidden"><button type="button" onClick={() => setActiveSection('HOME')} className={`flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px] font-bold ${activeSection === 'HOME' ? 'bg-emerald-600 text-white' : 'text-slate-500'}`}><Home className="h-4 w-4" />Home</button><button type="button" onClick={() => setActiveSection('STUDENTS')} className={`flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px] font-bold ${activeSection === 'STUDENTS' ? 'bg-emerald-600 text-white' : 'text-slate-500'}`}><UsersRound className="h-4 w-4" />Students</button><button type="button" onClick={() => setActiveSection('SCORES')} disabled={!selectedStudent} className={`flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px] font-bold ${activeSection === 'SCORES' ? 'bg-emerald-600 text-white' : 'text-slate-300'}`}><ClipboardCheck className="h-4 w-4" />Scoring</button><button type="button" onClick={() => setActiveSection('PROFILE')} className={`flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px] font-bold ${activeSection === 'PROFILE' ? 'bg-emerald-600 text-white' : 'text-slate-500'}`}><UserRound className="h-4 w-4" />Profile</button></nav>
      </div>
      </div>
    </section>
  );
};
