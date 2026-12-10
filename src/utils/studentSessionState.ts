
import {
  AttendanceRecord,
  CheckinWindowState,
  CheckinWindowStatus,
  CheckinSettings,
  WeekAttendanceStatus
} from '../types';

export type AttendanceSessionPhase =
  | 'NOT_SCHEDULED'
  | 'SCHEDULED'
  | 'UPCOMING'
  | 'OPEN'
  | 'CHECKED_IN'
  | 'CHECKED_OUT'
  | 'EXPIRED'
  | 'ABSENT'
  | 'COMPLETED'
  | 'DISABLED';

export type StudentDashboardUiState =
  | 'SESSION_ABSENT_RESULT'
  | 'CHECKED_IN'
  | 'COMPLETED_PRESENT'
  | 'CHECKIN_OPEN'
  | 'UPCOMING_COUNTDOWN'
  | 'UPCOMING_DAY'
  | 'NEXT_NOT_SCHEDULED'
  | 'WINDOW_CLOSED_WAITING'
  | 'DISABLED';

export interface StudentSessionView {
  configuredWeek: number;
  focusWeek: number;
  nextWeek: number;
  isNextWeekScheduled: boolean;
  uiState: StudentDashboardUiState;
  sessionPhase: AttendanceSessionPhase;
  pendingAbsentWeek: number | null;
  focusRecord: AttendanceRecord | null;
  completedWeekSummary: {
    weekNumber: number;
    status: 'ABSENT' | 'PRESENT' | 'COMPLETED';
    marks: number;
  } | null;
  effectiveWindowState: CheckinWindowState;
  checkinStatus: CheckinWindowStatus | null;
}

const TERMINAL_STATUSES = new Set(['ABSENT', 'PRESENT', 'COMPLETED', 'CHECKED_OUT']);
const IN_PROGRESS_STATUSES = new Set(['INCOMPLETE', 'CHECKED_IN']);

export function isTerminalAttendanceStatus(status?: string | null): boolean {
  return Boolean(status && TERMINAL_STATUSES.has(status));
}

export function isInProgressAttendanceStatus(status?: string | null): boolean {
  return Boolean(status && IN_PROGRESS_STATUSES.has(status));
}

export function isUnfinishedZeroMarkAttendance(
  status?: string | null,
  marksAwarded?: number | null,
  checkOutTimestamp?: string | null
): boolean {
  return Boolean(
    status && ['PRESENT', 'COMPLETED'].includes(status.toUpperCase()) &&
    Number(marksAwarded ?? 0) === 0 &&
    !checkOutTimestamp
  );
}

export function getRecordForWeek(history: AttendanceRecord[], weekNumber: number): AttendanceRecord | undefined {
  return history.find(r => r.weekNumber === weekNumber);
}

export function sessionIdForWeek(weekNumber: number): string {
  return `week_${String(weekNumber).padStart(3, '0')}`;
}

export function isWeekScheduledByAdmin(weekNumber: number, settings: CheckinSettings | null | undefined): boolean {
  if (!settings?.enabled) return false;
  return (settings.activeWeek || 1) === weekNumber;
}

export function shouldResetAttendanceForScheduleUpdate(
  previousSettings: Pick<CheckinSettings, 'enabled' | 'activeWeek' | 'weekNumber' | 'scheduledDate' | 'weekday' | 'startTime'> | null | undefined,
  nextSettings: Pick<CheckinSettings, 'enabled' | 'activeWeek' | 'weekNumber' | 'scheduledDate' | 'weekday' | 'startTime'> | null | undefined
): boolean {
  if (!previousSettings || !nextSettings) return false;

  const previousWeek = Number(previousSettings.weekNumber ?? previousSettings.activeWeek ?? 1);
  const nextWeek = Number(nextSettings.weekNumber ?? nextSettings.activeWeek ?? 1);
  const previousDate = previousSettings.scheduledDate || previousSettings.weekday || '';
  const nextDate = nextSettings.scheduledDate || nextSettings.weekday || '';
  const previousStart = previousSettings.startTime || '';
  const nextStart = nextSettings.startTime || '';

  return Boolean(previousSettings.enabled && !nextSettings.enabled)
    || previousWeek !== nextWeek
    || previousDate !== nextDate
    || previousStart !== nextStart
    || previousSettings.weekday !== nextSettings.weekday;
}

