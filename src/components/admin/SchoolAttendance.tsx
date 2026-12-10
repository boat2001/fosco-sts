/**
 * STS Management System
 * Admin Six-Week Attendance Matrix, Real-Time Synchronizer & PDF Export Engine
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Loader2,
  RefreshCw,
  School as SchoolIcon,
  Users,
  Clock,
  Award,
  FileText,
  Download,
  Search,
  AlertCircle,
  ShieldCheck,
  Check,
  X,
  Edit3
} from 'lucide-react';
import { AttendanceRecord, School, StudyLevel, User } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { assignLegacyAttendanceWeeks } from '../../utils/attendanceCalculations';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const LEVELS: StudyLevel[] = [100, 200, 300, 400];

interface StudentWeekRow {
  weekNumber: number;
  status: 'COMPLETED' | 'READY_FOR_CHECKOUT' | 'CHECKED_IN' | 'ABSENT' | 'PENDING';
  date?: string | null;
  attendanceRecordId?: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  marks: number;
}

interface StudentRow {
  student: User;
  weeks: StudentWeekRow[];
  totalMarks: number;
  completedWeeksCount: number;
  overallStatus: 'Checked In' | 'Ready for Checkout' | 'Completed' | 'Incomplete' | 'Absent';
  latestActiveCheckInTime?: string | null;
}

export const SchoolAttendance: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<School | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<StudyLevel | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState('');
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [markRecord, setMarkRecord] = useState<AttendanceRecord | null>(null);
  const [markValue, setMarkValue] = useState('');
  const [isSavingMark, setIsSavingMark] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);

  const headers = useMemo(() => (token ? { Authorization: `Bearer ${token}` } : {}), [token]);

  const openMarkEditor = (recordId?: string) => {
    const record = attendance.find(item => item.id === recordId);
    if (!record) return;
    setMarkRecord(record);
    setMarkValue(String(record.marksAwarded ?? 0));
    setMarkError(null);
  };

  const saveAttendanceMark = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!markRecord) return;
    const marksAwarded = Number(markValue);
    if (!Number.isSafeInteger(marksAwarded) || marksAwarded < 0 || marksAwarded > 2147483647) {
      setMarkError('Enter a non-negative whole number of marks.');
      return;
    }

    try {
      setIsSavingMark(true);
      setMarkError(null);
      const response = await fetch(`/api/admin/attendance/${markRecord.id}/marks`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ marksAwarded })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMarkError(data.error || 'Unable to update the attendance mark.');
        return;
      }
      setAttendance(current => current.map(record => record.id === markRecord.id ? data.record : record));
      setMarkRecord(null);
    } catch {
      setMarkError('Network error while updating the attendance mark.');
    } finally {
      setIsSavingMark(false);
    }
  };

  const loadData = async (showLoadingSpinner = true) => {
    if (!token) return;
    if (showLoadingSpinner) setRefreshing(true);
    try {
      const [schoolResponse, studentResponse, attendanceResponse] = await Promise.all([
        fetch('/api/schools', { headers }),
        fetch('/api/students', { headers }),
        fetch('/api/attendance/history', { headers })
      ]);

      if (!schoolResponse.ok || !studentResponse.ok || !attendanceResponse.ok) {
        throw new Error('Unable to load attendance synchronization data.');
      }

      const [schoolData, studentData, attendanceData] = await Promise.all([
        schoolResponse.json(),
        studentResponse.json(),
        attendanceResponse.json()
      ]);

      setSchools(schoolData.schools || []);
      setStudents(studentData.students || []);
      setAttendance(attendanceData.history || []);
      setLastRefreshedAt(new Date());
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to synchronize attendance data.');
    } finally {
      setLoading(false);
      if (showLoadingSpinner) setRefreshing(false);
    }
  };

  // Initial load
  useEffect(() => {
    void loadData(true);
  }, [token]);

  // Real-time synchronization: poll backend every 12 seconds so admin view updates live
  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData(false);
      }
    }, 12000);
    return () => clearInterval(timer);
  }, [token]);

  // Calculate 6-week matrix rows for selected school & level
  const rows: StudentRow[] = useMemo(() => {
    if (!selectedSchool || !selectedLevel) return [];

    const targetStudents = students.filter(
      s => s.assignedSchoolId === selectedSchool.id && Number(s.level) === Number(selectedLevel)
    );

    return targetStudents.map(student => {
      // Find all records belonging to this student at this school
      const studentRecords = assignLegacyAttendanceWeeks(attendance
        .filter(r => r.studentId === student.id && r.schoolId === selectedSchool.id)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')));

      // Deduplicate by date, prioritizing completed over incomplete
      const sessionByDate = new Map<string, AttendanceRecord>();
      for (const rec of studentRecords) {
        const existing = sessionByDate.get(rec.date);
        if (!existing || rec.status === 'PRESENT' || rec.status === 'COMPLETED') {
          sessionByDate.set(rec.date, rec);
        }
      }

      const sortedSessions = Array.from(sessionByDate.values()).sort((a, b) => a.date.localeCompare(b.date));

      // Build 6 weeks
      const weeks: StudentWeekRow[] = [1, 2, 3, 4, 5, 6].map(weekNum => {
        // Find by weekNumber first, otherwise fallback to ordered index for legacy records
        const rec = studentRecords.find(r => r.weekNumber === weekNum) ||
          (studentRecords[weekNum - 1]?.weekNumber === undefined ? studentRecords[weekNum - 1] : undefined);

        if (!rec) {
          return {
            weekNumber: weekNum,
            status: 'PENDING',
            date: null,
            checkInTime: null,
            checkOutTime: null,
            marks: 0
          };
        }

        if (rec.status === 'ABSENT') {
          return {
            weekNumber: weekNum,
            status: 'ABSENT',
            date: rec.date,
            attendanceRecordId: rec.id,
            checkInTime: null,
            checkOutTime: null,
            marks: 0
          };
        }

        const isCompleted = rec.status === 'PRESENT' || rec.status === 'COMPLETED';
        const checkInTime =
          rec.time ||
          (rec.checkInTimestamp
            ? new Date(rec.checkInTimestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
            : null);
        const checkOutTime = rec.checkOutTimestamp
          ? new Date(rec.checkOutTimestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          : null;

        let status: 'COMPLETED' | 'READY_FOR_CHECKOUT' | 'CHECKED_IN' = 'COMPLETED';
        if (!isCompleted) {
          const availableAt = rec.checkOutAvailableAt ? Date.parse(rec.checkOutAvailableAt) : 0;
          status = availableAt > 0 && Date.now() >= availableAt ? 'READY_FOR_CHECKOUT' : 'CHECKED_IN';
        }

        return {
          weekNumber: weekNum,
          status,
          date: rec.date,
          attendanceRecordId: rec.id,
          checkInTime,
          checkOutTime,
          marks: isCompleted ? Number(rec.marksAwarded ?? rec.marksAvailable ?? 1) : 0
        };
      });

      // Total marks only includes completed weeks (Pending does not count towards total yet)
      const totalMarks = weeks.reduce((sum, w) => sum + (w.status === 'COMPLETED' ? w.marks : 0), 0);
      const completedWeeksCount = weeks.filter(w => w.status === 'COMPLETED').length;

      const hasReadySession = weeks.some(w => w.status === 'READY_FOR_CHECKOUT');
      const hasActiveSession = weeks.some(w => w.status === 'CHECKED_IN');
      const activeWeek = weeks.find(w => w.status === 'CHECKED_IN' || w.status === 'READY_FOR_CHECKOUT');

      let overallStatus: 'Checked In' | 'Ready for Checkout' | 'Completed' | 'Incomplete' | 'Absent' =
        weeks.some(w => w.status === 'ABSENT') ? 'Absent' : 'Incomplete';
      if (hasReadySession) {
        overallStatus = 'Ready for Checkout';
      } else if (hasActiveSession) {
        overallStatus = 'Checked In';
      } else if (completedWeeksCount >= 6) {
        overallStatus = 'Completed';
      } else if (completedWeeksCount > 0) {
        overallStatus = 'Completed';
      }

      return {
        student,
        weeks,
        totalMarks,
        completedWeeksCount,
        overallStatus,
        latestActiveCheckInTime: activeWeek?.checkInTime || null
      };
    });
  }, [selectedSchool, selectedLevel, students, attendance]);

  // Filtered rows by search query
  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return rows;
    const q = searchQuery.toLowerCase().trim();
    return rows.filter(
      r =>
        `${r.student.firstName} ${r.student.lastName}`.toLowerCase().includes(q) ||
        (r.student.indexNumber && r.student.indexNumber.toLowerCase().includes(q)) ||
        (r.student.studentId && r.student.studentId.toLowerCase().includes(q)) ||
        (r.student.programmeName && r.student.programmeName.toLowerCase().includes(q))
    );
  }, [rows, searchQuery]);

  // Top summary metric calculations
  const summaryMetrics = useMemo(() => {
    const totalStudents = rows.length;
    const currentlyCheckedIn = rows.filter(
      r => r.overallStatus === 'Checked In' || r.overallStatus === 'Ready for Checkout'
    ).length;
    const completedAttendance = rows.filter(r => r.completedWeeksCount > 0).length;
    const incompleteAttendance = rows.filter(
      r => r.overallStatus === 'Incomplete' || r.overallStatus === 'Checked In' || r.overallStatus === 'Ready for Checkout'
    ).length;
    const totalMarksAwarded = rows.reduce((sum, r) => sum + r.totalMarks, 0);

    return {
      totalStudents,
      currentlyCheckedIn,
      completedAttendance,
      incompleteAttendance,
      totalMarksAwarded
    };
  }, [rows]);

  // PDF Generator (Landscape, 6-Week Attendance Matrix)
  const handleGeneratePdf = () => {
    if (!selectedSchool || !selectedLevel || rows.length === 0) return;
    setIsExportingPdf(true);

    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      // Top Decorative Banner
      doc.setFillColor(6, 78, 59); // Emerald 900
      doc.rect(0, 0, pageWidth, 24, 'F');

      // Header Text
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('STS MANAGEMENT SYSTEM — OFFICIAL ATTENDANCE REPORT', 14, 11);

      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(209, 250, 229); // Emerald 100
      doc.text('SIX-WEEK OUT-STATION TEACHING SERVICE COHORT ROSTER', 14, 18);

      // Metadata Panel Below Header
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text(`School: ${selectedSchool.name}`, 14, 32);
      doc.text(`Level: Level ${selectedLevel}`, 14, 38);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`STS Duration: 6 Weeks`, 120, 32);
      doc.text(
        `Generated: ${new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        120,
        38
      );

      doc.text(
        `Total Students: ${summaryMetrics.totalStudents}   |   Completed Marks Awarded: ${summaryMetrics.totalMarksAwarded}`,
        200,
        32
      );
      doc.text(
        `Active Now: ${summaryMetrics.currentlyCheckedIn}   |   Full Sessions Done: ${summaryMetrics.completedAttendance}`,
        200,
        38
      );

      // Divider Line
      doc.setDrawColor(226, 232, 240);
      doc.line(14, 42, pageWidth - 14, 42);

      // AutoTable 6-Week Matrix
      const tableHead = [
        [
          { content: '#', rowSpan: 2, styles: { valign: 'middle' } },
          { content: 'Student Name', rowSpan: 2, styles: { valign: 'middle', halign: 'left' } },
          { content: 'Index Number', rowSpan: 2, styles: { valign: 'middle', halign: 'left' } },
          { content: 'Status', rowSpan: 2, styles: { valign: 'middle' } },
          { content: 'Week 1', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Week 2', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Week 3', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Week 4', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Week 5', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Week 6', colSpan: 3, styles: { halign: 'center' } },
          { content: 'Total', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } }
        ],
        [
          'In', 'Out', 'Mk',
          'In', 'Out', 'Mk',
          'In', 'Out', 'Mk',
          'In', 'Out', 'Mk',
          'In', 'Out', 'Mk',
          'In', 'Out', 'Mk'
        ]
      ];

      const tableBody = rows.map((r, idx) => {
        const rowData: any[] = [
          idx + 1,
          `${r.student.firstName} ${r.student.lastName}`,
          r.student.indexNumber || '—',
          r.overallStatus
        ];

        for (let w = 0; w < 6; w++) {
          const wk = r.weeks[w];
          rowData.push(wk.checkInTime || '—');
          rowData.push(wk.checkOutTime || '—');
          rowData.push(
            wk.status === 'CHECKED_IN' || wk.status === 'READY_FOR_CHECKOUT'
              ? 'Pending'
              : wk.status === 'COMPLETED'
              ? String(wk.marks)
              : '0'
          );
        }

        rowData.push(r.totalMarks);
        return rowData;
      });

      autoTable(doc, {
        startY: 45,
        head: tableHead as any,
        body: tableBody,
        theme: 'grid',
        styles: {
          fontSize: 7,
          cellPadding: 1.8,
          halign: 'center',
          valign: 'middle'
        },
        headStyles: {
          fillColor: [6, 78, 59], // Emerald 900
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          lineWidth: 0.2,
          lineColor: [4, 47, 46]
        },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 35, halign: 'left', fontStyle: 'bold' },
          2: { cellWidth: 24, halign: 'left' },
          3: { cellWidth: 20, halign: 'center' },
          22: { cellWidth: 12, halign: 'center', fontStyle: 'bold', textColor: [180, 83, 9] }
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        margin: { left: 10, right: 10, top: 10, bottom: 15 },
        didDrawPage: data => {
          // Footer Page Numbers
          const str = `Page ${data.pageNumber} of ${(doc.internal as any).getNumberOfPages()}`;
          doc.setFontSize(8);
          doc.setTextColor(148, 163, 184);
          doc.text(
            str,
            pageWidth - 25,
            doc.internal.pageSize.getHeight() - 8
          );
          doc.text(
            'STS Management System — Verified School Registry',
            14,
            doc.internal.pageSize.getHeight() - 8
          );
        }
      });

      // Filename sanitization
      const cleanSchoolName = selectedSchool.name.replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `STS_Attendance_${cleanSchoolName}_Level_${selectedLevel}.pdf`;
      doc.save(filename);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      alert('Could not generate PDF. Please try again.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // LEVEL VIEW: When both School and Level are chosen, render the full 6-week matrix
  if (selectedSchool && selectedLevel) {
    return (
      <section className="space-y-6">
        {/* Navigation & Header */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <button
              type="button"
              onClick={() => setSelectedLevel('')}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" /> Back to Level Selection
            </button>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                {selectedSchool.name}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black uppercase tracking-wider">
                Level {selectedLevel}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-black text-slate-900 tracking-tight">
              Six-Week STS Attendance Matrix
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Live synchronized attendance, weekly check-in / check-out records, and marks evaluation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Sync Status indicator */}
            <div className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>Live Sync Active</span>
              <span className="text-[10px] font-normal text-emerald-600">
                ({lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })})
              </span>
            </div>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={refreshing ? 'h-4 w-4 animate-spin text-emerald-600' : 'h-4 w-4'} />
              <span>Refresh</span>
            </button>

            {/* Generate PDF Report Button */}
            <button
              type="button"
              onClick={handleGeneratePdf}
              disabled={isExportingPdf || rows.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
            >
              {isExportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Generate PDF Report</span>
            </button>
          </div>
        </div>

        {/* 5 Top Summary Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Students</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-black text-slate-900">{summaryMetrics.totalStudents}</span>
              <span className="p-2 rounded-xl bg-slate-50 text-slate-500"><Users className="w-4 h-4" /></span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Assigned to this cohort</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Checked In</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-black text-amber-600">{summaryMetrics.currentlyCheckedIn}</span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600"><Clock className="w-4 h-4" /></span>
            </div>
            <p className="text-[10px] text-amber-600 font-semibold mt-1">Currently in session</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-emerald-200/80 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Completed</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-black text-emerald-600">{summaryMetrics.completedAttendance}</span>
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="w-4 h-4" /></span>
            </div>
            <p className="text-[10px] text-emerald-600 font-semibold mt-1">Checked out & marked</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-rose-200/80 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Incomplete</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-black text-rose-600">{summaryMetrics.incompleteAttendance}</span>
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600"><AlertCircle className="w-4 h-4" /></span>
            </div>
            <p className="text-[10px] text-rose-500 font-semibold mt-1">Pending checkout / missed</p>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-amber-300 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Total Marks</span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-black text-amber-600">{summaryMetrics.totalMarksAwarded}</span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600"><Award className="w-4 h-4" /></span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Completed weeks awarded</p>
          </div>
        </div>

        {/* Search Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by student name, index number, or programme..."
              className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="text-xs font-bold text-slate-500 flex items-center gap-2">
            <span>Showing {filteredRows.length} of {rows.length} students</span>
          </div>
        </div>

        {/* Six-Week Attendance Matrix Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[1300px] text-left text-xs border-collapse">
            <thead className="bg-emerald-950 text-white text-[10px] uppercase tracking-wider select-none">
              <tr>
                <th rowSpan={2} className="p-3.5 border-r border-emerald-900/60 sticky left-0 z-20 bg-emerald-950 min-w-[220px]">
                  Student Details
                </th>
                <th rowSpan={2} className="p-3.5 border-r border-emerald-900/60 text-center min-w-[110px]">
                  Status
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/60">
                  Week 1
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/40">
                  Week 2
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/60">
                  Week 3
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/40">
                  Week 4
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/60">
                  Week 5
                </th>
                <th colSpan={3} className="p-2.5 text-center border-r border-emerald-900/60 bg-emerald-900/40">
                  Week 6
                </th>
                <th rowSpan={2} className="p-3.5 text-center bg-amber-500 text-slate-950 font-black min-w-[80px]">
                  Total
                </th>
              </tr>
              <tr className="text-[9px] text-emerald-200 bg-emerald-900/90 border-t border-emerald-900/60">
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>

                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>

                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>

                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>

                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>

                <th className="py-1.5 px-2 text-center border-r border-emerald-800">In</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Out</th>
                <th className="py-1.5 px-2 text-center border-r border-emerald-800">Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={21} className="p-12 text-center text-slate-400 font-sans">
                    No students found matching your search.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ student, weeks, totalMarks, overallStatus, latestActiveCheckInTime }) => (
                  <tr key={student.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Student Info */}
                    <td className="p-3.5 border-r border-slate-100 font-sans sticky left-0 z-10 bg-white">
                      <div className="font-bold text-slate-900 text-xs">
                        {student.firstName} {student.lastName}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        {student.indexNumber || student.studentId || '—'}
                      </div>
                      {student.programmeName && (
                        <div className="text-[9px] text-slate-400 truncate max-w-[200px]">
                          {student.programmeName}
                        </div>
                      )}
                    </td>

                    {/* Overall Status Badge */}
                    <td className="p-3.5 border-r border-slate-100 text-center font-sans">
                      {overallStatus === 'Checked In' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                          Checked In
                        </span>
                      )}
                      {overallStatus === 'Ready for Checkout' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-teal-100 text-teal-800 border border-teal-300">
                          <Clock className="w-3 h-3" />
                          Ready Out
                        </span>
                      )}
                      {overallStatus === 'Completed' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <Check className="w-3 h-3" />
                          Completed
                        </span>
                      )}
                      {overallStatus === 'Absent' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300">
                          Absent
                        </span>
                      )}
                      {overallStatus === 'Incomplete' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                          Incomplete
                        </span>
                      )}
                    </td>

                    {/* Weeks 1 through 6 */}
                    {weeks.map(wk => (
                      <React.Fragment key={wk.weekNumber}>
                        {/* Check-In Time */}
                        <td className="p-2 text-center border-r border-slate-100 text-[11px]">
                          {wk.checkInTime ? (
                            <span className="font-semibold text-emerald-700">
                              {wk.checkInTime}
                            </span>
                          ) : wk.status === 'ABSENT' ? (
                            <span className="inline-flex rounded-md bg-rose-100 px-1.5 py-0.5 text-[9px] font-black text-rose-700">ABSENT</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>

                        {/* Check-Out Time */}
                        <td className="p-2 text-center border-r border-slate-100 text-[11px]">
                          {wk.checkOutTime ? (
                            <span className="font-semibold text-emerald-700">
                              {wk.checkOutTime}
                            </span>
                          ) : wk.status === 'CHECKED_IN' || wk.status === 'READY_FOR_CHECKOUT' ? (
                            <span className="text-[10px] text-amber-600 font-bold font-sans">In Prog</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>

                        {/* Mark */}
                        <td className="p-2 text-center border-r border-slate-200 font-sans">
                          {wk.status === 'COMPLETED' ? (
                            <button
                              type="button"
                              onClick={() => openMarkEditor(wk.attendanceRecordId)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-800 hover:bg-emerald-200"
                              title="Edit marks for this completed attendance"
                            >
                              {wk.marks}
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          ) : wk.status === 'CHECKED_IN' || wk.status === 'READY_FOR_CHECKOUT' ? (
                            <span className="inline-block px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[10px]">
                              Pending
                            </span>
                          ) : wk.status === 'ABSENT' ? (
                            <span className="inline-block rounded-md bg-rose-100 px-2 py-0.5 text-rose-700 font-black text-xs">0</span>
                          ) : (
                            <span className="text-slate-400 font-mono text-xs">0</span>
                          )}
                        </td>
                      </React.Fragment>
                    ))}

                    {/* Total Marks */}
                    <td className="p-3.5 text-center bg-amber-50/50 font-black text-sm text-amber-700 font-sans">
                      {totalMarks}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {markRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
            <form onSubmit={saveAttendanceMark} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-slate-900">Edit attendance mark</h3>
                  <p className="mt-1 text-xs text-slate-500">{markRecord.studentName} · Week {markRecord.weekNumber || '—'} · {markRecord.date}</p>
                </div>
                <button type="button" onClick={() => setMarkRecord(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close mark editor">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <label htmlFor="attendance-mark-value" className="mb-1 block text-xs font-bold text-slate-700">Marks awarded</label>
              <input
                id="attendance-mark-value"
                type="number"
                min="0"
                max="2147483647"
                step="1"
                required
                autoFocus
                value={markValue}
                onChange={event => setMarkValue(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:ring-2 focus:ring-emerald-500"
              />
              {markError && <p className="mt-2 text-xs font-medium text-rose-700" role="alert">{markError}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setMarkRecord(null)} className="rounded-lg px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">Cancel</button>
                <button type="submit" disabled={isSavingMark} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                  {isSavingMark && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save mark
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    );
  }

  // SCHOOL SELECTED: Choose a level
  if (selectedSchool) {
    return (
      <section className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedSchool(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" /> Back to All Schools
        </button>

        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
              Attendance Roster
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-black text-slate-900 tracking-tight">{selectedSchool.name}</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Select a study level to view the complete six-week STS attendance matrix and marks evaluation.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {LEVELS.map(level => {
            const count = students.filter(
              s => s.assignedSchoolId === selectedSchool.id && Number(s.level) === level
            ).length;

            return (
              <button
                type="button"
                key={level}
                onClick={() => setSelectedLevel(level)}
                className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-emerald-500 hover:bg-emerald-50/50 hover:shadow-md active:scale-95"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-xl bg-emerald-100/70 p-3 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <Users className="h-5 w-5" />
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    STS
                  </span>
                </div>
                <p className="mt-4 text-xl font-black text-slate-900 group-hover:text-emerald-900 transition-colors">
                  Level {level}
                </p>
                <p className="mt-1 text-xs text-slate-500">{count} assigned students</p>
                <p className="mt-3 text-[11px] font-bold text-emerald-700 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span>Open 6-Week Matrix</span>
                  <span>→</span>
                </p>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // ROOT VIEW: Select a School
  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
            Attendance Administration
          </span>
          <h1 className="mt-1.5 text-2xl font-black text-slate-900 tracking-tight">STS Attendance Management</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Choose an assigned school to inspect live student check-ins, six-week history, and generate PDF reports.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={refreshing ? 'h-4 w-4 animate-spin text-emerald-600' : 'h-4 w-4'} />
          <span>Refresh All</span>
        </button>
      </div>

      {message && <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{message}</p>}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-14 text-xs font-bold text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
          <span>Loading STS schools and live attendance records...</span>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {schools.map(school => {
            const assignedCount = students.filter(s => s.assignedSchoolId === school.id).length;
            const activeNow = attendance.filter(
              r => r.schoolId === school.id && r.status === 'INCOMPLETE'
            ).length;

            return (
              <button
                type="button"
                key={school.id}
                onClick={() => setSelectedSchool(school)}
                className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-emerald-500 hover:shadow-md active:scale-95"
              >
                <div className="flex items-start justify-between">
                  <span className="rounded-xl bg-emerald-50 p-3 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <SchoolIcon className="h-6 w-6" />
                  </span>
                  {activeNow > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black border border-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                      {activeNow} Active Check-in{activeNow > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <h2 className="mt-4 text-lg font-black text-slate-900 group-hover:text-emerald-900 transition-colors">
                  {school.name}
                </h2>
                <p className="mt-1 text-xs text-slate-500 font-medium">
                  {assignedCount} total students assigned • {school.district || 'District N/A'}
                </p>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-700">Open Attendance Roster</span>
                  <span className="text-slate-400 group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
