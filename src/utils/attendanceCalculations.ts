import type { AttendanceRecord } from '../types';

export type NormalizedAttendanceStatus = 'PRESENT' | 'INCOMPLETE' | 'ABSENT' | 'UNMARKED';

export const OFFICIAL_SESSION_WEEKS = [1, 2, 3, 4, 5, 6] as const;

export interface StudentAttendanceSummary {
  totalScheduledSessions: number;
  completedSessions: number;
  presentSessions: number;
  absentSessions: number;
  attendanceRate: number;
  totalMarks: number;
}

export function getOfficialSessionWeeks(): number[] {
  return [...OFFICIAL_SESSION_WEEKS];
}

export function getSessionIdForWeek(cohortId: string, weekNumber: number): string {
  const safeCohortId = String(cohortId || 'cohort').trim() || 'cohort';
  return `${safeCohortId}_week_${weekNumber}`;
}

export function getAttendanceRecordForWeek<T extends { week_number?: number | string | null }>(records: T[], weekNumber: number): T | undefined {
  return records.find(record => Number(record.week_number) === weekNumber);
}

export function normalizeAttendanceStatus(value: unknown): NormalizedAttendanceStatus {
  const raw = String(value ?? '').trim().toUpperCase();
  if (!raw) return 'UNMARKED';

  switch (raw) {
    case 'PRESENT':
    case 'COMPLETED':
    case 'CHECKED_OUT':
      return 'PRESENT';
    case 'INCOMPLETE':
    case 'CHECKED_IN':
    case 'LATE':
    case 'READY_FOR_CHECKOUT':
      return 'INCOMPLETE';
    case 'ABSENT':
    case 'EXPIRED':
      return 'ABSENT';
    case 'UNMARKED':
    case 'PENDING':
    case 'NOT_SCHEDULED':
    case 'REJECTED':
    case 'NULL':
    case 'UNDEFINED':
      return 'UNMARKED';
    default:
      return 'UNMARKED';
  }
}

export function getAttendanceStatus(record: Pick<AttendanceRecord, 'status'> | null | undefined): NormalizedAttendanceStatus {
  if (!record) return 'UNMARKED';
  return normalizeAttendanceStatus(record.status);
}

export function assignLegacyAttendanceWeeks<T extends Pick<AttendanceRecord, 'date' | 'weekNumber'>>(records: T[]): Array<T & { weekNumber?: number }> {
  const weekByDate = new Map<string, number>();
  const usedWeeks = new Set<number>();

  for (const record of records) {
    const weekNumber = Number(record.weekNumber);
    if (!record.date || !Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6) continue;
    weekByDate.set(record.date, weekNumber);
    usedWeeks.add(weekNumber);
  }

  const legacyDates = [...new Set(records
    .filter(record => !record.weekNumber && record.date)
    .map(record => record.date))].sort();

  for (const date of legacyDates) {
    if (weekByDate.has(date)) continue;
    let nextWeek = 1;
    while (usedWeeks.has(nextWeek) && nextWeek <= 6) nextWeek += 1;
    if (nextWeek > 6) break;
    weekByDate.set(date, nextWeek);
    usedWeeks.add(nextWeek);
  }

  return records.map(record => ({
    ...record,
    weekNumber: record.weekNumber || weekByDate.get(record.date)
  }));
}

