import React, { useState, useEffect, useCallback } from 'react';
import { CheckinSettings, CheckinWeekday, CheckinWindowStatus } from '../../types';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import {
  CalendarClock,
  Clock,
  TimerReset,
  Power,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  Save,
  ChevronDown,
  Sparkles,
  ShieldAlert,
  Globe2,
  Hourglass
} from 'lucide-react';

const WEEKDAYS: CheckinWeekday[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];
const WEEKDAYS_BY_DATE_INDEX: CheckinWeekday[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const CHECKIN_WINDOW_PRESETS = [
  { label: '30 seconds (Testing)', seconds: 30 },
  { label: '1 minute (Testing)', seconds: 60 },
  { label: '2 minutes', seconds: 120 },
  { label: '5 minutes', seconds: 300 },
  { label: '10 minutes', seconds: 600 },
  { label: '15 minutes', seconds: 900 },
  { label: '20 minutes', seconds: 1200 },
  { label: '30 minutes', seconds: 1800 },
  { label: '45 minutes', seconds: 2700 },
  { label: '60 minutes (1 hour)', seconds: 3600 },
  { label: '90 minutes (1.5 hours)', seconds: 5400 },
  { label: '120 minutes (2 hours)', seconds: 7200 }
];

const CHECKOUT_DURATION_PRESETS = [
  { label: '30 seconds (Testing)', seconds: 30 },
  { label: '1 minute (Testing)', seconds: 60 },
  { label: '5 minutes', seconds: 300 },
  { label: '15 minutes', seconds: 900 },
  { label: '30 minutes', seconds: 1800 },
  { label: '45 minutes', seconds: 2700 },
  { label: '60 minutes (1 hour - standard)', seconds: 3600 },
  { label: '90 minutes', seconds: 5400 },
  { label: '120 minutes (2 hours)', seconds: 7200 },
  { label: '180 minutes (3 hours)', seconds: 10800 },
  { label: '240 minutes (4 hours)', seconds: 14400 },
  { label: '360 minutes (6 hours)', seconds: 21600 }
];

export const CheckinSchedule: React.FC = () => {
  const { token } = useAuth();
  const [selectedLevel, setSelectedLevel] = useState<100 | 200 | 300 | 400>(100);
  const [settings, setSettings] = useState<CheckinSettings | null>(null);
  const [weekSettings, setWeekSettings] = useState<Array<{ weekNumber: number; settings: CheckinSettings | null; status: CheckinWindowStatus }>>([]);
  const [windowStatus, setWindowStatus] = useState<CheckinWindowStatus | null>(null);

  // Form states
  const [enabled, setEnabled] = useState(false);
  const [weekday, setWeekday] = useState<CheckinWeekday>('Monday');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('08:00');
  const [activeWeek, setActiveWeek] = useState(1);
  const [isWeekUnlocked, setIsWeekUnlocked] = useState(false);
  const [isUpdatingWeekAccess, setIsUpdatingWeekAccess] = useState(false);

  // Check-in Window Duration states
  const [checkInDurationSeconds, setCheckInDurationSeconds] = useState(1800); // default 30 mins
  const [isCustomCheckInDuration, setIsCustomCheckInDuration] = useState(false);
  const [customCheckInValue, setCustomCheckInValue] = useState(30);
  const [customCheckInUnit, setCustomCheckInUnit] = useState<'seconds' | 'minutes'>('minutes');

  // Checkout Duration states
  const [checkoutDurationSeconds, setCheckoutDurationSeconds] = useState(3600); // default 60 mins
  const [isCustomCheckoutDuration, setIsCustomCheckoutDuration] = useState(false);
  const [customCheckoutValue, setCustomCheckoutValue] = useState(60);
  const [customCheckoutUnit, setCustomCheckoutUnit] = useState<'seconds' | 'minutes'>('minutes');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  // Auto-absent sweep state
  const [isTriggeringAbsent, setIsTriggeringAbsent] = useState(false);
  const [absentFeedback, setAbsentFeedback] = useState<string | null>(null);

  // Local live tick clock for UI timers
  const [clientNow, setClientNow] = useState(Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const loadSettings = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch(`/api/checkin-settings?level=${selectedLevel}&week=${activeWeek}`).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => ({}));
        const s: CheckinSettings | null = data.settings || null;
        const st: CheckinWindowStatus | null = data.status || null;
        setSettings(s);
        setWeekSettings(Array.isArray(data.weeks) ? data.weeks : []);
        setWindowStatus(st);
        setIsWeekUnlocked(Boolean(s?.isUnlocked));

        if (st?.serverNow) {
          const parsedServerTime = Date.parse(st.serverNow);
          if (Number.isFinite(parsedServerTime)) {
            setServerOffsetMs(parsedServerTime - Date.now());
          }
        }

        if (s) {
          setEnabled(Boolean(s.enabled));
          setWeekday(s.weekday || 'Monday');
          const savedDate = s.scheduledDate || st?.scheduledDate || new Date().toISOString().slice(0, 10);
          setScheduledDate(savedDate);
          if (!s.scheduledDate) setWeekday(WEEKDAYS_BY_DATE_INDEX[new Date(`${savedDate}T00:00:00.000Z`).getUTCDay()]);
          setStartTime(s.startTime || '08:00');
          setActiveWeek(s.activeWeek || 1);

          // Checkin window duration
          const inSec = s.checkInWindowDurationSeconds || (s.durationMinutes ? s.durationMinutes * 60 : 1800);
          setCheckInDurationSeconds(inSec);
          const foundPresetIn = CHECKIN_WINDOW_PRESETS.some(p => p.seconds === inSec);
          if (!foundPresetIn) {
            setIsCustomCheckInDuration(true);
            if (inSec % 60 === 0) {
              setCustomCheckInValue(inSec / 60);
              setCustomCheckInUnit('minutes');
            } else {
              setCustomCheckInValue(inSec);
              setCustomCheckInUnit('seconds');
            }
          } else {
            setIsCustomCheckInDuration(false);
          }

          // Checkout timer duration
          const outSec = s.checkoutDurationSeconds || (s.checkoutDurationMinutes ? s.checkoutDurationMinutes * 60 : 3600);
          setCheckoutDurationSeconds(outSec);
          const foundPresetOut = CHECKOUT_DURATION_PRESETS.some(p => p.seconds === outSec);
          if (!foundPresetOut) {
            setIsCustomCheckoutDuration(true);
            if (outSec % 60 === 0) {
              setCustomCheckoutValue(outSec / 60);
              setCustomCheckoutUnit('minutes');
            } else {
              setCustomCheckoutValue(outSec);
              setCustomCheckoutUnit('seconds');
            }
          } else {
            setIsCustomCheckoutDuration(false);
          }
          return;
        }
      }

      setSettings(null);
      setWeekSettings([]);
      setWindowStatus(null);
      setEnabled(false);
      setScheduledDate(new Date().toISOString().slice(0, 10));
      setWeekday(WEEKDAYS_BY_DATE_INDEX[new Date().getUTCDay()]);
      setStartTime('08:00');
      setIsWeekUnlocked(false);
      setCheckInDurationSeconds(1800);
      setIsCustomCheckInDuration(false);
      setCustomCheckInValue(30);
      setCustomCheckInUnit('minutes');
      setCheckoutDurationSeconds(3600);
      setIsCustomCheckoutDuration(false);
      setCustomCheckoutValue(60);
      setCustomCheckoutUnit('minutes');
    } catch (err) {
      console.warn('Unable to load check-in settings:', err);
      setSettings(null);
      setWeekSettings([]);
      setWindowStatus(null);
      setEnabled(false);
      setScheduledDate(new Date().toISOString().slice(0, 10));
      setWeekday(WEEKDAYS_BY_DATE_INDEX[new Date().getUTCDay()]);
      setStartTime('08:00');
      setIsWeekUnlocked(false);
      setCheckInDurationSeconds(1800);
      setIsCustomCheckInDuration(false);
      setCustomCheckInValue(30);
      setCustomCheckInUnit('minutes');
      setCheckoutDurationSeconds(3600);
      setIsCustomCheckoutDuration(false);
      setCustomCheckoutValue(60);
      setCustomCheckoutUnit('minutes');
    } finally {
      setIsLoading(false);
    }
  }, [selectedLevel, activeWeek]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Live second ticker & window status fetcher
  useEffect(() => {
    const interval = setInterval(() => {
      setClientNow(Date.now());
      fetch(`/api/checkin-status?level=${selectedLevel}&week=${activeWeek}`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.status) {
            setWindowStatus(data.status);
            if (data.status.serverNow) {
              const sTime = Date.parse(data.status.serverNow);
              if (Number.isFinite(sTime)) {
                setServerOffsetMs(sTime - Date.now());
              }
            }
          }
        })
        .catch(() => {});
    }, 1000);

    return () => clearInterval(interval);
  }, [selectedLevel, activeWeek]);

  const handleToggleWeekAccess = async () => {
    setIsUpdatingWeekAccess(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/checkin-week-access', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ level: selectedLevel, weekNumber: activeWeek, isUnlocked: !isWeekUnlocked })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || 'Unable to update week access.');
        return;
      }
      setIsWeekUnlocked(Boolean(data.settings?.isUnlocked));
      setSaveMessage(`Level ${selectedLevel}, Week ${activeWeek} is ${data.settings?.isUnlocked ? 'unlocked' : 'locked'}.`);
      await loadSettings(true);
    } catch {
      setSaveError('Network error while updating week access.');
    } finally {
      setIsUpdatingWeekAccess(false);
    }
  };

  // Handle saving schedule configuration
  const handleSave = async (enabledOverride = enabled) => {
    if (enabledOverride && !isWeekUnlocked) {
      setSaveError(`Unlock Week ${activeWeek} for Level ${selectedLevel} before scheduling it.`);
      return;
    }
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);

    const effectiveCheckInSeconds = isCustomCheckInDuration
      ? customCheckInUnit === 'minutes' ? customCheckInValue * 60 : customCheckInValue
      : checkInDurationSeconds;

    const effectiveCheckoutSeconds = isCustomCheckoutDuration
      ? customCheckoutUnit === 'minutes' ? customCheckoutValue * 60 : customCheckoutValue
      : checkoutDurationSeconds;

    try {
      const res = await fetch('/api/checkin-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          enabled: enabledOverride,
          level: selectedLevel,
          weekday,
          startTime,
          scheduledDate,
          checkInWindowDurationSeconds: effectiveCheckInSeconds,
          durationMinutes: Math.ceil(effectiveCheckInSeconds / 60),
          checkoutDurationSeconds: effectiveCheckoutSeconds,
          checkoutDurationMinutes: Math.ceil(effectiveCheckoutSeconds / 60),
          activeWeek,
          weekNumber: activeWeek
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSettings(data.settings);
        setEnabled(enabledOverride);
        setSaveMessage(enabledOverride
          ? `Schedule configuration saved successfully for Level ${selectedLevel}. Only students in this level receive this schedule.`
          : `Schedule cancelled for Level ${selectedLevel}, Week ${activeWeek}. Existing attendance records were preserved.`);
        setIsDirty(false);
        loadSettings(true);
      } else {
        setSaveError(data.error || 'Failed to save check-in settings.');
      }
    } catch (err) {
      setSaveError('Network error while saving check-in settings.');
    } finally {
      setIsSaving(false);
      setTimeout(() => {
        setSaveMessage(null);
        setSaveError(null);
      }, 6000);
    }
  };

  const handleCancelSchedule = () => {
    if (!settings?.enabled || isSaving) return;
    const confirmed = window.confirm(`Cancel the scheduled attendance for Level ${selectedLevel}, Week ${activeWeek}? Existing attendance records will be preserved.`);
    if (confirmed) void handleSave(false);
  };

  // Trigger manual auto-absent evaluation
  const handleTriggerAutoAbsent = async () => {
    setIsTriggeringAbsent(true);
    setAbsentFeedback(null);
    try {
      const res = await fetch('/api/attendance/auto-absent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ level: selectedLevel })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAbsentFeedback(
          data.markedCount > 0
            ? `Successfully marked ${data.markedCount} student(s) ABSENT for Week ${data.windowStatus?.activeWeek || activeWeek}.`
            : 'Check completed: No eligible students needed to be marked absent at this time.'
        );
        loadSettings(true);
      } else {
        setAbsentFeedback(data.error || 'Failed to trigger absent evaluation.');
      }
    } catch {
      setAbsentFeedback('Network error while evaluating absent students.');
    } finally {
      setIsTriggeringAbsent(false);
      setTimeout(() => setAbsentFeedback(null), 7000);
    }
  };

  // Live timer calculations using synchronized Accra server time
  const currentAccraEpoch = clientNow + serverOffsetMs;
  const opensAtEpoch = windowStatus?.checkInOpensAt ? Date.parse(windowStatus.checkInOpensAt) : null;
  const endsAtEpoch = windowStatus?.checkInEndsAt ? Date.parse(windowStatus.checkInEndsAt) : null;

  const secondsUntilOpen = opensAtEpoch ? Math.max(0, Math.floor((opensAtEpoch - currentAccraEpoch) / 1000)) : 0;
  const secondsRemaining = endsAtEpoch ? Math.max(0, Math.floor((endsAtEpoch - currentAccraEpoch) / 1000)) : 0;

  const formatHMS = (totalSeconds: number) => {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const formatMS = (totalSeconds: number) => {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const accraClockString = new Date(currentAccraEpoch).toLocaleTimeString('en-US', {
    timeZone: 'Africa/Accra',
    hour12: true,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  const accraDateString = new Date(currentAccraEpoch).toLocaleDateString('en-GB', {
    timeZone: 'Africa/Accra',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const state = windowStatus?.state || 'DISABLED';

  return (
    <div className="space-y-6">
      {/* Level Selector Tabs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[100, 200, 300, 400].map(lvl => (
          <button
            type="button"
            key={lvl}
            onClick={() => {
              setSelectedLevel(lvl as 100 | 200 | 300 | 400);
              setIsDirty(false);
            }}
            className={`rounded-2xl border p-5 text-left shadow-sm transition-all ${
              selectedLevel === lvl
                ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20'
                : 'border-slate-200 bg-white hover:border-emerald-300'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">STS Attendance Schedule</p>
            <p className="mt-1 text-xl font-black text-slate-900">Level {lvl}</p>
            <p className="mt-2 text-xs text-slate-500">
              {selectedLevel === lvl ? 'Currently managing' : 'Click to manage'}
            </p>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-black text-slate-900">Level {selectedLevel} week access and schedules</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr><th className="px-4 py-2">Week</th><th className="px-4 py-2">Lock</th><th className="px-4 py-2">Schedule</th><th className="px-4 py-2">Date</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Action</th></tr>
            </thead>
            <tbody>
              {weekSettings.map(({ weekNumber, settings: week, status: weekStatus }) => {
                const selected = activeWeek === weekNumber;
                const unlocked = Boolean(week?.isUnlocked);
                return (
                  <tr key={weekNumber} className={`border-t border-slate-100 ${selected ? 'bg-emerald-50/60' : ''}`}>
                    <td className="px-4 py-2 font-bold text-slate-900">Week {weekNumber}</td>
                    <td className="px-4 py-2">{unlocked ? 'Unlocked' : 'Locked'}</td>
                    <td className="px-4 py-2">{week?.enabled ? 'Scheduled' : '—'}</td>
                    <td className="px-4 py-2">{week?.scheduledDate || '—'}</td>
                    <td className="px-4 py-2">{week?.enabled ? weekStatus.state : unlocked ? 'Ready to schedule' : 'Locked'}</td>
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => setActiveWeek(weekNumber)} className="font-bold text-emerald-700 hover:underline">
                        {selected ? 'Selected' : 'Manage'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Header with Live Accra Clock */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-emerald-600" />
            Central STS Attendance Schedule &amp; Timers
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Single central source of truth for check-in window, live countdown, warning frame, automatic absent status, and checkout timer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Accra GMT Clock */}
          <div className="px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-700 flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-emerald-600" />
            <span>Accra (GMT): {accraClockString}</span>
          </div>

          {/* Live Status Pill */}
          <div
            className={`px-4 py-2 rounded-xl border font-black text-xs flex items-center gap-2 shrink-0 ${
              state === 'OPEN' || state === 'WARNING'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : state === 'BEFORE_START'
                ? 'bg-amber-50 text-amber-700 border-amber-300'
                : state === 'UPCOMING_DAY'
                ? 'bg-sky-50 text-sky-700 border-sky-300'
                : 'bg-slate-100 text-slate-700 border-slate-300'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                state === 'WARNING'
                  ? 'bg-rose-500 animate-ping'
                  : state === 'OPEN'
                  ? 'bg-emerald-500 animate-pulse'
                  : state === 'BEFORE_START'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-slate-400'
              }`}
            />
            {state === 'OPEN' && 'CHECK-IN WINDOW OPEN'}
            {state === 'WARNING' && 'CLOSING SOON (WARNING)'}
            {state === 'BEFORE_START' && 'OPENING TODAY'}
            {state === 'UPCOMING_DAY' && 'SCHEDULED / UPCOMING'}
            {state === 'CLOSED' && 'ATTENDANCE CLOSED'}
            {state === 'DISABLED' && 'SCHEDULE DISABLED'}
          </div>
        </div>
      </div>

      {/* Live Status Banner */}
      <div
        className={`rounded-2xl p-5 border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all ${
          state === 'WARNING'
            ? 'bg-rose-600 text-white border-rose-700 shadow-lg shadow-rose-600/20 ring-4 ring-rose-500/30'
            : state === 'OPEN'
            ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-700 shadow-md'
            : state === 'BEFORE_START'
            ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white border-amber-700 shadow-sm'
            : 'bg-white text-slate-800 border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`p-3 rounded-2xl shrink-0 ${
              state === 'OPEN' || state === 'WARNING' || state === 'BEFORE_START'
                ? 'bg-white/20 text-white border border-white/30'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            <TimerReset className="w-6 h-6" />
          </div>
          <div className="space-y-0.5">
            <div
              className={`text-[10px] font-black uppercase tracking-wider ${
                state === 'OPEN' || state === 'WARNING' || state === 'BEFORE_START'
                  ? 'text-white/80'
                  : 'text-slate-400'
              }`}
            >
              Current Real-Time Window State
            </div>
            <div className="text-lg font-black">
              {state === 'OPEN' && 'Check-In is Open — Eligible students can mark attendance'}
              {state === 'WARNING' && '⚠️ Check-In Window About to Close! (10s Warning Active)'}
              {state === 'BEFORE_START' && `Check-In Opens Today at ${startTime}`}
              {state === 'UPCOMING_DAY' && `Attendance Closed — Next check-in: ${weekday}, ${startTime}`}
              {state === 'CLOSED' && `Session Closed — Window ended. Non-scanners marked ABSENT.`}
              {state === 'DISABLED' && 'Weekly Enforcement Disabled (Ad-hoc open mode)'}
            </div>
            <p
              className={`text-xs font-medium ${
                state === 'OPEN' || state === 'WARNING' || state === 'BEFORE_START'
                  ? 'text-white/90'
                  : 'text-slate-500'
              }`}
            >
              {windowStatus?.message || 'Loading schedule timing...'}
            </p>
          </div>
        </div>

        {/* Live Countdown Display */}
        {state === 'OPEN' || state === 'WARNING' ? (
          <div className="text-right shrink-0 bg-black/25 rounded-2xl px-5 py-3 border border-white/20 self-stretch sm:self-auto flex flex-col justify-center">
            <div className="text-[10px] uppercase tracking-widest font-black text-white/90">
              🔴 Check-In Time Remaining
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-white">
              {formatMS(secondsRemaining)}
            </div>
          </div>
        ) : state === 'BEFORE_START' ? (
          <div className="text-right shrink-0 bg-black/20 rounded-2xl px-5 py-3 border border-white/20 self-stretch sm:self-auto flex flex-col justify-center">
            <div className="text-[10px] uppercase tracking-widest font-black text-white/90">
              Opens In
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-white">
              {formatHMS(secondsUntilOpen)}
            </div>
          </div>
        ) : null}
      </div>

      {/* Main Grid: Left Configuration Form, Right Summary & Tools */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Schedule Configuration */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-emerald-600" />
              Schedule &amp; Timers Configuration
            </h3>
            <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-black flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Tracking Week {activeWeek} of 6
            </span>
          </div>

          {/* A. Enable Weekly Check-in Enforcement */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50/80 border border-slate-200">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                <Power className="w-5 h-5" />
              </div>
              <div>
                <div className="font-black text-sm text-slate-900">Enable Weekly Check-in Enforcement</div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {enabled
                    ? 'ON: Scheduled day, window duration, timers, auto-absent, and checkout duration strictly enforced.'
                    : 'OFF: Existing open attendance behavior applies.'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEnabled(!enabled);
                setIsDirty(true);
              }}
              className={`relative w-14 h-8 rounded-full transition-all shrink-0 ${enabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
            >
              <span
                className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow-md transition-all ${
                  enabled ? 'left-7' : 'left-1'
                }`}
              />
            </button>
          </div>

          {/* B. Weekly Check-in Day & C. Start Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Weekly Check-in Day
              </label>
              <div className="relative">
                <select
                  value={weekday}
                  onChange={e => {
                    const nextWeekday = e.target.value as CheckinWeekday;
                    const date = new Date(`${scheduledDate}T00:00:00.000Z`);
                    const targetDay = WEEKDAYS_BY_DATE_INDEX.indexOf(nextWeekday);
                    date.setUTCDate(date.getUTCDate() + (targetDay - date.getUTCDay() + 7) % 7);
                    setScheduledDate(date.toISOString().slice(0, 10));
                    setWeekday(nextWeekday);
                    setIsDirty(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500 appearance-none"
                >
                  {WEEKDAYS.map(day => (
                    <option key={day} value={day}>{day}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Students can only check in during the scheduled window on this day.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Check-in Start Time (Opening Time)
              </label>
              <input
                type="time"
                value={startTime}
                onChange={e => {
                  setStartTime(e.target.value);
                  setIsDirty(true);
                }}
                className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Check-in session opens automatically at this time without page refresh.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Scheduled Date
            </label>
            <input
              type="date"
              value={scheduledDate}
              onChange={e => {
                setScheduledDate(e.target.value);
                const date = new Date(`${e.target.value}T00:00:00.000Z`);
                if (Number.isFinite(date.getTime())) setWeekday(WEEKDAYS_BY_DATE_INDEX[date.getUTCDay()]);
                setIsDirty(true);
              }}
              className="w-full max-w-sm px-3.5 py-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* D. CHECK-IN WINDOW DURATION */}
          <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-rose-900">
                  🔴 Check-in Window Duration (Limited Check-in Period)
                </label>
                <p className="text-[11px] text-rose-700 font-medium">
                  Determines how long students have to complete check-in after opening before window closes and auto-absent is assigned.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <select
                  value={isCustomCheckInDuration ? 'custom' : checkInDurationSeconds}
                  onChange={e => {
                    if (e.target.value === 'custom') {
                      setIsCustomCheckInDuration(true);
                    } else {
                      setIsCustomCheckInDuration(false);
                      setCheckInDurationSeconds(Number(e.target.value));
                    }
                    setIsDirty(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-rose-300 bg-white focus:ring-2 focus:ring-rose-500"
                >
                  {CHECKIN_WINDOW_PRESETS.map(p => (
                    <option key={p.seconds} value={p.seconds}>{p.label}</option>
                  ))}
                  <option value="custom">Custom duration...</option>
                </select>
              </div>

              {isCustomCheckInDuration && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="10"
                    max="14400"
                    value={customCheckInValue}
                    onChange={e => {
                      setCustomCheckInValue(Math.max(1, Number(e.target.value)));
                      setIsDirty(true);
                    }}
                    className="w-24 px-3 py-2 text-xs font-bold rounded-xl border border-rose-300 bg-white"
                  />
                  <select
                    value={customCheckInUnit}
                    onChange={e => {
                      setCustomCheckInUnit(e.target.value as 'seconds' | 'minutes');
                      setIsDirty(true);
                    }}
                    className="px-3 py-2 text-xs font-bold rounded-xl border border-rose-300 bg-white"
                  >
                    <option value="seconds">Seconds</option>
                    <option value="minutes">Minutes</option>
                  </select>
                </div>
              )}
            </div>

            <div className="text-[10px] text-rose-800 font-medium bg-white/70 p-2.5 rounded-xl border border-rose-200">
              Starts: <strong className="font-mono">{startTime}</strong> • Closes at:{' '}
              <strong className="font-mono">
                {(() => {
                  const sec = isCustomCheckInDuration
                    ? customCheckInUnit === 'minutes' ? customCheckInValue * 60 : customCheckInValue
                    : checkInDurationSeconds;
                  const [h, m] = startTime.split(':').map(Number);
                  const totalStartMin = (h || 0) * 60 + (m || 0);
                  const endMin = totalStartMin + Math.floor(sec / 60);
                  const endSec = sec % 60;
                  const endH = Math.floor(endMin / 60) % 24;
                  const endM = endMin % 60;
                  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:${String(endSec).padStart(2, '0')}`;
                })()}
              </strong>
            </div>
          </div>

          {/* 3. ACTIVE PROGRAMME WEEK & 4. CHECKOUT TIMER CONFIGURATION */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Active Programme Week */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Active Programme Week (1 to 6)
              </label>
              <select
                value={activeWeek}
                onChange={e => {
                  setActiveWeek(Number(e.target.value));
                  setIsDirty(true);
                }}
                className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
              >
                {[1, 2, 3, 4, 5, 6].map(w => (
                  <option key={w} value={w}>Week {w} of 6</option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                Next attendance records store this weekNumber without overwriting previous weeks.
              </p>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span className={`text-xs font-bold ${isWeekUnlocked ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {isWeekUnlocked ? 'Unlocked — ready to schedule' : 'Locked — unavailable to students'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleWeekAccess}
                  disabled={isUpdatingWeekAccess || (isWeekUnlocked && enabled)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isUpdatingWeekAccess ? 'Updating...' : isWeekUnlocked ? enabled ? 'Disable schedule first' : 'Lock week' : 'Unlock week'}
                </button>
              </div>
            </div>

            {/* Checkout Timer Duration */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Checkout Timer Duration
              </label>
              <select
                value={isCustomCheckoutDuration ? 'custom' : checkoutDurationSeconds}
                onChange={e => {
                  if (e.target.value === 'custom') {
                    setIsCustomCheckoutDuration(true);
                  } else {
                    setIsCustomCheckoutDuration(false);
                    setCheckoutDurationSeconds(Number(e.target.value));
                  }
                  setIsDirty(true);
                }}
                className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
              >
                {CHECKOUT_DURATION_PRESETS.map(p => (
                  <option key={p.seconds} value={p.seconds}>{p.label}</option>
                ))}
                <option value="custom">Custom duration...</option>
              </select>

              {isCustomCheckoutDuration && (
                <div className="flex items-center gap-2 mt-2">
                  <input
                    type="number"
                    min="10"
                    max="86400"
                    value={customCheckoutValue}
                    onChange={e => {
                      setCustomCheckoutValue(Math.max(1, Number(e.target.value)));
                      setIsDirty(true);
                    }}
                    className="w-24 px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
                  />
                  <select
                    value={customCheckoutUnit}
                    onChange={e => {
                      setCustomCheckoutUnit(e.target.value as 'seconds' | 'minutes');
                      setIsDirty(true);
                    }}
                    className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="seconds">Seconds</option>
                    <option value="minutes">Minutes</option>
                  </select>
                </div>
              )}
              <p className="text-[10px] text-slate-400 mt-1">
                Required period after check-in before checkout becomes available and 1 mark is awarded.
              </p>
            </div>
          </div>

          {/* System Warning Frame */}
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 font-medium leading-relaxed">
              <span className="font-black block mb-0.5">Central Truth Enforcement:</span>
              Saving this configuration synchronizes the entire attendance pipeline across all eligible students in Level {selectedLevel}.
              Students who fail to complete check-in before the check-in window ends are automatically marked <strong>ABSENT</strong> (0 marks) for Week {activeWeek}.
            </div>
          </div>

          {saveMessage && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> {saveMessage}
            </div>
          )}
          {saveError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <XCircle className="w-5 h-5 text-rose-600 shrink-0" /> {saveError}
            </div>
          )}

          {/* Save Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-400 font-medium">
              {isDirty ? 'Unsaved changes detected' : 'All changes saved & live'}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {settings?.enabled && (
                <button
                  type="button"
                  onClick={handleCancelSchedule}
                  disabled={isSaving}
                  className="px-4 py-3 border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-700 text-xs font-black rounded-xl transition-colors flex items-center gap-2"
                >
                  <XCircle className="w-4 h-4" />
                  Cancel Schedule
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving || !isDirty || (enabled && !isWeekUnlocked)}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black rounded-2xl shadow-md transition-all flex items-center gap-2 active:scale-95"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isSaving ? 'Saving Schedule...' : 'Save & Enforce Schedule'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Summary & Maintenance Tools */}
        <div className="space-y-6">
          {/* Schedule Summary Card */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <h3 className="font-bold text-base text-slate-900">Level {selectedLevel} Schedule Summary</h3>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500 font-medium">Enforcement</span>
                <span className={`font-black ${enabled ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {enabled ? 'ENFORCED (Strict)' : 'DISABLED'}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500 font-medium">Check-in Day</span>
                <span className="font-black text-slate-900">{weekday}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500 font-medium">Start Time</span>
                <span className="font-black font-mono text-slate-900">{startTime}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50/70 border border-rose-200">
                <span className="text-rose-900 font-bold">Check-in Window</span>
                <span className="font-black text-rose-900 font-mono">
                  {Math.floor(checkInDurationSeconds / 60)}m {checkInDurationSeconds % 60 > 0 ? `${checkInDurationSeconds % 60}s` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-500 font-medium">Checkout Duration</span>
                <span className="font-black font-mono text-slate-900">
                  {Math.floor(checkoutDurationSeconds / 60)}m {checkoutDurationSeconds % 60 > 0 ? `${checkoutDurationSeconds % 60}s` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                <span className="text-amber-900 font-bold">Active Week</span>
                <span className="font-black text-amber-900">Week {activeWeek} of 6</span>
              </div>
            </div>
          </div>

          {/* Admin Absent Sweep Tool */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-3">
            <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Automatic Absent Verification
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              When a check-in window ends, non-scanners are automatically marked ABSENT (0 marks). You can also run an immediate check on-demand.
            </p>
            <button
              type="button"
              onClick={handleTriggerAutoAbsent}
              disabled={isTriggeringAbsent}
              className="w-full px-4 py-2.5 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-2"
            >
              {isTriggeringAbsent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hourglass className="w-4 h-4" />}
              {isTriggeringAbsent ? 'Verifying Non-Scanners...' : 'Run Absent Sweep Now'}
            </button>
            {absentFeedback && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700">
                {absentFeedback}
              </div>
            )}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/70 backdrop-blur-sm"
          >
            <div className="bg-white rounded-3xl p-8 shadow-2xl flex flex-col items-center gap-3">
              <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
              <span className="text-xs font-bold text-slate-600">Loading check-in schedule...</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
