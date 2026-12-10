import React from 'react';
import { AttendanceRecord, User } from '../../types';

type AttendanceSheetPrintProps = { user: User; history: AttendanceRecord[]; onClose: () => void };

export const AttendanceSheetPrint: React.FC<AttendanceSheetPrintProps> = ({ user, history, onClose }) => {
  const weeks = Array.from({ length: 6 }, (_, index) => index + 1);
  const records = history.filter(record => record.studentId === user.id && record.schoolId === user.assignedSchoolId);

  return <div className="print-sheet-overlay fixed inset-0 z-[100] overflow-auto bg-slate-900/70 p-4">
    <div className="print-sheet mx-auto max-w-[210mm] bg-white p-[14mm] text-slate-900 shadow-xl">
      <div className="mb-5 flex items-start justify-between border-b-2 border-slate-900 pb-4">
        <div>
          <h1 className="text-xl font-black uppercase">FOSCO Out Programme Attendance Sheet</h1>
          <p className="mt-1 text-sm font-semibold">Knowledge • Discipline • Service</p>
          <p className="mt-1 text-xs font-medium text-slate-600">Official student attendance record</p>
        </div>
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-slate-50 p-2 text-center">
          <img src="/logo.png" alt="FOSCO logo" className="h-full w-full object-contain" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 border border-slate-900 p-3 text-sm"><p><strong>Full name:</strong> {user.firstName} {user.middleName || ''} {user.lastName}</p><p><strong>Index number:</strong> {user.indexNumber || ''}</p><p><strong>Programme:</strong> {user.programmeName || ''}</p><p><strong>Level:</strong> {user.level || ''}</p><p className="col-span-2"><strong>Assigned school:</strong> {user.assignedSchoolName || ''}</p></div>
      <table className="mt-6 w-full border-collapse border border-slate-900 text-sm"><thead><tr><th className="border border-slate-900 p-3 text-left">STS Week</th><th className="border border-slate-900 p-3 text-left">Arrival</th><th className="border border-slate-900 p-3 text-left">Departure</th></tr></thead><tbody>{weeks.map(week => { const record = records[week - 1]; return <tr key={week} className="h-16"><td className="border border-slate-900 p-3 font-bold">Week {week}</td><td className="border border-slate-900 p-3">{record?.time || '________________________'}</td><td className="border border-slate-900 p-3">________________________</td></tr>; })}</tbody></table>
      <div className="mt-8 min-h-28 border-b border-slate-900 pb-3 text-sm"><strong>STS Coordinator Statement:</strong></div>
      <div className="mt-8 space-y-5 text-sm"><p className="font-bold">Verified by STS Coordinator</p><p>Name: ______________________________________________</p><p>Signature: ___________________________________________</p><p>Date: _______________________________________________</p></div>
      <div className="no-print mt-8 flex justify-end gap-3"><button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold">Close</button><button onClick={() => window.print()} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white">Print</button></div>
    </div>
    <style>{`@media print { body * { visibility: hidden !important; } .print-sheet-overlay, .print-sheet-overlay * { visibility: visible !important; } .print-sheet-overlay { position: static !important; padding: 0 !important; background: white !important; } .print-sheet { max-width: none !important; min-height: 267mm; box-shadow: none !important; } .no-print { display: none !important; } @page { size: A4; margin: 0; } }`}</style>
  </div>;
};