function mapWindowToPhase(windowState: CheckinWindowState, scheduled: boolean): AttendanceSessionPhase {
  if (!scheduled) return 'NOT_SCHEDULED';
  switch (windowState) {
    case 'DISABLED':
      return 'DISABLED';
    case 'UPCOMING_DAY':
      return 'UPCOMING';
    case 'BEFORE_START':
      return 'SCHEDULED';
    case 'OPEN':
    case 'WARNING':
      return 'OPEN';
    case 'CLOSED':
      return 'EXPIRED';
    default:
      return 'NOT_SCHEDULED';
  }
}

function computeEffectiveWindowState(
  checkinStatus: CheckinWindowStatus | null,
  secureNowMs: number
): CheckinWindowState {
  if (!checkinStatus?.settings?.enabled) return 'DISABLED';

  const opensAtEpoch = checkinStatus.checkInOpensAt ? Date.parse(checkinStatus.checkInOpensAt) : null;
  const endsAtEpoch = checkinStatus.checkInEndsAt ? Date.parse(checkinStatus.checkInEndsAt) : null;

  if (checkinStatus.state === 'UPCOMING_DAY') return 'UPCOMING_DAY';
  if (opensAtEpoch && secureNowMs < opensAtEpoch) return 'BEFORE_START';
  if (endsAtEpoch && opensAtEpoch && secureNowMs >= opensAtEpoch && secureNowMs < endsAtEpoch) {
    const remaining = Math.floor((endsAtEpoch - secureNowMs) / 1000);
    return remaining <= 10 && remaining > 0 ? 'WARNING' : 'OPEN';
  }
  if (endsAtEpoch && secureNowMs >= endsAtEpoch) return 'CLOSED';
  return checkinStatus.state;
}

export function canAutoMarkAbsentForSession(settings: CheckinSettings, status: CheckinWindowStatus): boolean {
  if (!settings.enabled || status.state !== 'CLOSED') return false;

  const pinnedDate = settings.scheduledDate;
  if (pinnedDate && status.scheduledDate !== pinnedDate) return false;

  const endsAt = Date.parse(status.checkInEndsAt);
  if (!Number.isFinite(endsAt) || Date.now() < endsAt) return false;

  return true;
}

