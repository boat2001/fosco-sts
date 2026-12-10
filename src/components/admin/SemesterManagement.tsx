/**
 * STS Management System
 * Admin Semester Management Component
 *
 * Allows administrators to create, open, and close semesters for the
 * attendance management system.
 */

import React, { useState, useEffect } from 'react';
import { SemesterInfo, Semester, SemesterStatus } from '../../types';
import {
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const SemesterManagement: React.FC = () => {
  const { token } = useAuth();
  const [semesters, setSemesters] = useState<SemesterInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create semester form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSemesterName, setNewSemesterName] = useState<Semester>('First');
  const [newAcademicYear, setNewAcademicYear] = useState('2025/2026');

  useEffect(() => {
    loadSemesters();
  }, [token]);

  const loadSemesters = async () => {
    try {
      const res = await fetch('/api/admin/semesters', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.ok) {
        const data = await res.json();
        setSemesters(data.semesters || []);
      }
    } catch (err) {
      console.error('Failed to load semesters:', err);
    }
  };

  const handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/admin/semesters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ name: newSemesterName, academicYear: newAcademicYear })
      });

      if (res.ok) {
        setSuccessMsg(`${newSemesterName} Semester (${newAcademicYear}) created successfully!`);
        setShowCreateForm(false);
        setNewSemesterName('First');
        setNewAcademicYear('2025/2026');
        await loadSemesters();
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to create semester');
      }
    } catch (err) {
      setErrorMsg('Server error while creating semester');
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleStatus = async (semester: SemesterInfo) => {
    const newStatus: SemesterStatus = semester.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await fetch(`/api/admin/semesters/${semester.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ status: newStatus })
      });

      if (res.ok) {
        setSuccessMsg(`${semester.name} Semester ${semester.academicYear} is now ${newStatus}`);
        await loadSemesters();
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to update semester status');
      }
    } catch (err) {
      setErrorMsg('Server error while updating semester status');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-emerald-600" />
            Semester Control Panel
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Open or close the two fixed semesters used by student registration.
          </p>
        </div>

      </div>

      {/* Success/Error Messages */}
      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Fixed semester options are managed only through their status actions. */}
      {false && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <form onSubmit={handleCreateSemester} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Semester <span className="text-rose-500">*</span>
                </label>
                <select
                  value={newSemesterName}
                  onChange={e => setNewSemesterName(e.target.value as Semester)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="First">First Semester</option>
                  <option value="Second">Second Semester</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Academic Year <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newAcademicYear}
                  onChange={e => setNewAcademicYear(e.target.value)}
                  placeholder="e.g. 2025/2026"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-2 transition-all"
              >
                <Sparkles className="w-4 h-4" />
                {isLoading ? 'Creating...' : 'Create Semester'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Semesters List */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="p-4">Semester</th>
                <th className="p-4">Academic Year</th>
                <th className="p-4">Status</th>
                <th className="p-4">Created</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {semesters.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <Calendar className="w-8 h-8 text-slate-300" />
                      <span>No semesters created yet. Click "New Semester" to begin.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                semesters.map((sem) => (
                  <tr key={sem.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-xl ${
                          sem.name === 'First' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                        }`}>
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {sem.name === 'First' ? 'First Semester' : 'Second Semester'}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="p-4">
                      <span className="font-mono font-bold text-slate-700">{sem.academicYear}</span>
                    </td>

                    <td className="p-4">
                      {sem.status === 'OPEN' ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[11px] flex items-center gap-1 w-max">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> OPEN
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 font-bold text-[11px] flex items-center gap-1 w-max">
                          <XCircle className="w-3.5 h-3.5" /> CLOSED
                        </span>
                      )}
                    </td>

                    <td className="p-4">
                      <span className="text-slate-500 font-mono text-[11px]">
                        {new Date(sem.createdAt).toLocaleDateString()}
                      </span>
                    </td>

                    <td className="p-4 text-right">
                      <button
                        onClick={() => handleToggleStatus(sem)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ml-auto ${
                          sem.status === 'OPEN'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {sem.status === 'OPEN' ? 'Close Semester' : 'Open Semester'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Semester Info Card */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 text-xs flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
        <div className="text-emerald-800 font-medium">
          <strong>Note:</strong> Opening a semester allows students to mark attendance. 
          When a semester is closed, attendance check-ins are disabled. 
          Only one semester should be active at a time.
        </div>
      </div>
    </div>
  );
};
