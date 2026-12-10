import { browserStorage } from '../../utils/browserCompatibility';
/**
 * STS Management System
 * Approved Student Main Dashboard Component
 */

import { STS_COORDINATOR_PHONE, STS_COORDINATOR_PHONE_DISPLAY } from '../../config/contact';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { UserAvatar } from '../common/UserAvatar';
import { School, AttendanceRecord, SchoolCohortMember, ProgrammeHistoryEntry, LEVEL_BADGES, CheckinWindowStatus } from '../../types';
import { AttendanceScannerModal } from './AttendanceScannerModal';
import { AttendanceConfirmation, AttendanceConfirmationSlip, isAttendanceConfirmation } from './AttendanceConfirmationSlip';
import { StudentConcernRoom } from './StudentConcernRoom';
import { PwaInstallButton } from './PwaInstallButton';
import { AttendanceSheetPrint } from './AttendanceSheetPrint';
import { GeofenceNotificationToggle } from './GeofenceNotificationToggle';
import { StudentIntroductionLetter } from './StudentIntroductionLetter';
import { StudentOnboardingTour } from './StudentOnboardingTour';
import { OutProgrammeStudentFlow } from './OutProgrammeStudentFlow';
import { motion, AnimatePresence } from 'motion/react';
import { resolveStudentSessionView } from '../../utils/studentSessionState';
import { normalizeAttendanceStatus } from '../../utils/attendanceCalculations';
import { getSchoolRadiusMeters } from '../../utils/geofence';
import {
  UserCheck,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  QrCode,
  Sparkles,
  ShieldCheck,
  BarChart2,
  User,
  Settings,
  Bell,
  LogOut,
  AlertCircle,
  Users,
  HelpCircle,
  Phone,
  MessageSquare,
  Search,
  ChevronRight,
  School as SchoolIcon,
  X,
  PartyPopper,
  ArrowRight,
  Medal,
  GraduationCap,
  FileText,
  BadgeCheck,
  AlertTriangle,
  TimerReset,
  Hourglass,
  XCircle
} from 'lucide-react';

