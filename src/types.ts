
export type UserRole = 'ADMIN' | 'STS_COORDINATOR' | 'STUDENT' | 'STAFF' | 'LECTURER' | 'SUPERVISOR' | 'ASSESSMENT_OFFICER';

export type StudentStatus = 'PENDING APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type Semester = 'First' | 'Second';

export type StudyLevel = 100 | 200 | 300 | 400;

export interface StaffContact {
  id: string;
  name: string;
  phone?: string;
}

export interface User {
  id: string;
  email: string;
  phone?: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  middleName?: string;
  studentId?: string; 
  staffId?: string;
  status?: StudentStatus;
  profilePhotoUrl?: string;
  indexNumber?: string;
  departmentId?: string;
  departmentName?: string;
  programmeId?: string;
  programmeName?: string;
  gender?: 'Male' | 'Female' | 'Other';
  dateOfBirth?: string;
semester?: Semester;
  level?: StudyLevel;
academicYear?: string;
  previousLevel?: StudyLevel;
  assignedSchoolId?: string;
  assignedSchoolName?: string;
  previousAssignedSchoolId?: string;
  previousAssignedSchoolName?: string;
  assignedSupervisorName?: string;
  assignedSupervisorPhone?: string;
  assignedSupervisors?: StaffContact[];
  assignedLinkLecturers?: StaffContact[];
  assignedLevels?: StudyLevel[];
  active?: boolean;
  pendingReassignment?: boolean;
  mustChangePassword?: boolean;
  passwordChangedAt?: string;
  defaultPasswordAssigned?: boolean;
  createdAt: string;
  registrationRequestId?: string;
  promotedToSupervisorAt?: string;
  promotedById?: string;
  promotedByName?: string;
  supervisorStatus?: 'LECTURER' | 'SUPERVISOR';
  outProgrammePlacementAt?: string;
}

export interface School {
  id: string;
  name: string;
  district?: string;
  departmentId: string;
  departmentName: string;
  latitude?: number;
  longitude?: number;
  attendanceRadiusMeters: number; 
  requiredDurationMinutes?: number; 
  marksAvailable?: number; 
  qrCodeToken: string; 
  imagePath?: string | null;
  imageUrl?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  studentCount?: number;
}

export interface IntroductionLetter {
  id: string;
  schoolId: string;
  level: StudyLevel;
  sourceType: 'TEXT' | 'PDF';
  letterText: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  fileName?: string;
  storagePath?: string | null;
  fileBase64?: string;
  isPublished: boolean;
  uploadedBy: string;
  uploadedAt: string;
  updatedAt: string;
}

export interface StudentSchoolAssignment {
  id: string;
  studentId: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  level?: StudyLevel;
  departmentName: string;
  programmeName: string;
  assignedDate: string;
  assignedBy: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  level?: StudyLevel;
  programmeId?: string;
  programmeName?: string;
  weekNumber?: number; 
  date: string; 
  time: string; 
  timestamp: string;
  scheduledDay?: CheckinWeekday;
  scheduledDate?: string;
  scheduledStartTime?: string;
  checkInWindowDurationSeconds?: number;
  checkInWindowEnd?: string;
  checkoutDurationSeconds?: number;
  checkInTimestamp?: string;
  checkOutTimestamp?: string;
  checkOutAvailableAt?: string;
  requiredDurationMinutes?: number;
  marksAvailable?: number;
  latitude: number;
  longitude: number;
  checkOutLatitude?: number;
  checkOutLongitude?: number;
  distanceMeters?: number;
  checkOutDistanceMeters?: number;
  gpsVerified: boolean;
  checkOutGpsVerified?: boolean;
  faceMatchScore: number; 
  livenessVerified: boolean;
  selfiePhotoUrl?: string;
  status: 'PRESENT' | 'LATE' | 'REJECTED' | 'ABSENT' | 'INCOMPLETE' | 'COMPLETED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'PENDING' | 'UNMARKED';
  checkOutStatus?: 'PENDING' | 'COMPLETED';
  checkInMethod?: 'SELF_SCAN' | 'ADMIN_OVERRIDE';
  checkOutMethod?: 'SELF_CHECKOUT' | 'ADMIN_OVERRIDE';
  checkedInBy?: string;
  checkedOutBy?: string;
  overrideReason?: string;
  rejectionReason?: string;
  marksAwarded: number; 
  isCheckedIn?: boolean;
  isCheckedOut?: boolean;
  isCompleted?: boolean;
  createdAt?: string;
  updatedAt?: string;

