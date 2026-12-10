/**
 * STS Management System
 * Admin Student Management & School Assignment Engine
 */

import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { User, School, StudentStatus } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';
import {
  Users,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  School as SchoolIcon,
  Eye,
  UserCheck,
  Check,
  X,
  ShieldAlert,
  Sparkles,
  MapPin,
  Trash2,
  AlertTriangle
} from 'lucide-react';

const STUDY_LEVELS: NonNullable<User['level']>[] = [100, 200, 300, 400];

export const StudentManagement: React.FC = () => {
  const { token } = useAuth();
  const [students, setStudents] = useState<User[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedProgramme, setSelectedProgramme] = useState('ALL');
  const [selectedGender, setSelectedGender] = useState('ALL');
  const [selectedAcademicYear, setSelectedAcademicYear] = useState('ALL');
  const [selectedLevel, setSelectedLevel] = useState('ALL');
  const [selectedStudent, setSelectedStudent] = useState<User | null>(null);

  // Modals
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [successPopupMessage, setSuccessPopupMessage] = useState('');

  // Delete Student
  const [studentToDelete, setStudentToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [studentToSuspend, setStudentToSuspend] = useState<User | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<'REASSIGN' | 'UNASSIGN' | 'DELETE' | null>(null);
  const [bulkSchoolId, setBulkSchoolId] = useState('');
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);

  useEffect(() => {
    loadData();
  }, [token]);

  // No automatic polling: reload only through the initial load or explicit action.

  const loadData = async () => {
    if (!token) return;
    const cachedStudents = getCachedAdminData<{ students: User[] }>('/api/students');
    const cachedSchools = getCachedAdminData<{ schools: School[] }>('/api/schools');
    if (cachedStudents) setStudents(cachedStudents.students || []);
    if (cachedSchools) setSchools(cachedSchools.schools || []);
    setIsLoading(!cachedStudents);
    setLoadError('');
    try {
      const [studentsData, schoolsData] = await Promise.all([
        fetchAdminJson<{ students: User[] }>('/api/students', token),
        fetchAdminJson<{ schools: School[] }>('/api/schools', token)
      ]);
      setStudents(studentsData.students || []);
      setSchools(schoolsData.schools || []);
      const activeSchools = (schoolsData.schools || []).filter(school => school.status === 'ACTIVE');
      if (activeSchools.length > 0) setSelectedSchoolId(activeSchools[0].id);
    } catch (err) {
      setLoadError('Unable to load student records. Check your connection. Retrying automatically...');
      console.warn('Unable to load student list from server:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateStatus = async (studentId: string, status: StudentStatus) => {
    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/students/${studentId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ status, adminName: 'System Administrator' })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update student status.');
      setStudentToSuspend(null);
      await loadData();
      setSuccessPopupMessage(status === 'SUSPENDED'
        ? 'User account has been suspended and will no longer access the app unless unsuspended.'
        : 'Student account has been unsuspended and can access the app.');
      setShowSuccessPopup(true);
    } catch (err) {
      console.error('Failed to update student status:', err);
      setSuccessPopupMessage(err instanceof Error ? err.message : 'Failed to suspend the student account. Please try again.');
      setShowSuccessPopup(true);
    } finally {
      setIsSubmitting(false);
    }
  };

const handleApproveWithSchoolAssignment = async () => {
    if (!selectedStudent || !selectedSchoolId) return;

    try {
      setIsSubmitting(true);

      const assignedSchool = schools.find(s => s.id === selectedSchoolId);

      // Atomic approve + assign: a single call sets status=APPROVED AND the
      // assigned school together, so a student can never be approved WITHOUT a
      // school. We check the response so a failed assignment surfaces an error
      // instead of silently approving a school-less student.
      const res = await fetch(`/api/students/${selectedStudent.id}/approve-and-assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ schoolId: selectedSchoolId, adminName: 'System Administrator' })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        console.error('Approve & assign failed:', data.error || 'Unknown error');
        setSuccessPopupMessage(
          `Approval failed for ${selectedStudent.firstName} ${selectedStudent.lastName}: ${data.error || 'Could not assign the selected school. Please try again.'}`
        );
        setShowSuccessPopup(true);
        return;
      }

      setIsApproveModalOpen(false);
      setSelectedStudent(null);
      loadData();

      // Show a success confirmation popup
      setSuccessPopupMessage(
        `${selectedStudent.firstName} ${selectedStudent.lastName} has been approved and assigned to ${assignedSchool?.name || 'their new out-post school'}.`
      );
      setShowSuccessPopup(true);
    } catch (err) {
      console.error('Approval failed:', err);
      setSuccessPopupMessage(
        `Approval failed for ${selectedStudent.firstName} ${selectedStudent.lastName}. Please check the network and try again.`
      );
      setShowSuccessPopup(true);
    } finally {
      setIsSubmitting(false);
    }
  };

const handleDeleteStudent = async () => {
    if (!studentToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/users/${studentToDelete.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ adminName: 'System Administrator' })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStudents(prev => prev.filter(s => s.id !== studentToDelete.id));
        setStudentToDelete(null);
        setSuccessPopupMessage(
          `${studentToDelete.firstName} ${studentToDelete.lastName}'s account has been permanently deleted.`
        );
        setShowSuccessPopup(true);
      } else {
        setSuccessPopupMessage(data.error || 'Failed to delete student. Please try again.');
        setShowSuccessPopup(true);
      }
    } catch (err) {
      console.error('Failed to delete student:', err);
      setSuccessPopupMessage('Network error — failed to delete student. Please try again.');
      setShowSuccessPopup(true);
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleSelected = (studentId: string) => {
    setSelectedIds(current => current.includes(studentId) ? current.filter(id => id !== studentId) : [...current, studentId]);
  };

  const toggleVisibleSelection = () => {
    const visibleIds = filteredStudents.map(student => student.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));
    setSelectedIds(current => allVisibleSelected
      ? current.filter(id => !visibleIds.includes(id))
      : Array.from(new Set([...current, ...visibleIds])));
  };

  const openBulkAction = (action: 'REASSIGN' | 'UNASSIGN' | 'DELETE') => {
    if (!selectedIds.length) return;
    setBulkAction(action);
    setBulkSchoolId(activeSchools[0]?.id || '');
  };

  const executeBulkAction = async () => {
    if (!selectedIds.length || !bulkAction) return;
    if (bulkAction === 'REASSIGN' && !bulkSchoolId) {
      setSuccessPopupMessage('Select a school before reassigning the selected students.');
      setShowSuccessPopup(true);
      return;
    }
    setIsBulkSubmitting(true);
    try {
      const response = await fetch('/api/students/bulk-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          action: bulkAction,
          studentIds: selectedIds,
          schoolId: bulkAction === 'REASSIGN' ? bulkSchoolId : undefined,
          adminName: 'System Administrator'
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Bulk student action failed.');
      setSuccessPopupMessage(data.message || `${selectedIds.length} students updated successfully.`);
      setShowSuccessPopup(true);
      setSelectedIds([]);
      setBulkAction(null);
      await loadData();
    } catch (error) {
      setSuccessPopupMessage(error instanceof Error ? error.message : 'Bulk student action failed.');
      setShowSuccessPopup(true);
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  // Filtered Students List
  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      `${s.firstName} ${s.lastName} ${s.studentId || ''} ${s.indexNumber || ''} ${s.email}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase());

    const matchesStatus = selectedStatus === 'ALL' || s.status === selectedStatus;
    const matchesProgramme = selectedProgramme === 'ALL' || s.programmeName === selectedProgramme;
    const matchesGender = selectedGender === 'ALL' || s.gender?.toLowerCase() === selectedGender.toLowerCase();
    const matchesAcademicYear = selectedAcademicYear === 'ALL' || s.academicYear === selectedAcademicYear;
    const matchesLevel = selectedLevel === 'ALL' || String(s.level || '') === selectedLevel;

    return matchesSearch && matchesStatus && matchesProgramme && matchesGender && matchesAcademicYear && matchesLevel;
  });
  const programmes = [...new Set(students.map(student => student.programmeName).filter((programme): programme is string => Boolean(programme)))].sort((a, b) => a.localeCompare(b));
  const academicYears = [...new Set(students.map(student => student.academicYear).filter((year): year is string => Boolean(year)))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const activeSchools = schools.filter(school => school.status === 'ACTIVE');

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col items-stretch gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-600" />
            Student Accounts &amp; School Assignment Platform
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review student applications, assign unique school posts, and manage account statuses.
          </p>
        </div>

        {/* Search & Filters */}
        <div className="w-full">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              aria-label="Filter by student status"
              className="min-w-0 w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500"
              style={{ colorScheme: 'light' }}
            >
              <option value="ALL">All Statuses ({students.length})</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </label>

          <select
            value={selectedProgramme}
            onChange={(e) => setSelectedProgramme(e.target.value)}
            aria-label="Filter by programme"
            className="min-w-0 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500"
            style={{ colorScheme: 'light' }}
          >
            <option value="ALL">All programmes</option>
            {programmes.map(programme => <option key={programme} value={programme}>{programme}</option>)}
          </select>

          <select
            value={selectedGender}
            onChange={(e) => setSelectedGender(e.target.value)}
            aria-label="Filter by gender"
            className="min-w-0 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500"
            style={{ colorScheme: 'light' }}
          >
            <option value="ALL">All genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>

          <select
            value={selectedAcademicYear}
            onChange={(e) => setSelectedAcademicYear(e.target.value)}
            aria-label="Filter by academic year"
            className="min-w-0 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500"
            style={{ colorScheme: 'light' }}
          >
            <option value="ALL">All academic years</option>
            {academicYears.map(year => <option key={year} value={year}>{year}</option>)}
          </select>

          <select
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(e.target.value)}
            aria-label="Filter by study level"
            className="min-w-0 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500"
            style={{ colorScheme: 'light' }}
          >
            <option value="ALL">All levels</option>
            {STUDY_LEVELS.map(level => <option key={level} value={level}>Level {level}</option>)}
          </select>
          </div>
          <div className="relative mt-3 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Name, Student ID, Index..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500"
              style={{ colorScheme: 'light' }}
            />
          </div>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-black text-emerald-900">{selectedIds.length} student{selectedIds.length === 1 ? '' : 's'} selected</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => openBulkAction('REASSIGN')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">Reassign to School</button>
            <button type="button" onClick={() => openBulkAction('UNASSIGN')} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50">Unassign School</button>
            <button type="button" onClick={() => openBulkAction('DELETE')} className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50">Delete Selected</button>
            <button type="button" onClick={() => setSelectedIds([])} className="rounded-lg px-3 py-2 text-xs font-bold text-slate-600 hover:bg-white">Clear</button>
          </div>
        </div>
      )}


      {/* Table Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="w-12 p-4"><input type="checkbox" aria-label="Select all visible students" checked={filteredStudents.length > 0 && filteredStudents.every(student => selectedIds.includes(student.id))} onChange={toggleVisibleSelection} className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" /></th>
                <th className="p-4">Student Info</th>
                <th className="p-4">Student ID / Index</th>
                <th className="p-4">Department &amp; Programme</th>
                <th className="p-4">Assigned School Out-Post</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-500">Loading students...</td></tr>
              ) : loadError && !students.length ? (
                <tr><td colSpan={7} className="text-center py-12 text-rose-600">{loadError}</td></tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-400">
                    No students found matching current filters.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="w-12 p-4"><input type="checkbox" aria-label={`Select ${student.firstName} ${student.lastName}`} checked={selectedIds.includes(student.id)} onChange={() => toggleSelected(student.id)} className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" /></td>
                    {/* Name & Photo */}
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          src={student.profilePhotoUrl}
                          name={`${student.firstName} ${student.lastName}`}
                          size="md"
                        />
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {student.firstName} {student.lastName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">{student.email}</div>
                          <div className="text-[10px] text-slate-400">{student.phone}</div>
                        </div>
                      </div>
                    </td>

                    {/* Student ID & Index */}
                    <td className="p-4">
                      <div className="font-mono font-bold text-emerald-700 text-xs">
                        {student.studentId || 'Generating...'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Index: {student.indexNumber}
                      </div>
                    </td>

                    {/* Dept & Programme */}
                    <td className="p-4">
                      <div className="font-bold text-slate-800">{student.programmeName}</div>
                      <div className="text-[11px] text-slate-500">{student.departmentName}</div>
                    </td>

                    {/* Assigned School */}
                    <td className="p-4">
                      {student.assignedSchoolName ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-xs">
                          <SchoolIcon className="w-3.5 h-3.5 text-emerald-600" />
                          {student.assignedSchoolName}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 font-semibold text-[11px]">
                          Unassigned
                        </span>
                      )}
                    </td>

{/* Status Badge */}
                    <td className="p-4">
                      {student.pendingReassignment && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] flex items-center gap-1 w-max mb-1">
                          <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Pending Semester Advance
                        </span>
                      )}
                      {student.status === 'APPROVED' && (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[11px] flex items-center gap-1 w-max">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Approved
                        </span>
                      )}
                      {student.status === 'PENDING APPROVAL' && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 font-bold text-[11px] flex items-center gap-1 w-max">
                          Pending Approval
                        </span>
                      )}
                      {student.status === 'REJECTED' && (
                        <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 font-bold text-[11px] flex items-center gap-1 w-max">
                          <XCircle className="w-3.5 h-3.5" /> Rejected
                        </span>
                      )}
                      {student.status === 'SUSPENDED' && (
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-bold text-[11px] flex items-center gap-1 w-max">
                          <AlertOctagon className="w-3.5 h-3.5" /> Suspended
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-4 text-right space-x-1.5">
                      <button
                        onClick={() => {
                          setSelectedStudent(student);
                          setIsViewModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-all"
                        title="View Full Student Record"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      {student.status === 'PENDING APPROVAL' && (
                        <button
                          onClick={() => {
                            setSelectedStudent(student);
                            setIsApproveModalOpen(true);
                          }}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-xs transition-all"
                        >
                          Approve &amp; Assign School
                        </button>
                      )}

{student.status === 'APPROVED' && !student.pendingReassignment && (
                        <button
                          onClick={() => {
                            setSelectedStudent(student);
                            setIsApproveModalOpen(true);
                          }}
                          className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 font-semibold text-xs rounded-lg transition-all"
                        >
                          Reassign School
                        </button>
                      )}

                      {student.status === 'APPROVED' && student.pendingReassignment && (
                        <button
                          onClick={() => {
                            setSelectedStudent(student);
                            setIsApproveModalOpen(true);
                          }}
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-emerald-950 font-bold text-xs rounded-lg shadow-xs transition-all"
                        >
                          Approve &amp; Assign New School
                        </button>
                      )}

{student.status !== 'SUSPENDED' && (
                        <button
                          onClick={() => setStudentToSuspend(student)}
                          className="px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 font-semibold rounded-lg transition-all"
                        >
                          Suspend
                        </button>
                      )}
                      {student.status === 'SUSPENDED' && (
                        <button
                          onClick={() => {
                            if (window.confirm('Unsuspend this student account and restore app access?')) {
                              void handleUpdateStatus(student.id, 'APPROVED');
                            }
                          }}
                          className="px-2.5 py-1 text-xs text-emerald-700 hover:bg-emerald-50 font-semibold rounded-lg transition-all"
                        >
                          Unsuspend
                        </button>
                      )}

                      <button
                        onClick={() => setStudentToDelete(student)}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold transition-all"
                        title="Delete Student Account (Permanent)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {bulkAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-100 p-5">
              <h3 className="text-lg font-black text-slate-900">
                {bulkAction === 'REASSIGN' ? 'Reassign selected students' : bulkAction === 'UNASSIGN' ? 'Unassign selected students' : 'Delete selected students'}
              </h3>
              <p className="mt-1 text-xs text-slate-500">Apply this action to {selectedIds.length} selected student{selectedIds.length === 1 ? '' : 's'}.</p>
            </div>
            <div className="space-y-4 p-5">
              {bulkAction === 'REASSIGN' ? (
                <div>
                  <label htmlFor="bulk-school" className="mb-2 block text-xs font-bold text-slate-700">Destination school</label>
                  <select id="bulk-school" value={bulkSchoolId} onChange={event => setBulkSchoolId(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                    <option value="">Select school</option>
                    {activeSchools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}
                  </select>
                </div>
              ) : bulkAction === 'UNASSIGN' ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">These students will become unassigned and will no longer show an active out-post school until reassigned.</div>
              ) : (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">This permanently deletes the selected accounts and their associated records. This action cannot be undone.</div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={isBulkSubmitting} onClick={() => setBulkAction(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700">Cancel</button>
                <button type="button" disabled={isBulkSubmitting || (bulkAction === 'REASSIGN' && !bulkSchoolId)} onClick={executeBulkAction} className={`rounded-lg px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${bulkAction === 'DELETE' ? 'bg-rose-600' : bulkAction === 'UNASSIGN' ? 'bg-amber-600' : 'bg-emerald-700'}`}>
                  {isBulkSubmitting ? 'Applying...' : bulkAction === 'REASSIGN' ? 'Reassign Selected' : bulkAction === 'UNASSIGN' ? 'Unassign Selected' : 'Delete Selected'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* APPROVE & ASSIGN SCHOOL MODAL */}
      {isApproveModalOpen && selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-950 to-emerald-800 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-6 h-6 text-yellow-400" />
                <div>
                  <h3 className="font-bold text-lg">{selectedStudent.status === 'APPROVED' ? 'Assign New School' : 'Approve &amp; Assign School'}</h3>
                  <p className="text-xs text-emerald-200">
                    {selectedStudent.firstName} {selectedStudent.lastName} ({selectedStudent.studentId})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsApproveModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Student Summary */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-4">
                <UserAvatar
                  src={selectedStudent.profilePhotoUrl}
                  name={`${selectedStudent.firstName} ${selectedStudent.lastName}`}
                  size="lg"
                  className="rounded-xl border-2 border-emerald-500"
                />
                <div>
                  <h4 className="font-bold text-sm text-slate-900">
                    {selectedStudent.firstName} {selectedStudent.lastName}
                  </h4>
                  <div className="text-xs text-slate-500 font-mono">
                    Index: {selectedStudent.indexNumber}
                  </div>
                  <div className="text-xs text-emerald-800 font-semibold">
                    {selectedStudent.programmeName}
                  </div>
                </div>
              </div>

              {/* School Assignment Dropdown */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Assign Permanent STS Out-Post School <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 font-medium bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  {activeSchools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name} ({school.departmentName}) • Radius: {school.attendanceRadiusMeters}m
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  The student will be permanently linked to this school for attendance QR verification.
                </p>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  onClick={() => setIsApproveModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApproveWithSchoolAssignment}
                  disabled={isSubmitting}
                  className="px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md transition-all flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  {selectedStudent.status === 'APPROVED' ? 'Confirm School Assignment' : 'Confirm Approval &amp; Assign School'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW FULL STUDENT RECORD MODAL */}
      {isViewModalOpen && selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 p-6 text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-lg">Student Registration Card</h3>
                <p className="text-xs text-emerald-200">System Official Audit Record</p>
              </div>
              <button
                onClick={() => setIsViewModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                <UserAvatar
                  src={selectedStudent.profilePhotoUrl}
                  name={`${selectedStudent.firstName} ${selectedStudent.lastName}`}
                  size="xl"
                  className="rounded-2xl border-2 border-emerald-500 shadow-md"
                />
                <div>
                  <h4 className="font-black text-base text-slate-900">
                    {selectedStudent.firstName} {selectedStudent.middleName} {selectedStudent.lastName}
                  </h4>
                  <div className="font-mono font-bold text-emerald-800">
                    Student ID: {selectedStudent.studentId || 'Generating...'}
                  </div>
                  <div className="text-slate-500 font-mono mt-0.5">
                    Index: {selectedStudent.indexNumber}
                  </div>
                  <div className="mt-1 inline-block px-2.5 py-0.5 rounded-full bg-yellow-400 text-emerald-950 font-bold text-[10px]">
                    Status: {selectedStudent.status}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-400 block font-medium">Department</span>
                  <span className="font-bold text-slate-800">{selectedStudent.departmentName}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-400 block font-medium">Programme</span>
                  <span className="font-bold text-slate-800">{selectedStudent.programmeName}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-400 block font-medium">Phone &amp; Email</span>
                  <span className="font-bold text-slate-800 block">{selectedStudent.phone}</span>
                  <span className="text-slate-500 font-mono">{selectedStudent.email}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-400 block font-medium">Assigned School</span>
                  <span className="font-bold text-emerald-800">{selectedStudent.assignedSchoolName || 'Unassigned'}</span>
                </div>
              </div>

              <div className="pt-2 text-right">
                <button
                  onClick={() => setIsViewModalOpen(false)}
                  className="px-5 py-2 text-xs font-bold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                >
                  Close Record
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

{/* DELETE STUDENT CONFIRMATION MODAL */}
      {studentToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-rose-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-rose-200 overflow-hidden">
            <div className="bg-gradient-to-r from-rose-700 to-red-600 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-6 h-6 text-yellow-300" />
                <div>
                  <h3 className="font-bold text-lg">Delete Student Account</h3>
                  <p className="text-xs text-rose-100">Permanent action — cannot be undone</p>
                </div>
              </div>
              <button
                onClick={() => setStudentToDelete(null)}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-4">
                <UserAvatar
                  src={studentToDelete.profilePhotoUrl}
                  name={`${studentToDelete.firstName} ${studentToDelete.lastName}`}
                  size="lg"
                  className="rounded-xl border-2 border-rose-400"
                />
                <div>
                  <h4 className="font-bold text-sm text-slate-900">
                    {studentToDelete.firstName} {studentToDelete.middleName} {studentToDelete.lastName}
                  </h4>
                  <div className="text-xs text-slate-500 font-mono">{studentToDelete.email}</div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    Student ID: {studentToDelete.studentId || '—'}
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                This will <strong>permanently delete</strong> this student account and all associated records
                (attendance, school assignments, class memberships, notifications, and certificates).
                This action cannot be undone.
              </p>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  onClick={() => setStudentToDelete(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteStudent}
                  disabled={isDeleting}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  {isDeleting ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {studentToSuspend && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl">
            <div className="border-b border-rose-100 bg-rose-50 p-5">
              <h3 className="text-lg font-black text-slate-900">Suspend student account?</h3>
              <p className="mt-1 text-sm text-slate-600">{studentToSuspend.firstName} {studentToSuspend.lastName}</p>
            </div>
            <div className="space-y-5 p-5">
              <p className="text-sm leading-relaxed text-slate-700">This user will no longer be able to access the app unless unsuspended.</p>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={isSubmitting} onClick={() => setStudentToSuspend(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={isSubmitting} onClick={() => handleUpdateStatus(studentToSuspend.id, 'SUSPENDED')} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isSubmitting ? 'Suspending...' : 'Confirm suspension'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS POPUP AFTER APPROVE & ASSIGN */}
      {showSuccessPopup && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-emerald-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-emerald-200 overflow-hidden text-center">
            <div className="bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 p-7 text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-yellow-400/20 rounded-full blur-2xl pointer-events-none" />
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', damping: 10, stiffness: 200, delay: 0.1 }}
                className="relative mx-auto w-16 h-16 rounded-full bg-yellow-400 text-emerald-950 flex items-center justify-center shadow-xl shadow-yellow-500/30"
              >
                <CheckCircle2 className="w-9 h-9" />
              </motion.div>
              <h3 className="text-xl font-black text-white mt-3 flex items-center justify-center gap-2">
                <Sparkles className="w-4 h-4 text-yellow-300" />
                {successPopupMessage === 'User account has been suspended and will no longer access the app unless unsuspended.'
                  ? 'Account suspended'
                  : successPopupMessage === 'Student account has been unsuspended and can access the app.'
                    ? 'Account unsuspended'
                    : 'Assignment Successful!'}
              </h3>
            </div>

            <div className="p-6">
              <p className="text-sm text-slate-700 font-medium leading-relaxed">
                {successPopupMessage}
              </p>
              {successPopupMessage !== 'User account has been suspended and will no longer access the app unless unsuspended.' && successPopupMessage !== 'Student account has been unsuspended and can access the app.' && (
                <p className="text-xs text-slate-500 mt-2">The student will see a congratulations popup on their dashboard and can immediately begin marking attendance.</p>
              )}

              <button
                onClick={() => setShowSuccessPopup(false)}
                className="w-full mt-5 py-3 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-2xl shadow-lg shadow-emerald-700/20 transition-all active:scale-98 flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
