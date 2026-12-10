import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { StudyLevel, LevelDashboard as LevelDashboardData, LEVEL_BADGES, School as SchoolRecord } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { useAuth } from '../../context/AuthContext';
import { normalizeAttendanceStatus } from '../../utils/attendanceCalculations';
import {
  Layers,
  Search,
  CheckCircle2,
  Medal,
  PartyPopper,
  Sparkles,
  ArrowRight,
  X,
  GraduationCap,
  Award,
  School as SchoolIcon,
  Clock,
  XCircle
} from 'lucide-react';

const LEVELS: StudyLevel[] = [100, 200, 300];

export const LevelDashboard: React.FC = () => {
  const { token } = useAuth();
  const [activeLevel, setActiveLevel] = useState<StudyLevel>(100);
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [dashboard, setDashboard] = useState<LevelDashboardData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Promotion modal state
  const [promoteTarget, setPromoteTarget] = useState<LevelDashboardData['students'][number] | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);
  const [promotionResult, setPromotionResult] = useState<{ name: string; level: StudyLevel } | null>(null);

  useEffect(() => {
    if (!token) return;
    const loadSchools = async () => {
      try {
        const response = await fetch('/api/schools', { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const data = await response.json();
        const activeSchools = (data.schools || []).filter((school: SchoolRecord) => school.status === 'ACTIVE');
        setSchools(activeSchools);
        setSelectedSchoolId(current => activeSchools.some((school: SchoolRecord) => school.id === current) ? current : activeSchools[0]?.id || '');
      } catch (err) {
        console.warn('Failed to load schools for level dashboard:', err);
      }
    };
    void loadSchools();
  }, [token]);

  const loadDashboard = useCallback(async (level: StudyLevel, schoolId: string) => {
    if (!schoolId) {
      setDashboard(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(`/api/levels/${level}/dashboard?schoolId=${encodeURIComponent(schoolId)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.ok) {
        const data = await res.json();
        setDashboard(data.dashboard || null);
      }
    } catch (err) {
      console.warn('Failed to load level dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboard(activeLevel, selectedSchoolId);
  }, [activeLevel, selectedSchoolId, loadDashboard, token]);

  const badge = LEVEL_BADGES[activeLevel];

  // Modal target next level (component scope so it can be used in the modal)
  const modalNextLevel: StudyLevel | null =
    promoteTarget?.student.level === 100 ? 200 : promoteTarget?.student.level === 200 ? 300 : null;

  const filteredStudents = (dashboard?.students || []).filter(s =>
    `${s.student.firstName} ${s.student.lastName} ${s.student.indexNumber || ''} ${s.student.programmeName || ''}`
      .toLowerCase()
      .includes(searchQuery.toLowerCase())
  );

  const totalStudents = dashboard?.students.length || 0;
  const completedCount = (dashboard?.students || []).filter(s => s.completedWeeks >= 6).length;
  const totalMarksSum = (dashboard?.students || []).reduce((sum, s) => sum + s.totalMarks, 0);

  const handlePromote = async () => {
    if (!promoteTarget || !modalNextLevel) return;
    const nextLevel = modalNextLevel;
    setIsPromoting(true);
    try {
      const res = await fetch(`/api/students/${promoteTarget.student.id}/promote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ newLevel: nextLevel, adminName: 'System Administrator' })
      });
      if (res.ok) {
        const data = await res.json();
        setPromoteTarget(null);
        setPromotionResult({ name: data.student?.firstName || promoteTarget.student.firstName, level: nextLevel });
        loadDashboard(activeLevel, selectedSchoolId);
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to promote student.');
        setPromoteTarget(null);
      }
    } catch (err) {
      console.error('Promotion failed:', err);
      setPromoteTarget(null);
    } finally {
      setIsPromoting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Layers className="w-6 h-6 text-emerald-600" />
            Level Dashboards
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Switch between L100, L200 and L300 student cohorts, track weekly STS attendance, and promote students.
          </p>
        </div>

        {/* Level Switch Tabs */}
        <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
          {LEVELS.map(level => {
            const lvlBadge = LEVEL_BADGES[level];
            const isActive = activeLevel === level;
            return (
              <button
                key={level}
                onClick={() => setActiveLevel(level)}
                className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 ${
                  isActive
                    ? `bg-gradient-to-r ${lvlBadge.gradient} text-white shadow-md`
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: isActive ? '#ffffff' : lvlBadge.color }} />
                {lvlBadge.label}
              </button>
            );
          })}
        </div>
        <label className="flex min-w-52 items-center gap-2 text-xs font-bold text-slate-700">
          <SchoolIcon className="h-4 w-4 text-emerald-700" />
          <span className="sr-only">School</span>
          <select value={selectedSchoolId} onChange={event => setSelectedSchoolId(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
            {schools.length === 0 && <option value="">No active schools</option>}
            {schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}
          </select>
        </label>
      </div>

      {/* Level Hero Banner */}
      <div className={`rounded-2xl bg-gradient-to-r ${badge.gradient} text-white p-6 shadow-sm relative overflow-hidden`}>
        <div className="absolute top-0 right-0 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 border border-white/30 text-[10px] font-black uppercase tracking-widest">
              <GraduationCap className="w-3.5 h-3.5" />
              {badge.label} Cohort • {dashboard?.semester || 'First'} Semester
            </div>
            <h3 className="text-2xl font-black mt-2">
              {badge.label} · {schools.find(school => school.id === selectedSchoolId)?.name || 'Select a School'}
            </h3>
            <p className="text-xs text-white/85 font-medium mt-1">
              {totalStudents} approved students • {completedCount} completed all 6 weeks • {totalMarksSum} total marks earned
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="bg-white/15 backdrop-blur rounded-xl px-4 py-3 text-center border border-white/20">
              <div className="text-2xl font-black">{totalStudents}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/80 font-bold">Students</div>
            </div>
            <div className="bg-white/15 backdrop-blur rounded-xl px-4 py-3 text-center border border-white/20">
              <div className="text-2xl font-black">{completedCount}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/80 font-bold">Completed</div>
            </div>
            <div className="bg-white/15 backdrop-blur rounded-xl px-4 py-3 text-center border border-white/20">
              <div className="text-2xl font-black">{totalMarksSum}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/80 font-bold">Total Marks</div>
            </div>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${badge.label} students...`}
            className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 bg-white"
          />
        </div>
        <span className="px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-bold">
          {filteredStudents.length} shown
        </span>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        {isLoading ? (
          <div className="py-20 text-center text-xs text-slate-400">Loading {badge.label} dashboard...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                  <th className="p-4">Student Info</th>
                  <th className="p-4 text-center">Index No.</th>
                  <th className="p-4 text-center">Wk 1</th>
                  <th className="p-4 text-center">Wk 2</th>
                  <th className="p-4 text-center">Wk 3</th>
                  <th className="p-4 text-center">Wk 4</th>
                  <th className="p-4 text-center">Wk 5</th>
                  <th className="p-4 text-center">Wk 6</th>
                  <th className="p-4 text-center">Progress</th>
                  <th className="p-4 text-center">Marks</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-14 text-slate-400">
                      No approved {badge.label} students found.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((member) => {
                    const { student, weeks, totalMarks, completedWeeks, attendancePercentage } = member;
                    const isFullBadge = completedWeeks >= 6;
                    const nextLevel: StudyLevel = student.level === 100 ? 200 : 300;

                    return (
                      <tr key={student.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <UserAvatar
                              src={student.profilePhotoUrl}
                              name={`${student.firstName} ${student.lastName}`}
                              size="md"
                            />
                            <div>
                              <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                                {student.firstName} {student.lastName}
                                <span className={`px-2 py-0.5 rounded-full bg-gradient-to-r ${badge.gradient} text-white text-[9px] font-black`}>
                                  {badge.label}
                                </span>
                                {isFullBadge && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black flex items-center gap-0.5">
                                    <Medal className="w-3 h-3" /> COMPLETE
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">{student.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="p-4 text-center font-mono font-bold text-emerald-700">
                          {student.indexNumber}
                        </td>

                        {weeks.map((week) => {
                          const normalizedStatus = normalizeAttendanceStatus(week.status);
                          const statusTone = normalizedStatus === 'PRESENT'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : normalizedStatus === 'INCOMPLETE'
                            ? 'bg-amber-400 text-amber-950 border-amber-400'
                            : normalizedStatus === 'ABSENT'
                            ? 'bg-rose-500 text-white border-rose-500'
                            : 'bg-slate-100 text-slate-500 border-slate-200';

                          return (
                            <td key={week.weekNumber} className="p-2 text-center">
                              <div
                                className={`inline-flex items-center justify-center min-w-[44px] px-2 py-1.5 rounded-lg border font-black text-[9px] shadow-xs ${statusTone}`}
                                title={`Week ${week.weekNumber}: ${normalizedStatus}`}
                              >
                                {normalizedStatus === 'PRESENT' && <CheckCircle2 className="w-3 h-3 text-amber-300" />}
                                {normalizedStatus === 'INCOMPLETE' && <Clock className="w-3 h-3 text-amber-900" />}
                                {normalizedStatus === 'ABSENT' && <XCircle className="w-3 h-3 text-rose-100" />}
                                {normalizedStatus === 'UNMARKED' && <span className="w-2 h-2 rounded-full bg-slate-300" />}
                              </div>
                            </td>
                          );
                        })}

                        <td className="p-4 text-center min-w-[100px]">
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${attendancePercentage}%`, backgroundColor: badge.color }}
                            />
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-500 mt-1 block">
                            {attendancePercentage}% ({completedWeeks}/6)
                          </span>
                        </td>

                        <td className="p-4 text-center">
                          <span className="font-black text-amber-600 text-sm">+{totalMarks}</span>
                        </td>

                        {/* Promotion Action */}
                        <td className="p-4 text-right">
                          {student.level !== undefined && student.level < 300 ? (
                            <button
                              onClick={() => setPromoteTarget(member)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 transition-all active:scale-95"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                              Promote to L{nextLevel}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl bg-violet-50 text-violet-700 border border-violet-200">
                              <Award className="w-3.5 h-3.5" />
                              Final Level
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Promotion Confirmation Modal */}
      <AnimatePresence>
        {promoteTarget && modalNextLevel && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            >
              <div className={`bg-gradient-to-r ${badge.gradient} p-6 text-white flex items-center justify-between`}>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center">
                    <GraduationCap className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="font-black text-lg">Promote Student</h3>
                    <p className="text-xs text-white/80">
                      {promoteTarget.student.firstName} {promoteTarget.student.lastName} • {badge.label}
                    </p>
                  </div>
                </div>
                <button onClick={() => setPromoteTarget(null)} className="p-1.5 rounded-full hover:bg-white/20 text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <UserAvatar
                    src={promoteTarget.student.profilePhotoUrl}
                    name={`${promoteTarget.student.firstName} ${promoteTarget.student.lastName}`}
                    size="lg"
                  />
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">
                      {promoteTarget.student.firstName} {promoteTarget.student.lastName}
                    </h4>
                    <div className="text-xs text-slate-500 font-mono">Index: {promoteTarget.student.indexNumber}</div>
                    <div className="text-xs text-emerald-700 font-semibold">{promoteTarget.student.programmeName}</div>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-3 py-2">
                  <div className="flex-1 p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">From</span>
                    <span className="text-lg font-black text-slate-800">L{promoteTarget.student.level}</span>
                  </div>
                  <ArrowRight className="w-6 h-6 text-slate-400 shrink-0" />
                  <div className="flex-1 p-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 border border-amber-300 text-center">
                    <span className="text-[10px] text-amber-900 font-bold uppercase block">To</span>
                    <span className="text-lg font-black text-white">L{modalNextLevel}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                  <Sparkles className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-emerald-900 leading-relaxed">
                    The student will be promoted to <strong>L{modalNextLevel}</strong>. Their badge colour will
                    change to the {LEVEL_BADGES[modalNextLevel].label} badge and a congratulations message will be
                    sent to their account immediately.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => setPromoteTarget(null)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handlePromote}
                    disabled={isPromoting}
                    className="px-6 py-2.5 text-xs font-black text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 rounded-xl shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    {isPromoting ? 'Promoting...' : `Confirm Promotion to L${modalNextLevel}`}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Promotion Success Celebration Modal */}
      <AnimatePresence>
        {promotionResult && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-emerald-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 20 }}
              transition={{ type: 'spring', damping: 16, stiffness: 220 }}
              className="relative max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-center"
            >
              <div className={`bg-gradient-to-r ${LEVEL_BADGES[promotionResult.level].gradient} p-8 text-white relative overflow-hidden`}>
                <div className="absolute top-0 left-0 w-24 h-24 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 180, delay: 0.15 }}
                  className="relative mx-auto w-20 h-20 rounded-full bg-white text-amber-500 flex items-center justify-center shadow-2xl mb-3"
                >
                  <PartyPopper className="w-10 h-10" />
                </motion.div>
                <h3 className="text-2xl font-black text-white flex items-center justify-center gap-2">
                  Congratulations!
                  <Sparkles className="w-5 h-5 text-white" />
                </h3>
                <p className="text-xs text-white/85 font-medium mt-1">
                  {promotionResult.name} has been promoted to {LEVEL_BADGES[promotionResult.level].label}
                </p>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500 font-bold uppercase block mb-1">New Badge</span>
                  <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r ${LEVEL_BADGES[promotionResult.level].gradient} text-white font-black text-sm`}>
                    <Medal className="w-5 h-5" />
                    {LEVEL_BADGES[promotionResult.level].label} Badge
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">
                    The student's badge colour has changed and a congratulations notification was delivered to their profile.
                  </p>
                </div>

                <button
                  onClick={() => setPromotionResult(null)}
                  className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