  cohortId?: string;

  sessionId?: string;

  resultAcknowledgedAt?: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
}

export interface Programme {
  id: string;
  departmentId: string;
  name: string;
  code: string;
}

export interface AuditLog {
  id: string;
  userId?: string;
  userName: string;
  userRole: UserRole;
  action: string;
  details: string;
  ipAddress?: string;
  timestamp: string;
}

export interface StaffAssignment {
  id: string;
  staffId: string;
  schoolId: string;
  assignedLevels: StudyLevel[];
  createdAt: string;
  updatedAt: string;
}

export interface PresentationAssessmentItem {
  id: string;
  title: string;
  maximumMark: number;
  order: number;
}

export interface PresentationAssessment {
  id: string;
  level: StudyLevel;
  title: string;
  totalMaximumMark: number;
  items: PresentationAssessmentItem[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PresentationResult {
  id: string;
  studentId: string;
  staffId: string;
  schoolId: string;
  level: StudyLevel;
  assessmentId: string;
  itemMarks: Record<string, number>;
  totalMark: number;
  maximumMark: number;
  submittedAt: string;
  updatedAt: string;
}

export interface SystemNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  type: 'APPROVAL' | 'ATTENDANCE' | 'SYSTEM' | 'ASSIGNMENT';
}

export interface AttendanceOverrideRequest {
  id: string;
  studentId: string;
  studentName: string;
  indexNumber?: string;
  schoolId: string;
  schoolName: string;
  level?: StudyLevel;
  programmeName?: string;
  date: string;
  issue: string;
  problemDescription: string;
  latitude?: number;
  longitude?: number;
  distanceMeters?: number;
  faceAttempts?: number;
  networkIssue?: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NEW' | 'READ' | 'RESOLVED' | 'ARCHIVED';
  adminId?: string;
  adminNotes?: string;
  isRead?: boolean;
  resolvedAt?: string;
  archivedAt?: string;
  messages?: ConcernMessage[];
  submittedAt: string;
  reviewedAt?: string;
}

export interface ConcernMessage {
  senderId: string;
  senderName: string;
  senderRole: 'STUDENT' | 'ADMIN';
  message: string;
  createdAt: string;
}

export interface StudentStats {
  totalPresent: number;
  totalAbsent: number;
  totalMarks: number;
  attendancePercentage: number;
  totalSessions: number;
}

export interface AdminDashboardStats {
  totalStudents: number;
  pendingApprovals: number;
  approvedStudents: number;
  rejectedStudents: number;
  suspendedStudents: number;
  totalSchools: number;
  attendanceToday: number;
  checkoutToday: number;
  attendancePercentageToday: number;
}

export type LivenessChallengeStep = 'BLINK' | 'SMILE' | 'TURN_LEFT' | 'TURN_RIGHT' | 'COMPLETED';

export type SemesterStatus = 'OPEN' | 'CLOSED';

export interface SemesterInfo {
  id: string;
  name: Semester;
  academicYear: string;
  status: SemesterStatus;
  createdAt: string;
}

export interface ClassMember {
  id: string;
  studentId: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  level: StudyLevel;
  semester: Semester;
  assignedDate: string;
  assignedBy: string;
  student?: User;
  weeks?: WeekAttendanceStatus[];
  totalMarks?: number;
  completedWeeks?: number;
}

export interface WeekAttendanceStatus {
  weekNumber: number; // 1 to 6
  status: 'PRESENT' | 'PENDING' | 'ABSENT' | 'CHECKED_IN' | 'CHECKED_OUT' | 'COMPLETED' | 'INCOMPLETE' | 'READY_FOR_CHECKOUT' | 'NOT_SCHEDULED';
  date?: string | null;
  time?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  marks: number;
}

export interface SchoolCohortMember {
  student: User;
  weeks: WeekAttendanceStatus[];
  totalMarks: number;
  completedWeeks: number;
}

export type CheckinWeekday = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface CheckinSettings {
  id: string;
  level?: StudyLevel;
  weekNumber?: number;
  isUnlocked?: boolean;
  schoolId?: string;
  programmeId?: string;
  enabled: boolean;
  weekday: CheckinWeekday;
  startTime: string;
  checkInWindowDurationSeconds?: number;
  durationMinutes: number;
  checkoutDurationSeconds?: number;
  checkoutDurationMinutes?: number;
  timerStartedAt?: string | null;
  timerEndsAt?: string | null;
  activeWeek: number;
  sessionId?: string;
  scheduledDate?: string;
  updatedAt: string;
}

export type CheckinWindowState =
  | 'UPCOMING_DAY'
  | 'BEFORE_START'
  | 'OPEN'
  | 'WARNING'
  | 'CLOSED'
  | 'DISABLED';

export interface CheckinWindowStatus {
  open: boolean;
  state: CheckinWindowState;
  message: string;
  scheduledDay: CheckinWeekday;
  scheduledDate: string; 
  startTime: string; 
  checkInOpensAt: string; 
  checkInEndsAt: string; 
  checkInWindowDurationSeconds: number;
  checkoutDurationSeconds: number;
  checkoutDurationMinutes: number;
  activeWeek: number;
  serverNow: string; 
  remainingSeconds: number;
  secondsUntilOpen: number;
  isWarning: boolean;
  settings: CheckinSettings | null;
}

export interface StudentSessionViewPayload {
  configuredWeek: number;
  focusWeek: number;
  nextWeek: number;
  isNextWeekScheduled: boolean;
  uiState: string;
  sessionPhase: string;
  pendingAbsentWeek: number | null;
  effectiveWindowState: CheckinWindowState;
  completedWeekSummary: {
    weekNumber: number;
    status: 'ABSENT' | 'PRESENT' | 'COMPLETED';
    marks: number;
  } | null;
  checkinStatus: CheckinWindowStatus | null;
  focusRecord: AttendanceRecord | null;
  weekSummaries: WeekAttendanceStatus[];
  acknowledgedAbsentWeeks: number[];
}

export interface ProgrammeHistoryEntry {
  id: string;
  studentId: string;
  studentName: string;
  indexNumber: string;
  programmeName: string;
  departmentName: string;
  level: StudyLevel;
  semester: Semester;
  schoolName: string;
  totalMarks: number;
  completedWeeks: number;
  attendancePercentage: number;
  completedAt: string;
  certificateFrame: string; 
  status: 'COMPLETED';
}

export interface LevelBadgeConfig {
  level: StudyLevel;
  label: string;
  gradient: string;
  color: string;
  text: string;
  ring: string;
}

export const LEVEL_BADGES: Record<StudyLevel, LevelBadgeConfig> = {
  100: {
    level: 100,
    label: 'L100',
    gradient: 'from-emerald-600 to-teal-500',
    color: '#059669',
    text: 'text-emerald-700',
    ring: 'ring-emerald-500'
  },
  200: {
    level: 200,
    label: 'L200',
    gradient: 'from-amber-500 to-orange-500',
    color: '#d97706',
    text: 'text-amber-700',
    ring: 'ring-amber-500'
  },
  300: {
    level: 300,
    label: 'L300',
    gradient: 'from-violet-600 to-purple-500',
    color: '#7c3aed',
    text: 'text-violet-700',
    ring: 'ring-violet-500'
  },
  400: {
    level: 400,
    label: 'L400',
    gradient: 'from-sky-600 to-cyan-500',
    color: '#0284c7',
    text: 'text-sky-700',
    ring: 'ring-sky-500'
  }
};

export interface LevelDashboardStudent {
  student: User;
  weeks: WeekAttendanceStatus[];
  totalMarks: number;
  completedWeeks: number;
  attendancePercentage: number;
}

export interface LevelDashboard {
  level: StudyLevel;
  semester: Semester | null;
  students: LevelDashboardStudent[];
}
