
import { CheckinSettings, CheckinWeekday, CheckinWindowStatus, CheckinWindowState } from '../types';

export const WEEKDAYS_ORDER: CheckinWeekday[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

export interface AccraTimeInfo {
  year: number;
  month: number;
  day: number;
  dayName: CheckinWeekday;
  dateStr: string; 
  hour: number;
  minute: number;
  second: number;
  timestamp: number;
  isoString: string;
}


export function getAccraTime(dateInput: Date | number = new Date()): AccraTimeInfo {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const timestamp = d.getTime();

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Accra',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const parts = formatter.formatToParts(d);
  const partMap: Record<string, string> = {};
  for (const p of parts) {
    partMap[p.type] = p.value;
  }

  const year = parseInt(partMap.year, 10);
  const month = parseInt(partMap.month, 10);
  const day = parseInt(partMap.day, 10);
  const hour = parseInt(partMap.hour, 10) % 24;
  const minute = parseInt(partMap.minute, 10);
  const second = parseInt(partMap.second, 10);
  const dayName = partMap.weekday as CheckinWeekday;

  const monthPadded = String(month).padStart(2, '0');
  const dayPadded = String(day).padStart(2, '0');
  const dateStr = `${year}-${monthPadded}-${dayPadded}`;
  const hourPadded = String(hour).padStart(2, '0');
  const minutePadded = String(minute).padStart(2, '0');
  const secondPadded = String(second).padStart(2, '0');

  const isoString = `${dateStr}T${hourPadded}:${minutePadded}:${secondPadded}.000Z`;

  return {
    year,
    month,
    day,
    dayName,
    dateStr,
    hour,
    minute,
    second,
    timestamp,
    isoString
  };
}

export function formatTime12h(time24: string): string {
  if (!time24) return '08:00 AM';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10) || 0;
  const m = parseInt(mStr, 10) || 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}


