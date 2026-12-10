/**
 * STS Management System
 * Admin Real-Time Attendance Logs & Live Stream
 */

import React, { useState, useEffect } from 'react';
import { AttendanceRecord, User } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { useAuth } from '../../context/AuthContext';
import {
  Calendar,
  Search,
  CheckCircle2,
  XCircle,
  MapPin,
  Sparkles,
  RefreshCw,
  Clock,
  ShieldCheck,
  Edit3,
  AlertTriangle,
  FileCheck,
  X,
  Loader2
} from 'lucide-react';

export const AttendanceLogs: React.FC = () => {
  const { token } = useAuth();
  const [logs, setLogs] = useState<AttendanceRecord[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Manual Override Modal state
  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<'PRESENT' | 'LATE' | 'REJECTED'>('PRESENT');
  const [overrideReason, setOverrideReason] = useState('Approved manual correction for technical issue during scanning');
  const [overrideDate, setOverrideDate] = useState(new Date().toISOString().split('T')[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleAttendanceAction = async (recordId: string, action: 'reset' | 'delete') => {
    if (action === 'delete' && !window.confirm('Are you sure you want to delete this attendance record? This action cannot be undone.')) return;
    try {
      const response = await fetch(`/api/admin/attendance/${recordId}/${action}`, { method: action === 'delete' ? 'DELETE' : 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = await response.json();
      if (!response.ok) { alert(data.error || `Failed to ${action} attendance.`); return; }
      setToastMessage(data.message);
      await loadAttendanceLogs();
      window.setTimeout(() => setToastMessage(null), 4000);
    } catch { alert(`Failed to ${action} attendance.`); }
  };

  useEffect(() => {
    loadAttendanceLogs();
    loadStudents();
  }, []);

  // No automatic polling: the Refresh action controls reloads.

  const loadAttendanceLogs = async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/attendance/history', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.ok) {
        const data = await res.json();
        setLogs(data.history || []);
      }
    } catch (err) {
      console.error('Failed to load attendance history:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadStudents = async () => {
    try {
      const res = await fetch('/api/students', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.ok) {
        const data = await res.json();
        setStudents(data.students || []);
        if (data.students?.length > 0) {
          setSelectedStudentId(data.students[0].id);
        }
      }
    } catch (err) {
      console.warn('Failed to load students list:', err);
    }
  };

  const handleOpenOverrideForStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setIsOverrideModalOpen(true);
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !overrideReason) return;

    try {
      setIsSubmitting(true);
      const res = await fetch('/api/admin/attendance/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          studentUserId: selectedStudentId,
          status: overrideStatus,
          overrideReason,
          date: overrideDate,
          adminUserId: 'admin-portal'
        })
      });

      if (res.ok) {
        const data = await res.json();
        setToastMessage(data.message || 'Manual attendance override successful!');
        setIsOverrideModalOpen(false);
        loadAttendanceLogs();
        setTimeout(() => setToastMessage(null), 4000);
      } else {
        const errorData = await res.json().catch(() => ({}));
        alert(errorData.error || 'Failed to apply manual override.');
      }
    } catch (err) {
      console.error('Manual override failed:', err);
      alert('An error occurred while submitting attendance override.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredLogs = logs.filter(
    l =>
      `${l.studentName} ${l.schoolName} ${l.date} ${l.status} ${l.rejectionReason || ''}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="p-4 rounded-2xl bg-emerald-600 text-white font-bold text-xs shadow-lg flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-amber-300" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="hover:opacity-80">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Controls */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-emerald-600" />
            Live Attendance Verification Stream
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time multi-factor verification records with GPS distance &amp; Face match scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search Student or School..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>

          <button
            onClick={() => setIsOverrideModalOpen(true)}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all active:scale-95"
          >
            <ShieldCheck className="w-4 h-4 text-slate-950" />
            <span>Manual Attendance Override</span>
          </button>

          <button
            onClick={loadAttendanceLogs}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
            title="Refresh Live Stream"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="p-4">Student &amp; Selfie Snapshot</th>
                <th className="p-4">Out-Post School</th>
                <th className="p-4">Timestamp</th>
                <th className="p-4">GPS Distance</th>
                <th className="p-4">Face Match Score</th>
                <th className="p-4">Mark Awarded</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Admin Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-400">
                    No attendance records found matching query.
                  </td>
                </tr>
              ) : (
                filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          src={log.selfiePhotoUrl}
                          name={log.studentName}
                          size="md"
                        />
                        <div>
                          <div className="font-bold text-slate-900 text-xs">{log.studentName}</div>
                          {log.rejectionReason && (
                            <div className="text-[10px] text-rose-600 font-medium truncate max-w-xs">
                              Note: {log.rejectionReason}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="p-4 font-bold text-slate-800">{log.schoolName}</td>

                    <td className="p-4 font-mono text-slate-600">
                      {log.date} <span className="text-slate-400">({log.time})</span>
                    </td>

                    <td className="p-4">
                      <span className="inline-flex items-center gap-1 font-mono text-emerald-700 font-bold">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                        {log.distanceMeters}m away
                      </span>
                    </td>

                    <td className="p-4 font-mono font-bold text-emerald-700">
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        {log.faceMatchScore}%
                      </span>
                    </td>

                    <td className="p-4 font-bold text-amber-600">+{log.marksAwarded} Pt</td>

                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full border font-bold text-[10px] ${
                        log.status === 'PRESENT'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : log.status === 'LATE'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        {log.status}
                      </span>
                    </td>

                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                      <button
                        onClick={() => handleOpenOverrideForStudent(log.studentId)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-amber-500 hover:text-slate-950 font-bold text-[11px] rounded-lg text-slate-700 transition-all inline-flex items-center gap-1"
                        title="Override attendance for student"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Override</span>
                      </button>
                      <button onClick={() => handleAttendanceAction(log.id, 'reset')} className="rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] font-bold text-amber-700" title="Reset attendance">Reset</button>
                      <button onClick={() => handleAttendanceAction(log.id, 'delete')} className="rounded-lg bg-rose-50 px-2 py-1.5 text-[10px] font-bold text-rose-700" title="Delete attendance">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MANUAL ATTENDANCE OVERRIDE MODAL */}
      {isOverrideModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fadeIn">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Manual Attendance Override</h3>
                  <p className="text-[11px] text-slate-500">Correct or issue attendance for genuine technical issues</p>
                </div>
              </div>
              <button
                onClick={() => setIsOverrideModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOverride} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select Student</label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={e => setSelectedStudentId(e.target.value)}
                  className="w-full py-2.5 px-3 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 bg-white"
                >
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.studentId || s.indexNumber || s.email}) - {s.assignedSchoolName || 'Unassigned'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Attendance Date</label>
                  <input
                    type="date"
                    required
                    value={overrideDate}
                    onChange={e => setOverrideDate(e.target.value)}
                    className="w-full py-2 px-3 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Override Status</label>
                  <select
                    value={overrideStatus}
                    onChange={e => setOverrideStatus(e.target.value as any)}
                    className="w-full py-2 px-3 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 bg-white"
                  >
                    <option value="PRESENT">PRESENT (1 Mark)</option>
                    <option value="LATE">LATE (0 Marks)</option>
                    <option value="REJECTED">REJECTED (0 Marks)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Reason for Override / Technical Notes <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={overrideReason}
                  onChange={e => setOverrideReason(e.target.value)}
                  placeholder="e.g. Student experienced camera lens smudge / GPS calibration failure at post site..."
                  className="w-full py-2 px-3 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  This override will update the student's attendance ledger and record an official audit trail entry under your admin profile.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOverrideModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-500 rounded-xl shadow-md flex items-center gap-1.5 transition-all disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                      <span>Saving Override...</span>
                    </>
                  ) : (
                    <>
                      <FileCheck className="w-4 h-4 text-slate-950" />
                      <span>Apply Attendance Override</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