function getRecordTimestampValue(record: { timestamp?: string; date?: string; createdAt?: string; updatedAt?: string } | null | undefined): number {
  if (!record) return 0;
  const candidates = [record.timestamp, record.updatedAt, record.createdAt, record.date];
  for (const value of candidates) {
    if (!value) continue;
    const parsed = Date.parse(String(value));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function chooseLatestWeekRecord<T extends { studentId?: string; weekNumber?: number; timestamp?: string; date?: string; createdAt?: string; updatedAt?: string }>(records: T[], studentId?: string): Map<number, T> {
  const byWeek = new Map<number, T>();
  for (const record of records) {
    if (!record) continue;
    if (studentId && String(record.studentId || '') !== String(studentId)) continue;
    const weekNumber = Number(record.weekNumber ?? 0);
    if (!weekNumber) continue;
    const existing = byWeek.get(weekNumber);
    if (!existing || getRecordTimestampValue(record) >= getRecordTimestampValue(existing)) {
      byWeek.set(weekNumber, record);
    }
  }
  return byWeek;
}

export function calculateMarkedSessions(records: Array<Pick<AttendanceRecord, 'status'>>): number {
  return records.filter(record => normalizeAttendanceStatus(record.status) !== 'UNMARKED').length;
}

export function countUnlockedSessionWeeks(settings: Array<{
  weekNumber?: number | string | null;
  activeWeek?: number | string | null;
  isUnlocked?: boolean;
  enabled?: boolean;
}>): number {
  const unlockedWeeks = new Set<number>();
  for (const setting of settings) {
    if (!(setting.isUnlocked ?? Boolean(setting.enabled))) continue;
    const weekNumber = Number(setting.weekNumber ?? setting.activeWeek);
    if (Number.isInteger(weekNumber) && weekNumber >= 1 && weekNumber <= 6) {
      unlockedWeeks.add(weekNumber);
    }
  }
  return unlockedWeeks.size;
}

export function calculateAttendanceMarks(records: Array<Pick<AttendanceRecord, 'status' | 'marksAwarded' | 'marksAvailable'>>): number {
  return records.reduce((total, record) => {
    const status = normalizeAttendanceStatus(record.status);
    if (status === 'PRESENT') {
      const markValue = Number(record.marksAwarded ?? record.marksAvailable ?? 1);
      return total + markValue;
    }
    if (status === 'INCOMPLETE') {
      return total + Number(record.marksAwarded ?? 0);
    }
    return total;
  }, 0);
}

export function calculateStudentAttendance(
  studentId: string,
  cohortId: string,
  records: Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>>,
  currentWeek = 0
): StudentAttendanceSummary {
  const weekLimit = Number.isFinite(currentWeek) ? Math.max(0, Number(currentWeek)) : 0;
  const explicitWeeks = Array.from(new Set(
    records
      .filter(record => record && String(record.studentId || '') === String(studentId))
      .map(record => Number(record.weekNumber ?? 0))
      .filter((weekNumber): weekNumber is number => Number.isFinite(weekNumber) && weekNumber > 0)
  )).sort((a, b) => a - b);

  const scheduledWeeks = weekLimit > 0
    ? getOfficialSessionWeeks().filter(weekNumber => weekNumber <= weekLimit)
    : explicitWeeks;

  if (scheduledWeeks.length === 0) {
    return {
      totalScheduledSessions: 0,
      completedSessions: 0,
      presentSessions: 0,
      absentSessions: 0,
      attendanceRate: 0,
      totalMarks: 0
    };
  }

  const byWeek = new Map<number, any>();
  const latestByWeek = chooseLatestWeekRecord(records, studentId);
  for (const [weekNumber, record] of latestByWeek.entries()) {
    byWeek.set(weekNumber, record);
  }

  let presentSessions = 0;
  let absentSessions = 0;
  let totalMarks = 0;

  for (const weekNumber of scheduledWeeks) {
    const record = byWeek.get(weekNumber);
    const status = normalizeAttendanceStatus(record?.status ?? 'PENDING');
    const effectiveStatus = status === 'PRESENT' || status === 'INCOMPLETE' ? 'PRESENT' : status;
    if (effectiveStatus === 'PRESENT') {
      presentSessions += 1;
      totalMarks += Number(record?.marksAwarded ?? record?.marksAvailable ?? 1);
    } else if (effectiveStatus === 'ABSENT') {
      absentSessions += 1;
    }
  }

  const totalScheduledSessions = scheduledWeeks.length;
  const attendanceRate = totalScheduledSessions > 0
    ? Number(((presentSessions / totalScheduledSessions) * 100).toFixed(1))
    : 0;

  return {
    totalScheduledSessions,
    completedSessions: totalScheduledSessions,
    presentSessions,
    absentSessions,
    attendanceRate,
    totalMarks
  };
}

export function getEffectiveAttendanceStatus(value: unknown): 'PRESENT' | 'ABSENT' | 'UNMARKED' {
  const normalized = normalizeAttendanceStatus(value);
  if (normalized === 'PRESENT' || normalized === 'INCOMPLETE') return 'PRESENT';
  if (normalized === 'ABSENT') return 'ABSENT';
  return 'UNMARKED';
}

export function finalizeAttendanceSession(
  records: Array<Pick<AttendanceRecord, 'id' | 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable' | 'timestamp'>>,
  eligibleStudents: Array<{ id: string }>,
  weekNumber: number,
  cohortId = 'cohort'
): { records: Array<Pick<AttendanceRecord, 'id' | 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable' | 'timestamp'>>; presentCount: number; absentCount: number; markedAbsentCount: number } {
  const effectiveRecords = [...records];
  const coercedWeek = Number(weekNumber || 0);
  const eligibleIds = new Set((eligibleStudents || []).map(student => String(student.id)));
  const byStudentWeek = new Map<string, typeof effectiveRecords[number]>();

  for (const record of effectiveRecords) {
    if (!record || !record.studentId) continue;
    const recordWeek = Number(record.weekNumber ?? 0);
    if (!recordWeek || recordWeek !== coercedWeek) continue;
    const key = `${String(record.studentId)}::${recordWeek}`;
    const existing = byStudentWeek.get(key);
    if (!existing || (record.timestamp || '').localeCompare(existing.timestamp || '') > 0) {
      byStudentWeek.set(key, record as any);
    }
  }

  const resolved = [...effectiveRecords];
  let markedAbsentCount = 0;
  for (const studentId of eligibleIds) {
    const key = `${studentId}::${coercedWeek}`;
    const existing = byStudentWeek.get(key) || null;
    if (existing && getEffectiveAttendanceStatus(existing.status) === 'PRESENT') continue;
    if (existing && getEffectiveAttendanceStatus(existing.status) === 'ABSENT') continue;
    const absentRecord = {
      id: existing?.id || `att-finalized-${String(studentId)}-wk${coercedWeek}-${Date.now()}`,
      studentId,
      cohortId,
      sessionId: getSessionIdForWeek(cohortId, coercedWeek),
      weekNumber: coercedWeek,
      status: 'ABSENT',
      marksAwarded: 0,
      marksAvailable: 1,
      timestamp: new Date().toISOString()
    } as any;
    markedAbsentCount++;

    const existingIndex = resolved.findIndex(item => String(item.studentId) === String(studentId) && Number(item.weekNumber ?? 0) === coercedWeek);
    if (existingIndex >= 0) {
      resolved[existingIndex] = { ...resolved[existingIndex], ...absentRecord, status: 'ABSENT', marksAwarded: 0 };
    } else {
      resolved.push(absentRecord);
    }
  }

  const deduped = new Map<string, any>();
  for (const record of resolved) {
    if (!record || !record.studentId || !record.weekNumber) continue;
    const key = `${String(record.studentId)}::${Number(record.weekNumber)}`;
    const existing = deduped.get(key);
    if (!existing || (record.timestamp || '').localeCompare(existing.timestamp || '') > 0) {
      const isInProgress = ['INCOMPLETE', 'CHECKED_IN'].includes(String(record.status || '').toUpperCase());
      deduped.set(key, {
        ...record,
        cohortId: record.cohortId || cohortId,
        sessionId: record.sessionId || getSessionIdForWeek(cohortId, Number(record.weekNumber)),
        status: isInProgress ? record.status : getEffectiveAttendanceStatus(record.status) === 'PRESENT' ? 'PRESENT' : 'ABSENT',
        marksAwarded: Number(record.marksAwarded ?? (!isInProgress && getEffectiveAttendanceStatus(record.status) === 'PRESENT' ? 1 : 0))
      });
    }
  }

  const finalRecords = Array.from(deduped.values());
  const presentCount = finalRecords.filter(record => Number(record.weekNumber ?? 0) === coercedWeek && getEffectiveAttendanceStatus(record.status) === 'PRESENT').length;
  const absentCount = finalRecords.filter(record => Number(record.weekNumber ?? 0) === coercedWeek && getEffectiveAttendanceStatus(record.status) === 'ABSENT').length;
  return {
    records: finalRecords,
    presentCount,
    absentCount,
    markedAbsentCount
  };
}

export function summarizeCohortAttendance(
  cohortId: string,
  records: Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>>,
  currentWeek = 1
): { totalStudents: number; presentStudents: number; absentStudents: number; attendanceRate: number; totalMarks: number } {
  const studentIds = Array.from(new Set(
    records
      .filter(record => String(record.cohortId || '') === String(cohortId) || !record.cohortId)
      .map(record => String(record.studentId || ''))
      .filter(Boolean)
  ));

  let presentStudents = 0;
  let absentStudents = 0;
  let totalMarks = 0;

  for (const studentId of studentIds) {
    const studentRecords = records.filter(record => String(record.studentId) === studentId);
    const latestByWeek = chooseLatestWeekRecord(studentRecords);
    const lastWeekRecords = Array.from(latestByWeek.values()).filter(record => {
      const weekNumber = Number(record.weekNumber ?? 0);
      return weekNumber > 0 && weekNumber <= Math.max(1, Number(currentWeek || 1));
    });

    const hasPresent = lastWeekRecords.some(record => getEffectiveAttendanceStatus(record.status) === 'PRESENT');
    const hasAbsent = lastWeekRecords.some(record => getEffectiveAttendanceStatus(record.status) === 'ABSENT');

    if (hasPresent) {
      presentStudents += 1;
    } else if (hasAbsent) {
      absentStudents += 1;
    }

    lastWeekRecords
      .filter(record => getEffectiveAttendanceStatus(record.status) === 'PRESENT')
      .forEach(record => {
        totalMarks += Number(record.marksAwarded ?? record.marksAvailable ?? 1);
      });
  }

  const totalStudents = studentIds.length;
  const attendanceRate = totalStudents > 0 ? Number(((presentStudents / totalStudents) * 100).toFixed(1)) : 0;

  return {
    totalStudents,
    presentStudents,
    absentStudents,
    attendanceRate,
    totalMarks
  };
}

export function normalizeStudentAttendance(
  studentId: string,
  cohortId: string,
  records: Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>>,
  currentWeek = 1
): Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>> {
  const byWeek = new Map<number, any>();
  const latestByWeek = chooseLatestWeekRecord(records, studentId);
  for (const [weekNumber, record] of latestByWeek.entries()) {
    byWeek.set(weekNumber, record);
  }

  return getOfficialSessionWeeks().map(weekNumber => {
    const existing = byWeek.get(weekNumber);
    if (existing) {
      const normalizedStatus = normalizeAttendanceStatus(existing.status);
      const effectiveStatus = normalizedStatus === 'UNMARKED' ? 'PENDING' : (normalizedStatus === 'PRESENT' || normalizedStatus === 'INCOMPLETE' ? 'PRESENT' : normalizedStatus);
      return {
        ...existing,
        studentId,
        cohortId: existing.cohortId || cohortId,
        sessionId: existing.sessionId || getSessionIdForWeek(cohortId, weekNumber),
        weekNumber,
        status: effectiveStatus,
        marksAwarded: Number(existing.marksAwarded ?? 0),
        marksAvailable: Number(existing.marksAvailable ?? 1)
      };
    }

    return {
      studentId,
      cohortId,
      sessionId: getSessionIdForWeek(cohortId, weekNumber),
      weekNumber,
      status: 'PENDING',
      marksAwarded: 0,
      marksAvailable: 1
    };
  });
}

export function normalizeCohortAttendance(
  cohortId: string,
  records: Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>>,
  currentWeek = 1
): Array<Pick<AttendanceRecord, 'studentId' | 'cohortId' | 'sessionId' | 'weekNumber' | 'status' | 'marksAwarded' | 'marksAvailable'>> {
  const byStudent = new Map<string, any[]>();

  for (const record of records) {
    if (!record || !record.studentId) continue;
    const studentId = String(record.studentId);
    const collated = byStudent.get(studentId) || [];
    collated.push(record);
    byStudent.set(studentId, collated);
  }

  const studentIds = Array.from(byStudent.keys());
  if (studentIds.length === 0) {
    return [];
  }

  return studentIds.flatMap(studentId => {
    const studentRecords = byStudent.get(studentId) || [];
    const attachmentByWeek = chooseLatestWeekRecord(studentRecords);

    return getOfficialSessionWeeks().map(weekNumber => {
      const existing = attachmentByWeek.get(weekNumber);
      if (existing) {
        const normalizedStatus = normalizeAttendanceStatus(existing.status);
        const effectiveStatus = normalizedStatus === 'UNMARKED' ? 'PENDING' : (normalizedStatus === 'PRESENT' || normalizedStatus === 'INCOMPLETE' ? 'PRESENT' : normalizedStatus);
        return {
          ...existing,
          studentId,
          cohortId: existing.cohortId || cohortId,
          sessionId: existing.sessionId || getSessionIdForWeek(cohortId, weekNumber),
          weekNumber,
          status: effectiveStatus,
          marksAwarded: Number(existing.marksAwarded ?? 0),
          marksAvailable: Number(existing.marksAvailable ?? 1)
        };
      }

      return {
        studentId,
        cohortId,
        sessionId: getSessionIdForWeek(cohortId, weekNumber),
        weekNumber,
        status: 'PENDING',
        marksAwarded: 0,
        marksAvailable: 1
      };
    });
  });
}

export function getAttendanceProgress(records: AttendanceRecord[]) {
  return [1, 2, 3, 4, 5, 6].map(weekNumber => {
    const latestRecord = chooseLatestWeekRecord(records);
    const record = latestRecord.get(weekNumber) ?? null;
    const status = getAttendanceStatus(record);
    return {
      weekNumber,
      status,
      isMarked: status !== 'UNMARKED',
      isPresent: status === 'PRESENT',
      isIncomplete: status === 'INCOMPLETE',
      isAbsent: status === 'ABSENT',
      marks: status === 'PRESENT' ? Number(record?.marksAwarded ?? record?.marksAvailable ?? 1) : 0
    };
  });
}

