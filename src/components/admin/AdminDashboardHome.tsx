/**
 * STS Management System
 * Admin Portal Overview Dashboard Component with Recharts Visualizations
 */

import React, { useState, useEffect } from 'react';
import { AdminDashboardStats, User, School } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';
import { FALLBACK_DEPARTMENTS } from '../../data/referenceData';
import { resolveDepartmentId } from '../../utils/departmentResolver';
import {
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  School as SchoolIcon,
  BarChart3,
  TrendingUp,
  AlertCircle,
  ArrowRight,
  ShieldAlert,
  Sparkles,
  LogOut
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid
} from 'recharts';

interface AdminDashboardHomeProps {
  onNavigateTab: (tab: 'STUDENTS' | 'SCHOOLS' | 'ATTENDANCE' | 'REPORTS' | 'CHECK_IN' | 'CHECK_OUT' | 'HISTORY') => void;
}

const DEPT_COLORS = ['#059669', '#eab308', '#0284c7', '#8b5cf6', '#f97316', '#ec4899', '#14b8a6'];

export const AdminDashboardHome: React.FC<AdminDashboardHomeProps> = ({ onNavigateTab }) => {
  const { token } = useAuth();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [pendingStudents, setPendingStudents] = useState<User[]>([]);
  const [allStudents, setAllStudents] = useState<User[]>([]);
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    loadDashboardData();
  }, [token]);

  // Data refreshes only through an explicit page load or Refresh action.

  const loadDashboardData = async (opts?: { silent?: boolean }) => {
    if (!token) return;
    try {
      if (!opts?.silent) setIsLoading(true);
      setLoadError('');
      const cachedStats = getCachedAdminData<{ stats: AdminDashboardStats }>('/api/admin/dashboard-stats');
      const cachedStudents = getCachedAdminData<{ students: User[] }>('/api/students');
      const cachedHistory = getCachedAdminData<{ history: any[] }>('/api/attendance/history');
      if (cachedStats?.stats) setStats(cachedStats.stats);
      if (cachedStudents?.students) setAllStudents(cachedStudents.students);
      if (cachedHistory?.history) setAttendanceHistory(cachedHistory.history);
      if (cachedStats || cachedStudents || cachedHistory) setIsLoading(false);
      const [statsData, studentsData, historyData] = await Promise.all([
        fetchAdminJson<{ stats: AdminDashboardStats }>('/api/admin/dashboard-stats', token),
        fetchAdminJson<{ students: User[] }>('/api/students', token),
        fetchAdminJson<{ history: any[] }>('/api/attendance/history', token)
      ]);
      if (statsData.stats) setStats(statsData.stats);
      const list = studentsData.students || [];
      setAllStudents(list);
      setPendingStudents(list.filter((s: User) => s.status === 'PENDING APPROVAL'));
      setAttendanceHistory(historyData.history || []);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      setLoadError('Unable to synchronize dashboard data. Showing saved data and retrying automatically...');
      console.warn('Unable to load dashboard stats from server:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Department distribution, using FOSCO's current departments. Students are placed by
  // programme first, then department (see resolveDepartmentId: imported students only carry
  // spreadsheet text). Anything that cannot be matched is counted as "Not recorded".
  const departmentStats = React.useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;

    allStudents.forEach(student => {
      const departmentId = resolveDepartmentId(student);
      if (departmentId) counts.set(departmentId, (counts.get(departmentId) || 0) + 1);
      else unassigned += 1;
    });

    const rows = FALLBACK_DEPARTMENTS.map((department, index) => ({
      name: department.name,
      value: counts.get(department.id) || 0,
      color: DEPT_COLORS[index % DEPT_COLORS.length]
    }));
    if (unassigned > 0) rows.push({ name: 'Not recorded', value: unassigned, color: '#94a3b8' });
    return { rows, total: allStudents.length };
  }, [allStudents]);
  const departmentPieData = departmentStats.rows.filter(row => row.value > 0);

  // Calculate real Weekly Attendance Velocity from live attendance records
  const weeklyTrendData = React.useMemo(() => {
    const dayMap: Record<string, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0 };
    attendanceHistory.forEach(rec => {
      if (rec.timestamp || rec.date) {
        const d = new Date(rec.timestamp || rec.date);
        const dayStr = d.toLocaleDateString('en-US', { weekday: 'short' });
        if (dayMap[dayStr] !== undefined) {
          dayMap[dayStr] += 1;
        }
      }
    });

    return [
      { day: 'Mon', checkIns: dayMap['Mon'] },
      { day: 'Tue', checkIns: dayMap['Tue'] },
      { day: 'Wed', checkIns: dayMap['Wed'] },
      { day: 'Thu', checkIns: dayMap['Thu'] },
      { day: 'Fri', checkIns: dayMap['Fri'] },
    ];
  }, [attendanceHistory]);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-6 rounded-2xl bg-emerald-900 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-emerald-800">
        <div>
          <span className="text-emerald-400 font-bold text-[10px] uppercase tracking-widest block">
            Executive Control Platform
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-1 tracking-tight">
            STS Out Programme Operations
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100 mt-1 max-w-2xl leading-relaxed">
            Real-time geofence monitoring, student registration approvals, and attendance analytics across all assigned out-posts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lastUpdated && (
            <span className="px-2.5 py-1.5 rounded-xl bg-emerald-900/60 border border-emerald-700 text-[10px] text-emerald-200 font-mono font-bold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live • {lastUpdated}
            </span>
          )}
          {loadError && <span className="text-[10px] font-semibold text-amber-200">{loadError}</span>}
          <button
            onClick={() => onNavigateTab('STUDENTS')}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-500 hover:to-yellow-600 text-emerald-950 font-bold text-xs rounded-xl shadow-md flex items-center gap-2 transition-all"
          >
            <Clock className="w-4 h-4" />
            Review Students
          </button>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Students */}
        <div
          onClick={() => onNavigateTab('STUDENTS')}
          className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 hover:border-slate-200 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Students</span>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-800 tracking-tight">{stats?.totalStudents || 0}</div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            {stats?.approvedStudents || 0} Approved • {stats?.pendingApprovals || 0} Pending
          </p>
        </div>

        {/* Total Schools */}
        <div
          onClick={() => onNavigateTab('SCHOOLS')}
          className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 hover:border-slate-200 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Schools</span>
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
              <SchoolIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-800 tracking-tight">{stats?.totalSchools || 0}</div>
          <p className="text-xs text-emerald-600 font-bold mt-1">Geofence Enforced</p>
        </div>

        {/* Today's Attendance */}
        <div
          onClick={() => onNavigateTab('CHECK_IN')}
          className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 hover:border-slate-200 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Today's Check-ins</span>
            <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-800 tracking-tight">
            {stats?.attendanceToday || 0}
          </div>
          <p className="text-xs text-emerald-600 font-bold mt-1">
            {stats?.attendancePercentageToday || 0}% Completion Rate
          </p>
        </div>

        {/* Today's Check-outs */}
        <div
          onClick={() => onNavigateTab('CHECK_OUT')}
          className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 hover:border-slate-200 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Today's Check-outs</span>
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
              <LogOut className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-800 tracking-tight">
            {stats?.checkoutToday || 0}
          </div>
          <p className="text-xs text-amber-700 font-bold mt-1">Completed departures today</p>
        </div>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Attendance Trend Area Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-600" />
                Weekly Attendance Velocity
              </h3>
              <p className="text-xs text-slate-500">Student check-in count across active school posts</p>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider">
              Real-time Sync
            </span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="emeraldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#064e3b',
                    borderRadius: '12px',
                    color: '#ffffff',
                    fontSize: '12px',
                    border: 'none'
                  }}
                />
                <Area type="monotone" dataKey="checkIns" stroke="#059669" strokeWidth={3} fillOpacity={1} fill="url(#emeraldGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Department Breakdown Donut Chart */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-900 mb-1">Department Distribution</h3>
            <p className="text-xs text-slate-500">Student enrollment by department</p>
          </div>

          {departmentStats.total === 0 ? (
            <div className="my-6 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
              No students registered yet.
            </div>
          ) : (
            <div className="h-48 my-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={departmentPieData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={departmentPieData.length > 1 ? 4 : 0} dataKey="value" nameKey="name">
                    {departmentPieData.map(entry => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => [`${value} ${value === 1 ? 'student' : 'students'}`, 'Enrolled']} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <ul className="space-y-1.5 text-xs text-slate-600">
            {departmentStats.rows.map(d => (
              <li key={d.name} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-800">{d.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
