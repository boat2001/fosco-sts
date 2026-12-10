import React, { useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import type { AttendanceRecord } from '../../types';

export interface AttendanceConfirmation {
  action: 'CHECK-IN' | 'CHECK-OUT';
  stsCode: string;
  student: {
    fullName: string;
    indexNumber: string;
    schoolName: string;
    programmeName: string;
    profilePhotoUrl: string;
  };
  record: AttendanceRecord;
}

export function isAttendanceConfirmation(
  value: unknown,
  expectedAction: AttendanceConfirmation['action'],
  studentId: string
): value is AttendanceConfirmation {
  if (!value || typeof value !== 'object') return false;
  const confirmation = value as Partial<AttendanceConfirmation>;
  const recordedAt = expectedAction === 'CHECK-IN'
    ? confirmation.record?.checkInTimestamp || confirmation.record?.timestamp
    : confirmation.record?.checkOutTimestamp;

  return confirmation.action === expectedAction &&
    confirmation.record?.studentId === studentId &&
    typeof recordedAt === 'string' && Number.isFinite(Date.parse(recordedAt)) &&
    Boolean(confirmation.stsCode?.trim()) &&
    Boolean(confirmation.student?.fullName?.trim()) &&
    Boolean(confirmation.student?.schoolName?.trim());
}

interface AttendanceConfirmationSlipProps {
  confirmation: AttendanceConfirmation;
  onClose: () => void;
}

export const AttendanceConfirmationSlip: React.FC<AttendanceConfirmationSlipProps> = ({ confirmation, onClose }) => {
  const [photoFailed, setPhotoFailed] = useState(false);
  const isCheckIn = confirmation.action === 'CHECK-IN';
  const recordedAt = isCheckIn
    ? confirmation.record.checkInTimestamp || confirmation.record.timestamp
    : confirmation.record.checkOutTimestamp;
  const timestampLabel = recordedAt
    ? new Intl.DateTimeFormat('en-GH', {
      timeZone: 'Africa/Accra',
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(recordedAt))
    : '';
  const initials = confirmation.student.fullName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="attendance-confirmation-title" className="w-full bg-white text-slate-900">
      <header className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 px-5 py-7 text-center text-white sm:px-8">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-100">
          <ShieldCheck className="h-4 w-4" /> FOSCO · STS Attendance
        </div>
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-950/30 ring-4 ring-white/15">
          <Check className="h-9 w-9" strokeWidth={3} />
        </div>
        <h1 id="attendance-confirmation-title" className="text-2xl font-extrabold sm:text-3xl">
          {isCheckIn ? 'Check-In Successful!' : 'Check-Out Successful!'}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-emerald-50/90">
          {isCheckIn
            ? 'Your STS check-in has been successfully recorded.'
            : 'Your STS check-out has been successfully recorded.'}
        </p>
      </header>

      <main className="space-y-4 bg-slate-50 px-4 py-5 sm:px-7">
        <section aria-label="Student attendance details" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-col items-center border-b border-slate-100 pb-4 text-center">
            <div className="mb-3 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-[3px] border-emerald-500 bg-emerald-50 text-lg font-extrabold text-emerald-800">
              {confirmation.student.profilePhotoUrl && !photoFailed
                ? <img
                  src={confirmation.student.profilePhotoUrl}
                  alt={`${confirmation.student.fullName} profile`}
                  className="h-full w-full object-cover"
                  onError={() => setPhotoFailed(true)}
                />
                : initials || <ShieldCheck className="h-8 w-8" />}
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Student attendance record</p>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900">{confirmation.student.fullName}</h2>
          </div>

          <dl className="divide-y divide-slate-100">
            <InfoRow label="Index Number" value={confirmation.student.indexNumber || 'Not on file'} />
            <InfoRow label="School" value={confirmation.student.schoolName} />
            <InfoRow label="Programme" value={confirmation.student.programmeName || 'Not on file'} />
            <InfoRow label="STS Code" value={confirmation.stsCode} />
            <InfoRow label="Attendance action" value={isCheckIn ? 'Check-In' : 'Check-Out'} emphasized />
            <InfoRow label={isCheckIn ? 'Check-in time' : 'Check-out time'} value={timestampLabel} emphasized />
          </dl>
        </section>

        <section aria-labelledby="attendance-it-help" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 id="attendance-it-help" className="text-base font-extrabold text-slate-900">Need Help?</h2>
          <p className="mt-1 text-sm leading-5 text-slate-600">
            Having problems with your attendance, account or STS? Contact your STS Coordinator at Foso College of Education for assistance.
          </p>
        </section>

        <div className="space-y-3 pb-1 text-center">
          <p className="text-xs font-medium text-slate-500">You may close this page</p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Done
          </button>
        </div>
      </main>
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string; emphasized?: boolean }> = ({ label, value, emphasized }) => (
  <div className="grid grid-cols-[minmax(7rem,0.8fr)_minmax(0,1.2fr)] gap-3 py-2.5 text-sm">
    <dt className="font-medium text-slate-500">{label}</dt>
    <dd className={`break-words text-right font-semibold ${emphasized ? 'text-emerald-800' : 'text-slate-900'}`}>{value}</dd>
  </div>
);