/**
 * STS Management System
 * Comprehensive Reporting & CSV/PDF Export Engine
 */

import React, { useState, useEffect } from 'react';
import { School, Department, Programme, AttendanceRecord } from '../../types';
import {
  FileText,
  Download,
  Printer,
  Filter,
  Calendar,
  School as SchoolIcon,
  CheckCircle2,
  Table,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const ReportsModule: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);

  // Filter States
  const [selectedSchool, setSelectedSchool] = useState<string>('ALL');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('ALL');
  const [selectedProgramme, setSelectedProgramme] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('2026-07-01');
  const [endDate, setEndDate] = useState<string>('2026-07-31');

  useEffect(() => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    fetch('/api/schools', { headers })
      .then(res => res.json())
      .then(data => setSchools(data.schools || []));

    fetch('/api/departments-programmes', { headers })
      .then(res => res.json())
      .then(data => {
        setDepartments(data.departments || []);
        setProgrammes(data.programmes || []);
      });

    fetch('/api/attendance/history', { headers })
      .then(res => res.json())
      .then(data => setAttendance(data.history || []));
  }, [token]);

  // Filter Logic
  const filteredRecords = attendance.filter(r => {
    const matchesSchool = selectedSchool === 'ALL' || r.schoolId === selectedSchool;
    const matchesDate = r.date >= startDate && r.date <= endDate;
    return matchesSchool && matchesDate;
  });

  const exportToCSV = () => {
    const headers = ['Record ID', 'Student Name', 'School Name', 'Date', 'Time', 'GPS Distance (m)', 'Face Match (%)', 'Marks', 'Status'];
    const rows = filteredRecords.map(r => [
      r.id,
      `"${r.studentName}"`,
      `"${r.schoolName}"`,
      r.date,
      r.time,
      r.distanceMeters,
      `${r.faceMatchScore}%`,
      r.marksAwarded,
      r.status
    ]);

    const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `STS_Attendance_Report_${startDate}_to_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <FileText className="w-6 h-6 text-emerald-600" />
            Executive Reports &amp; Data Export Engine
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Filter attendance audit logs and export official CSV &amp; Printable PDF reports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportToCSV}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-xs flex items-center gap-2 transition-all"
          >
            <Download className="w-4 h-4" />
            Export CSV / Excel
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-lg transition-all flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
        </div>
      </div>

      {/* Filter Panel */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
          <Filter className="w-4 h-4 text-emerald-600" />
          Filter Parameters
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-700 font-bold mb-1">School Out-Post</label>
            <select
              value={selectedSchool}
              onChange={e => setSelectedSchool(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="ALL">All Schools ({schools.length})</option>
              {schools.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1">Department</label>
            <select
              value={selectedDepartment}
              onChange={e => setSelectedDepartment(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="ALL">All Departments</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium text-slate-700"
            />
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium text-slate-700"
            />
          </div>
        </div>
      </div>

      {/* Report Preview Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-4 bg-slate-50/50 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">
            Report Preview ({filteredRecords.length} Records)
          </span>
          <span className="text-xs font-mono font-semibold text-emerald-700">
            Total Marks Awarded: {filteredRecords.reduce((sum, r) => sum + r.marksAwarded, 0)} Pts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="p-3">Student</th>
                <th className="p-3">School Out-Post</th>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">GPS Distance</th>
                <th className="p-3">Face Score</th>
                <th className="p-3">Mark</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map(r => (
                <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="p-3 font-bold text-slate-900">{r.studentName}</td>
                  <td className="p-3 text-slate-800">{r.schoolName}</td>
                  <td className="p-3 font-mono text-slate-600">{r.date} ({r.time})</td>
                  <td className="p-3 font-mono text-emerald-700">{r.distanceMeters}m</td>
                  <td className="p-3 font-mono text-emerald-700 font-bold">{r.faceMatchScore}%</td>
                  <td className="p-3 font-bold text-amber-600">+{r.marksAwarded} Pt</td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[10px]">
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
