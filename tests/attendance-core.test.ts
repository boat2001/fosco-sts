import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getOfficialSessionWeeks,
  getSessionIdForWeek,
  normalizeStudentAttendance,
  normalizeCohortAttendance,
  calculateAttendanceMarks,
  calculateMarkedSessions,
  countUnlockedSessionWeeks,
  calculateStudentAttendance,
  assignLegacyAttendanceWeeks,
  getAttendanceRecordForWeek,
  finalizeAttendanceSession,
  summarizeCohortAttendance,
  normalizeAttendanceStatus
} from '../src/utils/attendanceCalculations';
import { computeCheckinWindowStatus, selectRelevantCheckinSettings } from '../src/utils/scheduleTiming';
import { isUnfinishedZeroMarkAttendance, resolveStudentSessionView, shouldResetAttendanceForScheduleUpdate } from '../src/utils/studentSessionState';
import { getSchoolRadiusMeters, isWithinAttendanceRadius, normalizeAttendanceRadiusMeters } from '../src/utils/geofence';
import { buildStudentSchoolAssignmentUpdate } from '../src/server/supabaseStore';

describe('STS six-week attendance model', () => {
  it('uses the official six-session cohort schedule', () => {
    assert.deepEqual(getOfficialSessionWeeks(), [1, 2, 3, 4, 5, 6]);
    assert.equal(getSessionIdForWeek('cohort_001', 3), 'cohort_001_week_3');
  });

  it('counts newly unlocked session weeks immediately without counting duplicate or locked weeks', () => {
    assert.equal(countUnlockedSessionWeeks([{ weekNumber: 1, isUnlocked: true }]), 1);
    assert.equal(countUnlockedSessionWeeks([
      { weekNumber: 1, isUnlocked: true },
      { weekNumber: 1, isUnlocked: true },
      { weekNumber: 2, isUnlocked: true },
      { weekNumber: 3, isUnlocked: false, enabled: false }
    ]), 2);
  });

  it('applies each school attendance radius independently and defaults invalid values', () => {
    assert.equal(isWithinAttendanceRadius(120, 150), true);
    assert.equal(isWithinAttendanceRadius(120, 100), false);
    assert.equal(normalizeAttendanceRadiusMeters(null), 100);
    assert.equal(isWithinAttendanceRadius(120, null), false);

    const schoolA = { attendanceRadiusMeters: 150 };
    const schoolB = { attendanceRadiusMeters: 300 };
    assert.equal(getSchoolRadiusMeters(schoolA), 150);
    assert.equal(getSchoolRadiusMeters(schoolB), 300);
    assert.equal(getSchoolRadiusMeters(null), 100);
    assert.equal(isWithinAttendanceRadius(220, schoolA.attendanceRadiusMeters), false);
    assert.equal(isWithinAttendanceRadius(220, schoolB.attendanceRadiusMeters), true);
  });

  it('builds a valid student approval payload without unsupported supervisor columns', () => {
    const payload = buildStudentSchoolAssignmentUpdate({
      assignedSchoolId: 'sch-7',
      assignedSchoolName: 'Green Valley School',
      pendingReassignment: false,
      status: 'APPROVED'
    });

    assert.deepEqual(payload, {
      assigned_school_id: 'sch-7',
      assigned_school_name: 'Green Valley School',
      pending_reassignment: false,
      status: 'APPROVED'
    });
    assert.equal(Object.prototype.hasOwnProperty.call(payload, 'assigned_supervisor_name'), false);
  });

  it('does not create fake ABSENT weeks for un-scheduled sessions', () => {
    const records = [
      { id: 'r1', studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { id: 'r2', studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'ABSENT', marksAwarded: 0 }
    ] as any;

    const normalized = normalizeStudentAttendance('s1', 'cohort_001', records, 2);
    assert.equal(normalized.length, 6);
    const weeks = Object.fromEntries(normalized.map(item => [item.weekNumber, item.status]));
    assert.equal(weeks[1], 'PRESENT');
    assert.equal(weeks[2], 'ABSENT');
    assert.equal(weeks[3], 'PENDING');
    assert.equal(weeks[4], 'PENDING');
    assert.equal(weeks[5], 'PENDING');
    assert.equal(weeks[6], 'PENDING');
  });

  it('calculates attendance totals from real records without defaulting missing weeks to absent', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_4', weekNumber: 4, status: 'ABSENT', marksAwarded: 0 }
    ] as any;

    const summary = calculateStudentAttendance('s1', 'cohort_001', records, 4);
    assert.equal(summary.totalScheduledSessions, 4);
    assert.equal(summary.presentSessions, 3);
    assert.equal(summary.absentSessions, 1);
    assert.equal(summary.attendanceRate, 75);
    assert.equal(summary.totalMarks, 3);
  });

  it('returns no active session when the admin has not scheduled one', () => {
    const status = computeCheckinWindowStatus(null);
    assert.equal(status.open, false);
    assert.equal(status.state, 'DISABLED');
    assert.match(status.message, /No check-in schedule/i);
  });

  it('shows an unlocked but unscheduled week without starting its timer', () => {
    const now = new Date('2026-10-06T08:00:00.000Z');
    const settings = {
      id: 'chk-lvl-100-week-3',
      level: 100,
      weekNumber: 3,
      isUnlocked: true,
      enabled: false,
      weekday: 'Tuesday',
      startTime: '09:00',
      durationMinutes: 30,
      activeWeek: 3,
      updatedAt: now.toISOString()
    } as any;
    const status = computeCheckinWindowStatus(settings, now);
    const view = resolveStudentSessionView({
      checkinStatus: status,
      history: [],
      secureNowMs: now.getTime()
    });

    assert.equal(status.state, 'DISABLED');
    assert.equal(view.uiState, 'NEXT_NOT_SCHEDULED');
    assert.equal(view.focusWeek, 3);
  });

  it('uses the persisted schedule date instead of recurring weekday defaults', () => {
    const settings = {
      id: 'week-3',
      enabled: true,
      isUnlocked: true,
      weekday: 'Tuesday',
      startTime: '09:00',
      scheduledDate: '2026-10-08',
      activeWeek: 3,
      weekNumber: 3,
      durationMinutes: 30,
      updatedAt: '2026-10-06T08:00:00.000Z'
    } as any;
    const status = computeCheckinWindowStatus(settings, new Date('2026-10-06T08:00:00.000Z'));
    assert.equal(status.state, 'UPCOMING_DAY');
    assert.equal(status.scheduledDate, '2026-10-08');
  });

  it('selects the nearest upcoming scheduled week for the student view', () => {
    const settings = [
      { id: 'week-2', enabled: true, weekday: 'Saturday', startTime: '09:00', scheduledDate: '2026-10-10', activeWeek: 2, updatedAt: '2026-10-06T08:00:00.000Z' },
      { id: 'week-3', enabled: true, weekday: 'Thursday', startTime: '09:00', scheduledDate: '2026-10-08', activeWeek: 3, updatedAt: '2026-10-06T07:00:00.000Z' }
    ] as any;
    const selected = selectRelevantCheckinSettings(settings, new Date('2026-10-06T08:00:00.000Z'));
    assert.equal(selected?.activeWeek, 3);
  });

  it('resets prior attendance marks when the same-day schedule is changed', () => {
    const previous = {
      enabled: true,
      activeWeek: 3,
      weekNumber: 3,
      weekday: 'Wednesday',
      startTime: '08:00',
      scheduledDate: '2026-10-07'
    } as any;

    const next = {
      enabled: true,
      activeWeek: 3,
      weekNumber: 3,
      weekday: 'Wednesday',
      startTime: '09:30',
      scheduledDate: '2026-10-07'
    } as any;

    assert.equal(shouldResetAttendanceForScheduleUpdate(previous, next), true);
    assert.equal(shouldResetAttendanceForScheduleUpdate(previous, previous), false);
  });

  it('shows the latest unlocked week when no week has been scheduled', () => {
    const settings = [
      { id: 'week-1', enabled: false, isUnlocked: false, activeWeek: 1, updatedAt: '2026-10-06T09:00:00.000Z' },
      { id: 'week-2', enabled: false, isUnlocked: true, activeWeek: 2, updatedAt: '2026-10-06T08:00:00.000Z' },
      { id: 'week-3', enabled: false, isUnlocked: true, activeWeek: 3, updatedAt: '2026-10-06T07:00:00.000Z' }
    ] as any;
    const selected = selectRelevantCheckinSettings(settings, new Date('2026-10-06T08:00:00.000Z'));
    assert.equal(selected?.activeWeek, 2);
  });

  it('selects the most recent closed week when no future schedule exists', () => {
    const settings = [
      { id: 'week-1', enabled: true, weekday: 'Thursday', startTime: '09:00', scheduledDate: '2026-10-01', activeWeek: 1, updatedAt: '2026-10-01T08:00:00.000Z' },
      { id: 'week-2', enabled: true, weekday: 'Monday', startTime: '09:00', scheduledDate: '2026-10-05', activeWeek: 2, updatedAt: '2026-10-05T08:00:00.000Z' }
    ] as any;
    const selected = selectRelevantCheckinSettings(settings, new Date('2026-10-06T08:00:00.000Z'));
    assert.equal(selected?.activeWeek, 2);
  });

  it('counts global closed sessions independent of personal attendance count', () => {
    const records = [
      { status: 'PRESENT', marksAwarded: 1 },
      { status: 'ABSENT', marksAwarded: 0 },
      { status: 'PRESENT', marksAwarded: 1 }
    ] as any;

    assert.equal(calculateMarkedSessions(records), 3);
    assert.equal(calculateAttendanceMarks(records), 2);
  });

  it('prefers the latest record in a week so completed check-outs replace stale check-ins', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'CHECKED_IN', marksAwarded: 0, timestamp: '2026-06-01T08:00:00.000Z' },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'COMPLETED', marksAwarded: 1, timestamp: '2026-06-01T09:00:00.000Z' }
    ] as any;

    const normalized = normalizeStudentAttendance('s1', 'cohort_001', records, 1);
    const weekOne = normalized.find(item => item.weekNumber === 1);
    assert.ok(weekOne);
    assert.equal(weekOne.status, 'PRESENT');
    assert.equal(weekOne.marksAwarded, 1);

    const summary = calculateStudentAttendance('s1', 'cohort_001', records, 1);
    assert.equal(summary.presentSessions, 1);
    assert.equal(summary.totalMarks, 1);

    const cohortSummary = summarizeCohortAttendance('cohort_001', records, 1);
    assert.equal(cohortSummary.presentStudents, 1);
    assert.equal(cohortSummary.totalMarks, 1);
  });

  it('maps legacy unnumbered attendance by date so cohort week statuses are populated', () => {
    const records = assignLegacyAttendanceWeeks([
      { studentId: 's1', date: '2026-09-30', status: 'COMPLETED', marksAwarded: 1 },
      { studentId: 's1', date: '2026-10-07', status: 'ABSENT', marksAwarded: 0 }
    ] as any);

    assert.deepEqual(records.map(record => record.weekNumber), [1, 2]);
    const normalized = normalizeStudentAttendance('s1', 'cohort_001', records as any, 2);
    assert.equal(normalized.find(record => record.weekNumber === 1)?.status, 'PRESENT');
    assert.equal(normalized.find(record => record.weekNumber === 2)?.status, 'ABSENT');
  });

  it('does not treat a previous week record on the same date as a duplicate check-in', () => {
    const records = [
      { week_number: 1, date: '2026-10-08', status: 'PRESENT' },
      { week_number: 2, date: '2026-10-08', status: 'PRESENT' }
    ];

    assert.equal(getAttendanceRecordForWeek(records, 2), records[1]);
    assert.equal(getAttendanceRecordForWeek(records, 3), undefined);
  });

  it('recognizes a legacy zero-mark record with no checkout as an unfinished session', () => {
    assert.equal(isUnfinishedZeroMarkAttendance('PRESENT', 0, null), true);
    assert.equal(isUnfinishedZeroMarkAttendance('PRESENT', 1, null), false);
    assert.equal(isUnfinishedZeroMarkAttendance('COMPLETED', 0, '2026-10-08T10:00:00.000Z'), false);
  });

  it('keeps cohort-wide normalization idempotent while leaving unfinalized weeks pending', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'ABSENT', marksAwarded: 0 },
      { studentId: 's2', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'INCOMPLETE', marksAwarded: 0 }
    ] as any;

    const normalized = normalizeCohortAttendance('cohort_001', records, 2);
    assert.equal(normalized.filter(item => item.sessionId === 'cohort_001_week_1').length, 2);
    assert.equal(normalized.filter(item => item.weekNumber === 2 && item.status === 'PENDING').length, 1);
  });

  it('TEST 1: a successful check-in is recorded as PRESENT for the student', () => {
    const final = finalizeAttendanceSession(
      [
        { id: 'r1', studentId: 's1', studentName: 'A', schoolId: 'sch-1', schoolName: 'School', level: 100, cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, date: '2026-06-02', timestamp: '2026-06-02T08:20:00.000Z', status: 'PRESENT', marksAwarded: 1 }
      ] as any,
      [{ id: 's1' }, { id: 's2' }],
      2,
      'cohort_001'
    );

    const a = final.records.find((item: any) => item.studentId === 's1');
    assert.ok(a);
    assert.equal(a.status, 'PRESENT');
  });

  it('TEST 2: a student who failed to check in is marked ABSENT after the session closes', () => {
    const final = finalizeAttendanceSession(
      [],
      [{ id: 's1' }, { id: 's2' }],
      2,
      'cohort_001'
    );

    const missing = final.records.filter((item: any) => item.weekNumber === 2 && item.studentId === 's1');
    assert.equal(missing.length, 1);
    assert.equal(missing[0].status, 'ABSENT');
  });

  it('TEST 3: a genuine present record is preserved and not overwritten to ABSENT', () => {
    const final = finalizeAttendanceSession(
      [
        { id: 'r1', studentId: 's1', studentName: 'A', schoolId: 'sch-1', schoolName: 'School', level: 100, cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, date: '2026-06-02', timestamp: '2026-06-02T08:20:00.000Z', status: 'PRESENT', marksAwarded: 1 }
      ] as any,
      [{ id: 's1' }, { id: 's2' }],
      2,
      'cohort_001'
    );

    const student = final.records.filter((item: any) => item.studentId === 's1' && item.weekNumber === 2);
    assert.equal(student.length, 1);
    assert.equal(student[0].status, 'PRESENT');
  });

  it('preserves an in-progress check-in when auto-absent finalizes the week', () => {
    const final = finalizeAttendanceSession(
      [
        { id: 'r1', studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'INCOMPLETE', marksAwarded: 0, timestamp: '2026-10-08T08:20:00.000Z' }
      ] as any,
      [{ id: 's1' }],
      2,
      'cohort_001'
    );

    const checkin = final.records.find((record: any) => record.studentId === 's1');
    assert.equal(checkin?.status, 'INCOMPLETE');
    assert.equal(checkin?.marksAwarded, 0);
    assert.equal(final.absentCount, 0);
  });

  it('TEST 4: finalization is idempotent and does not create duplicate attendance or marks', () => {
    const initial = finalizeAttendanceSession(
      [],
      [{ id: 's1' }, { id: 's2' }],
      2,
      'cohort_001'
    );
    const rerun = finalizeAttendanceSession(initial.records, [{ id: 's1' }, { id: 's2' }], 2, 'cohort_001');
    const week2 = rerun.records.filter((item: any) => item.weekNumber === 2);
    assert.equal(week2.length, 2);
    const s1 = week2.filter((item: any) => item.studentId === 's1');
    assert.equal(s1.length, 1);
    assert.equal(s1[0].status, 'ABSENT');
    assert.equal(s1[0].marksAwarded, 0);
  });

  it('TEST 5: marks accumulate from real present sessions', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'PRESENT', marksAwarded: 1 }
    ] as any;

    const summary = calculateStudentAttendance('s1', 'cohort_001', records, 3);
    assert.equal(summary.totalMarks, 3);
  });

  it('TEST 6: present/absent/attendance rate are calculated correctly from finalized attendance results', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'ABSENT', marksAwarded: 0 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_4', weekNumber: 4, status: 'PRESENT', marksAwarded: 1 }
    ] as any;

    const summary = calculateStudentAttendance('s1', 'cohort_001', records, 4);
    assert.equal(summary.presentSessions, 3);
    assert.equal(summary.absentSessions, 1);
    assert.equal(summary.totalScheduledSessions, 4);
    assert.equal(summary.attendanceRate, 75);
    assert.equal(summary.totalMarks, 3);
  });

  it('TEST 7: admin attendance reflects the finalized session results immediately', () => {
    const finalized = finalizeAttendanceSession(
      [
        { id: 'r1', studentId: 's1', studentName: 'A', schoolId: 'sch-1', schoolName: 'School', level: 100, cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, date: '2026-06-09', timestamp: '2026-06-09T08:10:00.000Z', status: 'PRESENT', marksAwarded: 1 },
        { id: 'r2', studentId: 's2', studentName: 'B', schoolId: 'sch-1', schoolName: 'School', level: 100, cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, date: '2026-06-09', timestamp: '2026-06-09T08:10:00.000Z', status: 'ABSENT', marksAwarded: 0 }
      ] as any,
      [{ id: 's1' }, { id: 's2' }],
      3,
      'cohort_001'
    );

    const statuses = finalized.records.filter((item: any) => item.weekNumber === 3).map((item: any) => ({ studentId: item.studentId, status: item.status }));
    assert.deepEqual(statuses.sort((a: any, b: any) => a.studentId.localeCompare(b.studentId)), [
      { studentId: 's1', status: 'PRESENT' },
      { studentId: 's2', status: 'ABSENT' }
    ]);
  });

  it('TEST 8: cohort statistics are derived from finalized attendance records', () => {
    const cohort = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's2', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'ABSENT', marksAwarded: 0 },
      { studentId: 's3', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'ABSENT', marksAwarded: 0 }
    ] as any;

    const summary = summarizeCohortAttendance('cohort_001', cohort, 3);
    assert.equal(summary.totalStudents, 3);
    assert.equal(summary.presentStudents, 1);
    assert.equal(summary.absentStudents, 2);
    assert.equal(summary.attendanceRate, 33.3);
  });

  it('TEST 9: student dashboard stats match the database-derived attendance records', () => {
    const records = [
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_1', weekNumber: 1, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_2', weekNumber: 2, status: 'PRESENT', marksAwarded: 1 },
      { studentId: 's1', cohortId: 'cohort_001', sessionId: 'cohort_001_week_3', weekNumber: 3, status: 'ABSENT', marksAwarded: 0 }
    ] as any;

    const summary = calculateStudentAttendance('s1', 'cohort_001', records, 3);
    assert.equal(summary.presentSessions, 2);
    assert.equal(summary.absentSessions, 1);
    assert.equal(summary.attendanceRate, 66.7);
    assert.equal(summary.totalMarks, 2);
  });

  it('TEST 10: when no active session is open, the app reports that no attendance session is currently open', () => {
    const status = computeCheckinWindowStatus(null);
    assert.equal(status.open, false);
    assert.equal(status.state, 'DISABLED');
    assert.match(status.message, /No check-in schedule|No attendance session is currently open/i);
  });

  it('CHECKED_IN status remains distinct from the schedule timer and CHECKED_OUT is treated as complete', () => {
    assert.equal(normalizeAttendanceStatus('CHECKED_IN'), 'INCOMPLETE');
    assert.equal(normalizeAttendanceStatus('CHECKED_OUT'), 'PRESENT');
    assert.equal(normalizeAttendanceStatus('INCOMPLETE'), 'INCOMPLETE');
  });

  it('checked-in students must keep checkout eligibility after the check-in window closes', () => {
    const record = {
      id: 'r1',
      studentId: 's1',
      cohortId: 'cohort_001',
      sessionId: 'cohort_001_week_3',
      weekNumber: 3,
      status: 'CHECKED_IN',
      marksAwarded: 0,
      marksAvailable: 1,
      timestamp: '2026-06-09T10:15:00.000Z'
    } as any;

    const checkInStatus = computeCheckinWindowStatus({
      id: 'settings-3',
      enabled: true,
      weekday: 'Tuesday',
      startTime: '09:00',
      checkInWindowDurationSeconds: 1800,
      durationMinutes: 30,
      checkoutDurationSeconds: 3600,
      checkoutDurationMinutes: 60,
      activeWeek: 3,
      updatedAt: new Date().toISOString()
    }, new Date('2026-06-09T10:45:00.000Z'));

    assert.equal(checkInStatus.state, 'CLOSED');
    assert.equal(normalizeAttendanceStatus(record.status), 'INCOMPLETE');
    assert.equal(normalizeAttendanceStatus('CHECKED_OUT'), 'PRESENT');
    const view = resolveStudentSessionView({
      checkinStatus: checkInStatus,
      history: [record],
      secureNowMs: Date.parse('2026-06-09T10:45:00.000Z')
    });
    assert.equal(view.uiState, 'CHECKED_IN');
    assert.equal(view.focusRecord?.id, 'r1');
  });

  it('moves the student to the new week when a previous week still has an unfinished check-in', () => {
    const now = new Date('2026-06-16T09:10:00.000Z');
    const settings = {
      id: 'settings-4',
      level: 100,
      weekNumber: 4,
      enabled: true,
      weekday: 'Tuesday',
      startTime: '09:00',
      checkInWindowDurationSeconds: 1800,
      durationMinutes: 30,
      checkoutDurationSeconds: 3600,
      checkoutDurationMinutes: 60,
      activeWeek: 4,
      updatedAt: now.toISOString()
    } as any;
    const checkinStatus = computeCheckinWindowStatus(settings, now);
    const previousWeekRecord = {
      id: 'r3',
      studentId: 's1',
      weekNumber: 3,
      status: 'INCOMPLETE',
      marksAwarded: 0,
      timestamp: '2026-06-09T09:10:00.000Z'
    } as any;

    const view = resolveStudentSessionView({
      checkinStatus,
      history: [previousWeekRecord],
      secureNowMs: now.getTime()
    });

    assert.equal(view.focusWeek, 4);
    assert.equal(view.uiState, 'CHECKIN_OPEN');
    assert.equal(view.focusRecord, null);
    assert.equal(previousWeekRecord.status, 'INCOMPLETE');
  });
});