export const StudentDashboard: React.FC = () => {
  const { user, token, studentStats, fetchStudentStats, refreshUser } = useAuth();
  const linkLecturers = user?.assignedLinkLecturers || [];
  const assignedSupervisors = user?.assignedSupervisors || [];
  const [assignedSchool, setAssignedSchool] = useState<School | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [cohortMembers, setCohortMembers] = useState<SchoolCohortMember[]>([]);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isConcernRoomOpen, setIsConcernRoomOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'COHORT' | 'HISTORY' | 'PROFILE' | 'HISTORY_RECORDS' | 'INTRODUCTION_LETTER'>('OVERVIEW');
  const [showAssignmentCelebration, setShowAssignmentCelebration] = useState(false);
  const [programmeHistory, setProgrammeHistory] = useState<ProgrammeHistoryEntry[]>([]);
  const [showPromotionCelebration, setShowPromotionCelebration] = useState(false);
  const [promotionLevel, setPromotionLevel] = useState<number | null>(null);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<ProgrammeHistoryEntry | null>(null);
  const [showSemesterComplete, setShowSemesterComplete] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [advanceMessage, setAdvanceMessage] = useState('');
  const [showAttendanceSheet, setShowAttendanceSheet] = useState(false);
  const [acknowledgedAbsentWeeks, setAcknowledgedAbsentWeeks] = useState<number[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.sessionStorage.getItem('sts_acknowledged_absent_weeks');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((value): value is number => typeof value === 'number') : [];
    } catch {
      return [];
    }
  });
  const [dismissedClosedWeeks, setDismissedClosedWeeks] = useState<number[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.sessionStorage.getItem('sts_dismissed_closed_weeks');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((value): value is number => typeof value === 'number') : [];
    } catch {
      return [];
    }
  });

  // Central Schedule & Timing state
  const [checkinStatus, setCheckinStatus] = useState<CheckinWindowStatus | null>(null);
  const [showAbsentExpiryModal, setShowAbsentExpiryModal] = useState(false);
  const [scanNoticeMessage, setScanNoticeMessage] = useState<string | null>(null);
  const [checkoutNow, setCheckoutNow] = useState(Date.now());
  const [serverClockOffset, setServerClockOffset] = useState(0);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutConfirmation, setCheckoutConfirmation] = useState<AttendanceConfirmation | null>(null);
  const checkoutInFlight = useRef(false);
  const autoAbsentTriggeredRef = useRef<boolean>(false);
  const dashboardLoadInFlight = useRef(false);
  const dashboardRequest = useRef<AbortController | null>(null);
  const lastDashboardResumeRefresh = useRef(0);

  // Poll schedule status for student's level continuously
  useEffect(() => {
    if (!user?.level) return;
    const fetchStatus = () => {
      fetch(`/api/checkin-status?level=${user.level}`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.status) {
            setCheckinStatus(data.status);
            if (data.status.serverNow) {
              const sTime = Date.parse(data.status.serverNow);
              if (Number.isFinite(sTime)) {
                setServerClockOffset(sTime - Date.now());
              }
            }
            return;
          }
          setCheckinStatus(null);
          setServerClockOffset(0);
        })
        .catch(() => {
          setCheckinStatus(null);
          setServerClockOffset(0);
        });
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, [user?.level]);

  // Live second ticker for smooth countdown timers
  useEffect(() => {
    const timer = window.setInterval(() => setCheckoutNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Safe date/time formatter — never throws RangeError on invalid dates
  const safeFormatTime = (isoOrEpoch?: string | number | null, fallback = '--:--') => {
    if (!isoOrEpoch) return fallback;
    try {
      const ms = typeof isoOrEpoch === 'number' ? isoOrEpoch : Date.parse(String(isoOrEpoch));
      if (!Number.isFinite(ms) || ms <= 0) return fallback;
      return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return fallback;
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem('sts_acknowledged_absent_weeks', JSON.stringify(acknowledgedAbsentWeeks));
    } catch {
      // Ignore storage errors so the dashboard keeps working without local persistence.
    }
  }, [acknowledgedAbsentWeeks]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem('sts_dismissed_closed_weeks', JSON.stringify(dismissedClosedWeeks));
    } catch {
      // Ignore storage errors so the dashboard keeps working without local persistence.
    }
  }, [dismissedClosedWeeks]);

  // Synchronized server time in Africa/Accra GMT
  const secureNow = checkoutNow + serverClockOffset;
  const todayUtc = new Date().toISOString().split('T')[0];
  const todayLocal = new Date().toLocaleDateString('en-CA');
  const sessionView = resolveStudentSessionView({
    checkinStatus,
    history,
    secureNowMs: secureNow,
    acknowledgedAbsentWeeks
  });
  const activeWeek = sessionView.focusWeek || checkinStatus?.activeWeek || 1;

  // Find attendance record for the currently relevant session only.
  // Previous-week check-ins stay in history but must not keep the checkout frame open.
  const activeSessionRecord = sessionView.focusRecord ?? (() => {
    return history.find(r => Number(r.weekNumber) === Number(activeWeek)) ||
      history.find(r => !r.weekNumber && (r.scheduledDate || r.date) === checkinStatus?.scheduledDate);
  })();

  const isSessionCheckedIn = sessionView.sessionPhase === 'CHECKED_IN';
  const isSessionCompleted = sessionView.uiState === 'COMPLETED_PRESENT' || sessionView.sessionPhase === 'COMPLETED';
  const isSessionAbsent = sessionView.uiState === 'SESSION_ABSENT_RESULT';
  const hasActiveSession = Boolean(activeSessionRecord) && (
    isSessionCheckedIn || isSessionCompleted || isSessionAbsent
  );

  // Reset auto-absent trigger if active session appears
  useEffect(() => {
    if (hasActiveSession) {
      autoAbsentTriggeredRef.current = false;
    }
  }, [hasActiveSession]);

  // Checkout timing
  const serverCheckInTimestamp = activeSessionRecord?.checkInTimestamp || activeSessionRecord?.timestamp;
  const checkoutDurationSeconds = activeSessionRecord?.checkoutDurationSeconds ||
    (activeSessionRecord?.requiredDurationMinutes ? activeSessionRecord.requiredDurationMinutes * 60 : (checkinStatus?.checkoutDurationSeconds || 3600));
  const checkoutAvailableAt = activeSessionRecord?.checkOutAvailableAt
    ? Date.parse(activeSessionRecord.checkOutAvailableAt)
    : (serverCheckInTimestamp ? Date.parse(serverCheckInTimestamp) + checkoutDurationSeconds * 1000 : 0);
  const hasValidCheckoutDeadline = Number.isFinite(checkoutAvailableAt) && checkoutAvailableAt > 0;
  const checkoutRemaining = isSessionCheckedIn && hasValidCheckoutDeadline ? Math.max(0, checkoutAvailableAt - secureNow) : 0;
  const checkInMs = serverCheckInTimestamp ? Date.parse(serverCheckInTimestamp) : 0;
  const elapsedMs = checkInMs > 0 ? Math.max(0, secureNow - checkInMs) : 0;


  // Check-in Window timing
  const opensAtEpoch = checkinStatus?.checkInOpensAt ? Date.parse(checkinStatus.checkInOpensAt) : null;
  const endsAtEpoch = checkinStatus?.checkInEndsAt ? Date.parse(checkinStatus.checkInEndsAt) : null;

  const secondsUntilOpen = opensAtEpoch ? Math.max(0, Math.floor((opensAtEpoch - secureNow) / 1000)) : 0;
  const secondsRemaining = endsAtEpoch ? Math.max(0, Math.floor((endsAtEpoch - secureNow) / 1000)) : 0;

  let effectiveWindowState: 'DISABLED' | 'UPCOMING_DAY' | 'BEFORE_START' | 'OPEN' | 'WARNING' | 'CLOSED' = 'DISABLED';
  if (checkinStatus?.settings?.enabled) {
    if (checkinStatus.state === 'UPCOMING_DAY') {
      effectiveWindowState = 'UPCOMING_DAY';
    } else if (opensAtEpoch && secureNow < opensAtEpoch) {
      effectiveWindowState = secondsUntilOpen === 0 ? 'OPEN' : 'BEFORE_START';
    } else if (endsAtEpoch && secureNow >= (opensAtEpoch || 0) && secureNow < endsAtEpoch) {
      effectiveWindowState = secondsRemaining <= 10 && secondsRemaining > 0 ? 'WARNING' : 'OPEN';
    } else {
      effectiveWindowState = 'CLOSED';
    }
  } else {
    effectiveWindowState = 'DISABLED';
  }

  // Refresh after the server-side finalizer has had time to persist absences.
  useEffect(() => {
    if (
      checkinStatus?.settings?.enabled &&
      effectiveWindowState === 'CLOSED' &&
      !hasActiveSession &&
      !autoAbsentTriggeredRef.current &&
      user?.id
    ) {
      autoAbsentTriggeredRef.current = true;
      const refreshTimer = window.setTimeout(() => {
        void loadStudentData(true);
      }, 65000);
      return () => window.clearTimeout(refreshTimer);
    }
  }, [effectiveWindowState, hasActiveSession, checkinStatus?.settings?.enabled, user?.id, user?.level, token]);

  useEffect(() => {
    if (isSessionAbsent) setShowAbsentExpiryModal(true);
  }, [isSessionAbsent]);

  const canMarkAttendance = sessionView.uiState === 'CHECKIN_OPEN';
  const isWindowClosedNoticeDismissed = dismissedClosedWeeks.includes(activeWeek);
  const showClosedWindowNotice = activeTab === 'OVERVIEW' && sessionView.uiState === 'WINDOW_CLOSED_WAITING' && !isWindowClosedNoticeDismissed;
  const showWaitingScheduleCard = activeTab === 'OVERVIEW' && (
    sessionView.uiState === 'NEXT_NOT_SCHEDULED' ||
    (sessionView.uiState === 'WINDOW_CLOSED_WAITING' && isWindowClosedNoticeDismissed)
  );
  const waitingCardTitle = sessionView.uiState === 'NEXT_NOT_SCHEDULED'
    ? checkinStatus?.settings?.isUnlocked ? `WEEK ${sessionView.focusWeek} IS UNLOCKED` : 'ATTENDANCE CURRENTLY CLOSED'
    : 'WAITING FOR NEXT SESSION';
  const waitingCardMessage = sessionView.uiState === 'NEXT_NOT_SCHEDULED'
    ? checkinStatus?.settings?.isUnlocked
      ? 'This week is available for your level, but its attendance date and check-in window have not been scheduled yet.'
      : 'The next attendance session has not been scheduled yet. Please check back when the programme administrator opens the next check-in window.'
    : 'The current session is closed. Please wait for the next scheduled attendance window to open.';

  useEffect(() => {
    if (!dismissedClosedWeeks.length) return;
    const stillRelevant = dismissedClosedWeeks.some(week => week === sessionView.focusWeek || week === checkinStatus?.activeWeek);
    if (!stillRelevant) {
      setDismissedClosedWeeks([]);
    }
  }, [dismissedClosedWeeks, sessionView.focusWeek, checkinStatus?.activeWeek]);

  const formatCountdown = (milliseconds: number) => {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    return `${String(Math.floor(totalSeconds / 3600)).padStart(2, '0')}:${String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
  };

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

  const handleContinueFromAbsent = () => {
    if (!sessionView.pendingAbsentWeek) return;
    setAcknowledgedAbsentWeeks(prev => prev.includes(sessionView.pendingAbsentWeek as number)
      ? prev
      : [...prev, sessionView.pendingAbsentWeek as number]);
  };

  const handleDismissClosedWindow = () => {
    setDismissedClosedWeeks(prev => prev.includes(activeWeek) ? prev : [...prev, activeWeek]);
  };

  const handleCheckout = () => {
    const studentId = user?.id;
    if (!activeSessionRecord || !hasValidCheckoutDeadline || checkoutRemaining > 0 || !navigator.geolocation || !studentId || checkoutInFlight.current) return;
    checkoutInFlight.current = true;
    setCheckoutBusy(true);
    setCheckoutMessage('Verifying your current GPS location...');
    const submitCheckoutWithPosition = (position: GeolocationPosition) => {
      void (async () => {
        try {
          const response = await fetch('/api/attendance/check-out', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude })
          });
          const data = await response.json().catch(() => null);
          if (!response.ok) {
            setCheckoutMessage(data?.error || 'Check-out failed.');
            return;
          }
          if (!isAttendanceConfirmation(data, 'CHECK-OUT', studentId)) {
            setCheckoutMessage('Attendance was recorded, but the confirmation details could not be verified. Your attendance status will refresh; please do not submit again.');
            await loadStudentData(true);
            return;
          }
          setCheckoutMessage('');
          setCheckoutConfirmation(data);
          await loadStudentData(true);
          await fetchStudentStats();
        } catch {
          setCheckoutMessage('Check-out failed. Please try again.');
        } finally {
          checkoutInFlight.current = false;
          setCheckoutBusy(false);
        }
      })();
    };

    navigator.geolocation.getCurrentPosition(
      submitCheckoutWithPosition,
      async position => {
        if (position.code === position.PERMISSION_DENIED) {
          setCheckoutMessage('Check-out unavailable. Allow location access in your browser settings, then retry.');
          checkoutInFlight.current = false;
          setCheckoutBusy(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          submitCheckoutWithPosition,
          () => {
            setCheckoutMessage('Check-out unavailable. Your current GPS location could not be verified. Please enable device location and retry.');
            checkoutInFlight.current = false;
            setCheckoutBusy(false);
          },
          { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 5000 }
    );
  };

  // Helper to open scanner safely with user feedback
  const handleOpenScanner = () => {
    if (canMarkAttendance) {
      setIsScannerOpen(true);
      setScanNoticeMessage(null);
      return;
    }

    if (isSessionCompleted) {
      setScanNoticeMessage('Attendance completed! You have already finished your attendance for this week.');
    } else if (isSessionCheckedIn) {
      setScanNoticeMessage(`Check-in verified! Attendance session is currently in progress (${formatMS(Math.floor(checkoutRemaining / 1000))} remaining until checkout).`);
    } else if (isSessionAbsent) {
      setScanNoticeMessage('The check-in window closed before you could record attendance. You have been marked ABSENT for Week ' + (sessionView.pendingAbsentWeek ?? activeWeek) + '.');
    } else if (sessionView.uiState === 'UPCOMING_COUNTDOWN') {
      setScanNoticeMessage(`Check-in opens in ${formatHMS(secondsUntilOpen)} at ${checkinStatus?.startTime || 'the scheduled time'}.`);
    } else if (sessionView.uiState === 'UPCOMING_DAY') {
      setScanNoticeMessage(`Attendance closed. Next check-in session is on ${checkinStatus?.scheduledDay} at ${checkinStatus?.startTime}.`);
    } else if (sessionView.uiState === 'NEXT_NOT_SCHEDULED') {
      setScanNoticeMessage('The next attendance session has not been scheduled yet. Please check back when the administrator opens the next check-in window.');
    } else {
      setScanNoticeMessage('Attendance check-in window is currently closed.');
    }
    setTimeout(() => setScanNoticeMessage(null), 5000);
  };

  useEffect(() => {
    if (!user?.id || user.status !== 'APPROVED' || !assignedSchool) return;

    try {
      const storageKey = `sts_celebrated_school_${user.id}`;
      const celebrated = browserStorage.getItem(storageKey);
      if (celebrated !== assignedSchool.id) {
        setShowAssignmentCelebration(true);
      }
    } catch {
      setShowAssignmentCelebration(true);
    }
  }, [user?.id, user?.status, assignedSchool?.id, assignedSchool]);

  const handleCloseAssignmentCelebration = () => {
    setShowAssignmentCelebration(false);
    if (user?.id && assignedSchool?.id) {
      try {
        browserStorage.setItem(`sts_celebrated_school_${user.id}`, assignedSchool.id);
      } catch {
        /* ignore storage errors */
      }
    }
  };

  useEffect(() => {
    if (!user?.id || user.role !== 'STUDENT') return;
    const currentLevel = user.level;
    if (!currentLevel) return;

    try {
      const storageKey = `sts_celebrated_level_${user.id}`;
      const storedLevel = Number(browserStorage.getItem(storageKey) || 0);
      if (storedLevel > 0 && storedLevel !== currentLevel) {
        // Student was promoted to a new level.
        setPromotionLevel(currentLevel);
        setShowPromotionCelebration(true);
      }
    } catch {
      /* ignore storage errors */
    }
  }, [user?.id, user?.role, user?.level]);

const handleClosePromotionCelebration = () => {
    setShowPromotionCelebration(false);
    setPromotionLevel(null);
    if (user?.id && user?.level) {
      try {
        browserStorage.setItem(`sts_celebrated_level_${user.id}`, String(user.level));
      } catch {
        /* ignore storage errors */
      }
    }
  };
  useEffect(() => {
    if (!user?.id || user.status !== 'APPROVED' || user.pendingReassignment) return;

    const self = cohortMembers.find(m => m.student.id === user.id);
    if (!self || self.completedWeeks < 6) return;

    try {
      const storageKey = `sts_advanced_semester_${user.id}`;
      const alreadyAdvanced = browserStorage.getItem(storageKey) === 'true';
      if (alreadyAdvanced) return;
      setShowSemesterComplete(true);
    } catch {
      setShowSemesterComplete(true);
    }
  }, [user?.id, user?.status, user?.pendingReassignment, cohortMembers]);

  const handleGoToNextSemester = async () => {
    if (!user?.id || isAdvancing) return;
    setIsAdvancing(true);
    setAdvanceMessage('');
    try {
      const res = await fetch(`/api/students/${user.id}/advance-semester`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (res.ok) {
        setShowSemesterComplete(false);
        setAdvanceMessage('Semester advanced! You will be redirected to the pending reassignment screen.');
        try {
          browserStorage.setItem(`sts_advanced_semester_${user.id}`, 'true');
        } catch {
          /* ignore storage errors */
        }
        // Refresh the user so the app routes to the PendingReassignmentScreen.
        await refreshUser();
      } else {
        setAdvanceMessage(data.error || 'Failed to advance semester.');
      }
    } catch (err) {
      setAdvanceMessage('Network error while advancing semester.');
    } finally {
      setIsAdvancing(false);
    }
  };

  // Load assigned school and attendance history
  useEffect(() => {
    if (user?.id) {
      loadStudentData();

      // Check first-time tour auto-launch
      const tourKey = `sts_tour_completed_v1_${user.id}`;
      const hasCompletedTour = browserStorage.getItem(tourKey);
      if (!hasCompletedTour) {
        setIsTourOpen(true);
      }

      // Auto-open scanner modal if user scanned QR code URL with ?qr= parameter
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('qr')) {
        setIsScannerOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Live auto-refresh — student data (stats, school, cohort, history) refreshes
  // every 30 seconds and whenever the tab regains focus so admin changes
  // (approval, assignment) and new attendance records appear immediately.
  useEffect(() => {
    if (!user?.id || user.status !== 'APPROVED') return;

    const refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadStudentData();
    }, 30000);

    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastDashboardResumeRefresh.current < 1500) return;
      lastDashboardResumeRefresh.current = Date.now();
      void loadStudentData();
    };

    window.addEventListener('focus', refreshOnResume);
    document.addEventListener('visibilitychange', refreshOnResume);

    return () => {
      clearInterval(refreshTimer);
      window.removeEventListener('focus', refreshOnResume);
      document.removeEventListener('visibilitychange', refreshOnResume);
      dashboardRequest.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.status]);

  // Note: real-time updates are handled by the 30-second polling interval and
  // the focus/visibilitychange listeners defined above. A Supabase realtime
  // subscription was previously here but used require() (Node.js only) which
  // crashes the browser build — it has been removed.

  const handleCloseTour = () => {
    setIsTourOpen(false);
    if (user?.id) {
      browserStorage.setItem(`sts_tour_completed_v1_${user.id}`, 'true');
    }
  };

  const loadStudentData = async (force = false) => {
    if (!user) return;
    if (dashboardLoadInFlight.current && !force) return;
    if (force && dashboardRequest.current) {
      dashboardRequest.current.abort();
    }
    dashboardLoadInFlight.current = true;
    const controller = new AbortController();
    dashboardRequest.current = controller;

    try {
    fetchStudentStats();

    // Fetch assigned school
    if (user.assignedSchoolId) {
      try {
        const res = await fetch('/api/schools', { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          const found = data.schools.find((s: School) => s.id === user.assignedSchoolId);
          if (found) setAssignedSchool(found);
        }
      } catch (err) {
        console.error('Failed to fetch assigned school:', err);
      }

      // Fetch cohort members with 6-week breakdown
      try {
        const res = await fetch(`/api/schools/${user.assignedSchoolId}/cohort`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal
        });
        if (res.ok) {
          const data = await res.json();
          setCohortMembers(data.cohort || []);
        }
      } catch (err) {
        console.error('Failed to fetch school cohort:', err);
      }
    }

    // Fetch history
    try {
      const res = await fetch(`/api/attendance/history?studentUserId=${encodeURIComponent(user.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal
      });
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history || []);
        if (data.serverNow) {
          const serverNow = Date.parse(data.serverNow);
          if (Number.isFinite(serverNow)) {
            setServerClockOffset(serverNow - Date.now());
            setCheckoutNow(Date.now());
          }
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) console.error('Failed to fetch attendance history:', err);
    }

    // Fetch programme history (framed completion/certificate records)
    try {
      const res = await fetch(`/api/programme-history/${encodeURIComponent(user.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal
      });
      if (res.ok) {
        const data = await res.json();
        setProgrammeHistory(data.history || []);
      }
    } catch (err) {
      if (!controller.signal.aborted) console.error('Failed to fetch programme history:', err);
    }
    } finally {
      dashboardLoadInFlight.current = false;
      if (dashboardRequest.current === controller) dashboardRequest.current = null;
    }
  };


  const handleScannerSuccess = () => {
    setActiveTab('OVERVIEW');
    dashboardLoadInFlight.current = false;
    void loadStudentData(true);
    void fetchStudentStats();
  };

  const sidebarItems: Array<{ tab: typeof activeTab; label: string; icon: React.ReactNode; count?: number }> = [
    { tab: 'OVERVIEW', label: 'Home', icon: <BarChart2 className="h-5 w-5" /> },
    { tab: 'COHORT', label: 'Members', icon: <Users className="h-5 w-5" />, count: cohortMembers.length },
    { tab: 'HISTORY', label: 'Attendance history', icon: <Calendar className="h-5 w-5" />, count: history.length },
    { tab: 'INTRODUCTION_LETTER', label: 'Introduction letter', icon: <FileText className="h-5 w-5" /> },
    { tab: 'HISTORY_RECORDS', label: 'Programme records', icon: <GraduationCap className="h-5 w-5" /> },
    { tab: 'PROFILE', label: 'Profile', icon: <User className="h-5 w-5" /> }
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-28 lg:flex lg:pb-0">
      {/* Desktop sidebar (bottom navigation is used below lg) */}
      <aside className="hidden lg:sticky lg:top-20 lg:flex lg:h-[calc(100vh-5rem)] lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white" aria-label="Student navigation">
        <div className="px-4 pt-5">
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 text-sm font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 active:scale-[0.98]"
          >
            <QrCode className="h-5 w-5" />
            Scan to check in
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {sidebarItems.map(item => {
            const active = activeTab === item.tab;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => setActiveTab(item.tab)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                  active
                    ? 'bg-emerald-700 font-semibold text-white shadow-sm'
                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className={active ? 'text-white' : 'text-slate-400'}>{item.icon}</span>
                <span className="flex-1 truncate">{item.label}</span>
                {item.count ? (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-xs font-semibold text-emerald-800">Need help?</p>
            <p className="mt-0.5 text-xs text-slate-600">Contact the STS Coordinator</p>
            <a
              href={`tel:${STS_COORDINATOR_PHONE}`}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
            >
              <Phone className="h-4 w-4" />
              {STS_COORDINATOR_PHONE_DISPLAY}
            </a>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
      {/* Top Welcome Back Hero Banner - Shown ONLY on Home/Overview Screen */}
      {activeTab === 'OVERVIEW' && (
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white pt-8 pb-6 px-4 sm:px-6 lg:px-8 shadow-sm relative">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
            <div className="flex items-center gap-4">
              <UserAvatar
                src={user?.profilePhotoUrl}
                name={`${user?.firstName || ''} ${user?.lastName || ''}`}
                size="xl"
                className="rounded-2xl border-2 border-emerald-400 shadow-md"
              />
              <div>
                <div className="flex items-center gap-2" />
                <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">
                  Welcome back, {user?.firstName} {user?.lastName}!
                </h1>
                <p className="text-xs sm:text-sm text-emerald-100/90 font-medium mt-0.5">
                  {user?.programmeName || 'Programme'} • Index: {user?.indexNumber}
                </p>
              </div>
            </div>

            {/* Quick Mark Attendance & How-To Tour Actions */}
            <div className="flex flex-col gap-3 w-full md:w-auto shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setIsTourOpen(true)}
                  className="px-4 py-3 bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm rounded-xl border border-white/20 flex items-center justify-center gap-2 transition-all active:scale-95"
                  title="Interactive Attendance How-To Tour"
                >
                  <HelpCircle className="w-4 h-4 text-amber-300" />
                  <span>Quick Guide</span>
                </button>

                <button
                  onClick={handleOpenScanner}
                  disabled={!canMarkAttendance}
                  className={`flex-1 md:flex-none px-6 py-3 font-bold text-xs sm:text-sm rounded-xl shadow-sm flex items-center justify-center gap-2 transition-all ${
                    !canMarkAttendance
                      ? 'bg-slate-700/80 text-slate-300 cursor-not-allowed border border-slate-600'
                      : 'bg-amber-500 hover:bg-amber-600 text-slate-950 active:scale-95 shadow-md shadow-amber-500/20'
                  }`}
                >
                  <QrCode className="w-5 h-5 text-current" />
                  <span>
                    {isSessionCompleted
                      ? 'Attendance Completed'
                      : isSessionCheckedIn
                      ? 'Session In Progress'
                      : isSessionAbsent
                      ? 'Marked Absent (0 Pts)'
                      : effectiveWindowState === 'UPCOMING_DAY'
                      ? 'Attendance Closed'
                      : effectiveWindowState === 'BEFORE_START'
                      ? `Opens in ${formatHMS(secondsUntilOpen)}`
                      : effectiveWindowState === 'OPEN' || effectiveWindowState === 'WARNING'
                      ? "Mark Today's Attendance"
                      : effectiveWindowState === 'CLOSED'
                      ? 'Attendance Closed'
                      : "Mark Today's Attendance"}
                  </span>
                  {isSessionCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 ml-1" />
                  ) : canMarkAttendance ? (
                    <Sparkles className="w-4 h-4 text-slate-900 ml-1" />
                  ) : null}
                </button>
              </div>

              {/* Notice Message if student taps when disabled */}
              {scanNoticeMessage && (
                <div className="text-[11px] font-bold text-amber-200 bg-amber-950/80 px-3 py-1.5 rounded-lg border border-amber-400/40 animate-fadeIn">
                  {scanNoticeMessage}
                </div>
              )}

              {/* Status Badge below button if checked in */}
              {hasActiveSession && (
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200 bg-emerald-950/60 px-3 py-1.5 rounded-lg border border-emerald-500/30">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    {isSessionCheckedIn
                      ? 'Check-In Verified • Attendance In Progress'
                      : isSessionCompleted
                      ? 'Attendance Session Fully Completed (+1 Mark)'
                      : 'Session Expired • Recorded as ABSENT (0 Marks)'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {user?.level === 300 && <OutProgrammeStudentFlow />}

      {/* ── 1. ABSENT CARD — Shown only for the session that actually expired ── */}
      {activeTab === 'OVERVIEW' && isSessionAbsent && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-rose-400/80 bg-white shadow-lg overflow-hidden">
            <div className="bg-rose-600 px-5 py-3 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <XCircle className="w-5 h-5 text-white" />
                <span className="text-sm font-black uppercase tracking-wider">
                  ATTENDANCE STATUS: ABSENT (0 MARKS)
                </span>
              </div>
              <span className="text-xs font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
                Week {sessionView.pendingAbsentWeek ?? activeSessionRecord?.weekNumber ?? activeWeek} Missed
              </span>
            </div>
            <div className="px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-base font-black text-rose-700">Check-in Window Closed</p>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
                  You did not complete check-in before the scheduled timer window closed.
                  In accordance with the programme attendance rules, you have been recorded as <strong>ABSENT</strong> with <strong>0 marks</strong> for Week {(sessionView.pendingAbsentWeek ?? activeSessionRecord?.weekNumber ?? activeWeek)}. Checkout is disabled for this session.
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Marks Awarded</p>
                <p className="text-3xl font-black text-rose-600">0 Pts</p>
                <button
                  type="button"
                  onClick={handleContinueFromAbsent}
                  className="mt-3 w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider transition-all"
                >
                  VIEW NEXT SESSION
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showWaitingScheduleCard && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-sky-300 bg-white shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-sky-600 to-cyan-600 px-5 py-3 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-white" />
                <span className="text-sm font-black uppercase tracking-wider">NEXT ATTENDANCE SESSION</span>
              </div>
              <span className="text-xs font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
                Week {sessionView.nextWeek}
              </span>
            </div>
            <div className="px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-base font-black text-sky-700">{waitingCardTitle}</p>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
                  {waitingCardMessage}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Status</p>
                <p className="text-xl font-black text-sky-600">Waiting</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. ATTENDANCE IN PROGRESS CARD — Checkout timer active ── */}
      {activeTab === 'OVERVIEW' && isSessionCheckedIn && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-amber-400/70 bg-white shadow-lg overflow-hidden">
            <div className={`px-5 py-3 flex items-center justify-between ${checkoutRemaining === 0 && hasValidCheckoutDeadline ? 'bg-emerald-500' : 'bg-amber-500'}`}>
              <div className="flex items-center gap-2">
                {checkoutRemaining === 0 && hasValidCheckoutDeadline
                  ? <CheckCircle2 className="w-5 h-5 text-white" />
                  : <Clock className="w-5 h-5 text-amber-950" />
                }
                <span className={`text-sm font-black uppercase tracking-wider ${checkoutRemaining === 0 && hasValidCheckoutDeadline ? 'text-white' : 'text-amber-950'}`}>
                  {checkoutRemaining === 0 && hasValidCheckoutDeadline
                    ? '✓ ATTENDANCE TIME COMPLETED — READY FOR CHECKOUT'
                    : 'ATTENDANCE IN PROGRESS'}
                </span>
              </div>
              <span className={`text-xs font-bold ${checkoutRemaining === 0 && hasValidCheckoutDeadline ? 'text-white/80' : 'text-amber-950/70'}`}>
                In: {safeFormatTime(serverCheckInTimestamp)}
              </span>
            </div>

            {/* Elapsed / Remaining timers */}
            <div className="px-5 py-4 grid grid-cols-2 gap-4 border-b border-slate-100">
              <div className="text-center">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Elapsed Attendance Time</p>
                <p className="text-2xl font-black text-slate-900 tabular-nums font-mono">
                  {formatCountdown(elapsedMs)}
                </p>
              </div>
              <div className="text-center">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Checkout Available In</p>
                <p className={`text-2xl font-black tabular-nums font-mono ${!hasValidCheckoutDeadline ? 'text-slate-400' : checkoutRemaining === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {!hasValidCheckoutDeadline ? '--:--:--' : formatCountdown(checkoutRemaining)}
                </p>
              </div>
            </div>

            {/* Mark + Checkout button */}
            <div className="px-5 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Mark</p>
                <p className="text-lg font-black text-slate-900 mt-0.5">
                  +{activeSessionRecord?.marksAvailable ?? 1} Mark
                  <span className="ml-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    {checkoutRemaining === 0 ? 'READY FOR CHECKOUT' : 'PENDING CHECK-OUT'}
                  </span>
                </p>
                {hasValidCheckoutDeadline && checkoutRemaining > 0 && (
                  <p className="text-xs text-slate-400 mt-1">
                    Checkout becomes available at {safeFormatTime(checkoutAvailableAt)}
                    {' '}• Required Duration: {Math.floor(checkoutDurationSeconds / 60)} min
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={checkoutBusy || !hasValidCheckoutDeadline || checkoutRemaining > 0}
                onClick={handleCheckout}
                className={`w-full sm:w-auto px-8 py-4 rounded-2xl text-sm font-black tracking-wider uppercase flex items-center justify-center gap-2 transition-all ${
                  checkoutBusy
                    ? 'bg-slate-100 text-slate-400 border-2 border-slate-200 cursor-wait'
                    : !hasValidCheckoutDeadline || checkoutRemaining > 0
                    ? 'bg-slate-100 text-slate-400 border-2 border-slate-200 cursor-not-allowed'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-white border-2 border-emerald-600 animate-pulse active:scale-95 shadow-md shadow-emerald-500/30'
                }`}
              >
                <LogOut className="w-5 h-5" />
                <span>
                  {checkoutBusy
                    ? 'Verifying GPS...'
                    : !hasValidCheckoutDeadline
                    ? '🔒 Syncing...'
                    : checkoutRemaining > 0
                    ? '🔒 CHECK OUT'
                    : 'CHECK OUT'}
                </span>
              </button>
            </div>

            {checkoutMessage && (
              <div className="mx-5 mb-4 text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-xl">
                {checkoutMessage}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 3. COMPLETED ATTENDANCE CARD ── */}
      {activeTab === 'OVERVIEW' && isSessionCompleted && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-emerald-400/60 bg-white shadow-lg overflow-hidden">
            <div className="bg-emerald-500 px-5 py-3 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-white" />
                <span className="text-sm font-black uppercase tracking-wider">✓ ATTENDANCE COMPLETED</span>
              </div>
              <span className="text-xs font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
                Week {activeSessionRecord?.weekNumber || activeWeek} of 6
              </span>
            </div>
            <div className="px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-base font-black text-emerald-600">✓ Status: COMPLETED</p>
                <p className="text-xs text-slate-500">
                  <span className="font-bold text-slate-700">Check-in:</span>{' '}
                  {safeFormatTime(serverCheckInTimestamp, activeSessionRecord?.time || '--:--')}
                  {activeSessionRecord?.checkOutTimestamp && (
                    <>
                      {' '}•{' '}
                      <span className="font-bold text-slate-700">Check-out:</span>{' '}
                      {safeFormatTime(activeSessionRecord.checkOutTimestamp)}
                    </>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Mark Awarded</p>
                <p className="text-2xl font-black text-amber-600">+{Number(activeSessionRecord?.marksAwarded ?? activeSessionRecord?.marksAvailable ?? 1)} Pt</p>
                <p className="text-xs font-bold text-emerald-600">✓ AWARDED</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. CHECK-IN WINDOW OPEN CARD (with RED BLINKING TIMER and 10s WARNING FRAME) ── */}
      {activeTab === 'OVERVIEW' && sessionView.uiState === 'CHECKIN_OPEN' && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-rose-300 bg-white shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 px-5 py-3 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-ping" />
                <span className="text-sm font-black uppercase tracking-wider">
                  WEEKLY STS ATTENDANCE IS OPEN
                </span>
              </div>
              <span className="text-xs font-bold bg-white/20 px-2.5 py-0.5 rounded-full">
                Week {activeWeek} of 6
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Complete Your Check-In Now
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-lg">
                    Scan your school's QR code, verify GPS coordinates, and complete the face liveness check before the timer reaches zero.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenScanner}
                  className="w-full sm:w-auto px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-sm rounded-2xl shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <QrCode className="w-5 h-5" />
                  <span>Mark Today's Attendance</span>
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </button>
              </div>

              {/* 9. RED BLINKING CHECK-IN COUNTDOWN */}
              <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 animate-pulse">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-rose-600 animate-ping shrink-0" />
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-rose-900 block">
                      🔴 CHECK-IN TIME REMAINING
                    </span>
                    <span className="text-[11px] text-rose-700 font-medium">
                      Closes at {safeFormatTime(checkinStatus?.checkInEndsAt)} • Auto-absent upon expiry
                    </span>
                  </div>
                </div>
                <div className="font-mono text-2xl sm:text-3xl font-black text-rose-600 tabular-nums tracking-wider">
                  {formatMS(secondsRemaining)}
                </div>
              </div>

              {/* 12. 10-SECOND WARNING FRAME */}
              {effectiveWindowState === 'WARNING' && secondsRemaining <= 10 && secondsRemaining > 0 && (
                <div className="p-5 rounded-2xl bg-rose-600 text-white border-2 border-rose-700 shadow-xl shadow-rose-600/30 ring-4 ring-rose-500/40 animate-pulse text-center space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 text-rose-100">
                    <AlertTriangle className="w-5 h-5 text-amber-300" />
                    CHECK-IN ABOUT TO CLOSE
                  </div>
                  <p className="text-xs font-medium text-rose-100 max-w-md mx-auto">
                    Please complete your attendance before the timer reaches zero. Non-scanners will automatically be marked ABSENT.
                  </p>
                  <div className="font-mono text-4xl font-black tabular-nums tracking-widest text-amber-300">
                    00:{String(secondsRemaining).padStart(2, '0')}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 5. BEFORE START TIME CARD — Live countdown until open ── */}
      {activeTab === 'OVERVIEW' && sessionView.uiState === 'UPCOMING_COUNTDOWN' && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border-2 border-amber-300 bg-white shadow-md p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-amber-100 text-amber-800">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-800">
                  Check-In Window Opens Today
                </div>
                <div className="text-base font-black text-slate-900 mt-0.5">
                  Scheduled opening at {checkinStatus?.startTime || '08:00 AM'}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  The check-in window opens automatically. You do not need to refresh the page.
                </p>
              </div>
            </div>
            <div className="text-right bg-amber-50 rounded-2xl px-5 py-3 border border-amber-200 self-stretch sm:self-auto flex flex-col justify-center">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                Check-In Opens In
              </div>
              <div className="font-mono text-2xl font-black text-amber-900 tabular-nums">
                {formatHMS(secondsUntilOpen)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 6. UPCOMING DAY CARD — Closed until scheduled weekday ── */}
      {activeTab === 'OVERVIEW' && sessionView.uiState === 'UPCOMING_DAY' && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-slate-100 text-slate-600">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Attendance Schedule
                </div>
                <div className="text-base font-black text-slate-900 mt-0.5">
                  ATTENDANCE CLOSED
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Next check-in session: <strong className="text-slate-800">{checkinStatus?.scheduledDay || 'Monday'}, {checkinStatus?.startTime || '08:00 AM'}</strong>
                </p>
              </div>
            </div>
            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 font-bold text-xs border border-slate-200 self-start sm:self-auto">
              Session Not Open Today
            </span>
          </div>
        </div>
      )}

      {/* ── 7. WINDOW CLOSED CARD ── */}
      {showClosedWindowNotice && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border border-rose-200 bg-white shadow-sm p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <div className="p-3 rounded-xl bg-rose-50 text-rose-600">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-rose-700">
                  Session Expired
                </div>
                <div className="text-base font-black text-slate-900 mt-0.5">
                  Check-in Window Closed for Week {activeWeek}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  The check-in window has ended. Students who did not complete check-in are marked ABSENT.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismissClosedWindow}
              aria-label="Dismiss session expired notice"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">


        {/* TAB 1: OVERVIEW & STATS */}
        {activeTab === 'OVERVIEW' && (
          <div className="space-y-6">
            {/* Metrics Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Attendance % */}
              <div className="p-5 rounded-2xl bg-white border border-slate-100 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Attendance Rate</span>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                    <BarChart2 className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-900">
                    {studentStats?.attendancePercentage || 0}%
                  </div>
                  <p className="text-[11px] text-emerald-600 font-semibold mt-1">
                    Required threshold: 75%+
                  </p>
                </div>
              </div>

              {/* Total Marks */}
              <div className="p-5 rounded-2xl bg-white border border-slate-100 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Marks</span>
                  <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                    <Award className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-900">
                    {studentStats?.totalMarks || 0} <span className="text-sm font-normal text-slate-500">Pts</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    +1 Mark per present session
                  </p>
                </div>
              </div>

              {/* Present Days */}
              <div className="p-5 rounded-2xl bg-white border border-slate-100 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Present Days</span>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-900">
                    {studentStats?.totalPresent || 0}
                  </div>
                  <p className="text-[11px] text-emerald-600 font-medium mt-1">Verified on-site</p>
                </div>
              </div>

              {/* Absent Days */}
              <div className="p-5 rounded-2xl bg-white border border-slate-100 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Absent Days</span>
                  <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-900">
                    {studentStats?.totalAbsent || 0}
                  </div>
                  <p className="text-[11px] text-rose-600 font-medium mt-1">Out of {studentStats?.totalSessions || 6} sessions</p>
                </div>
              </div>
            </div>

            {/* Assigned School Card */}
            <div className="p-6 rounded-2xl bg-gradient-to-br from-emerald-900 to-teal-900 text-white shadow-sm relative overflow-hidden">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/30 text-amber-300 font-bold text-[11px]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    PERMANENTLY ASSIGNED OUT-POST
                  </div>
                  <h3 className="text-2xl font-black tracking-tight text-white">
                    {assignedSchool ? assignedSchool.name : user?.assignedSchoolName || 'Assigning Out-Post...'}
                  </h3>
                  <p className="text-xs text-emerald-100/90 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>
                      GPS Coords: {assignedSchool?.latitude || '5.5580'}, {assignedSchool?.longitude || '-0.1982'} •
                      Radius: {getSchoolRadiusMeters(assignedSchool)}m
                    </span>
                  </p>
                  <p className="text-xs text-amber-300 font-mono font-semibold">
                    School Permanent QR Token: {assignedSchool?.qrCodeToken || 'STS-SCH-01'}
                  </p>
                  <p className="text-xs text-white font-semibold">
                    Supervisor: {user?.assignedSupervisorName || 'No supervisor assigned'}
                  </p>
                </div>

                <div className="bg-white/10 p-4 rounded-xl border border-white/20 text-center shrink-0 w-full md:w-auto">
                  <div className="text-[10px] text-emerald-200 font-bold uppercase tracking-wider mb-1">
                    Check-in Eligibility
                  </div>
                  <div className="text-xs font-bold text-white flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    QR + GPS + Face Verification Ready
                  </div>
                </div>
              </div>
            </div>

            {/* 6-Week STS Progress Summary Banner in Overview */}
            <button
              type="button"
              onClick={() => setActiveTab('INTRODUCTION_LETTER')}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-white p-5 text-left shadow-sm transition hover:border-emerald-400 hover:bg-emerald-50/40"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><FileText className="h-5 w-5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-black text-slate-900">STS Introduction Letter</span>
                  <span className="mt-1 block text-xs text-slate-600">Download the approved letter for {assignedSchool?.name || user?.assignedSchoolName || 'your assigned school'}.</span>
                </span>
              </span>
              <ArrowRight className="h-5 w-5 shrink-0 text-emerald-700" />
            </button>

            {cohortMembers.length > 0 && (
              <div className="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-100 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                      <Users className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900">
                        6-Week Requirement
                      </span>
                      <h3 className="text-base font-bold leading-snug text-slate-900">
                        Members Attendance Progress
                      </h3>
                      <p className="text-xs text-slate-500">
                        Weekly STS sessions for members at your school
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('COHORT')}
                    className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition-all hover:bg-emerald-100 sm:w-auto"
                  >
                    View full table
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {cohortMembers.map((mem) => {
                    const isSelf = mem.student.id === user?.id;
                    const completed = mem.completedWeeks;
                    return (
                      <div
                        key={mem.student.id}
                        className={`p-4 rounded-xl border text-xs space-y-3 ${
                          isSelf
                            ? 'bg-emerald-50/70 border-emerald-300 ring-2 ring-emerald-500/20'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-slate-900">
                                {mem.student.firstName} {mem.student.lastName}
                              </span>
                              {isSelf && <span className="shrink-0 rounded bg-emerald-600 px-1.5 py-px text-[9px] font-black text-white">YOU</span>}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-500">
                              {mem.student.indexNumber}
                            </div>
                          </div>
                          <span className="shrink-0 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 font-mono text-[11px] font-black text-amber-700">
                            +{mem.totalMarks} marks
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5, 6].map((wNum) => {
                            const rawStatus = mem.weeks[wNum - 1]?.status ?? 'UNMARKED';
                            const normalizedStatus = normalizeAttendanceStatus(rawStatus);
                            const statusClass = normalizedStatus === 'PRESENT'
                              ? 'bg-emerald-600'
                              : normalizedStatus === 'INCOMPLETE'
                              ? 'bg-amber-400'
                              : normalizedStatus === 'ABSENT'
                              ? 'bg-rose-500'
                              : 'bg-slate-200';

                            return (
                              <div
                                key={wNum}
                                title={`Week ${wNum}: ${normalizedStatus}`}
                                className={`flex-1 h-2 rounded-full ${statusClass}`}
                              />
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                          <span>Weeks 1–6</span>
                          <span>{completed}/6 sessions marked</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recent Check-ins */}
            <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="recent-checkins-title">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                    <Calendar className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 id="recent-checkins-title" className="text-base font-bold leading-tight text-slate-900">Recent check-ins</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Your latest attendance records</p>
                  </div>
                </div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('HISTORY')}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    View all
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">No check-ins yet</p>
                  <p className="mt-1 text-xs text-slate-500">Tap <span className="font-semibold">Scan</span> below when you arrive at your school to record attendance.</p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
                  {history.slice(0, 3).map((item) => {
                    const status = normalizeAttendanceStatus(item.status);
                    const tone = status === 'PRESENT'
                      ? { icon: 'bg-emerald-100 text-emerald-700', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700', label: 'Present' }
                      : status === 'INCOMPLETE'
                      ? { icon: 'bg-amber-100 text-amber-700', pill: 'border-amber-200 bg-amber-50 text-amber-800', label: 'Incomplete' }
                      : status === 'ABSENT'
                      ? { icon: 'bg-rose-100 text-rose-700', pill: 'border-rose-200 bg-rose-50 text-rose-700', label: 'Absent' }
                      : { icon: 'bg-slate-100 text-slate-500', pill: 'border-slate-200 bg-slate-50 text-slate-600', label: 'Unmarked' };
                    const when = new Date(`${item.date}T${item.time}`);
                    const dateLabel = Number.isNaN(when.getTime())
                      ? `${item.date} · ${item.time}`
                      : `${when.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
                    const isOverride = item.checkInMethod === 'ADMIN_OVERRIDE';

                    return (
                      <li key={item.id} className="flex items-start gap-3 bg-white p-3.5 sm:items-center">
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone.icon}`}>
                          <CheckCircle2 className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {item.weekNumber ? `Week ${item.weekNumber}` : item.schoolName}
                            </p>
                            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone.pill}`}>
                              {tone.label}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {item.weekNumber ? `${item.schoolName} · ` : ''}{dateLabel}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {isOverride
                              ? 'Recorded by the STS coordinator'
                              : `${item.gpsVerified ? 'Location verified' : 'Location not verified'}${typeof item.distanceMeters === 'number' ? ` (${Math.round(item.distanceMeters)} m)` : ''} · ${item.livenessVerified ? 'Face verified' : 'Face not verified'}`}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {activeTab === 'INTRODUCTION_LETTER' && (
          <StudentIntroductionLetter onBack={() => setActiveTab('OVERVIEW')} />
        )}

        {/* TAB 2: 6-WEEK STS COHORT TABLE */}
        {activeTab === 'COHORT' && (
          <div className="space-y-5 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-6">
            <header className="space-y-4 border-b border-slate-100 pb-5">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Users className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-xl font-bold leading-tight text-slate-900 sm:text-2xl">Members</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {assignedSchool?.name || user?.assignedSchoolName || 'Your school out-post'}
                  </p>
                </div>
              </div>

              <p className="text-sm leading-6 text-slate-500">
                Weekly STS attendance for every approved student at your school. One session a week for six weeks.
              </p>

              <dl className="grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <dt className="text-[11px] font-medium text-slate-500">Members</dt>
                  <dd className="mt-0.5 text-lg font-bold text-slate-900">{cohortMembers.length}</dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <dt className="text-[11px] font-medium text-slate-500">Required</dt>
                  <dd className="mt-0.5 text-lg font-bold text-slate-900">6 <span className="text-xs font-medium text-slate-500">sessions</span></dd>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                  <dt className="text-[11px] font-medium text-emerald-700">Your progress</dt>
                  <dd className="mt-0.5 text-lg font-bold text-emerald-800">
                    {cohortMembers.find(member => member.student.id === user?.id)?.completedWeeks ?? 0}
                    <span className="text-xs font-medium text-emerald-700">/6</span>
                  </dd>
                </div>
              </dl>
            </header>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200">
                    <th className="p-3.5 font-extrabold">Student Member</th>
                    <th className="p-3.5 text-center font-extrabold">Index No.</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 1</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 2</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 3</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 4</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 5</th>
                    <th className="p-3.5 text-center font-extrabold">Wk 6</th>
                    <th className="p-3.5 text-center font-extrabold">Progress</th>
                    <th className="p-3.5 text-right font-extrabold">Total Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cohortMembers.map((member) => {
                    const isCurrentUser = member.student.id === user?.id;
                    const percent = Math.min(100, Math.round((member.completedWeeks / 6) * 100));

                    return (
                      <tr
                        key={member.student.id}
                        className={`hover:bg-slate-50/70 transition-colors ${
                          isCurrentUser ? 'bg-emerald-50/40 border-l-4 border-l-emerald-600' : ''
                        }`}
                      >
                        <td className="p-3.5">
                          <div className="flex items-center gap-3">
                            <UserAvatar
                              src={member.student.profilePhotoUrl}
                              name={`${member.student.firstName} ${member.student.lastName}`}
                              size="md"
                            />
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{member.student.firstName} {member.student.lastName}</span>
                                {isCurrentUser && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-black text-[9px]">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {member.student.programmeName || 'Programme'}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="p-3.5 text-center font-mono font-bold text-slate-700">
                          {member.student.indexNumber}
                        </td>

                        {/* Weeks 1 through 6 */}
                        {member.weeks.map((week) => {
                          const normalizedStatus = normalizeAttendanceStatus(week.status);
                          const statusTone = normalizedStatus === 'PRESENT'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : normalizedStatus === 'INCOMPLETE'
                            ? 'bg-amber-400 text-amber-950 border-amber-400'
                            : normalizedStatus === 'ABSENT'
                            ? 'bg-rose-500 text-white border-rose-500'
                            : 'bg-slate-100 text-slate-500 border-slate-200';

                          return (
                            <td key={week.weekNumber} className="p-2 text-center">
                              <div
                                className={`inline-flex flex-col items-center justify-center min-w-[62px] px-2 py-1.5 rounded-lg border font-black text-[9px] shadow-xs ${statusTone}`}
                                title={`Week ${week.weekNumber}: ${normalizedStatus}`}
                              >
                                <span className="flex items-center gap-1">
                                  {normalizedStatus === 'PRESENT' && <CheckCircle2 className="w-3 h-3 text-amber-300" />}
                                  {normalizedStatus === 'INCOMPLETE' && <Clock className="w-3 h-3 text-amber-900" />}
                                  {normalizedStatus === 'ABSENT' && <XCircle className="w-3 h-3 text-rose-100" />}
                                  Week {week.weekNumber}
                                </span>
                                {week.date && (
                                  <span className="text-[8px] font-mono mt-0.5 opacity-90">
                                    {week.date.slice(5)}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}

                        <td className="p-3.5 text-center min-w-[120px]">
                          <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden border border-slate-200">
                            <div
                              className="bg-emerald-600 h-full transition-all duration-500"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-500 mt-1 block">
                            {percent}% ({member.completedWeeks}/6 Wks)
                          </span>
                        </td>

                        <td className="p-3.5 text-right font-black text-amber-600 text-sm">
                          +{member.totalMarks} <span className="text-xs font-normal text-slate-500">Pts</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}


        {/* TAB 2: ATTENDANCE HISTORY */}
        {activeTab === 'HISTORY' && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden space-y-4 p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><h3 className="font-bold text-lg text-slate-900">Complete Attendance History</h3><button onClick={() => setShowAttendanceSheet(true)} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><FileText className="h-4 w-4" /> Generate Attendance Sheet</button></div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/50 text-slate-400 uppercase tracking-wider font-bold text-[10px] border-b border-slate-100">
                    <th className="p-3">Date &amp; Time</th>
                    <th className="p-3">Assigned School</th>
                    <th className="p-3">GPS Distance</th>
                    <th className="p-3">Face Score</th>
                    <th className="p-3">Marks</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3 font-mono text-slate-600">
                        {record.date} <span className="text-slate-400">({record.time})</span>
                      </td>
                      <td className="p-3 font-bold text-slate-900">{record.schoolName}</td>
                      <td className="p-3 font-mono text-emerald-700">{record.distanceMeters}m away</td>
                      <td className="p-3 font-mono text-emerald-700 font-bold">{record.faceMatchScore}%</td>
                      <td className="p-3 font-bold text-amber-600">+{record.marksAwarded} Pt</td>
                      <td className="p-3">
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[10px]">
                          {record.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ACADEMIC PROFILE */}
        {activeTab === 'PROFILE' && user && (
          <div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-8">
            {/* Identity */}
            <div className="flex flex-col items-center gap-4 border-b border-slate-100 pb-6 text-center sm:flex-row sm:items-center sm:text-left">
              <UserAvatar
                src={user.profilePhotoUrl}
                name={`${user.firstName} ${user.lastName}`}
                size="xl"
                className="rounded-2xl border-2 border-slate-200 shadow-xs"
              />
              <div className="min-w-0">
                <h3 className="break-words text-xl font-bold leading-tight text-slate-900 sm:text-2xl">
                  {[user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ')}
                </h3>
                {user.indexNumber && (
                  <p className="mt-1 font-mono text-sm text-slate-500">{user.indexNumber}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  {user.level && LEVEL_BADGES[user.level] && (
                    <span className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r ${LEVEL_BADGES[user.level].gradient} px-3 py-1 text-xs font-bold text-white shadow-sm`}>
                      <Medal className="h-3.5 w-3.5" />
                      {LEVEL_BADGES[user.level].label} · Level {user.level}
                    </span>
                  )}
                  {user.status && (
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      user.status === 'APPROVED'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}>
                      {user.status.charAt(0) + user.status.slice(1).toLowerCase().replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                {user.outProgrammePlacementAt && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800" title="This confirms your Level 300 Second Semester Out Programme school placement.">
                    <BadgeCheck className="h-4 w-4 shrink-0" />
                    Out Programme placement confirmed
                  </p>
                )}
              </div>
            </div>

            {/* Details */}
            <section aria-labelledby="profile-details-title">
              <h4 id="profile-details-title" className="text-sm font-bold text-slate-900">Personal details</h4>
              <dl className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 text-sm">
                {[
                  { label: 'Department', value: user.departmentName },
                  { label: 'Programme', value: user.programmeName },
                  { label: 'Academic year', value: user.academicYear },
                  { label: 'School', value: assignedSchool?.name || user.assignedSchoolName },
                  { label: 'Phone', value: user.phone },
                  { label: 'Email', value: user.email, breakAll: true }
                ].map(row => (
                  <div key={row.label} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <dt className="shrink-0 text-xs font-medium text-slate-500 sm:text-sm">{row.label}</dt>
                    <dd className={`font-semibold text-slate-900 sm:text-right ${row.breakAll ? 'break-all' : 'break-words'} ${row.value ? '' : 'font-normal text-slate-400'}`}>
                      {row.value || 'Not recorded'}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Contacts */}
            <section aria-labelledby="profile-contacts-title" className="space-y-3">
              <h4 id="profile-contacts-title" className="text-sm font-bold text-slate-900">Your contacts</h4>

              {[
                ...(user.assignedSupervisors?.length
                  ? user.assignedSupervisors.map(supervisor => ({ key: `sup-${supervisor.id}`, role: 'Supervisor', name: supervisor.name, phone: supervisor.phone }))
                  : user.assignedSupervisorName
                  ? [{ key: 'sup-legacy', role: 'Supervisor', name: user.assignedSupervisorName, phone: user.assignedSupervisorPhone }]
                  : [{ key: 'sup-none', role: 'Supervisor', name: '', phone: undefined as string | undefined, empty: 'Not assigned yet' }]),
                ...(linkLecturers.length
                  ? linkLecturers.map(lecturer => ({ key: `lec-${lecturer.id}`, role: 'Link Lecturer', name: lecturer.name, phone: lecturer.phone }))
                  : [{
                      key: 'lec-none',
                      role: 'Link Lecturer',
                      name: '',
                      phone: undefined as string | undefined,
                      empty: assignedSupervisors.length
                        ? 'Your Link Lecturer has been promoted to Supervisor.'
                        : 'Will be assigned by the administrator'
                    }])
              ].map((contact: { key: string; role: string; name: string; phone?: string; empty?: string }) => (
                <div key={contact.key} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600">
                    <User className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{contact.role}</p>
                    {contact.name ? (
                      <>
                        <p className="truncate text-sm font-semibold text-slate-900">{contact.name}</p>
                        <p className="truncate text-xs text-slate-500">{contact.phone || 'Phone number unavailable'}</p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-500">{contact.empty}</p>
                    )}
                  </div>
                  {contact.phone && (
                    <a
                      href={`tel:${contact.phone}`}
                      aria-label={`Call ${contact.name}`}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      <Phone className="h-4 w-4" />
                    </a>
                  )}
                </div>
              ))}

              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                  <HelpCircle className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">STS Coordinator</p>
                  <p className="truncate text-sm font-semibold text-slate-900">{STS_COORDINATOR_PHONE_DISPLAY}</p>
                </div>
                <a
                  href={`sms:${STS_COORDINATOR_PHONE}`}
                  aria-label="Text the STS Coordinator"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50"
                >
                  <MessageSquare className="h-4 w-4" />
                </a>
                <a
                  href={`tel:${STS_COORDINATOR_PHONE}`}
                  aria-label="Call the STS Coordinator"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  <Phone className="h-4 w-4" />
                </a>
              </div>
            </section>

            {/* Programme History — Framed Completion Records */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-black text-base text-slate-900 flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-emerald-600" />
                    STS Programme History
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Completed programme levels are archived here as framed official records.
                  </p>
                </div>
                {programmeHistory.length > 0 && (
                  <button
                    onClick={() => setActiveTab('HISTORY_RECORDS')}
                    className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1"
                  >
                    View All <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {programmeHistory.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-50/60 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                  No completed programme records yet. Completed levels will appear here framed as official STS certificates.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {programmeHistory.slice(0, 2).map((record) => {
                    const badge = LEVEL_BADGES[record.level] || LEVEL_BADGES[100];
                    return (
                      <button
                        key={record.id}
                        onClick={() => {
                          setSelectedCertificate(record);
                          setShowCertificateModal(true);
                        }}
                        className={`p-4 rounded-2xl bg-gradient-to-br ${badge.gradient} text-white shadow-lg border border-white/40 hover:scale-[1.02] transition-transform text-left relative overflow-hidden`}
                      >
                        <div className="absolute top-0 right-0 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" />
                        <div className="flex items-center justify-between relative z-10">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/20 text-white font-black text-[11px]">
                            <Medal className="w-3.5 h-3.5" />
                            {badge.label}
                          </span>
                          <FileText className="w-5 h-5 text-white/80" />
                        </div>
                        <div className="mt-3 relative z-10">
                          <div className="text-[10px] uppercase tracking-wider text-white/80 font-bold">
                            {record.programmeName || 'STS Out Programme'}
                          </div>
                          <div className="font-black text-lg leading-tight mt-0.5">
                            Level {record.level} Completed
                          </div>
                          <div className="text-[11px] text-white/90 font-mono mt-1">
                            {record.schoolName} • {record.totalMarks} Marks
                          </div>
                          <div className="text-[10px] text-white/80 mt-0.5">
                            {record.completedAt ? new Date(record.completedAt).toLocaleDateString() : ''}
                          </div>
                        </div>
                        <div className="mt-3 relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 text-slate-900 font-black text-[11px] shadow-md">
                          <BadgeCheck className="w-4 h-4 text-emerald-600" />
                          View Certificate
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-4">
              {/* Button for Students to View Fellow School Members */}
              <button
                onClick={() => setIsMembersModalOpen(true)}
                type="button"
                className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-2xl shadow-md flex items-center justify-between transition-all active:scale-98 group"
              >
                <div className="flex items-center gap-3 text-left">
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/20 group-hover:scale-105 transition-transform">
                    <Users className="w-5 h-5 text-amber-300" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">School members</h4>
                    <p className="text-[11px] text-emerald-100/90 font-medium mt-0.5">
                      {cohortMembers.length} {cohortMembers.length === 1 ? 'student' : 'students'}{assignedSchool?.name ? ` at ${assignedSchool.name}` : ' at your out-post school'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-emerald-200 group-hover:translate-x-1 transition-transform" />
              </button>

<GeofenceNotificationToggle
                assignedSchool={assignedSchool}
                userId={user?.id}
              />
              <PwaInstallButton />
            </div>
          </div>
        )}

        {/* TAB: PROGRAMME HISTORY (FRAMED CERTIFICATE RECORDS) */}
        {activeTab === 'HISTORY_RECORDS' && (
          <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                  Official STS Completion Archive
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1 flex items-center gap-2">
                  <GraduationCap className="w-6 h-6 text-emerald-600" />
                  Programme History &amp; Certificates
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every completed STS programme level is permanently archived here as a framed official record.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('PROFILE')}
                className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1"
              >
                <ArrowRight className="w-3.5 h-3.5 rotate-180" /> Back to Profile
              </button>
            </div>

            {programmeHistory.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400 bg-slate-50/60 rounded-2xl border border-dashed border-slate-200">
                No completed programme records yet. Completed levels will appear here framed as official STS certificates.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {programmeHistory.map((record) => {
                  const badge = LEVEL_BADGES[record.level] || LEVEL_BADGES[100];
                  return (
                    <button
                      key={record.id}
                      onClick={() => {
                        setSelectedCertificate(record);
                        setShowCertificateModal(true);
                      }}
                      className={`p-5 rounded-2xl bg-gradient-to-br ${badge.gradient} text-white shadow-lg border border-white/40 hover:scale-[1.02] transition-transform text-left relative overflow-hidden`}
                    >
                      <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none" />
                      <div className="flex items-center justify-between relative z-10">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/20 text-white font-black text-[11px]">
                          <Medal className="w-3.5 h-3.5" />
                          {badge.label} • COMPLETED
                        </span>
                        <FileText className="w-5 h-5 text-white/80" />
                      </div>
                      <div className="mt-3 relative z-10">
                        <div className="text-[10px] uppercase tracking-wider text-white/80 font-bold">
                          {record.programmeName || 'STS Out Programme'}
                        </div>
                        <div className="font-black text-lg leading-tight mt-0.5">
                          Level {record.level} Completed
                        </div>
                        <div className="text-[11px] text-white/90 font-mono mt-1">
                          {record.schoolName}
                        </div>
                        <div className="text-[10px] text-white/80 mt-0.5">
                          {record.totalMarks} Marks • {record.attendancePercentage}% Attendance
                        </div>
                      </div>
                      <div className="mt-3 relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 text-slate-900 font-black text-[11px] shadow-md">
                        <BadgeCheck className="w-4 h-4 text-emerald-600" />
                        View Certificate
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ASSIGNED SCHOOL MEMBERS MODAL FOR STUDENTS */}
      {isMembersModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col animate-fadeIn">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <SchoolIcon className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    <span>{assignedSchool?.name || 'STS Out-Post School'}</span>
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {cohortMembers.length} Assigned
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Official Student Ledger &amp; Assigned Cohort Members
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsMembersModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="py-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={memberSearchQuery}
                  onChange={e => setMemberSearchQuery(e.target.value)}
                  placeholder="Search student name, index number, or programme..."
                  className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 bg-slate-50/50"
                />
              </div>
            </div>

            {/* Members Scrollable List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 pr-1">
              {cohortMembers
                .filter(m =>
                  `${m.student.firstName} ${m.student.lastName} ${m.student.indexNumber || ''} ${m.student.programmeName || ''} ${m.student.studentId || ''}`
                    .toLowerCase()
                    .includes(memberSearchQuery.toLowerCase())
                )
                .map(m => (
                  <div key={m.student.id} className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 p-2 rounded-2xl transition-colors">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        src={m.student.profilePhotoUrl}
                        name={`${m.student.firstName} ${m.student.lastName}`}
                        size="md"
                        className="rounded-xl border border-slate-200"
                      />
                      <div>
                        <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                          <span>{m.student.firstName} {m.student.lastName}</span>
                          {m.student.id === user?.id && (
                            <span className="bg-amber-400 text-slate-950 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          ID: {m.student.studentId || m.student.indexNumber || 'STS Student'}
                        </div>
                        <div className="text-[10px] text-emerald-700 font-medium">
                          {m.student.programmeName || m.student.departmentName || 'STS Out Programme'}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[10px] block">
                        {m.totalMarks} Marks ({m.completedWeeks}/6 Wks)
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                        {m.student.phone || m.student.email}
                      </span>
                    </div>
                  </div>
                ))}
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">Total members: {cohortMembers.length}</span>
              <button
                onClick={() => setIsMembersModalOpen(false)}
                className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl hover:bg-emerald-700 transition-all"
              >
                Close List
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCHOOL ASSIGNMENT CONGRATULATIONS POPUP */}
      <AnimatePresence>
        {showAssignmentCelebration && assignedSchool && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-emerald-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 20 }}
              transition={{ type: 'spring', damping: 18, stiffness: 220 }}
              className="relative max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-emerald-200 overflow-hidden"
            >
              {/* Confetti-style animated top banner */}
              <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-amber-600 p-8 text-center relative overflow-hidden">
                <div className="absolute top-0 left-0 w-24 h-24 bg-yellow-400/20 rounded-full blur-2xl pointer-events-none" />
                <div className="absolute bottom-0 right-0 w-28 h-28 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none" />

                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 180, delay: 0.15 }}
                  className="relative mx-auto w-20 h-20 rounded-full bg-gradient-to-tr from-yellow-400 to-amber-300 text-emerald-950 flex items-center justify-center shadow-2xl shadow-yellow-500/30 mb-3"
                >
                  <PartyPopper className="w-10 h-10 text-emerald-950" />
                  <motion.span
                    animate={{ scale: [1, 1.4, 1] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute inset-0 rounded-full border-2 border-yellow-300/60 pointer-events-none"
                  />
                </motion.div>

                <h3 className="text-2xl font-black text-white flex items-center justify-center gap-2">
                  Congratulations!
                  <Sparkles className="w-5 h-5 text-yellow-300" />
                </h3>
                <p className="text-xs text-emerald-100/90 font-medium mt-1">
                  Your STS Out-Programme placement has been approved
                </p>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 flex items-center gap-4">
                  <div className="p-3 rounded-2xl bg-emerald-700 text-white shrink-0">
                    <SchoolIcon className="w-7 h-7" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-black mb-0.5">
                      Assigned Out-Post School
                    </div>
                    <h4 className="font-black text-slate-900 text-base truncate">{assignedSchool.name}</h4>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {assignedSchool.departmentName} • GPS: {assignedSchool.latitude}, {assignedSchool.longitude}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-400 font-medium block">Student</span>
                    <span className="font-bold text-slate-900">
                      {user?.firstName} {user?.lastName}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-400 font-medium block">Index Number</span>
                    <span className="font-mono font-bold text-emerald-800">{user?.indexNumber || 'N/A'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-amber-900 leading-relaxed">
                    You are now eligible to mark your daily attendance at{' '}
                    <strong>{assignedSchool.name}</strong> by scanning the school QR plaque,
                    verifying your GPS location and completing the face liveness check.
                  </p>
                </div>

                <button
                  onClick={handleCloseAssignmentCelebration}
                  className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-2xl shadow-lg shadow-emerald-700/20 transition-all active:scale-98 flex items-center justify-center gap-2"
                >
                  Start Marking Attendance
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={handleCloseAssignmentCelebration}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/20 hover:bg-black/30 text-white transition-all"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PROMOTION CONGRATULATIONS POPUP */}
      <AnimatePresence>
        {showPromotionCelebration && promotionLevel && (
          <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-emerald-950/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 20 }}
              transition={{ type: 'spring', damping: 18, stiffness: 220 }}
              className="relative max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-center"
            >
              <div className={`bg-gradient-to-r ${(LEVEL_BADGES[promotionLevel as 100 | 200 | 300] || LEVEL_BADGES[100]).gradient} p-8 text-white relative overflow-hidden`}>
                <div className="absolute top-0 left-0 w-24 h-24 bg-white/20 rounded-full blur-2xl pointer-events-none" />
                <div className="absolute bottom-0 right-0 w-28 h-28 bg-black/10 rounded-full blur-2xl pointer-events-none" />

                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 180, delay: 0.15 }}
                  className="relative mx-auto w-20 h-20 rounded-full bg-white text-emerald-950 flex items-center justify-center shadow-2xl shadow-black/20 mb-3"
                >
                  <PartyPopper className="w-10 h-10" />
                  <motion.span
                    animate={{ scale: [1, 1.4, 1] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute inset-0 rounded-full border-2 border-white/60 pointer-events-none"
                  />
                </motion.div>

                <h3 className="text-2xl font-black text-white flex items-center justify-center gap-2">
                  Congratulations!
                  <Sparkles className="w-5 h-5 text-yellow-200" />
                </h3>
                <p className="text-xs text-white/90 font-medium mt-1">
                  You have been promoted to a new level
                </p>
              </div>

              <div className="p-6 space-y-5">
                {/* New Level Badge */}
                <div className="flex flex-col items-center gap-3">
                  <div className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r ${(LEVEL_BADGES[promotionLevel as 100 | 200 | 300] || LEVEL_BADGES[100]).gradient} text-white shadow-lg font-black text-lg ring-4 ring-offset-2 ${(LEVEL_BADGES[promotionLevel as 100 | 200 | 300] || LEVEL_BADGES[100]).ring}`}>
                    <Medal className="w-6 h-6" />
                    {LEVEL_BADGES[promotionLevel as 100 | 200 | 300].label}
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    You are now a <span className={(LEVEL_BADGES[promotionLevel as 100 | 200 | 300] || LEVEL_BADGES[100]).text}>Level {promotionLevel}</span> student!
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium leading-relaxed text-left">
                  <div className="flex items-center gap-2 mb-2">
                    <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-bold text-slate-900">Your badge has been upgraded</span>
                  </div>
                  Your student profile badge now reflects your new level colour. Keep attending your weekly out-post sessions to complete the next level of your STS programme.
                </div>

                <button
                  onClick={handleClosePromotionCelebration}
                  className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-2xl shadow-lg shadow-emerald-700/20 transition-all active:scale-98 flex items-center justify-center gap-2"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={handleClosePromotionCelebration}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/20 hover:bg-black/30 text-white transition-all"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CERTIFICATE / FRAMED PROGRAMME RECORD MODAL */}
      <AnimatePresence>
        {showCertificateModal && selectedCertificate && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-emerald-950/85 backdrop-blur-md">
            <div className="max-w-xl w-full bg-gradient-to-br from-slate-900 to-emerald-950 p-2 rounded-3xl shadow-2xl">
              <div className="bg-[#fdf6e3] rounded-2xl p-8 sm:p-10 relative overflow-hidden border-4 border-double border-amber-700/60">
                {/* Ornamental corner flourishes */}
                <div className="absolute top-3 left-3 w-10 h-10 border-t-4 border-l-4 border-amber-700/60 rounded-tl-2xl" />
                <div className="absolute top-3 right-3 w-10 h-10 border-t-4 border-r-4 border-amber-700/60 rounded-tr-2xl" />
                <div className="absolute bottom-3 left-3 w-10 h-10 border-b-4 border-l-4 border-amber-700/60 rounded-bl-2xl" />
                <div className="absolute bottom-3 right-3 w-10 h-10 border-b-4 border-r-4 border-amber-700/60 rounded-br-2xl" />

                <div className="text-center space-y-4">
                  <div className="flex items-center justify-center gap-2">
                    <Medal className="w-6 h-6 text-amber-700" />
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-800">
                      STS Out Programme Certificate
                    </span>
                    <Medal className="w-6 h-6 text-amber-700" />
                  </div>

                  <div className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r ${(LEVEL_BADGES[selectedCertificate.level as 100 | 200 | 300] || LEVEL_BADGES[100]).gradient} text-white font-black text-sm shadow-lg`}>
                    {LEVEL_BADGES[selectedCertificate.level as 100 | 200 | 300].label} • Completed
                  </div>

                  <div className="pt-2">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">This certifies that</div>
                    <h3 className="text-2xl font-serif font-black text-slate-900 mt-1">
                      {selectedCertificate.studentName}
                    </h3>
                    <div className="text-[11px] text-slate-500 font-mono mt-1">
                      Index: {selectedCertificate.indexNumber}
                    </div>
                  </div>

                  <div className="py-2 px-6 text-xs text-slate-600 font-medium leading-relaxed">
                    has successfully completed{' '}
                    <strong className="text-slate-900">Level {selectedCertificate.level}</strong> of the{' '}
                    <strong className="text-slate-900">{selectedCertificate.programmeName || 'STS Out Programme'}</strong> at{' '}
                    <strong className="text-slate-900">{selectedCertificate.schoolName}</strong>,{'\n'}
                    attending weekly out-post sessions with{' '}
                    <strong className="text-emerald-700">{selectedCertificate.attendancePercentage}%</strong> attendance
                    and earning <strong className="text-amber-700">{selectedCertificate.totalMarks} marks</strong>.
                  </div>

                  <div className="flex items-center justify-center gap-6 pt-2">
                    <div className="text-center">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Semester</div>
                      <div className="font-bold text-slate-800 text-xs mt-0.5">{selectedCertificate.semester}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Department</div>
                      <div className="font-bold text-slate-800 text-xs mt-0.5">{selectedCertificate.departmentName}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Completed</div>
                      <div className="font-bold text-slate-800 text-xs mt-0.5">
                        {selectedCertificate.completedAt ? new Date(selectedCertificate.completedAt).toLocaleDateString() : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-amber-700/20 flex items-center justify-between px-8">
                    <div className="w-40 h-0.5 bg-slate-300 relative">
                      <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] text-slate-400 font-bold whitespace-nowrap">STS OUT-PROGRAMME</span>
                    </div>
                    <div className="w-40 h-0.5 bg-slate-300 relative">
                      <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] text-slate-400 font-bold whitespace-nowrap">OFFICIAL SEAL</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 p-3">
                <button
                  onClick={() => setShowCertificateModal(false)}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-xl transition-all"
                >
                  Close Certificate
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

{/* SEMESTER COMPLETE CONGRATULATIONS POPUP */}
      <AnimatePresence>
        {showSemesterComplete && (
          <div className="fixed inset-0 z-[68] flex items-center justify-center p-4 bg-emerald-950/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 20 }}
              transition={{ type: 'spring', damping: 18, stiffness: 220 }}
              className="relative max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-emerald-200 overflow-hidden text-center"
            >
              <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-amber-600 p-8 text-white relative overflow-hidden">
                <div className="absolute top-0 left-0 w-24 h-24 bg-yellow-400/20 rounded-full blur-2xl pointer-events-none" />
                <div className="absolute bottom-0 right-0 w-28 h-28 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none" />

                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 180, delay: 0.15 }}
                  className="relative mx-auto w-20 h-20 rounded-full bg-gradient-to-tr from-yellow-400 to-amber-300 text-emerald-950 flex items-center justify-center shadow-2xl shadow-yellow-500/30 mb-3"
                >
                  <GraduationCap className="w-10 h-10 text-emerald-950" />
                  <motion.span
                    animate={{ scale: [1, 1.4, 1] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute inset-0 rounded-full border-2 border-yellow-300/60 pointer-events-none"
                  />
                </motion.div>

                <h3 className="text-2xl font-black text-white flex items-center justify-center gap-2">
                  Semester Complete!
                  <Sparkles className="w-5 h-5 text-yellow-300" />
                </h3>
                <p className="text-xs text-emerald-100/90 font-medium mt-1">
                  You have completed all 6 weeks of your {user?.semester} Semester ({user?.level ? `Level ${user.level}` : ''})
                </p>
              </div>

              <div className="p-6 space-y-4">
                {/* Programme history card for the completed semester */}
                {programmeHistory.length > 0 && (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 text-left">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-black mb-1 flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4" />
                      Programme History
                    </div>
                    <div className="font-black text-slate-900 text-sm">
                      {programmeHistory[0].programmeName || 'STS Out Programme'} • Level {programmeHistory[0].level}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {programmeHistory[0].schoolName} • {programmeHistory[0].totalMarks} Marks • {programmeHistory[0].attendancePercentage}% Attendance
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-left">
                  <ArrowRight className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-amber-900 leading-relaxed">
                    You have successfully completed your current semester. Proceed to the next semester to be
                    assigned to a different school for your continuing attendance.
                  </p>
                </div>

                {advanceMessage && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 p-3 rounded-xl border border-emerald-200 font-medium">
                    {advanceMessage}
                  </p>
                )}

                <button
                  onClick={handleGoToNextSemester}
                  disabled={isAdvancing}
                  className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-2xl shadow-lg shadow-emerald-700/20 transition-all active:scale-98 flex items-center justify-center gap-2"
                >
                  {isAdvancing ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      Advancing...
                    </>
                  ) : (
                    <>
                      Go to Next Semester
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>

              <button
                onClick={() => setShowSemesterComplete(false)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/20 hover:bg-black/30 text-white transition-all"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {checkoutConfirmation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
          <div className="max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-lg shadow-2xl">
            <AttendanceConfirmationSlip
              confirmation={checkoutConfirmation}
              onClose={() => setCheckoutConfirmation(null)}
            />
          </div>
        </div>
      )}

      {/* Attendance Scanner Modal */}
      <AttendanceScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onOpenConcernRoom={() => {
          setIsScannerOpen(false);
          setIsConcernRoomOpen(true);
        }}
        assignedSchool={assignedSchool}
        onSuccess={handleScannerSuccess}
        alreadyScannedToday={Boolean(hasActiveSession || isSessionCompleted || isSessionAbsent)}
        activeWeek={activeWeek}
      />

      {isConcernRoomOpen && (
        <StudentConcernRoom onClose={() => {
          setIsConcernRoomOpen(false);
          setIsScannerOpen(true);
        }} />
      )}

      {/* Student First-Time How-To Onboarding Tour */}
      <StudentOnboardingTour
        isOpen={isTourOpen}
        onClose={handleCloseTour}
        onStartScanner={() => {
          handleCloseTour();
          setIsScannerOpen(true);
        }}
      />

      </div>

      {/* Bottom navigation for phones and tablets (sidebar is used from lg up) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-slate-900/95 backdrop-blur-md border-t border-slate-800 text-slate-300 py-2 px-1 sm:px-6 shadow-2xl">
        <div className="max-w-4xl mx-auto grid grid-cols-5 items-center gap-1">
          {/* Overview & Stats */}
          <button
            onClick={() => setActiveTab('OVERVIEW')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all min-w-0 ${
              activeTab === 'OVERVIEW'
                ? 'text-emerald-400 font-extrabold bg-emerald-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium'
            }`}
          >
            <BarChart2 className={`w-5 h-5 mb-0.5 ${activeTab === 'OVERVIEW' ? 'text-emerald-400 scale-110' : 'text-slate-400'}`} />
            <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full"><span className="sm:hidden">Home</span><span className="hidden sm:inline">Overview</span></span>
          </button>

          {/* 6-Week Cohort Ledger */}
          <button
            onClick={() => setActiveTab('COHORT')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all relative min-w-0 ${
              activeTab === 'COHORT'
                ? 'text-emerald-400 font-extrabold bg-emerald-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium'
            }`}
          >
            <div className="relative">
              <Users className={`w-5 h-5 mb-0.5 ${activeTab === 'COHORT' ? 'text-emerald-400 scale-110' : 'text-slate-400'}`} />
              {cohortMembers.length > 0 && (
                <span className="absolute -top-1 -right-2 bg-amber-500 text-slate-950 font-black text-[9px] px-1 rounded-full">
                  {cohortMembers.length}
                </span>
              )}
            </div>
            <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full">Members</span>
          </button>

          {/* Center Prominent Scan QR Action */}
          <button
            onClick={() => setIsScannerOpen(true)}
            className="flex flex-col items-center justify-center -mt-5 transition-all active:scale-95 group min-w-0"
          >
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-400 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/30 ring-4 ring-slate-900 group-hover:scale-105 transition-transform">
              <QrCode className="w-5 h-5 sm:w-6 sm:h-6 text-slate-950" />
            </div>
            <span className="text-[10px] font-black text-amber-400 mt-1 truncate max-w-full">Scan</span>
          </button>

          {/* Attendance History */}
          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all relative min-w-0 ${
              activeTab === 'HISTORY'
                ? 'text-emerald-400 font-extrabold bg-emerald-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium'
            }`}
          >
            <div className="relative">
              <Calendar className={`w-5 h-5 mb-0.5 ${activeTab === 'HISTORY' ? 'text-emerald-400 scale-110' : 'text-slate-400'}`} />
              {history.length > 0 && (
                <span className="absolute -top-1 -right-2 bg-emerald-500 text-white font-bold text-[9px] px-1 rounded-full">
                  {history.length}
                </span>
              )}
            </div>
            <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full">History</span>
          </button>

          {/* Academic Profile */}
          <button
            onClick={() => setActiveTab('PROFILE')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all min-w-0 ${
              activeTab === 'PROFILE'
                ? 'text-emerald-400 font-extrabold bg-emerald-500/10'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50 font-medium'
            }`}
          >
            <User className={`w-5 h-5 mb-0.5 ${activeTab === 'PROFILE' ? 'text-emerald-400 scale-110' : 'text-slate-400'}`} />
            <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full">Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