export function resolveStudentSessionView(input: {
  checkinStatus: CheckinWindowStatus | null;
  history: AttendanceRecord[];
  secureNowMs: number;
  acknowledgedAbsentWeeks?: number[];
}): StudentSessionView {
  const { checkinStatus, history, secureNowMs } = input;
  const acknowledged = new Set(input.acknowledgedAbsentWeeks || []);
  const settings = checkinStatus?.settings ?? null;
  const configuredWeek = settings?.weekNumber ?? settings?.activeWeek ?? checkinStatus?.activeWeek ?? 1;

  const inProgress = history.find(r => {
    if (!isInProgressAttendanceStatus(r.status)) return false;
    if (Number(r.weekNumber) === Number(configuredWeek)) return true;
    if (r.weekNumber) return false;
    const recordDate = r.scheduledDate || r.date;
    const activeScheduledDate = settings?.scheduledDate || checkinStatus?.scheduledDate;
    return Boolean(recordDate && activeScheduledDate && recordDate === activeScheduledDate);
  });
  if (inProgress) {
    const focusWeek = inProgress.weekNumber;
    const resolvedFocusWeek = focusWeek || configuredWeek;
    return {
      configuredWeek,
      focusWeek: resolvedFocusWeek,
      nextWeek: Math.min(6, resolvedFocusWeek + 1),
      isNextWeekScheduled: isWeekScheduledByAdmin(resolvedFocusWeek + 1, settings),
      uiState: 'CHECKED_IN',
      sessionPhase: 'CHECKED_IN',
      pendingAbsentWeek: null,
      focusRecord: inProgress,
      completedWeekSummary: null,
      effectiveWindowState: 'OPEN',
      checkinStatus
    };
  }

  const configuredRecord = getRecordForWeek(history, configuredWeek);
  const configuredComplete = configuredRecord && isTerminalAttendanceStatus(configuredRecord.status);

  let focusWeek = configuredWeek;
  const hasAdminSchedule = Boolean(settings?.enabled && settings.activeWeek && settings.activeWeek >= 1 && settings.activeWeek <= 6);

  if (!hasAdminSchedule) {
    if (configuredComplete) {
      focusWeek = Math.min(6, configuredWeek + 1);
    } else {
      for (let w = configuredWeek - 1; w >= 1; w--) {
        const rec = getRecordForWeek(history, w);
        if (rec && isTerminalAttendanceStatus(rec.status)) {
          focusWeek = Math.min(6, w + 1);
          break;
        }
      }
    }
  }

  if (!settings?.enabled) {
    const unlocked = Boolean(settings?.isUnlocked);
    return {
      configuredWeek,
      focusWeek,
      nextWeek: focusWeek,
      isNextWeekScheduled: false,
      uiState: unlocked ? 'NEXT_NOT_SCHEDULED' : 'DISABLED',
      sessionPhase: unlocked ? 'NOT_SCHEDULED' : 'DISABLED',
      pendingAbsentWeek: null,
      focusRecord: getRecordForWeek(history, focusWeek) ?? null,
      completedWeekSummary: null,
      effectiveWindowState: 'DISABLED',
      checkinStatus
    };
  }

  const focusRecord = getRecordForWeek(history, focusWeek) ?? null;
  const isNextWeekScheduled = isWeekScheduledByAdmin(focusWeek, settings);

  if (focusRecord && focusRecord.status === 'ABSENT' && !acknowledged.has(focusWeek)) {
    if (!isNextWeekScheduled) {
      const completedSummary = (() => {
        const prev = getRecordForWeek(history, focusWeek - 1);
        if (!prev || !isTerminalAttendanceStatus(prev.status)) return null;
        const status: 'ABSENT' | 'PRESENT' | 'COMPLETED' =
          prev.status === 'ABSENT' ? 'ABSENT' : prev.status === 'COMPLETED' ? 'COMPLETED' : 'PRESENT';
        return {
          weekNumber: prev.weekNumber!,
          status,
          marks: prev.marksAwarded ?? 0
        };
      })();

      return {
        configuredWeek,
        focusWeek,
        nextWeek: focusWeek,
        isNextWeekScheduled: false,
        uiState: 'NEXT_NOT_SCHEDULED',
        sessionPhase: 'NOT_SCHEDULED',
        pendingAbsentWeek: null,
        focusRecord,
        completedWeekSummary: completedSummary,
        effectiveWindowState: 'DISABLED',
        checkinStatus
      };
    }

    return {
      configuredWeek,
      focusWeek,
      nextWeek: Math.min(6, focusWeek + 1),
      isNextWeekScheduled: isWeekScheduledByAdmin(focusWeek + 1, settings),
      uiState: 'SESSION_ABSENT_RESULT',
      sessionPhase: 'ABSENT',
      pendingAbsentWeek: focusWeek,
      focusRecord,
      completedWeekSummary: { weekNumber: focusWeek, status: 'ABSENT', marks: focusRecord.marksAwarded ?? 0 },
      effectiveWindowState: 'CLOSED',
      checkinStatus
    };
  }

  if (!isNextWeekScheduled) {
    const completedSummary = (() => {
      const prev = getRecordForWeek(history, focusWeek - 1);
      if (!prev || !isTerminalAttendanceStatus(prev.status)) return null;
      const status: 'ABSENT' | 'PRESENT' | 'COMPLETED' =
        prev.status === 'ABSENT' ? 'ABSENT' : prev.status === 'COMPLETED' ? 'COMPLETED' : 'PRESENT';
      return {
        weekNumber: prev.weekNumber!,
        status,
        marks: prev.marksAwarded ?? 0
      };
    })();

    return {
      configuredWeek,
      focusWeek,
      nextWeek: focusWeek,
      isNextWeekScheduled: false,
      uiState: 'NEXT_NOT_SCHEDULED',
      sessionPhase: 'NOT_SCHEDULED',
      pendingAbsentWeek: null,
      focusRecord,
      completedWeekSummary: completedSummary,
      effectiveWindowState: 'DISABLED',
      checkinStatus
    };
  }

  const effectiveWindowState = computeEffectiveWindowState(checkinStatus, secureNowMs);
  const sessionPhase = mapWindowToPhase(effectiveWindowState, true);

  if (focusRecord && (focusRecord.status === 'PRESENT' || focusRecord.status === 'COMPLETED' || focusRecord.status === 'CHECKED_OUT')) {
    return {
      configuredWeek,
      focusWeek,
      nextWeek: Math.min(6, focusWeek + 1),
      isNextWeekScheduled: isWeekScheduledByAdmin(focusWeek + 1, settings),
      uiState: 'COMPLETED_PRESENT',
      sessionPhase: 'COMPLETED',
      pendingAbsentWeek: null,
      focusRecord,
      completedWeekSummary: {
        weekNumber: focusWeek,
        status: focusRecord.status === 'COMPLETED' ? 'COMPLETED' : 'PRESENT',
        marks: focusRecord.marksAwarded ?? 0
      },
      effectiveWindowState,
      checkinStatus
    };
  }

  let uiState: StudentDashboardUiState = 'DISABLED';
  if (!settings?.enabled) {
    uiState = 'DISABLED';
  } else if (effectiveWindowState === 'OPEN' || effectiveWindowState === 'WARNING') {
    uiState = 'CHECKIN_OPEN';
  } else if (effectiveWindowState === 'BEFORE_START') {
    uiState = 'UPCOMING_COUNTDOWN';
  } else if (effectiveWindowState === 'UPCOMING_DAY') {
    uiState = 'UPCOMING_DAY';
  } else if (effectiveWindowState === 'CLOSED') {
    uiState = 'WINDOW_CLOSED_WAITING';
  }

  return {
    configuredWeek,
    focusWeek,
    nextWeek: focusWeek,
    isNextWeekScheduled: true,
    uiState,
    sessionPhase,
    pendingAbsentWeek: null,
    focusRecord,
    completedWeekSummary: null,
    effectiveWindowState,
    checkinStatus
  };
}