export function formatSecondsToHms(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCountdownDisplay(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}


export function getCheckInWindowDurationSeconds(settings: Partial<CheckinSettings>): number {
  if (typeof settings.checkInWindowDurationSeconds === 'number' && settings.checkInWindowDurationSeconds > 0) {
    return settings.checkInWindowDurationSeconds;
  }
  if (typeof settings.durationMinutes === 'number' && settings.durationMinutes > 0) {
    return settings.durationMinutes * 60;
  }
  return 1800; 
}


export function getCheckoutDurationSeconds(settings: Partial<CheckinSettings>): number {
  if (typeof settings.checkoutDurationSeconds === 'number' && settings.checkoutDurationSeconds > 0) {
    return settings.checkoutDurationSeconds;
  }
  if (typeof settings.checkoutDurationMinutes === 'number' && settings.checkoutDurationMinutes > 0) {
    return settings.checkoutDurationMinutes * 60;
  }
  return 3600; 
}


export function computeCheckinWindowStatus(
  settings: CheckinSettings | null,
  referenceDateInput: Date | number = new Date()
): CheckinWindowStatus {
  const accra = getAccraTime(referenceDateInput);
  const nowMs = accra.timestamp;

  if (!settings) {
    return {
      open: false,
      state: 'DISABLED',
      message: 'No check-in schedule is configured. No check-in window is open.',
      scheduledDay: 'Monday',
      scheduledDate: accra.dateStr,
      startTime: '08:00',
      checkInOpensAt: new Date(nowMs).toISOString(),
      checkInEndsAt: new Date(nowMs + 86400000).toISOString(),
      checkInWindowDurationSeconds: 1800,
      checkoutDurationSeconds: 3600,
      checkoutDurationMinutes: 60,
      activeWeek: 1,
      serverNow: new Date(nowMs).toISOString(),
      remainingSeconds: 0,
      secondsUntilOpen: 0,
      isWarning: false,
      settings: null
    };
  }

  const windowDurationSec = getCheckInWindowDurationSeconds(settings);
  const checkoutDurationSec = getCheckoutDurationSeconds(settings);
  const checkoutDurationMin = Math.round(checkoutDurationSec / 60);
  const scheduledDay = settings.weekday || 'Monday';
  const startTime = (settings.startTime || '08:00').trim();
  const [shStr, smStr] = startTime.split(':');
  const startHour = parseInt(shStr, 10) || 0;
  const startMinute = parseInt(smStr, 10) || 0;

  if (!settings.enabled) {
    return {
      open: false,
      state: 'DISABLED',
      message: 'Attendance schedule is disabled. No attendance session is currently open.',
      scheduledDay,
      scheduledDate: accra.dateStr,
      startTime,
      checkInOpensAt: new Date(nowMs).toISOString(),
      checkInEndsAt: new Date(nowMs + 86400000).toISOString(),
      checkInWindowDurationSeconds: windowDurationSec,
      checkoutDurationSeconds: checkoutDurationSec,
      checkoutDurationMinutes: checkoutDurationMin,
      activeWeek: settings.activeWeek || 1,
      serverNow: new Date(nowMs).toISOString(),
      remainingSeconds: 0,
      secondsUntilOpen: 0,
      isWarning: false,
      settings
    };
  }

  const todayIdx = WEEKDAYS_ORDER.indexOf(accra.dayName);
  const targetDayIdx = WEEKDAYS_ORDER.indexOf(scheduledDay);
  let daysDiff = (targetDayIdx - todayIdx + 7) % 7;
  let scheduledDateStr = accra.dateStr;

  if (settings.scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(settings.scheduledDate)) {
    scheduledDateStr = settings.scheduledDate;
    const scheduledMidnight = Date.parse(`${scheduledDateStr}T00:00:00.000Z`);
    const todayMidnight = Date.parse(`${accra.dateStr}T00:00:00.000Z`);
    if (Number.isFinite(scheduledMidnight)) {
      daysDiff = Math.round((scheduledMidnight - todayMidnight) / 86400000);
    }
  } else if (daysDiff !== 0) {
    const futureDate = new Date(nowMs + daysDiff * 86400000);
    const futureAccra = getAccraTime(futureDate);
    scheduledDateStr = futureAccra.dateStr;
  }

  const startHourPadded = String(startHour).padStart(2, '0');
  const startMinPadded = String(startMinute).padStart(2, '0');
  const checkInOpensAtIso = `${scheduledDateStr}T${startHourPadded}:${startMinPadded}:00.000Z`;
  const checkInOpensAtMs = Date.parse(checkInOpensAtIso);
  const checkInEndsAtMs = checkInOpensAtMs + windowDurationSec * 1000;
  const checkInEndsAtIso = new Date(checkInEndsAtMs).toISOString();

  let state: CheckinWindowState = 'CLOSED';
  let open = false;
  let remainingSeconds = 0;
  let secondsUntilOpen = 0;
  let isWarning = false;
  let message = '';

  const timeFormatted = formatTime12h(startTime);

  if (daysDiff > 0) {
    state = 'UPCOMING_DAY';
    open = false;
    secondsUntilOpen = Math.max(0, Math.floor((checkInOpensAtMs - nowMs) / 1000));
    remainingSeconds = 0;
    message = `ATTENDANCE CLOSED. Next check-in: ${scheduledDay}, ${timeFormatted}.`;
  } else if (daysDiff < 0) {
    state = 'CLOSED';
    open = false;
    message = `CHECK-IN CLOSED. The scheduled date ${scheduledDateStr} has passed.`;
  } else {
    if (nowMs < checkInOpensAtMs) {
      state = 'BEFORE_START';
      open = false;
      secondsUntilOpen = Math.max(0, Math.floor((checkInOpensAtMs - nowMs) / 1000));
      remainingSeconds = windowDurationSec;
      message = `Check-in opens at ${timeFormatted} on ${scheduledDay}.`;
    } else if (nowMs >= checkInOpensAtMs && nowMs < checkInEndsAtMs) {
      open = true;
      remainingSeconds = Math.max(0, Math.floor((checkInEndsAtMs - nowMs) / 1000));
      secondsUntilOpen = 0;
      if (remainingSeconds <= 10) {
        state = 'WARNING';
        isWarning = true;
        message = 'CHECK-IN CLOSING SOON. Complete attendance now!';
      } else {
        state = 'OPEN';
        isWarning = false;
        message = 'CHECK-IN IS OPEN. Students can scan now.';
      }
    } else {
      state = 'CLOSED';
      open = false;
      remainingSeconds = 0;
      secondsUntilOpen = 0;
      message = `CHECK-IN CLOSED. The attendance window for ${scheduledDay} has ended.`;
    }
  }

  return {
    open,
    state,
    message,
    scheduledDay,
    scheduledDate: scheduledDateStr,
    startTime,
    checkInOpensAt: checkInOpensAtIso,
    checkInEndsAt: checkInEndsAtIso,
    checkInWindowDurationSeconds: windowDurationSec,
    checkoutDurationSeconds: checkoutDurationSec,
    checkoutDurationMinutes: checkoutDurationMin,
    activeWeek: settings.activeWeek || 1,
    serverNow: new Date(nowMs).toISOString(),
    remainingSeconds,
    secondsUntilOpen,
    isWarning,
    settings
  };
}

export function selectRelevantCheckinSettings(
  settings: CheckinSettings[],
  referenceDateInput: Date | number = new Date()
): CheckinSettings | null {
  if (!settings.length) return null;
  const scheduled = settings.filter(item => item.enabled);
  if (!scheduled.length) {
    const unlocked = settings.filter(item => item.isUnlocked);
    const candidates = unlocked.length ? unlocked : settings;
    return [...candidates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  }

  const priority: Record<CheckinWindowState, number> = {
    OPEN: 4,
    WARNING: 4,
    BEFORE_START: 3,
    UPCOMING_DAY: 2,
    CLOSED: 1,
    DISABLED: 0
  };
  return [...scheduled].sort((a, b) => {
    const aStatus = computeCheckinWindowStatus(a, referenceDateInput);
    const bStatus = computeCheckinWindowStatus(b, referenceDateInput);
    const priorityDiff = priority[bStatus.state] - priority[aStatus.state];
    if (priorityDiff) return priorityDiff;
    const dateDiff = priority[aStatus.state] === priority.CLOSED
      ? Date.parse(bStatus.checkInOpensAt) - Date.parse(aStatus.checkInOpensAt)
      : Date.parse(aStatus.checkInOpensAt) - Date.parse(bStatus.checkInOpensAt);
    if (Number.isFinite(dateDiff) && dateDiff !== 0) return dateDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  })[0];
}