export function buildStudentWeekSummaries(
  history: AttendanceRecord[],
  configuredWeek: number,
  settings: CheckinSettings | null,
  _windowState: CheckinWindowState
): WeekAttendanceStatus[] {
  return ([1, 2, 3, 4, 5, 6] as const).map(weekNum => {
    const record = getRecordForWeek(history, weekNum);
    if (record) {
      if (record.status === 'ABSENT') {
        return {
          weekNumber: weekNum,
          status: 'ABSENT',
          date: record.date,
          time: record.time,
          checkInTime: null,
          checkOutTime: null,
          marks: 0
        };
      }
      const isCompleted = record.status === 'PRESENT' || record.status === 'COMPLETED' || record.status === 'CHECKED_OUT';
      return {
        weekNumber: weekNum,
        status: isCompleted
          ? 'COMPLETED'
          : record.status === 'CHECKED_IN' || record.status === 'INCOMPLETE'
          ? 'CHECKED_IN'
          : 'PENDING',
        date: record.date,
        time: record.time,
        checkInTime: record.time,
        checkOutTime: record.checkOutTimestamp
          ? new Date(record.checkOutTimestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          : null,
        marks: record.marksAwarded ?? 0
      };
    }

    if (!isWeekScheduledByAdmin(weekNum, settings)) {
      return {
        weekNumber: weekNum,
        status: 'NOT_SCHEDULED',
        date: null,
        time: null,
        checkInTime: null,
        checkOutTime: null,
        marks: 0
      };
    }

    return {
      weekNumber: weekNum,
      status: 'PENDING',
      date: null,
      time: null,
      checkInTime: null,
      checkOutTime: null,
      marks: 0
    };
  });
}
