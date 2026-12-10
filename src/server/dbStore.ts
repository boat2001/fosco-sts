import fs from 'fs';
import { issueLocalToken } from './localSessions';
import path from 'path';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'crypto';
import { normalizeIndexNumber } from '../utils/identityValidation';
import { getOutProgrammeAvailability, getOutProgrammeCategory, OutProgrammeSchoolControl } from '../utils/outProgramme';
import { isWithinAttendanceRadius, normalizeAttendanceRadiusMeters } from '../utils/geofence';
import {
  User,
  School,
  StudentSchoolAssignment,
  AttendanceRecord,
  Department,
  Programme,
  AuditLog,
  SystemNotification,
  AttendanceOverrideRequest,
  StudentStats,
  AdminDashboardStats,
  StudentStatus,
  SchoolCohortMember,
  WeekAttendanceStatus,
  SemesterInfo,
  SemesterStatus,
  Semester,
  StudyLevel,
  ClassMember,
  CheckinSettings,
  CheckinWeekday,
  CheckinWindowStatus,
  ProgrammeHistoryEntry,
  LevelDashboard
  ,PresentationAssessment
  ,PresentationAssessmentItem
  ,PresentationResult
  ,IntroductionLetter
} from '../types';
import {
  computeCheckinWindowStatus,
  getAccraTime,
  getCheckInWindowDurationSeconds,
  getCheckoutDurationSeconds,
  selectRelevantCheckinSettings
} from '../utils/scheduleTiming';
import {
  calculateAttendanceMarks,
  calculateMarkedSessions,
  countUnlockedSessionWeeks,
  calculateStudentAttendance,
  finalizeAttendanceSession,
  getOfficialSessionWeeks,
  getSessionIdForWeek,
  normalizeAttendanceStatus,
  normalizeStudentAttendance
} from '../utils/attendanceCalculations';

const DB_FILE_PATH = process.env.STS_DB_FILE || path.join(process.cwd(), 'sts_db.json');
const LOCAL_PASSWORD_PREFIX = 'scrypt$';

const hashLocalPassword = (password: string): string => {
  const salt = randomBytes(16).toString('hex');
  return `${LOCAL_PASSWORD_PREFIX}${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
};

const verifyLocalPassword = (stored: string, password: string): boolean => {
  const [scheme, salt, digest] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !digest) return false;
  const expected = Buffer.from(digest, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const INITIAL_DEPARTMENTS: Department[] = [
  { id: 'dept-1', name: 'Languages', code: 'LNG' },
  { id: 'dept-2', name: 'Mathematics & ICT', code: 'MICT' },
  { id: 'dept-3', name: 'Social Sciences', code: 'SOC' },
  { id: 'dept-4', name: 'Education Studies', code: 'EDS' },
  { id: 'dept-5', name: 'Vocational Skills', code: 'VOC' },
  { id: 'dept-6', name: 'Creative Arts', code: 'CRA' },
  { id: 'dept-7', name: 'Science', code: 'SCI' },
];

export const INITIAL_PROGRAMMES: Programme[] = [
 
  { id: 'prog-1', departmentId: 'dept-1', name: 'English Literacy & Ghanaian Language', code: 'EL-GL' },
  { id: 'prog-2', departmentId: 'dept-1', name: 'English Literacy & Performing Arts', code: 'EL-PA' },
  { id: 'prog-3', departmentId: 'dept-1', name: 'English Literacy & Physical Education', code: 'EL-PE' },
  { id: 'prog-4', departmentId: 'dept-1', name: 'English Literacy & R.M.E', code: 'EL-RM' },
  { id: 'prog-5', departmentId: 'dept-1', name: 'English Literacy & Social Studies', code: 'EL-SS' },
  { id: 'prog-6', departmentId: 'dept-1', name: 'French & English Literacy', code: 'FR-EL' },
  { id: 'prog-7', departmentId: 'dept-1', name: 'French & Ghanaian Language', code: 'FR-GL' },
  { id: 'prog-8', departmentId: 'dept-1', name: 'French & R.M.E', code: 'FR-RM' },
  { id: 'prog-9', departmentId: 'dept-1', name: 'French & Social Studies', code: 'FR-SS' },
  { id: 'prog-10', departmentId: 'dept-1', name: 'Ghanaian Language & English Literacy', code: 'GL-EL' },
  { id: 'prog-11', departmentId: 'dept-1', name: 'Ghanaian Language & Performing Arts', code: 'GL-PA' },
  { id: 'prog-12', departmentId: 'dept-1', name: 'Ghanaian Language & Physical Education', code: 'GL-PE' },
  { id: 'prog-13', departmentId: 'dept-1', name: 'Ghanaian Language & R.M.E', code: 'GL-RM' },
  { id: 'prog-14', departmentId: 'dept-1', name: 'Ghanaian Language & Social Studies', code: 'GL-SS' },

  { id: 'prog-15', departmentId: 'dept-2', name: 'I.C.T & Mathematics', code: 'ICT-MA' },
  { id: 'prog-16', departmentId: 'dept-2', name: 'I.C.T & Science', code: 'ICT-SC' },
  { id: 'prog-17', departmentId: 'dept-2', name: 'I.C.T & Technical Skills', code: 'ICT-TS' },
  { id: 'prog-18', departmentId: 'dept-2', name: 'Mathematics & I.C.T', code: 'MA-ICT' },
  { id: 'prog-19', departmentId: 'dept-2', name: 'Mathematics & Science', code: 'MA-SC' },
  { id: 'prog-20', departmentId: 'dept-2', name: 'Mathematics & Technical Skills', code: 'MA-TS' },
  { id: 'prog-21', departmentId: 'dept-7', name: 'Science & I.C.T', code: 'SC-ICT' },
  { id: 'prog-22', departmentId: 'dept-7', name: 'Science & Mathematics', code: 'SC-MA' },
  { id: 'prog-23', departmentId: 'dept-7', name: 'Science & Technical Skills', code: 'SC-TS' },
  { id: 'prog-24', departmentId: 'dept-5', name: 'Technical Skills & I.C.T', code: 'TS-ICT' },
  { id: 'prog-25', departmentId: 'dept-5', name: 'Technical Skills & Mathematics', code: 'TS-MA' },
  { id: 'prog-26', departmentId: 'dept-5', name: 'Technical Skills & Science', code: 'TS-SC' },
  { id: 'prog-27', departmentId: 'dept-5', name: 'Technical Skills & Visual Arts', code: 'TS-VA' },
  { id: 'prog-28', departmentId: 'dept-6', name: 'Visual Arts & I.C.T', code: 'VA-ICT' },
  { id: 'prog-29', departmentId: 'dept-6', name: 'Visual Arts & Mathematics', code: 'VA-MA' },
  { id: 'prog-30', departmentId: 'dept-6', name: 'Visual Arts & Science', code: 'VA-SC' },
  { id: 'prog-31', departmentId: 'dept-6', name: 'Visual Arts & Technical Skills', code: 'VA-TS' },

  { id: 'prog-32', departmentId: 'dept-3', name: 'R.M.E & English Literacy', code: 'RM-EL' },
  { id: 'prog-33', departmentId: 'dept-3', name: 'R.M.E & Ghanaian Language', code: 'RM-GL' },
  { id: 'prog-34', departmentId: 'dept-3', name: 'R.M.E', code: 'RME' },
  { id: 'prog-35', departmentId: 'dept-3', name: 'R.M.E & Physical Education', code: 'RM-PE' },
  { id: 'prog-36', departmentId: 'dept-3', name: 'R.M.E & Social Studies', code: 'RM-SS' },
  { id: 'prog-37', departmentId: 'dept-3', name: 'Social Studies & English Literacy', code: 'SS-EL' },
  { id: 'prog-38', departmentId: 'dept-3', name: 'Social Studies & Ghanaian Language', code: 'SS-GL' },
  { id: 'prog-39', departmentId: 'dept-3', name: 'Social Studies & Performing Arts', code: 'SS-PA' },
  { id: 'prog-40', departmentId: 'dept-3', name: 'Social Studies & Physical Education', code: 'SS-PE' },
  { id: 'prog-41', departmentId: 'dept-3', name: 'Social Studies & R.M.E', code: 'SS-RM' },

  { id: 'prog-42', departmentId: 'dept-7', name: 'Agricultural Science & I.C.T', code: 'AS-ICT' },
  { id: 'prog-43', departmentId: 'dept-7', name: 'Agricultural Science & Mathematics', code: 'AS-MA' },
  { id: 'prog-44', departmentId: 'dept-7', name: 'Agricultural Science & Technical Skills', code: 'AS-TS' },
  { id: 'prog-45', departmentId: 'dept-5', name: 'Home Economics', code: 'HE' },

  { id: 'prog-46', departmentId: 'dept-6', name: 'Performing Arts & English Literacy', code: 'PA-EL' },
  { id: 'prog-47', departmentId: 'dept-6', name: 'Performing Arts & Ghanaian Language', code: 'PA-GL' },
  { id: 'prog-48', departmentId: 'dept-6', name: 'Performing Arts & Physical Education', code: 'PA-PE' },
  { id: 'prog-49', departmentId: 'dept-6', name: 'Performing Arts & R.M.E', code: 'PA-RM' },
  { id: 'prog-50', departmentId: 'dept-6', name: 'Performing Arts & Social Studies', code: 'PA-SS' },
  { id: 'prog-51', departmentId: 'dept-7', name: 'Physical Education & English Literacy', code: 'PE-EL' },
  { id: 'prog-52', departmentId: 'dept-7', name: 'Physical Education & Ghanaian Language', code: 'PE-GL' },
  { id: 'prog-53', departmentId: 'dept-7', name: 'Physical Education & Performing Arts', code: 'PE-PA' },
  { id: 'prog-54', departmentId: 'dept-7', name: 'Physical Education & R.M.E', code: 'PE-RM' },
  { id: 'prog-55', departmentId: 'dept-7', name: 'Physical Education & Social Studies', code: 'PE-SS' },
];

export const INITIAL_SCHOOLS: School[] = [
  { id: 'sch-1', name: 'Cedar Crest International', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5621, longitude: -1.2315, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-01', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-2', name: 'Christian Home International School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5645, longitude: -1.2330, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-02', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-3', name: 'Adubiase Meth. Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5701, longitude: -1.2382, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-03', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-4', name: 'Adubiase Presby Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5715, longitude: -1.2395, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-04', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-5', name: 'Kwata D/A Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5780, longitude: -1.2420, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-05', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-6', name: 'Nsuta Methodist Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5832, longitude: -1.2461, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-06', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-7', name: 'Nsuta Catholic Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5845, longitude: -1.2475, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-07', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },
  { id: 'sch-8', name: 'Nsuta D/A Basic School', district: 'Assin South', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.5860, longitude: -1.2490, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINSOUTH-08', status: 'ACTIVE', createdAt: '2026-01-10T08:00:00Z', studentCount: 0 },

  { id: 'sch-9', name: 'Juaso M/A Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.6912, longitude: -1.2721, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-09', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-10', name: 'Holy Spirit Anglican Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.6940, longitude: -1.2745, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-10', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-11', name: 'Afutuakwa M/A Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.6980, longitude: -1.2770, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-11', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-12', name: 'Foso SDA Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7001, longitude: -1.2798, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-12', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-13', name: 'Foso Catholic ‘A’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7015, longitude: -1.2805, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-13', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-14', name: 'Foso Catholic ‘B’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7020, longitude: -1.2810, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-14', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-15', name: 'Foso Catholic ‘C’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7025, longitude: -1.2815, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-15', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-16', name: 'Foso Al-Huda Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7040, longitude: -1.2830, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-16', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-17', name: 'Foso Meth. ‘A’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7055, longitude: -1.2842, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-17', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-18', name: 'Foso Meth. ‘B’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7060, longitude: -1.2848, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-18', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-19', name: 'Railway Station ‘A’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7075, longitude: -1.2860, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-19', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-20', name: 'Railway Station ‘B’ Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7080, longitude: -1.2865, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-20', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-21', name: 'Foso Assemblies of God BS', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7095, longitude: -1.2878, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-21', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-22', name: 'Dompim Methodist Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7120, longitude: -1.2901, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-22', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-23', name: 'Dompim Faith Academy', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7135, longitude: -1.2915, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-23', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-24', name: 'Ansarudeen E/A IBS', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7150, longitude: -1.2930, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-24', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-25', name: 'Foso Presby Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7165, longitude: -1.2942, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-25', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-26', name: 'Atonsu St. Cecilia Basic School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7180, longitude: -1.2958, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-26', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-27', name: 'Assin Foso Municipal Girls Model', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7200, longitude: -1.2975, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-27', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-28', name: 'AB Valley Top School Complex', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7220, longitude: -1.2990, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-28', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-29', name: 'Charity Preparatory School', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7235, longitude: -1.3005, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-29', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-30', name: 'Young Crystals', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7250, longitude: -1.3020, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-30', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-31', name: 'Sunny Side', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7265, longitude: -1.3035, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-31', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 },
  { id: 'sch-32', name: 'Light House', district: 'Assin Central', departmentId: 'dept-4', departmentName: 'Education Studies', latitude: 5.7280, longitude: -1.3050, attendanceRadiusMeters: 150, qrCodeToken: 'STS-SCH-ASSINCENT-32', status: 'ACTIVE', createdAt: '2026-01-12T09:00:00Z', studentCount: 0 }
];

export const INITIAL_USERS: User[] = [
  {
    id: 'usr-admin-1',
    email: 'admin@sts.edu',
    phone: '+233240001122',
    role: 'ADMIN',
    firstName: 'System',
    lastName: 'Administrator',
    status: 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z'
  }
];

export const INITIAL_ASSIGNMENTS: StudentSchoolAssignment[] = [];

export const INITIAL_ATTENDANCE: AttendanceRecord[] = [];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: 'log-1',
    userId: 'usr-admin-1',
    userName: 'System Administrator',
    userRole: 'ADMIN',
    action: 'SYSTEM_INIT',
    details: 'STS Management System Bootstrapped',
    ipAddress: '127.0.0.1',
    timestamp: '2026-07-31T08:00:00Z'
  }
];

function deduplicateStudents(users: User[]): User[] {
  const seen = new Set<string>();
  return [...users].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).filter(user => {
    if (user.role !== 'STUDENT') return true;
    const identity = (user.indexNumber || user.email || user.id).trim().toLowerCase();
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

class DBStore {
  private users: Map<string, User> = new Map();
  private userPasswords: Map<string, string> = new Map();
  private schools: Map<string, School> = new Map();
  private outProgrammeControls: Map<string, OutProgrammeSchoolControl> = new Map();
  private assignments: StudentSchoolAssignment[] = [];
  private attendance: AttendanceRecord[] = [];
  private departments: Department[] = [];
  private programmes: Programme[] = [];
  private auditLogs: AuditLog[] = [];
  private notifications: SystemNotification[] = [];
  private attendanceOverrideRequests: AttendanceOverrideRequest[] = [];
private semesters: SemesterInfo[] = [];
  private classMembers: ClassMember[] = [];
  private studentCounter = 5;
  private checkinSettings: CheckinSettings[] = [];
  private programmeHistory: ProgrammeHistoryEntry[] = [];
  private presentationAssessments: PresentationAssessment[] = [];
  private presentationResults: PresentationResult[] = [];
  private introductionLetters: IntroductionLetter[] = [];
  // Concern submission tracking: Map<studentId, { lastSubmitTime: number, count: number, date: string }>
  private concernSubmissionCooldown: Map<string, { lastSubmitTime: number; count: number; date: string }> = new Map();

  constructor() {
    this.seed();
    this.loadFromDisk();
    this.seedPresentationAssessments();
    this.backfillPromotedStudents();
  }

  private seedPresentationAssessments(): void {
    if (this.presentationAssessments.length > 0) return;
    const admin = Array.from(this.users.values()).find(user => user.role === 'ADMIN');
    const adminId = admin?.id || 'admin';
    const now = new Date().toISOString();
    const items = [
      { id: 'heading-introduction', title: 'A. HEADING & INTRODUCTION', maximumMark: 2, order: 1 },
      { id: 'clarity', title: 'B. CLARITY', maximumMark: 8, order: 2 },
      { id: 'cohesion', title: 'C. COHESION', maximumMark: 10, order: 3 },
      { id: 'organization', title: 'D. ORGANIZATION', maximumMark: 10, order: 4 }
    ];
    for (const level of [100, 200, 300, 400] as StudyLevel[]) {
      this.presentationAssessments.push({
        id: `assessment-official-${level}`,
        level,
        title: 'OFFICIAL FOSCO FINAL PRESENTATION RUBRIC',
        totalMaximumMark: 30,
        items,
        active: true,
        createdAt: now,
        updatedAt: now,
        createdBy: adminId
      });
    }
    this.saveToDisk();
  }

  private backfillPromotedStudents(): void {
    let changed = false;
    for (const student of this.users.values()) {
      if (student.role !== 'STUDENT' || student.status !== 'APPROVED' || !student.level) continue;

      const priorMemberships = this.classMembers.filter(member => member.studentId === student.id && member.level < student.level!);
      const priorHistory = this.programmeHistory.filter(entry => entry.studentId === student.id && entry.level < student.level!);
      const previousLevels = [...priorMemberships.map(member => member.level), ...priorHistory.map(entry => entry.level)];
      if (!student.pendingReassignment && previousLevels.length === 0) continue;

      const hasCurrentPlacement = Boolean(student.assignedSchoolId && this.classMembers.some(member =>
        member.studentId === student.id && member.schoolId === student.assignedSchoolId && member.level === student.level
      ));
      if (!student.pendingReassignment && hasCurrentPlacement) continue;

      const previousLevel = previousLevels.length ? Math.max(...previousLevels) as StudyLevel : student.previousLevel;
      const previousMembership = priorMemberships
        .filter(member => member.level === previousLevel)
        .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate))[0];
      student.previousLevel = student.previousLevel ?? previousLevel;
      student.previousAssignedSchoolId = student.previousAssignedSchoolId ?? student.assignedSchoolId ?? previousMembership?.schoolId;
      student.previousAssignedSchoolName = student.previousAssignedSchoolName ?? student.assignedSchoolName ?? previousMembership?.schoolName;
      student.assignedSchoolId = undefined;
      student.assignedSchoolName = undefined;
      student.assignedSupervisorName = undefined;
      student.pendingReassignment = true;
      changed = true;
    }
    for (const school of this.schools.values()) {
      const count = Array.from(this.users.values()).filter(user => user.role === 'STUDENT' && user.assignedSchoolId === school.id).length;
      if (school.studentCount !== count) {
        school.studentCount = count;
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
  }

private saveToDisk() {
    try {
      const data = {
        users: Array.from(this.users.entries()),
        userPasswords: Array.from(this.userPasswords.entries()),
        schools: Array.from(this.schools.entries()),
        outProgrammeControls: Array.from(this.outProgrammeControls.entries()),
        assignments: this.assignments,
        attendance: this.attendance,
        departments: this.departments,
        programmes: this.programmes,
        auditLogs: this.auditLogs,
        notifications: this.notifications,
        attendanceOverrideRequests: this.attendanceOverrideRequests,
        semesters: this.semesters,
        classMembers: this.classMembers,
        studentCounter: this.studentCounter,
        checkinSettings: this.checkinSettings,
        programmeHistory: this.programmeHistory
        ,presentationAssessments: this.presentationAssessments
        ,presentationResults: this.presentationResults
        ,introductionLetters: this.introductionLetters
      };
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save STS db store to disk:', err);
    }
  }

private loadFromDisk() {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const data = JSON.parse(raw);
        let migratedPasswordEntries = false;
        if (data.users) this.users = new Map(data.users);
        if (data.userPasswords) {
          this.userPasswords = new Map((data.userPasswords as [string, string][]).map(([identifier, password]) => {
            if (password.startsWith(LOCAL_PASSWORD_PREFIX)) return [identifier, password];
            migratedPasswordEntries = true;
            return [identifier, hashLocalPassword(password)];
          }));
        }
        if (data.schools) this.schools = new Map(data.schools);
        if (data.outProgrammeControls) this.outProgrammeControls = new Map(data.outProgrammeControls);
        if (data.assignments) this.assignments = data.assignments;
        if (data.attendance) this.attendance = data.attendance;
        if (data.departments) this.departments = data.departments;
        if (data.programmes) this.programmes = data.programmes;
        if (data.auditLogs) this.auditLogs = data.auditLogs;
        if (data.notifications) this.notifications = data.notifications;
        if (data.attendanceOverrideRequests) this.attendanceOverrideRequests = data.attendanceOverrideRequests;
if (data.semesters) this.semesters = data.semesters;
        if (data.classMembers) this.classMembers = data.classMembers;
        if (data.studentCounter) this.studentCounter = data.studentCounter;
        if (data.checkinSettings) this.checkinSettings = data.checkinSettings;
        if (data.programmeHistory) this.programmeHistory = data.programmeHistory;
        if (data.presentationAssessments) this.presentationAssessments = data.presentationAssessments;
        if (data.presentationResults) this.presentationResults = data.presentationResults;
          if (data.introductionLetters) this.introductionLetters = data.introductionLetters;
        if (migratedPasswordEntries) this.saveToDisk();
      }
    } catch (err) {
      console.error('Failed to load STS db store from disk:', err);
    }

    INITIAL_SCHOOLS.forEach(s => {
      if (!this.schools.has(s.id)) {
        this.schools.set(s.id, { ...s });
      }
    });
  }

  private seed() {
    INITIAL_DEPARTMENTS.forEach(d => this.departments.push(d));
    INITIAL_PROGRAMMES.forEach(p => this.programmes.push(p));
    INITIAL_SCHOOLS.forEach(s => this.schools.set(s.id, { ...s }));
    INITIAL_USERS.forEach(u => {
      this.users.set(u.id, { ...u });
      const bootstrapPassword = process.env.ADMIN_PASSWORD || '';
      if (u.role === 'ADMIN' && bootstrapPassword.length >= 16) {
        this.userPasswords.set(u.email.toLowerCase(), hashLocalPassword(bootstrapPassword));
        if (u.phone) {
          this.userPasswords.set(u.phone, hashLocalPassword(bootstrapPassword));
        }
      }
    });
    INITIAL_ASSIGNMENTS.forEach(a => this.assignments.push(a));
    INITIAL_ATTENDANCE.forEach(att => this.attendance.push(att));
    INITIAL_AUDIT_LOGS.forEach(log => this.auditLogs.push(log));
  }

  public registerStudent(data: {
    firstName: string;
    middleName?: string;
    lastName: string;
    gender: 'Male' | 'Female' | 'Other';
    dateOfBirth: string;
    phone: string;
    email: string;
    indexNumber?: string | null;
    departmentId: string;
    programmeId: string;
    profilePhotoUrl: string;
    password: string;
    semester?: 'First' | 'Second';
    level?: 100 | 200 | 300;
    requestId?: string;
  }): { user: User; studentId: string } {
    const cleanIndexNumber = normalizeIndexNumber(data.indexNumber);
    const indexNumberOptional = data.semester === 'First' && data.level === 100;
    if (!cleanIndexNumber && !indexNumberOptional) {
      throw new Error('Enter an Index Number in the format FSCE/JHS/25/0023 or FSCE/PRI/25/0023.');
    }
    if (data.requestId) {
      const existingRequest = Array.from(this.users.values()).find(user => user.registrationRequestId === data.requestId);
      if (existingRequest) return { user: existingRequest, studentId: existingRequest.studentId || '' };
    }

    const existingIndexUser = cleanIndexNumber && Array.from(this.users.values()).find(
      u => u.role === 'STUDENT' && u.indexNumber && u.indexNumber.trim().toLowerCase() === cleanIndexNumber.toLowerCase()
    );

    if (existingIndexUser) {
      throw new Error('This index number is already registered.');
    }

    const existingEmailUser = Array.from(this.users.values()).find(
      u => u.email.trim().toLowerCase() === data.email.trim().toLowerCase()
    );
    if (existingEmailUser) {
      throw new Error('Registration could not be completed with these details. Please sign in or try again.');
    }

    const studentNumStr = String(this.studentCounter++).padStart(4, '0');
    const studentId = `STS/2026/${studentNumStr}`;
    const userId = `usr-stud-${Date.now()}`;

    const dept = this.departments.find(d => d.id === data.departmentId);
    const prog = this.programmes.find(p => p.id === data.programmeId);

const newUser: User = {
      id: userId,
      email: data.email.toLowerCase(),
      phone: data.phone,
      role: 'STUDENT',
      firstName: data.firstName,
      middleName: data.middleName,
      lastName: data.lastName,
      gender: data.gender,
      dateOfBirth: data.dateOfBirth,
      studentId,
      indexNumber: cleanIndexNumber || undefined,
      departmentId: data.departmentId,
      departmentName: dept ? dept.name : 'General',
      programmeId: data.programmeId,
      programmeName: prog ? prog.name : 'General',
      semester: data.semester,
      level: data.level,
      status: 'PENDING APPROVAL',
      profilePhotoUrl: data.profilePhotoUrl,
      createdAt: new Date().toISOString(),
      registrationRequestId: data.requestId
    };

    this.users.set(userId, newUser);
    this.userPasswords.set(data.email.toLowerCase(), hashLocalPassword(data.password));
    this.userPasswords.set(data.phone, hashLocalPassword(data.password));

    this.addAuditLog({
      userId,
      userName: `${data.firstName} ${data.lastName}`,
      userRole: 'STUDENT',
      action: 'REGISTRATION_SUBMITTED',
      details: `Student registered with Student ID ${studentId}. Pending approval.`
    });

    this.addNotification({
      userId,
      title: 'Registration Submitted',
      message: 'Your registration is awaiting administrator approval. You will receive access once approved.',
      type: 'APPROVAL'
    });

    this.saveToDisk();

    return { user: newUser, studentId };
  }

  public loginUser(identifier: string, passwordStr: string): { user: User; token: string } | null {
    const cleanId = identifier.trim().toLowerCase();
    let targetUser: User | undefined;

    for (const u of this.users.values()) {
      if (
        u.email.toLowerCase() === cleanId ||
        u.phone === identifier.trim() ||
        (u.role === 'ADMIN' && (cleanId === 'admin' || cleanId === 'admin@sts.edu'))
      ) {
        targetUser = u;
        break;
      }
    }

    if (!targetUser || targetUser.active === false) return null;

    const storedPass = this.userPasswords.get(cleanId) || this.userPasswords.get(targetUser.email.toLowerCase());
    const storedPasswordMatches = Boolean(storedPass && verifyLocalPassword(storedPass, passwordStr));

    if (!storedPasswordMatches) return null;

    const token = issueLocalToken(targetUser.id);

    this.addAuditLog({
      userId: targetUser.id,
      userName: `${targetUser.firstName} ${targetUser.lastName}`,
      userRole: targetUser.role,
      action: 'USER_LOGIN',
      details: `Successful login as ${targetUser.role}`
    });

    return { user: targetUser, token };
  }

  public getUserById(id: string): User | undefined {
    const user = this.users.get(id);
    if (!user || user.role !== 'STUDENT' || !user.assignedSchoolId || !user.level) return user;
    const supervisors = Array.from(this.users.values())
      .filter(candidate => ['STAFF', 'SUPERVISOR'].includes(candidate.role) && candidate.active !== false && candidate.assignedSchoolId === user.assignedSchoolId && (candidate.assignedLevels || []).includes(user.level!))
      .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
      .map(candidate => ({ id: candidate.id, name: `${candidate.firstName} ${candidate.lastName}`.trim(), phone: candidate.phone }));
    return {
      ...user,
      assignedSupervisors: supervisors,
      assignedLinkLecturers: this.getStudentLinkLecturers(user),
      assignedSupervisorName: supervisors[0]?.name,
      assignedSupervisorPhone: supervisors[0]?.phone
    };
  }

  public getStudentSupervisors(student: User): Array<{ id: string; name: string; phone?: string }> {
    if (!student || student.role !== 'STUDENT' || !student.assignedSchoolId || !student.level) return [];
    return Array.from(this.users.values())
      .filter(candidate => ['STAFF', 'SUPERVISOR'].includes(candidate.role) && candidate.active !== false && candidate.assignedSchoolId === student.assignedSchoolId && (candidate.assignedLevels || []).includes(student.level!))
      .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
      .map(candidate => ({ id: candidate.id, name: `${candidate.firstName} ${candidate.lastName}`.trim(), phone: candidate.phone }));
  }

  public getStudentLinkLecturers(student: User): Array<{ id: string; name: string; phone?: string }> {
    if (!student || student.role !== 'STUDENT' || !student.assignedSchoolId || !student.level) return [];
    return Array.from(this.users.values())
      .filter(candidate => candidate.role === 'LECTURER' && candidate.active !== false && candidate.assignedSchoolId === student.assignedSchoolId && (candidate.assignedLevels || []).includes(student.level!))
      .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
      .map(candidate => ({ id: candidate.id, name: `${candidate.firstName} ${candidate.lastName}`.trim(), phone: candidate.phone }));
  }

  public createStaff(data: { firstName: string; lastName: string; phone?: string; schoolId: string; assignedLevels: StudyLevel[]; adminId: string }): { user: User; email: string; password: string } {
    const school = this.schools.get(data.schoolId);
    if (!school) throw new Error('Assigned school was not found.');
    const email = `staff.${randomUUID().slice(0, 8)}@sts.edu`;
    const password = `${randomUUID().replace(/-/g, '').slice(0, 12)}A1!`;
    const user: User = {
      id: `usr-staff-${randomUUID()}`, staffId: `STS-STAFF-${randomUUID().slice(0, 8).toUpperCase()}`,
      email, phone: data.phone, role: 'STAFF', firstName: data.firstName, lastName: data.lastName,
      assignedSchoolId: school.id, assignedSchoolName: school.name, assignedLevels: data.assignedLevels,
      active: true, status: 'APPROVED', createdAt: new Date().toISOString()
    };
    this.users.set(user.id, user);
    this.userPasswords.set(email, hashLocalPassword(password));
    const notifiedStudents = Array.from(this.users.values()).filter(student => student.role === 'STUDENT' && student.assignedSchoolId === school.id && !!student.level && data.assignedLevels.includes(student.level));
    for (const student of notifiedStudents) this.addNotification({ userId: student.id, title: 'Supervisor Assigned', message: `${data.firstName} ${data.lastName} is now your supervisor at ${school.name}.`, type: 'ASSIGNMENT' });
    this.saveToDisk();
    return { user, email, password };
  }

  public promoteSupervisor(lecturerId: string, data: { schoolIds: string[]; assignedLevels: StudyLevel[] }, promotedBy: { id: string; name: string }): User | null {
    const lecturer = this.users.get(lecturerId);
    if (!lecturer || !['LECTURER', 'STAFF'].includes(lecturer.role) || !data.schoolIds.length || !data.assignedLevels.length) return null;
    const schools = data.schoolIds.map(id => this.schools.get(id)).filter((school): school is School => !!school);
    if (schools.length !== data.schoolIds.length) return null;
    const now = new Date().toISOString();
    lecturer.role = 'SUPERVISOR';
    lecturer.supervisorStatus = 'SUPERVISOR';
    lecturer.assignedSchoolId = schools[0].id;
    lecturer.assignedSchoolName = schools.map(school => school.name).join(', ');
    lecturer.assignedLevels = data.assignedLevels;
    lecturer.promotedToSupervisorAt = now;
    lecturer.promotedById = promotedBy.id;
    lecturer.promotedByName = promotedBy.name;
    lecturer.active = true;
    lecturer.status = 'APPROVED';
    this.users.set(lecturerId, lecturer);
    this.addAuditLog({ userId: promotedBy.id, userName: promotedBy.name, userRole: 'STS_COORDINATOR', action: 'SUPERVISOR_PROMOTED', details: `Promoted ${lecturer.firstName} ${lecturer.lastName} to Supervisor for ${schools.map(school => school.name).join(', ')}; levels ${data.assignedLevels.join(', ')}.` });
    this.saveToDisk();
    return lecturer;
  }

  public updateStaff(staffId: string, data: { schoolId: string; assignedLevels: StudyLevel[] }, adminName = 'Administrator'): User | null {
    const staff = this.users.get(staffId);
    const school = this.schools.get(data.schoolId);
    if (!staff || !['STAFF', 'SUPERVISOR'].includes(staff.role) || !school || !data.assignedLevels.length) return null;
    staff.assignedSchoolId = school.id;
    staff.assignedSchoolName = school.name;
    staff.assignedLevels = data.assignedLevels;
    this.users.set(staffId, staff);
    const affectedStudents = Array.from(this.users.values()).filter(student => student.role === 'STUDENT' && student.assignedSchoolId === school.id && !!student.level && data.assignedLevels.includes(student.level));
    for (const student of affectedStudents) this.addNotification({ userId: student.id, title: 'Supervisor Assignment Updated', message: `${staff.firstName} ${staff.lastName} is assigned to your school and level.`, type: 'ASSIGNMENT' });
    this.addAuditLog({ userId: staff.id, userName: `${staff.firstName} ${staff.lastName}`, userRole: 'STAFF', action: 'STAFF_UPDATED', details: `Updated supervisor assignment by ${adminName}.` });
    this.saveToDisk();
    return staff;
  }

  public deleteStaff(staffId: string): boolean {
    const staff = this.users.get(staffId);
    if (!staff || !['STAFF', 'SUPERVISOR'].includes(staff.role)) return false;
    this.users.delete(staffId);
    this.userPasswords.delete(staff.email);
    this.saveToDisk();
    return true;
  }

  public createAssessmentOfficer(data: { firstName: string; lastName: string; phone?: string; adminId: string; requestId?: string }): { user: User; email: string; password: string } {
    if (data.requestId) {
      const existingRequest = Array.from(this.users.values()).find(user => user.registrationRequestId === data.requestId);
      if (existingRequest) return { user: existingRequest, email: existingRequest.email, password: '' };
    }
    const email = `assessment.${randomUUID().slice(0, 8)}@sts.edu`;
    const password = `${randomUUID().replace(/-/g, '').slice(0, 12)}A1!`;
    const user: User = { id: `usr-assessment-${randomUUID()}`, email, phone: data.phone, role: 'ASSESSMENT_OFFICER', firstName: data.firstName, lastName: data.lastName, active: true, status: 'APPROVED', createdAt: new Date().toISOString(), registrationRequestId: data.requestId };
    this.users.set(user.id, user);
    this.userPasswords.set(email, hashLocalPassword(password));
    this.saveToDisk();
    return { user, email, password };
  }

  public deleteAssessmentOfficer(officerId: string): boolean {
    const officer = this.users.get(officerId);
    if (!officer || officer.role !== 'ASSESSMENT_OFFICER') return false;
    officer.active = false;
    this.users.set(officerId, officer);
    this.userPasswords.delete(officer.email.toLowerCase());
    this.saveToDisk();
    return true;
  }

  public getStaffStudents(staffId: string, level?: StudyLevel): User[] {
    const staff = this.users.get(staffId);
    if (!staff || !['LECTURER', 'STAFF', 'SUPERVISOR'].includes(staff.role) || staff.active === false || !staff.assignedSchoolId) return [];
    const levels = level ? [level] : (staff.assignedLevels || []);
    if (level && !(staff.assignedLevels || []).includes(level)) return [];
    return Array.from(this.users.values()).filter(student =>
      student.role === 'STUDENT' && student.status === 'APPROVED' &&
      !student.pendingReassignment && student.assignedSchoolId === staff.assignedSchoolId && !!student.level && levels.includes(student.level)
    );
  }

  public createPresentationAssessment(data: { level: StudyLevel; title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean; adminId: string }): PresentationAssessment {
    const itemTotal = data.items.reduce((total, item) => total + item.maximumMark, 0);
    if (itemTotal !== data.totalMaximumMark) throw new Error(`Assessment items total ${itemTotal} must equal ${data.totalMaximumMark}.`);
    const now = new Date().toISOString();
    const assessment: PresentationAssessment = { id: `assessment-${randomUUID()}`, level: data.level, title: data.title.trim(), totalMaximumMark: data.totalMaximumMark, items: data.items, active: data.active, createdAt: now, updatedAt: now, createdBy: data.adminId };
    if (data.active) this.presentationAssessments.forEach(item => { if (item.level === data.level) item.active = false; });
    this.presentationAssessments.push(assessment);
    this.saveToDisk();
    return assessment;
  }

  public updatePresentationAssessment(assessmentId: string, data: { title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean }): PresentationAssessment {
    const itemTotal = data.items.reduce((total, item) => total + item.maximumMark, 0);
    if (itemTotal !== data.totalMaximumMark) throw new Error(`Assessment items total ${itemTotal} must equal ${data.totalMaximumMark}.`);
    const assessment = this.presentationAssessments.find(item => item.id === assessmentId);
    if (!assessment) throw new Error('Presentation assessment not found.');
    if (data.active) this.presentationAssessments.forEach(item => { if (item.level === assessment.level) item.active = false; });
    Object.assign(assessment, { title: data.title.trim(), totalMaximumMark: data.totalMaximumMark, items: data.items, active: data.active, updatedAt: new Date().toISOString() });
    this.saveToDisk();
    return assessment;
  }

  public getPresentationAssessments(activeOnly = false): PresentationAssessment[] {
    return this.presentationAssessments.filter(item => !activeOnly || item.active);
  }

  public deletePresentationAssessment(assessmentId: string): boolean {
    const before = this.presentationAssessments.length;
    this.presentationAssessments = this.presentationAssessments.filter(item => item.id !== assessmentId);
    this.presentationResults = this.presentationResults.filter(result => result.assessmentId !== assessmentId);
    if (this.presentationAssessments.length === before) return false;
    this.saveToDisk();
    return true;
  }

  public getPresentationResults(filters?: { studentId?: string; schoolId?: string; level?: StudyLevel; staffId?: string; assessmentId?: string }): PresentationResult[] {
    return this.presentationResults.filter(result => {
      if (filters?.studentId && result.studentId !== filters.studentId) return false;
      if (filters?.schoolId && result.schoolId !== filters.schoolId) return false;
      if (filters?.level && result.level !== filters.level) return false;
      if (filters?.staffId && result.staffId !== filters.staffId) return false;
      if (filters?.assessmentId && result.assessmentId !== filters.assessmentId) return false;
      return true;
    });
  }

  public submitPresentationResult(data: { studentId: string; staffId: string; assessmentId: string; itemMarks: Record<string, number> }): PresentationResult {
    const staff = this.users.get(data.staffId);
    const student = this.users.get(data.studentId);
    const assessment = this.presentationAssessments.find(item => item.id === data.assessmentId && item.active);
    if (!staff || !['STAFF', 'SUPERVISOR'].includes(staff.role) || staff.active === false || !student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || !student.level || !student.assignedSchoolId || !assessment || assessment.level !== student.level || !(staff.assignedLevels || []).includes(student.level) || staff.assignedSchoolId !== student.assignedSchoolId) throw new Error('Staff is not authorized to assess this student.');
    let total = 0;
    for (const item of assessment.items) {
      const rawMark = data.itemMarks[item.id];
      if (rawMark === undefined || rawMark === null) throw new Error(`Enter a mark for ${item.title}.`);
      const mark = Number(rawMark);
      if (!Number.isFinite(mark) || mark < 0) throw new Error(`Enter a valid mark for ${item.title}.`);
      if (mark > item.maximumMark) throw new Error(`Mark for ${item.title} cannot exceed ${item.maximumMark}.`);
      total += mark;
    }
    const now = new Date().toISOString();
    const existing = this.presentationResults.find(item => item.studentId === student.id && item.assessmentId === assessment.id);
    const result: PresentationResult = { id: existing?.id || `result-${randomUUID()}`, studentId: student.id, staffId: staff.id, schoolId: student.assignedSchoolId, level: student.level, assessmentId: assessment.id, itemMarks: data.itemMarks, totalMark: total, maximumMark: assessment.totalMaximumMark, submittedAt: existing?.submittedAt || now, updatedAt: now };
    if (existing) Object.assign(existing, result); else this.presentationResults.push(result);
    this.saveToDisk();
    return result;
  }

  public updatePresentationResult(resultId: string, data: { staffId?: string; itemMarks: Record<string, number> }): PresentationResult {
    const current = this.presentationResults.find(item => item.id === resultId);
    if (!current) throw new Error('Presentation result not found.');
    const staff = data.staffId ? this.users.get(data.staffId) : this.users.get(current.staffId);
    const assessment = this.presentationAssessments.find(item => item.id === current.assessmentId && item.active);
    if (!assessment) throw new Error('Assessment no longer exists or is inactive.');
    if (staff && ['STAFF', 'SUPERVISOR'].includes(staff.role) && staff.active !== false) {
      const student = this.users.get(current.studentId);
      if (!student || student.status !== 'APPROVED' || student.pendingReassignment || !student.level || student.assignedSchoolId !== staff.assignedSchoolId || !(staff.assignedLevels || []).includes(student.level)) {
        throw new Error('Staff is not authorized to correct this result.');
      }
    }

    let total = 0;
    for (const item of assessment.items) {
      const rawMark = data.itemMarks[item.id];
      if (rawMark === undefined || rawMark === null) throw new Error(`Enter a mark for ${item.title}.`);
      const mark = Number(rawMark);
      if (!Number.isFinite(mark) || mark < 0) throw new Error(`Enter a valid mark for ${item.title}.`);
      if (mark > item.maximumMark) throw new Error(`Mark for ${item.title} cannot exceed ${item.maximumMark}.`);
      total += mark;
    }

    current.itemMarks = data.itemMarks;
    current.totalMark = total;
    current.updatedAt = new Date().toISOString();
    if (data.staffId) current.staffId = data.staffId;
    this.saveToDisk();
    return current;
  }

  public changePassword(userId: string, currentPassword: string, newPassword: string): { success: boolean; message: string } {
    const user = this.users.get(userId);
    if (!user) return { success: false, message: 'User not found.' };
    const email = user.email.toLowerCase();
    const storedPassword = this.userPasswords.get(email);
    if (!storedPassword || !verifyLocalPassword(storedPassword, currentPassword)) {
      return { success: false, message: 'Current password is incorrect.' };
    }
    this.userPasswords.set(email, hashLocalPassword(newPassword));
    if (user.phone) this.userPasswords.set(user.phone, hashLocalPassword(newPassword));
    this.saveToDisk();
    return { success: true, message: 'Password changed successfully.' };
  }

public getAllStudents(): User[] {
    return deduplicateStudents(Array.from(this.users.values()).filter(u => u.role === 'STUDENT'));
  }

  public getOutProgrammeControls(): OutProgrammeSchoolControl[] {
    return Array.from(this.outProgrammeControls.values());
  }

  public saveOutProgrammeControl(control: OutProgrammeSchoolControl): OutProgrammeSchoolControl {
    this.outProgrammeControls.set(control.schoolId, control);
    this.saveToDisk();
    return control;
  }

  public selectOutProgrammeSchool(studentUserId: string, schoolId: string): { success: boolean; message: string; user?: User } {
    const student = this.users.get(studentUserId);
    const school = this.schools.get(schoolId);
    const control = this.outProgrammeControls.get(schoolId);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.level !== 300) {
      return { success: false, message: 'Only approved Level 300 students can select an Out Programme school.' };
    }
    if (!this.getSemesters().some(semester => semester.name === 'Second' && semester.status === 'OPEN')) {
      return { success: false, message: 'Out Programme school selection is closed until the Second Semester is opened.' };
    }
    if (student.assignedSchoolId && !student.pendingReassignment) {
      return { success: false, message: 'You already have an assigned school.' };
    }
    if (!school || school.status !== 'ACTIVE' || !control) {
      return { success: false, message: 'This school is not available for Out Programme selection.' };
    }

    const category = getOutProgrammeCategory(student.indexNumber);
    const assignedCount = category ? Array.from(this.users.values()).filter(user =>
      user.role === 'STUDENT' && user.level === 300 && user.assignedSchoolId === schoolId && getOutProgrammeCategory(user.indexNumber) === category
    ).length : 0;
    const availability = getOutProgrammeAvailability({ control, indexNumber: student.indexNumber, programmeId: student.programmeId, assignedCount });
    if (!availability.available) {
      const messages = {
        LOCKED: 'This school has been locked by the administrator.',
        FULL: 'This school has reached its capacity for your school category.',
        PROGRAMME_NOT_ALLOWED: 'Your programme is not eligible for this school.',
        INVALID_CATEGORY: 'Your index number does not identify a JHS or PRI category.'
      };
      return { success: false, message: messages[availability.reason!] };
    }

    const now = new Date().toISOString();
    student.assignedSchoolId = school.id;
    student.assignedSchoolName = school.name;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = false;
    student.semester = 'Second';
    student.outProgrammePlacementAt = now;
    this.assignments.push({
      id: `asgn-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: school.id,
      schoolName: school.name,
      level: 300,
      departmentName: student.departmentName || 'General',
      programmeName: student.programmeName || 'General',
      assignedDate: now,
      assignedBy: 'Out Programme Student Selection'
    });
    this.addClassMember(student.id, school.id, 300, 'Second', 'Out Programme Student Selection');
    this.addAuditLog({ userId: student.id, userName: `${student.firstName} ${student.lastName}`, userRole: 'STUDENT', action: 'OUT_PROGRAMME_SCHOOL_SELECTION', details: `Selected ${school.name} for the Level 300 Out Programme.` });
    this.addNotification({ userId: student.id, title: 'Out Programme Placement Confirmed', message: `You have been placed at ${school.name}.`, type: 'ASSIGNMENT' });
    this.saveToDisk();
    return { success: true, message: `You have been placed at ${school.name}.`, user: student };
  }

  public getAllUsers(): User[] {
    return deduplicateStudents(Array.from(this.users.values())).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  public deleteUser(userId: string, adminName = 'Administrator'): { success: boolean; message: string } {
    const user = this.users.get(userId);
    if (!user) {
      return { success: false, message: 'User not found.' };
    }

    if (user.email && user.email.toLowerCase() === 'admin@sts.edu') {
      return { success: false, message: 'The primary system administrator account cannot be deleted.' };
    }

    const name = `${user.firstName} ${user.middleName || ''} ${user.lastName}`.trim();
    const prevAssignedSchoolId = user.assignedSchoolId;

    this.users.delete(userId);
    this.userPasswords.delete(user.email.toLowerCase());
    if (user.phone) {
      this.userPasswords.delete(user.phone);
    }

    this.attendance = this.attendance.filter(a => a.studentId !== userId);
    this.assignments = this.assignments.filter(a => a.studentId !== userId);
    this.classMembers = this.classMembers.filter(c => c.studentId !== userId);
    this.notifications = this.notifications.filter(n => n.userId !== userId);
    this.programmeHistory = this.programmeHistory.filter(h => h.studentId !== userId);

    if (prevAssignedSchoolId) {
      const school = this.schools.get(prevAssignedSchoolId);
      if (school) {
        const assignedCount = Array.from(this.users.values()).filter(
          u => u.assignedSchoolId === prevAssignedSchoolId && u.role === 'STUDENT'
        ).length;
        school.studentCount = assignedCount;
        this.schools.set(prevAssignedSchoolId, school);
      }
    }

    this.addAuditLog({
      userName: adminName,
      userRole: 'ADMIN',
      action: 'USER_DELETED',
      details: `Deleted ${user.role} account "${name}" (${user.studentId || user.email})`
    });

    this.saveToDisk();

    return { success: true, message: `${name} (${user.role}) has been permanently deleted.` };
  }

  public updateStudentStatus(studentUserId: string, status: StudentStatus, adminName = 'Administrator'): User | null {
    const user = this.users.get(studentUserId);
    if (!user) return null;

    user.status = status;
    this.users.set(studentUserId, user);

    this.addAuditLog({
      userId: studentUserId,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: 'STUDENT',
      action: `STATUS_UPDATED_${status}`,
      details: `Student status set to ${status} by ${adminName}`
    });

    this.addNotification({
      userId: studentUserId,
      title: `Account Status: ${status}`,
      message: status === 'APPROVED' 
        ? 'Congratulations! Your account has been approved. You now have full access to the STS Management System.'
        : `Your account status has been updated to ${status}. Please contact system support if you have questions.`,
      type: 'APPROVAL'
    });

    this.saveToDisk();
    if (user?.role === 'STUDENT' && user.assignedSchoolId && user.level) {
      const supervisor = Array.from(this.users.values()).find(candidate => candidate.role === 'STAFF' && candidate.assignedSchoolId === user.assignedSchoolId && (candidate.assignedLevels || []).includes(user.level!));
      return { ...user, assignedSupervisorName: supervisor ? `${supervisor.firstName} ${supervisor.lastName}` : undefined };
    }
    return user;
  }

  public getAllSchools(): School[] {
    return Array.from(this.schools.values()).map(school => ({
      ...school,
      attendanceRadiusMeters: normalizeAttendanceRadiusMeters(school.attendanceRadiusMeters)
    }));
  }

  public getIntroductionLetters(): IntroductionLetter[] {
    return this.introductionLetters.map(letter => ({
      ...letter,
      sourceType: letter.sourceType || (letter.storagePath || letter.fileBase64 ? 'PDF' : 'TEXT')
    }));
  }

  public getIntroductionLetterBySchoolLevel(schoolId: string, level: StudyLevel): IntroductionLetter | undefined {
    const letter = this.introductionLetters.find(item => item.schoolId === schoolId && item.level === level);
    return letter ? { ...letter, sourceType: letter.sourceType || (letter.storagePath || letter.fileBase64 ? 'PDF' : 'TEXT') } : undefined;
  }

  public getIntroductionLetterById(id: string): IntroductionLetter | undefined {
    const letter = this.introductionLetters.find(item => item.id === id);
    return letter ? { ...letter, sourceType: letter.sourceType || (letter.storagePath || letter.fileBase64 ? 'PDF' : 'TEXT') } : undefined;
  }

  public saveIntroductionLetter(data: {
    schoolId: string;
    level: StudyLevel;
    sourceType: 'TEXT' | 'PDF';
    letterText: string;
    signatoryName?: string;
    signatoryDesignation?: string;
    uploadedBy: string;
    fileName?: string;
    storagePath?: string;
    fileBase64?: string;
  }): IntroductionLetter {
    const existing = this.introductionLetters.find(item => item.schoolId === data.schoolId && item.level === data.level);
    const now = new Date().toISOString();
    const letter: IntroductionLetter = {
      ...data,
      id: existing?.id || randomUUID(),
      fileName: data.fileName || 'STS Introduction Letter',
      storagePath: data.storagePath || null,
      isPublished: false,
      uploadedAt: now,
      updatedAt: now
    };
    if (existing) {
      this.introductionLetters = this.introductionLetters.map(item => item.id === existing.id ? letter : item);
    } else {
      this.introductionLetters.push(letter);
    }
    this.saveToDisk();
    return { ...letter };
  }

  public setIntroductionLetterPublished(id: string, isPublished: boolean): IntroductionLetter | undefined {
    const letter = this.introductionLetters.find(item => item.id === id);
    if (!letter) return undefined;
    const sourceType = letter.sourceType || (letter.storagePath || letter.fileBase64 ? 'PDF' : 'TEXT');
    if (isPublished && sourceType === 'TEXT' && !letter.letterText?.trim()) throw new Error('Enter the approved letter text before publishing.');
    if (isPublished && sourceType === 'PDF' && !letter.fileBase64 && !letter.storagePath) throw new Error('Upload the approved PDF before publishing.');
    letter.sourceType = sourceType;
    letter.isPublished = isPublished;
    letter.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return { ...letter };
  }

  public deleteIntroductionLetter(id: string): IntroductionLetter | undefined {
    const index = this.introductionLetters.findIndex(item => item.id === id);
    if (index < 0) return undefined;
    const [letter] = this.introductionLetters.splice(index, 1);
    this.saveToDisk();
    return { ...letter };
  }

  public getSchoolById(id: string): School | undefined {
    const school = this.schools.get(id);
    return school
      ? { ...school, attendanceRadiusMeters: normalizeAttendanceRadiusMeters(school.attendanceRadiusMeters) }
      : undefined;
  }

  public createSchool(data: {
    name: string;
    departmentId: string;
    latitude: number;
    longitude: number;
    attendanceRadiusMeters: number;
    requiredDurationMinutes?: number;
    marksAvailable?: number;
    district?: string;
  }): School {
    const schoolId = `sch-${Date.now()}`;
    const dept = this.departments.find(d => d.id === data.departmentId);
    const codeClean = (dept?.code || 'GEN').toUpperCase();
    const qrToken = `STS-SCH-${codeClean}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSchool: School = {
      id: schoolId,
      name: data.name,
      district: data.district,
      departmentId: data.departmentId,
      departmentName: dept ? dept.name : 'General',
      latitude: data.latitude,
      longitude: data.longitude,
      attendanceRadiusMeters: normalizeAttendanceRadiusMeters(data.attendanceRadiusMeters),
      requiredDurationMinutes: data.requiredDurationMinutes ?? 60,
      marksAvailable: data.marksAvailable ?? 1,
      qrCodeToken: qrToken,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      studentCount: 0
    };

    this.schools.set(schoolId, newSchool);

    this.addAuditLog({
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'CREATE_SCHOOL',
      details: `Created school "${data.name}" with QR Code Token ${qrToken}`
    });

    this.saveToDisk();
    return newSchool;
  }

  public updateSchool(id: string, updates: Partial<School>): School | null {
    const school = this.schools.get(id);
    if (!school) return null;

    const updated: School = {
      ...school,
      ...updates,
      latitude: updates.latitude !== undefined ? updates.latitude : school.latitude,
      longitude: updates.longitude !== undefined ? updates.longitude : school.longitude,
      attendanceRadiusMeters: updates.attendanceRadiusMeters !== undefined
        ? normalizeAttendanceRadiusMeters(updates.attendanceRadiusMeters)
        : normalizeAttendanceRadiusMeters(school.attendanceRadiusMeters),
      requiredDurationMinutes: updates.requiredDurationMinutes !== undefined ? updates.requiredDurationMinutes : (school.requiredDurationMinutes || 60),
      marksAvailable: updates.marksAvailable !== undefined ? updates.marksAvailable : (school.marksAvailable || 1)
    };
    this.schools.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public deleteSchool(id: string): boolean {
    const school = this.schools.get(id);
    if (!school) return false;

    this.schools.delete(id);

    for (const user of this.users.values()) {
      if (user.assignedSchoolId === id) {
        user.assignedSchoolId = undefined;
        user.assignedSchoolName = undefined;
      }
    }

    this.addAuditLog({
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'DELETE_SCHOOL',
      details: `Deleted school out-post "${school.name}"`
    });

    this.saveToDisk();
    return true;
  }

  public assignStudentToSchool(studentUserId: string, schoolId: string, adminName = 'Administrator'): boolean {
    const student = this.users.get(studentUserId);
    const school = this.schools.get(schoolId);

    if (!student || student.role !== 'STUDENT' || !student.level || !school || school.status !== 'ACTIVE') return false;

    student.assignedSchoolId = school.id;
    student.assignedSchoolName = school.name;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = false; // Admin reassignment has been approved
    this.users.set(studentUserId, student);

    const assignment: StudentSchoolAssignment = {
      id: `asgn-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: school.id,
      schoolName: school.name,
      level: student.level,
      departmentName: student.departmentName || 'General',
      programmeName: student.programmeName || 'General',
      assignedDate: new Date().toISOString(),
      assignedBy: adminName
    };

    this.assignments.push(assignment);

    const assignedCount = Array.from(this.users.values()).filter(u => u.assignedSchoolId === school.id).length;
    school.studentCount = assignedCount;
    this.schools.set(school.id, school);

    if (student.level && student.semester) {
      this.addClassMember(studentUserId, schoolId, student.level, student.semester, adminName);
    }

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ASSIGN_SCHOOL',
      details: `Assigned permanently to school "${school.name}"`
    });

    this.addNotification({
      userId: student.id,
      title: 'School Assigned',
      message: `You have been assigned to ${school.name} for your STS Out Programme attendance.`,
      type: 'ASSIGNMENT'
    });

    this.saveToDisk();
    return true;
  }

  
  public unassignStudentFromSchool(studentUserId: string, adminName = 'Administrator'): boolean {
    const student = this.users.get(studentUserId);
    if (!student || student.role !== 'STUDENT') return false;
    student.assignedSchoolId = undefined;
    student.assignedSchoolName = undefined;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = false;
    this.users.set(studentUserId, student);
    this.addAuditLog({ userId: student.id, userName: `${student.firstName} ${student.lastName}`, userRole: 'STUDENT', action: 'UNASSIGN_SCHOOL', details: `Unassigned by ${adminName}` });
    this.saveToDisk();
    return true;
  }

  public approveStudentAndAssignSchool(studentUserId: string, schoolId: string, adminName = 'Administrator'): { success: boolean; message: string; user?: User } {
    const student = this.users.get(studentUserId);
    const school = this.schools.get(schoolId);

    if (!student || student.role !== 'STUDENT' || !student.level) {
      return { success: false, message: 'Student not found.' };
    }
    if (!school || school.status !== 'ACTIVE') {
      return { success: false, message: 'Assigned school not found. Please select a valid school.' };
    }

    student.assignedSchoolId = school.id;
    student.assignedSchoolName = school.name;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = false;
    student.status = 'APPROVED';
    this.users.set(studentUserId, student);

    const assignment: StudentSchoolAssignment = {
      id: `asgn-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: school.id,
      schoolName: school.name,
      level: student.level,
      departmentName: student.departmentName || 'General',
      programmeName: student.programmeName || 'General',
      assignedDate: new Date().toISOString(),
      assignedBy: adminName
    };
    this.assignments.push(assignment);

    const assignedCount = Array.from(this.users.values()).filter(u => u.assignedSchoolId === school.id).length;
    school.studentCount = assignedCount;
    this.schools.set(school.id, school);

    if (student.level && student.semester) {
      this.addClassMember(studentUserId, schoolId, student.level, student.semester, adminName);
    }

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'APPROVED_AND_ASSIGNED',
      details: `Student approved and assigned permanently to school "${school.name}" by ${adminName}`
    });

    this.addNotification({
      userId: student.id,
      title: 'Account Approved + School Assigned',
      message: `Congratulations! Your account has been approved and you have been assigned to ${school.name} for your STS Out Programme attendance.`,
      type: 'APPROVAL'
    });

    this.saveToDisk();

    return { success: true, message: `${student.firstName} ${student.lastName} approved and assigned to ${school.name}.`, user: student };
  }

  public calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth radius in meters
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return Math.round(R * c);
  }

  public recordAttendance(data: {
    studentUserId: string;
    scannedQrCode: string;
    latitude: number;
    longitude: number;
    livenessVerified: boolean;
    faceDetected?: boolean;
    faceMatchScore?: number;
    selfiePhotoUrl?: string;
  }): { success: boolean; message: string; record?: AttendanceRecord } {
    const student = this.users.get(data.studentUserId);
    if (!student) {
      return { success: false, message: 'Student account not found.' };
    }

    if (student.status !== 'APPROVED' || student.pendingReassignment || !student.level) {
      return { success: false, message: 'Your account is pending approval or inactive.' };
    }

    if (!student.assignedSchoolId) {
      return { success: false, message: 'You have not been assigned to an STS Out Programme School yet.' };
    }

const assignedSchool = this.schools.get(student.assignedSchoolId);
    if (!assignedSchool) {
      return { success: false, message: 'Assigned school record not found.' };
    }

    const windowStatus = this.getCheckinWindowStatus(student.level);
    const targetWeek = windowStatus.activeWeek || 1;
    const settings = windowStatus.settings;

    if (settings && settings.isUnlocked === false) {
      return { success: false, message: `Week ${targetWeek} is locked and unavailable for attendance.` };
    }

    const activeSession = this.attendance.find(item =>
      item.studentId === student.id &&
      ['INCOMPLETE', 'CHECKED_IN'].includes(item.status) &&
      !item.checkOutTimestamp &&
      (Number(item.weekNumber) === targetWeek || (!item.weekNumber && item.date === windowStatus.scheduledDate))
    );

    if (activeSession) {
      return {
        success: false,
        message: `You already checked in for Week ${activeSession.weekNumber || targetWeek}. Please finish your ongoing check-out before another check-in can be recorded.`
      };
    }

    if (!windowStatus.open) {
      if (windowStatus.state === 'CLOSED' && settings && settings.enabled) {
        this.autoMarkAbsentForEligibleStudents(settings, windowStatus);
      }
      return { success: false, message: windowStatus.message };
    }

    const nowMs = Date.now();
    const windowEndMs = Date.parse(windowStatus.checkInEndsAt);
    if (settings && settings.enabled && nowMs >= windowEndMs) {
      this.autoMarkAbsentForEligibleStudents(settings, windowStatus);
      return {
        success: false,
        message: `The check-in timer for Week ${targetWeek} has expired. Attendance is now closed.`
      };
    }

    const isQrValid =
      data.scannedQrCode.trim() === assignedSchool.qrCodeToken ||
      data.scannedQrCode.includes(assignedSchool.qrCodeToken) ||
      data.scannedQrCode.includes(assignedSchool.id);

    if (!isQrValid) {
      this.addAuditLog({
        userId: student.id,
        userName: `${student.firstName} ${student.lastName}`,
        userRole: 'STUDENT',
        action: 'ATTENDANCE_FAILED_WRONG_QR',
        details: `Scanned QR code does not belong to assigned school "${assignedSchool.name}"`
      });
      return {
        success: false,
        message: `Invalid QR Code! You are assigned to "${assignedSchool.name}". Please scan your assigned school's QR code.`
      };
    }

  
    if (assignedSchool.latitude == null || assignedSchool.longitude == null) {
      return { success: false, message: 'Attendance is unavailable because this school has no configured location.' };
    }
    const distanceMeters = this.calculateDistanceMeters(
      data.latitude,
      data.longitude,
      assignedSchool.latitude,
      assignedSchool.longitude
    );

    const gpsVerified = isWithinAttendanceRadius(distanceMeters, assignedSchool.attendanceRadiusMeters);

    if (!gpsVerified) {
      this.addAuditLog({
        userId: student.id,
        userName: `${student.firstName} ${student.lastName}`,
        userRole: 'STUDENT',
        action: 'ATTENDANCE_FAILED_GEOFENCE',
        details: `Outside radius: ${distanceMeters}m away from ${assignedSchool.name} (Max allowed: ${assignedSchool.attendanceRadiusMeters}m)`
      });
      return {
        success: false,
        message: `GPS Geofence Check Failed! You are ${distanceMeters}m away from ${assignedSchool.name}. You must be within ${assignedSchool.attendanceRadiusMeters}m.`
      };
    }

    const existingWeekRecord = this.attendance.find(
      a => a.studentId === student.id && (Number(a.weekNumber) === targetWeek || (!a.weekNumber && a.date === windowStatus.scheduledDate))
    );

    if (existingWeekRecord) {
      if (existingWeekRecord.status === 'ABSENT') {
        return {
          success: false,
          message: `You have been recorded as ABSENT for Week ${targetWeek}. Check-in is closed for this session.`
        };
      }
      return {
        success: false,
        message: `You have already checked in or completed attendance for Week ${targetWeek}!`
      };
    }

    if (data.faceDetected !== true) {
      this.addAuditLog({
        userId: student.id,
        userName: `${student.firstName} ${student.lastName}`,
        userRole: 'STUDENT',
        action: 'ATTENDANCE_FAILED_NO_FACE',
        details: `Check-in rejected: no face was detected during liveness verification at ${assignedSchool.name}.`
      });
      return {
        success: false,
        message: 'Face verification failed — no face was detected during the liveness check. Please retry.'
      };
    }

    const faceMatchScore =
      typeof data.faceMatchScore === 'number' && data.faceMatchScore > 0
        ? Math.max(50, Math.min(99, Number(data.faceMatchScore.toFixed(1))))
        : 90.5;

    const checkoutDurationSec = windowStatus.checkoutDurationSeconds || 3600;
    const requiredDurationMinutes = Math.round(checkoutDurationSec / 60);
    const marksAvailable = assignedSchool.marksAvailable || 1;
    const checkInTimestamp = new Date().toISOString();
    const checkOutAvailableAt = new Date(Date.now() + checkoutDurationSec * 1000).toISOString();

    const record: AttendanceRecord = {
      id: `att-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: assignedSchool.id,
      schoolName: assignedSchool.name,
      level: student.level,
      programmeId: student.programmeId,
      programmeName: student.programmeName,
      weekNumber: targetWeek,
      date: windowStatus.scheduledDate || new Date().toISOString().split('T')[0],
      time: new Date(checkInTimestamp).toLocaleTimeString('en-US', { hour12: false }),
      timestamp: checkInTimestamp,
      scheduledDay: windowStatus.scheduledDay,
      scheduledDate: windowStatus.scheduledDate,
      scheduledStartTime: windowStatus.startTime,
      checkInWindowDurationSeconds: windowStatus.checkInWindowDurationSeconds,
      checkoutDurationSeconds: checkoutDurationSec,
      checkInTimestamp,
      checkOutAvailableAt,
      requiredDurationMinutes,
      marksAvailable,
      latitude: data.latitude,
      longitude: data.longitude,
      distanceMeters,
      gpsVerified: true,
      faceMatchScore,
      livenessVerified: data.livenessVerified,
      selfiePhotoUrl: data.selfiePhotoUrl || student.profilePhotoUrl,
      status: 'INCOMPLETE',
      checkOutStatus: 'PENDING',
      checkInMethod: 'SELF_SCAN',
      checkedInBy: student.id,
      marksAwarded: 0,
      isCheckedIn: true,
      isCheckedOut: false,
      isCompleted: false
    };

    this.attendance.push(record);

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ATTENDANCE_CHECK_IN_SUCCESS',
      details: `Checked in for Week ${targetWeek} at ${assignedSchool.name}. Check-out required after ${requiredDurationMinutes} mins. Face Score: ${faceMatchScore}%, GPS Distance: ${distanceMeters}m`
    });

    this.addNotification({
      userId: student.id,
      title: 'Check-in Successful',
      message: `You checked in for Week ${targetWeek} at ${assignedSchool.name}. Check-out is required after ${requiredDurationMinutes} minutes before attendance becomes Complete.`,
      type: 'ATTENDANCE'
    });

    this.saveToDisk();

    return {
      success: true,
      message: `Congratulations! You have successfully checked in for Week ${targetWeek}. Remember to check out after ${requiredDurationMinutes} minutes before leaving. Your attendance will not be marked as Complete until you check out.`,
      record
    };
  }

  public checkoutAttendance(data: { studentUserId: string; latitude: number; longitude: number }): { success: boolean; message: string; record?: AttendanceRecord } {
    const student = this.users.get(data.studentUserId);
    if (!student || student.status !== 'APPROVED' || student.pendingReassignment) {
      return { success: false, message: 'An approved student account is required.' };
    }

    const record = this.attendance.find(item =>
      item.studentId === data.studentUserId &&
      ['INCOMPLETE', 'CHECKED_IN'].includes(item.status) &&
      !item.checkOutTimestamp
    );

    if (!record) {
      const absentRecord = this.attendance.find(item =>
        item.studentId === data.studentUserId &&
        item.status === 'ABSENT'
      );
      if (absentRecord) {
        return { success: false, message: 'ABSENT: Check-out is unavailable for this session.' };
      }
      return { success: false, message: 'No active check-in session is available for checkout.' };
    }

    if (student.assignedSchoolId !== record.schoolId) {
      return { success: false, message: 'The attendance session does not match your current school assignment.' };
    }

    const availableAt = Date.parse(record.checkOutAvailableAt || '') ||
      (record.checkInTimestamp
        ? Date.parse(record.checkInTimestamp) + (record.checkoutDurationSeconds ? record.checkoutDurationSeconds * 1000 : (record.requiredDurationMinutes || 60) * 60 * 1000)
        : Date.parse(record.timestamp) + 3600 * 1000);

    if (Date.now() < availableAt) {
      const remainingSec = Math.ceil((availableAt - Date.now()) / 1000);
      const remainingMin = Math.ceil(remainingSec / 60);
      return {
        success: false,
        message: `Check-out is locked. You must complete your required attendance duration (${remainingMin} minute${remainingMin === 1 ? '' : 's'} remaining).`
      };
    }

    const school = this.schools.get(record.schoolId);
    if (!school) return { success: false, message: 'Assigned school record not found.' };
    if (school.latitude == null || school.longitude == null) {
      return { success: false, message: 'Check-out is unavailable because this school has no configured location.' };
    }

    const distanceMeters = this.calculateDistanceMeters(data.latitude, data.longitude, school.latitude, school.longitude);
    if (!isWithinAttendanceRadius(distanceMeters, school.attendanceRadiusMeters)) {
      return { success: false, message: `Check-out unavailable. You are ${distanceMeters}m away from ${school.name}. You must be within ${school.attendanceRadiusMeters}m.` };
    }

    const checkOutTimestamp = new Date().toISOString();
    const marksAwarded = 1;

    record.checkOutTimestamp = checkOutTimestamp;
    record.checkOutLatitude = data.latitude;
    record.checkOutLongitude = data.longitude;
    record.checkOutDistanceMeters = distanceMeters;
    record.checkOutGpsVerified = true;
    record.status = 'COMPLETED';
    record.checkOutStatus = 'COMPLETED';
    record.checkOutMethod = 'SELF_CHECKOUT';
    record.checkedOutBy = student.id;
    record.marksAwarded = marksAwarded;
    record.isCheckedOut = true;
    record.isCompleted = true;

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ATTENDANCE_CHECK_OUT_SUCCESS',
      details: `Checked out successfully at ${school.name}. Week ${record.weekNumber || 1} Complete. Marks awarded: ${marksAwarded}, GPS Distance: ${distanceMeters}m`
    });

    this.addNotification({
      userId: student.id,
      title: 'Attendance Complete (+1 Mark)',
      message: `Congratulations! Your Week ${record.weekNumber || 1} attendance check-out is complete and ${marksAwarded} mark has been awarded. Thank you!`,
      type: 'ATTENDANCE'
    });

    this.saveToDisk();
    return {
      success: true,
      message: `Congratulations! Your attendance check-out is complete and ${marksAwarded} mark has been awarded for Week ${record.weekNumber || 1}. Thank you!`,
      record
    };
  }

  public resetAttendance(recordId: string): boolean {
    const index = this.attendance.findIndex(record => record.id === recordId);
    if (index < 0) return false;
    this.attendance.splice(index, 1);
    this.saveToDisk();
    return true;
  }

  public updateAttendanceMarks(recordId: string, marksAwarded: number): AttendanceRecord | null {
    const record = this.attendance.find(item => item.id === recordId);
    if (!record || !['PRESENT', 'COMPLETED', 'CHECKED_OUT'].includes(record.status)) return null;
    record.marksAwarded = marksAwarded;
    this.saveToDisk();
    return { ...record };
  }

  public deleteAttendance(recordId: string): boolean { return this.resetAttendance(recordId); }

  public manualOverrideAttendance(data: {
    studentUserId: string;
    status: 'PRESENT' | 'LATE' | 'REJECTED';
    overrideReason: string;
    adminUserId?: string;
    date?: string;
  }): { success: boolean; message: string; record?: AttendanceRecord } {
    const student = this.users.get(data.studentUserId);
    if (!student) {
      return { success: false, message: 'Student account not found.' };
    }

    const assignedSchool = student.assignedSchoolId
      ? this.schools.get(student.assignedSchoolId)
      : Array.from(this.schools.values())[0];

    const targetDate = data.date || new Date().toISOString().split('T')[0];

    const existingIndex = this.attendance.findIndex(
      a => a.studentId === student.id && a.date === targetDate
    );

    const record: AttendanceRecord = {
      id: existingIndex >= 0 ? this.attendance[existingIndex].id : `att-override-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: assignedSchool?.id || 'manual-override',
      schoolName: assignedSchool?.name || 'Admin Manual Override',
      date: targetDate,
      time: new Date().toLocaleTimeString('en-US', { hour12: false }),
      timestamp: new Date().toISOString(),
      latitude: assignedSchool?.latitude || 5.6037,
      longitude: assignedSchool?.longitude || -0.1870,
      distanceMeters: 0,
      gpsVerified: true,
      faceMatchScore: 99.9,
      livenessVerified: true,
      selfiePhotoUrl: student.profilePhotoUrl,
      status: data.status,
      marksAwarded: data.status === 'PRESENT' ? 1 : 0,
      rejectionReason: data.status === 'REJECTED' ? data.overrideReason : undefined
    };

    if (existingIndex >= 0) {
      this.attendance[existingIndex] = record;
    } else {
      this.attendance.unshift(record);
    }

    this.addAuditLog({
      userId: data.adminUserId || 'admin-system',
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'ADMIN_MANUAL_ATTENDANCE_OVERRIDE',
      details: `Manual attendance override for ${student.firstName} ${student.lastName} (${student.studentId || student.indexNumber}). Status: ${data.status}. Reason: ${data.overrideReason}`
    });

    this.addNotification({
      userId: student.id,
      title: `Attendance Record Corrected (${data.status})`,
      message: `An administrator manually updated your attendance status to ${data.status}. Reason: ${data.overrideReason}`,
      type: 'ATTENDANCE'
    });

    this.saveToDisk();

    return {
      success: true,
      message: `Manual attendance successfully updated for ${student.firstName} ${student.lastName}.`,
      record
    };
  }

  public getStudentStats(studentUserId: string): StudentStats {
    const student = this.users.get(studentUserId);
    const rawRecords = this.attendance.filter(a => a.studentId === studentUserId);
    const activeSettings = student?.level ? this.getActiveCheckinSettings(student.level) : null;
    const configuredWeek = activeSettings?.enabled ? (activeSettings.activeWeek ?? 0) : 0;
    const cohortId = student ? `${student.assignedSchoolId || 'school'}_${student.level ?? 'all'}_${student.programmeId || 'programme'}` : 'cohort';
    const summary = calculateStudentAttendance(studentUserId, cohortId, rawRecords, configuredWeek);

    return {
      totalPresent: summary.presentSessions,
      totalAbsent: summary.absentSessions,
      totalMarks: summary.totalMarks,
      attendancePercentage: summary.attendanceRate,
      totalSessions: summary.totalScheduledSessions
    };
  }

  public getAdminStats(): AdminDashboardStats {
    const students = deduplicateStudents(Array.from(this.users.values()).filter(u => u.role === 'STUDENT'));
    const totalStudents = students.length;
    const pendingApprovals = students.filter(s => s.status === 'PENDING APPROVAL').length;
    const approvedStudents = students.filter(s => s.status === 'APPROVED').length;
    const rejectedStudents = students.filter(s => s.status === 'REJECTED').length;
    const suspendedStudents = students.filter(s => s.status === 'SUSPENDED').length;
    const totalSchools = this.schools.size;

    const todayStr = new Date().toISOString().split('T')[0];
    const attendanceToday = this.attendance.filter(a => a.date === todayStr && ['PRESENT', 'COMPLETED', 'CHECKED_OUT'].includes(a.status)).length;
    const checkoutToday = this.attendance.filter(a => a.date === todayStr && !!a.checkOutTimestamp).length;
    const denominator = Math.max(approvedStudents, 1);
    const attendancePercentageToday = Number(((attendanceToday / denominator) * 100).toFixed(1));

    return {
      totalStudents,
      pendingApprovals,
      approvedStudents,
      rejectedStudents,
      suspendedStudents,
      totalSchools,
      attendanceToday,
      checkoutToday,
      attendancePercentageToday
    };
  }

  public getAttendanceHistory(studentUserId?: string): AttendanceRecord[] {
    if (studentUserId) {
      return this.attendance.filter(a => a.studentId === studentUserId).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }
    return [...this.attendance].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public getDepartments(): Department[] {
    return this.departments;
  }

  public getProgrammes(): Programme[] {
    return this.programmes;
  }

  public getAuditLogs(): AuditLog[] {
    return [...this.auditLogs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public getUserNotifications(userId: string, limit?: number): SystemNotification[] {
    const notifications = this.notifications
      .filter(n => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return limit === undefined ? notifications : notifications.slice(0, limit);
  }

  public markNotificationRead(userId: string, notificationId: string): boolean {
    const notification = this.notifications.find(item => item.id === notificationId && item.userId === userId);
    if (!notification) return false;
    notification.isRead = true;
    this.saveToDisk();
    return true;
  }

  public submitAttendanceOverrideRequest(data: {
    studentUserId: string;
    issue: string;
    problemDescription: string;
    latitude?: number;
    longitude?: number;
    distanceMeters?: number;
    faceAttempts?: number;
    networkIssue?: boolean;
  }): { success: boolean; message: string; request?: AttendanceOverrideRequest; cooldownSeconds?: number; submissionCount?: number } {
    const student = this.users.get(data.studentUserId);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment) return { success: false, message: 'An approved student with an active school assignment is required.' };

    const school = student.assignedSchoolId ? this.schools.get(student.assignedSchoolId) : undefined;
    if (!school || school.status !== 'ACTIVE' || !student.level) return { success: false, message: 'You must be assigned to an active school for your current level before requesting a manual approval.' };

    const now = Date.now();
    const today = new Date().toISOString().split('T')[0];
    const COOLDOWN_SECONDS = 5 * 60; 
    const MAX_CONCERNS_PER_DAY = 3;

    const cooldownRecord = this.concernSubmissionCooldown.get(data.studentUserId);
    if (cooldownRecord) {
      if (cooldownRecord.date !== today) {
        this.concernSubmissionCooldown.set(data.studentUserId, { lastSubmitTime: now, count: 1, date: today });
      } else {
        if (cooldownRecord.count >= MAX_CONCERNS_PER_DAY) {
          return {
            success: false,
            message: `You have reached the daily limit of ${MAX_CONCERNS_PER_DAY} concerns. Please try again tomorrow.`,
            submissionCount: cooldownRecord.count
          };
        }

        const timeSinceLastSubmit = (now - cooldownRecord.lastSubmitTime) / 1000;
        if (timeSinceLastSubmit < COOLDOWN_SECONDS) {
          const cooldownRemaining = Math.ceil(COOLDOWN_SECONDS - timeSinceLastSubmit);
          return {
            success: false,
            message: `Please wait ${cooldownRemaining} seconds before submitting another concern.`,
            cooldownSeconds: cooldownRemaining,
            submissionCount: cooldownRecord.count
          };
        }

        this.concernSubmissionCooldown.set(data.studentUserId, { lastSubmitTime: now, count: cooldownRecord.count + 1, date: today });
      }
    } else {
      this.concernSubmissionCooldown.set(data.studentUserId, { lastSubmitTime: now, count: 1, date: today });
    }

    const issueText = String(data.issue || 'FACE_CAPTURE').trim();
    const description = String(data.problemDescription || '').trim();
    if (!description) return { success: false, message: 'Please describe the issue you are facing.' };

    const request: AttendanceOverrideRequest = {
      id: `override-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      indexNumber: student.indexNumber,
      schoolId: school.id,
      schoolName: school.name,
      level: student.level,
      programmeName: student.programmeName,
      date: today,
      issue: issueText,
      problemDescription: description,
      latitude: data.latitude,
      longitude: data.longitude,
      distanceMeters: typeof data.distanceMeters === 'number' ? data.distanceMeters : undefined,
      faceAttempts: typeof data.faceAttempts === 'number' ? data.faceAttempts : undefined,
      networkIssue: Boolean(data.networkIssue),
      status: 'PENDING',
      messages: [{ senderId: student.id, senderName: `${student.firstName} ${student.lastName}`, senderRole: 'STUDENT', message: description, createdAt: new Date().toISOString() }],
      submittedAt: new Date().toISOString()
    };

    this.attendanceOverrideRequests.push(request);
    this.addNotification({
      userId: student.id,
      title: 'Check-in Concern Submitted',
      message: 'Your override request is pending admin approval. You will be notified once it is reviewed.',
      type: 'APPROVAL'
    });

    const admins = Array.from(this.users.values()).filter(user => user.role === 'ADMIN' && user.active !== false);
    for (const admin of admins) {
      this.addNotification({
        userId: admin.id,
        title: `Check-in concern: ${student.firstName} ${student.lastName}`,
        message: `${student.firstName} ${student.lastName} requested a manual check-in override for ${school.name}. Issue: ${issueText}.`,
        type: 'APPROVAL'
      });
    }

    this.saveToDisk();
    const submissionCount = this.concernSubmissionCooldown.get(data.studentUserId)?.count || 1;
    return { success: true, message: 'Your concern has been submitted and is waiting for admin approval.', request, submissionCount };
  }

  public listAttendanceOverrideRequests(limit?: number, offset = 0): AttendanceOverrideRequest[] {
    const requests = this.attendanceOverrideRequests
      .map(request => ({
        ...request,
        messages: request.messages?.length ? request.messages : [{ senderId: request.studentId, senderName: request.studentName, senderRole: 'STUDENT' as const, message: request.problemDescription, createdAt: request.submittedAt }]
      }))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    return limit === undefined ? requests : requests.slice(offset, offset + limit + 1);
  }

  public getStudentConcerns(studentId: string, limit?: number, offset = 0): AttendanceOverrideRequest[] {
    const concerns = this.listAttendanceOverrideRequests().filter(request => request.studentId === studentId);
    return limit === undefined ? concerns : concerns.slice(offset, offset + limit + 1);
  }

  public addConcernMessage(requestId: string, senderId: string, text: string): { success: boolean; message: string; request?: AttendanceOverrideRequest } {
    const request = this.attendanceOverrideRequests.find(item => item.id === requestId);
    const sender = this.users.get(senderId);
    const message = text.trim();
    if (!request || !sender || !['STUDENT', 'ADMIN'].includes(sender.role) || !message) return { success: false, message: 'Concern or sender was not found.' };
    if (sender.role === 'STUDENT' && request.studentId !== sender.id) return { success: false, message: 'Students can only reply to their own concerns.' };
    if (request.archivedAt) return { success: false, message: 'This concern is archived.' };

    const concernMessage = { senderId: sender.id, senderName: `${sender.firstName} ${sender.lastName}`, senderRole: sender.role as 'STUDENT' | 'ADMIN', message, createdAt: new Date().toISOString() };
    request.messages = [...(request.messages?.length ? request.messages : [{ senderId: request.studentId, senderName: request.studentName, senderRole: 'STUDENT' as const, message: request.problemDescription, createdAt: request.submittedAt }]), concernMessage];
    if (sender.role === 'ADMIN') {
      request.adminId = sender.id;
      request.adminNotes = message;
    } else {
      request.status = 'PENDING';
      request.isRead = false;
    }

    const recipients = sender.role === 'ADMIN'
      ? [this.users.get(request.studentId)].filter((user): user is User => Boolean(user))
      : Array.from(this.users.values()).filter(user => user.role === 'ADMIN' && user.active !== false);
    for (const recipient of recipients) {
      this.addNotification({ userId: recipient.id, title: sender.role === 'ADMIN' ? 'Admin replied to your concern' : `Student follow-up: ${request.studentName}`, message, type: 'APPROVAL' });
    }
    this.saveToDisk();
    return { success: true, message: 'Concern response saved.', request: this.getStudentConcerns(request.studentId).find(item => item.id === requestId) || this.listAttendanceOverrideRequests().find(item => item.id === requestId) };
  }

  public updateConcernStatus(requestId: string, adminId: string, status: AttendanceOverrideRequest['status']): { success: boolean; message: string; request?: AttendanceOverrideRequest } {
    const request = this.attendanceOverrideRequests.find(item => item.id === requestId);
    const admin = this.users.get(adminId);
    if (!request) return { success: false, message: 'Concern was not found.' };
    if (!admin || admin.role !== 'ADMIN') return { success: false, message: 'Only administrators can update concern status.' };
    if (!['PENDING', 'READ', 'RESOLVED', 'ARCHIVED'].includes(status)) return { success: false, message: 'Invalid concern status.' };
    request.status = status;
    request.isRead = status !== 'PENDING';
    request.adminId = admin.id;
    request.reviewedAt = new Date().toISOString();
    request.resolvedAt = status === 'RESOLVED' ? request.reviewedAt : undefined;
    request.archivedAt = status === 'ARCHIVED' ? request.reviewedAt : undefined;
    this.addNotification({ userId: request.studentId, title: `Concern ${status.toLowerCase()}`, message: `Your concern status is now ${status.toLowerCase()}.`, type: 'APPROVAL' });
    this.saveToDisk();
    return { success: true, message: `Concern marked ${status.toLowerCase()}.`, request: this.listAttendanceOverrideRequests().find(item => item.id === requestId) };
  }

  public approveAttendanceOverrideRequest(requestId: string, adminUserId: string): { success: boolean; message: string; record?: AttendanceRecord } {
    const request = this.attendanceOverrideRequests.find(item => item.id === requestId);
    if (!request) return { success: false, message: 'Override request was not found.' };
    if (request.status === 'APPROVED') return { success: false, message: 'This override request has already been approved.' };

    const admin = this.users.get(adminUserId);
    if (!admin || admin.role !== 'ADMIN') return { success: false, message: 'Only administrators can approve override requests.' };

    const student = this.users.get(request.studentId);
    if (!student) return { success: false, message: 'The student linked to this request is no longer available.' };

    const todayStr = new Date().toISOString().split('T')[0];
    if (request.date !== todayStr) return { success: false, message: 'Only a concern submitted today can be approved as a timed check-in. Use attendance correction for a past date.' };
    if (student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || !student.assignedSchoolId) {
      return { success: false, message: 'The student must have an active school assignment before an approved check-in can be created.' };
    }
    if (request.schoolId !== student.assignedSchoolId) return { success: false, message: 'The concern school no longer matches the student’s current assignment.' };

    const existingIndex = this.attendance.findIndex(item => item.studentId === student.id && item.date === todayStr);
    if (existingIndex >= 0 && ['PRESENT', 'INCOMPLETE'].includes(this.attendance[existingIndex].status)) {
      return { success: false, message: 'The student already has an attendance check-in for today.' };
    }

    const school = this.schools.get(student.assignedSchoolId);
    if (!school) return { success: false, message: 'The assigned school could not be resolved for this override.' };

    const now = new Date();
    const availableAt = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    const record: AttendanceRecord = {
      id: existingIndex >= 0 ? this.attendance[existingIndex].id : `att-override-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId: school.id,
      schoolName: school.name,
      date: todayStr,
      time: now.toLocaleTimeString('en-US', { hour12: false }),
      timestamp: now.toISOString(),
      checkInTimestamp: now.toISOString(),
      checkOutAvailableAt: availableAt.toISOString(),
      latitude: request.latitude ?? 0,
      longitude: request.longitude ?? 0,
      distanceMeters: request.distanceMeters,
      gpsVerified: false,
      faceMatchScore: 0,
      livenessVerified: false,
      selfiePhotoUrl: undefined,
      status: 'INCOMPLETE',
      marksAwarded: 0
    };

    if (existingIndex >= 0) {
      this.attendance[existingIndex] = { ...this.attendance[existingIndex], ...record };
    } else {
      this.attendance.push(record);
    }

    request.status = 'APPROVED';
    request.adminId = admin.id;
    request.reviewedAt = new Date().toISOString();
    request.adminNotes = 'Approved after review of student override request.';

    const checkoutTime = availableAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    this.addNotification({
      userId: student.id,
      title: 'Check-in Approved — Check-out Required',
      message: `An administrator approved your check-in at ${school.name}. You can check out after the required six-hour period, at approximately ${checkoutTime}. You cannot check in again today.`,
      type: 'ATTENDANCE'
    });
    this.addAuditLog({
      userId: admin.id,
      userName: `${admin.firstName} ${admin.lastName}`,
      userRole: 'ADMIN',
      action: 'ATTENDANCE_OVERRIDE_APPROVED',
      details: `Created an Admin-approved timed check-in for ${student.firstName} ${student.lastName} (${school.name}) due to: ${request.issue}. Checkout opens at ${availableAt.toISOString()}.`
    });
    this.saveToDisk();
    return { success: true, message: `Check-in approved. The student can check out after ${checkoutTime}, following the six-hour attendance period.`, record };
  }

  public getSchoolCohort(schoolId: string, level?: StudyLevel): SchoolCohortMember[] {
    const members = Array.from(this.users.values()).filter(
      u => u.role === 'STUDENT' && u.assignedSchoolId === schoolId && u.status === 'APPROVED' && !u.pendingReassignment && (!level || u.level === level)
    );

    const activeSettings = this.getActiveCheckinSettings(level);
    const currentActiveWeek = activeSettings?.activeWeek || 1;
    const windowStatus = computeCheckinWindowStatus(activeSettings);

    return members.map(student => {
      const studentRecords = this.attendance.filter(
        a => a.studentId === student.id && a.schoolId === schoolId
      );
      const cohortId = `${schoolId}_${student.level ?? 'all'}_${student.programmeId || 'programme'}`;
      const normalizedRecords = normalizeStudentAttendance(student.id, cohortId, studentRecords, currentActiveWeek);

      const weeks: WeekAttendanceStatus[] = normalizedRecords.map(record => {
        const status = normalizeAttendanceStatus(record.status);
        const isCompleted = status === 'PRESENT';
        const checkInTime = record.sessionId ? null : null;
        const displayStatus: WeekAttendanceStatus['status'] = status === 'ABSENT'
          ? 'ABSENT'
          : status === 'PRESENT'
            ? 'COMPLETED'
            : 'PENDING';

        return {
          weekNumber: Number(record.weekNumber),
          status: displayStatus,
          date: null,
          time: null,
          checkInTime,
          checkOutTime: null,
          marks: isCompleted ? Number(record.marksAwarded ?? record.marksAvailable ?? 1) : 0
        };
      });

      const unlockedWeeks = countUnlockedSessionWeeks(this.checkinSettings.filter(settings =>
        (!level || settings.level === level) && (settings.isUnlocked ?? Boolean(settings.enabled))
      ));
      const totalMarks = normalizeStudentAttendance(student.id, cohortId, studentRecords, currentActiveWeek).reduce((sum, record) => {
        const normalizedStatus = normalizeAttendanceStatus(record.status);
        if (normalizedStatus === 'PRESENT') return sum + Number(record.marksAwarded ?? record.marksAvailable ?? 1);
        return sum;
      }, 0);

      return {
        student,
        weeks,
        totalMarks,
        completedWeeks: unlockedWeeks
      };
    });
  }

  public getSemesters(): SemesterInfo[] {
    if (!this.semesters.length) {
      const now = new Date().toISOString();
      this.semesters = [
        { id: 'semester-1', name: 'First', academicYear: 'Current', status: 'CLOSED', createdAt: now },
        { id: 'semester-2', name: 'Second', academicYear: 'Current', status: 'CLOSED', createdAt: now }
      ];
      this.saveToDisk();
    }
    return this.semesters.filter(semester => semester.name === 'First' || semester.name === 'Second');
  }

  public createSemester(data: { name: Semester; academicYear: string }): SemesterInfo {
    throw new Error('Semesters are fixed system options and cannot be created.');
    const semester: SemesterInfo = {
      id: `sem-${Date.now()}`,
      name: data.name,
      academicYear: data.academicYear,
      status: 'OPEN',
      createdAt: new Date().toISOString()
    };
    this.semesters.push(semester);
    this.saveToDisk();
    return semester;
  }

  public updateSemesterStatus(id: string, status: SemesterStatus): SemesterInfo | null {
    const sem = this.semesters.find(s => s.id === id);
    if (!sem) return null;
    sem.status = status;
    this.saveToDisk();
    return sem;
  }

  public addClassMember(studentUserId: string, schoolId: string, level: StudyLevel, semester: Semester, adminName = 'Administrator'): ClassMember | null {
    const student = this.users.get(studentUserId);
    const school = this.schools.get(schoolId);
    if (!student || !school) return null;

    // Check if already exists
    const exists = this.classMembers.some(
      cm => cm.studentId === studentUserId && cm.schoolId === schoolId && cm.level === level && cm.semester === semester
    );
    if (exists) return null;

    const member: ClassMember = {
      id: `cm-${Date.now()}`,
      studentId: studentUserId,
      studentName: `${student.firstName} ${student.lastName}`,
      schoolId,
      schoolName: school.name,
      level,
      semester,
      assignedDate: new Date().toISOString(),
      assignedBy: adminName
    };
    this.classMembers.push(member);
    this.saveToDisk();
    return member;
  }

  public getClassMembers(schoolId: string, level?: StudyLevel, semester?: Semester): ClassMember[] {
    let members = this.classMembers.filter(cm => cm.schoolId === schoolId);
    if (level) members = members.filter(m => m.level === level);
    if (semester) members = members.filter(m => m.semester === semester);
 
    return members.flatMap(m => {
      const student = this.users.get(m.studentId);
      if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || student.assignedSchoolId !== schoolId || student.level !== m.level) return [];
      return [{ ...m, student }];
    });
  }

  private getExactCheckinSettings(level: StudyLevel, weekNumber?: number): CheckinSettings | null {
    const matchingLevel = this.checkinSettings.filter(settings =>
      settings.level === level && (weekNumber === undefined || (settings.weekNumber ?? settings.activeWeek) === weekNumber)
    );
    if (matchingLevel.length === 0) return null;
    const selected = weekNumber === undefined
      ? selectRelevantCheckinSettings(matchingLevel)
      : [...matchingLevel].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return selected ? {
      ...selected,
      weekNumber: selected.weekNumber ?? selected.activeWeek,
      isUnlocked: selected.isUnlocked ?? Boolean(selected.enabled)
    } : null;
  }

  private getGlobalCheckinSettings(): CheckinSettings | null {
    const globalSettings = this.checkinSettings.filter(settings => !settings.level);
    if (globalSettings.length === 0) return null;
    return [...globalSettings].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  }

  private getActiveCheckinSettings(level?: StudyLevel): CheckinSettings | null {
    if (level) {
      return this.getExactCheckinSettings(level);
    }

    return this.getGlobalCheckinSettings();
  }

  public getCheckinSettings(level?: StudyLevel, weekNumber?: number): CheckinSettings | null {
    const settings = level && weekNumber !== undefined
      ? this.getExactCheckinSettings(level, weekNumber)
      : this.getActiveCheckinSettings(level);
    if (!settings) return null;
    return settings;
  }

  public updateCheckinSettings(data: {
    enabled: boolean;
    level?: StudyLevel;
    schoolId?: string;
    programmeId?: string;
    weekday: CheckinWeekday;
    startTime: string;
    scheduledDate?: string;
    durationMinutes?: number;
    checkInWindowDurationSeconds?: number;
    checkoutDurationSeconds?: number;
    checkoutDurationMinutes?: number;
    activeWeek?: number;
    weekNumber?: number;
  }): CheckinSettings {
    const now = new Date().toISOString();
    const weekNumber = data.weekNumber ?? data.activeWeek;
    const existing = data.level ? this.getExactCheckinSettings(data.level, weekNumber) : this.getGlobalCheckinSettings();
    if (data.enabled && data.level && weekNumber && !existing?.isUnlocked && !existing?.enabled) {
      throw new Error(`Week ${weekNumber} must be unlocked before it can be scheduled.`);
    }

    const checkInWindowSec = typeof data.checkInWindowDurationSeconds === 'number' && data.checkInWindowDurationSeconds > 0
      ? data.checkInWindowDurationSeconds
      : typeof data.durationMinutes === 'number' && data.durationMinutes > 0
      ? data.durationMinutes * 60
      : existing?.checkInWindowDurationSeconds || 1800;

    const durationMin = Math.round(checkInWindowSec / 60);

    const checkoutSec = typeof data.checkoutDurationSeconds === 'number' && data.checkoutDurationSeconds > 0
      ? data.checkoutDurationSeconds
      : typeof data.checkoutDurationMinutes === 'number' && data.checkoutDurationMinutes > 0
      ? data.checkoutDurationMinutes * 60
      : existing?.checkoutDurationSeconds || 3600;

    const checkoutMin = Math.round(checkoutSec / 60);

    const draft: CheckinSettings = {
      id: existing?.id || `chk-${Date.now()}`,
      level: data.level,
      weekNumber,
      isUnlocked: existing?.isUnlocked ?? Boolean(existing?.enabled),
      schoolId: data.schoolId || existing?.schoolId,
      programmeId: data.programmeId || existing?.programmeId,
      enabled: Boolean(data.enabled),
      weekday: data.weekday,
      startTime: data.startTime,
      scheduledDate: data.scheduledDate || existing?.scheduledDate,
      checkInWindowDurationSeconds: checkInWindowSec,
      durationMinutes: durationMin,
      checkoutDurationSeconds: checkoutSec,
      checkoutDurationMinutes: checkoutMin,
      timerStartedAt: null,
      timerEndsAt: null,
      activeWeek: weekNumber ?? existing?.activeWeek ?? 1,
      updatedAt: now
    };

    const status = computeCheckinWindowStatus(draft);
    draft.scheduledDate = data.scheduledDate || status.scheduledDate;
    draft.timerStartedAt = status.checkInOpensAt;
    draft.timerEndsAt = status.checkInEndsAt;

    if (existing) {
      const idx = this.checkinSettings.findIndex(s => s.id === existing.id);
      if (idx >= 0) this.checkinSettings[idx] = draft;
    } else {
      this.checkinSettings.push(draft);
    }

    this.saveToDisk();
    return draft;
  }

  public setCheckinWeekUnlocked(level: StudyLevel, weekNumber: number, isUnlocked: boolean): CheckinSettings {
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6) {
      throw new Error('Week number must be between 1 and 6.');
    }
    const existing = this.getExactCheckinSettings(level, weekNumber);
    if (!isUnlocked && existing?.enabled) {
      throw new Error('A scheduled week cannot be locked. Disable or complete its schedule first.');
    }
    const now = new Date().toISOString();
    const settings: CheckinSettings = existing || {
      id: `chk-lvl-${level}-week-${weekNumber}`,
      level,
      weekNumber,
      enabled: false,
      weekday: 'Monday',
      startTime: '08:00',
      durationMinutes: 30,
      activeWeek: weekNumber,
      updatedAt: now
    };
    settings.weekNumber = weekNumber;
    settings.activeWeek = weekNumber;
    settings.isUnlocked = isUnlocked;
    settings.updatedAt = now;
    if (existing) {
      const index = this.checkinSettings.findIndex(item => item.id === existing.id);
      if (index >= 0) this.checkinSettings[index] = settings;
    } else {
      this.checkinSettings.push(settings);
    }
    this.saveToDisk();
    return { ...settings };
  }

  public isCheckinWindowOpen(level?: StudyLevel): boolean {
    const status = this.getCheckinWindowStatus(level);
    return status.open;
  }

  public getCheckinWindowStatus(level?: StudyLevel, weekNumber?: number): CheckinWindowStatus {
    const settings = level && weekNumber !== undefined
      ? this.getExactCheckinSettings(level, weekNumber)
      : this.getActiveCheckinSettings(level);
    const status = computeCheckinWindowStatus(settings);

    return status;
  }

  public autoMarkAbsentForEligibleStudents(
    settings: CheckinSettings,
    statusOverride?: CheckinWindowStatus
  ): number {
    const status = statusOverride || computeCheckinWindowStatus(settings);
    if (!settings.enabled || status.state !== 'CLOSED') return 0;

    const targetWeek = settings.activeWeek || 1;
    const scheduledDate = status.scheduledDate;
    const eligibleStudents = Array.from(this.users.values()).filter(u => {
      if (u.role !== 'STUDENT' || u.status !== 'APPROVED' || u.pendingReassignment) return false;
      if (settings.level && u.level !== settings.level) return false;
      if (settings.schoolId && u.assignedSchoolId !== settings.schoolId) return false;
      if (settings.programmeId && u.programmeId !== settings.programmeId) return false;
      return true;
    });

    const previouslyAbsent = new Set(this.attendance
      .filter(record => Number(record.weekNumber ?? 0) === targetWeek && record.status === 'ABSENT')
      .map(record => record.studentId));
    const finalized = finalizeAttendanceSession(
      this.attendance.map(record => ({
        ...record,
        status: record.status,
        weekNumber: Number(record.weekNumber ?? 0) || undefined,
        cohortId: record.cohortId || `${record.schoolId || 'school'}_${record.level || 'all'}_${record.programmeId || 'programme'}`
      })),
      eligibleStudents,
      targetWeek,
      `${settings.schoolId || 'cohort'}_${settings.level || 'all'}_${settings.programmeId || 'programme'}`
    );

    this.attendance = finalized.records as AttendanceRecord[];

    for (const student of eligibleStudents) {
      const weekRecord = this.attendance.find(a => a.studentId === student.id && Number(a.weekNumber ?? 0) === targetWeek);
      if (!weekRecord || weekRecord.status !== 'ABSENT' || previouslyAbsent.has(student.id)) continue;
      this.addNotification({
        userId: student.id,
        title: 'Marked Absent (0 Marks)',
        message: `The check-in window for Week ${targetWeek} (${settings.weekday}) has closed. You have been recorded as ABSENT for this session.`,
        type: 'ATTENDANCE'
      });
    }

    this.saveToDisk();
    return finalized.absentCount;
  }

  public getLevelDashboard(level: StudyLevel, schoolId: string): LevelDashboard {
    const students = Array.from(this.users.values()).filter(
      u => u.role === 'STUDENT' && u.status === 'APPROVED' && !u.pendingReassignment && u.level === level && u.assignedSchoolId === schoolId
    );

    const activeSettings = this.getActiveCheckinSettings(level);
    const currentActiveWeek = activeSettings?.activeWeek || 1;
    const windowStatus = computeCheckinWindowStatus(activeSettings);

    const members: LevelDashboard['students'] = students.map(student => {
      const studentRecords = this.attendance.filter(
        a => a.studentId === student.id && a.schoolId === schoolId
      );
      const cohortId = `${schoolId}_${student.level ?? 'all'}_${student.programmeId || 'programme'}`;
      const normalizedRecords = normalizeStudentAttendance(student.id, cohortId, studentRecords, currentActiveWeek);

      const weeks: WeekAttendanceStatus[] = normalizedRecords.map(record => {
        const status = normalizeAttendanceStatus(record.status);
        const isCompleted = status === 'PRESENT';
        const displayStatus: WeekAttendanceStatus['status'] = status === 'ABSENT'
          ? 'ABSENT'
          : status === 'PRESENT'
            ? 'COMPLETED'
            : 'PENDING';

        return {
          weekNumber: Number(record.weekNumber),
          status: displayStatus,
          date: null,
          time: null,
          checkInTime: null,
          checkOutTime: null,
          marks: isCompleted ? Number(record.marksAwarded ?? record.marksAvailable ?? 1) : 0
        };
      });

      const markedWeeks = Math.max(0, currentActiveWeek - 1);
      const totalMarks = normalizedRecords.reduce((sum, record) => {
        const normalizedStatus = normalizeAttendanceStatus(record.status);
        if (normalizedStatus === 'PRESENT') return sum + Number(record.marksAwarded ?? record.marksAvailable ?? 1);
        return sum;
      }, 0);
      const attendancePercentage = Number(((markedWeeks / 6) * 100).toFixed(1));

      return { student, weeks, totalMarks, completedWeeks: markedWeeks, attendancePercentage };
    });

    const semester = students.find(s => s.semester)?.semester || null;

    return { level, semester, students: members };
  }

  public promoteStudent(studentUserId: string, newLevel: StudyLevel, adminName = 'Administrator'): { success: boolean; message: string; student?: User } {
    const student = this.users.get(studentUserId);
    if (!student || student.role !== 'STUDENT') {
      return { success: false, message: 'Student not found.' };
    }
    if (student.level === newLevel) {
      return { success: false, message: `Student is already at Level ${newLevel}.` };
    }
    if (student.level && newLevel < student.level) {
      return { success: false, message: 'A student cannot be promoted to a lower level.' };
    }

    student.previousLevel = student.level;
    student.previousAssignedSchoolId = student.assignedSchoolId;
    student.previousAssignedSchoolName = student.assignedSchoolName;
    student.level = newLevel;
    student.assignedSchoolId = undefined;
    student.assignedSchoolName = undefined;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = true;
    this.users.set(studentUserId, student);
    const previousSchool = student.previousAssignedSchoolId ? this.schools.get(student.previousAssignedSchoolId) : undefined;
    if (previousSchool) {
      previousSchool.studentCount = Array.from(this.users.values()).filter(user => user.role === 'STUDENT' && user.assignedSchoolId === previousSchool.id).length;
      this.schools.set(previousSchool.id, previousSchool);
    }

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'PROMOTED',
      details: `Student promoted from Level ${student.previousLevel ?? 'unknown'} to Level ${newLevel} by ${adminName}. Assignment cleared pending explicit school reassignment.`
    });

    this.addNotification({
      userId: student.id,
      title: `🎉 Congratulations! You are now Level ${newLevel}`,
      message: `Congratulations! You have completed ${student.previousLevel ? `Level ${student.previousLevel}` : 'your previous level'} and have been promoted to Level ${newLevel}. You have not yet been assigned to a school for your new level. Please wait for an administrator to assign your new school.`,
      type: 'APPROVAL'
    });

    this.saveToDisk();
    return { success: true, message: `${student.firstName} ${student.lastName} promoted to Level ${newLevel}. Awaiting school assignment for this level.`, student };
  }

  public getProgrammeHistory(studentUserId?: string): ProgrammeHistoryEntry[] {
    let entries = this.programmeHistory;
    if (studentUserId) {
      entries = entries.filter(e => e.studentId === studentUserId);
    }
    return [...entries].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  }

  public completeProgramme(studentUserId: string): ProgrammeHistoryEntry | null {
    const student = this.users.get(studentUserId);
    if (!student || student.role !== 'STUDENT') return null;

    const records = this.attendance
      .filter(a => a.studentId === student.id && a.status === 'PRESENT')
      .sort((a, b) => a.date.localeCompare(b.date));

    const completedWeeks = Math.min(records.length, 6);
    const totalMarks = records.length;
    const attendancePercentage = Number(((completedWeeks / 6) * 100).toFixed(1));

    const alreadyArchived = this.programmeHistory.some(
      e => e.studentId === student.id && e.level === student.level && e.semester === student.semester
    );
    if (alreadyArchived) return null;

    const entry: ProgrammeHistoryEntry = {
      id: `hist-${Date.now()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      indexNumber: student.indexNumber || '',
      programmeName: student.programmeName || 'STS Out Programme',
      departmentName: student.departmentName || 'General',
      level: student.level || 100,
      semester: student.semester || 'First',
      schoolName: student.assignedSchoolName || 'STS Out-Post',
      totalMarks,
      completedWeeks,
      attendancePercentage,
      completedAt: new Date().toISOString(),
      certificateFrame: 'gold',
      status: 'COMPLETED'
    };

this.programmeHistory.push(entry);
    this.saveToDisk();
    return entry;
  }

 
  public advanceSemester(studentUserId: string): { success: boolean; message: string; student?: User } {
    const student = this.users.get(studentUserId);
    if (!student || student.role !== 'STUDENT') {
      return { success: false, message: 'Student not found.' };
    }
    if (student.status !== 'APPROVED') {
      return { success: false, message: 'Student account is not approved.' };
    }
    if (student.pendingReassignment) {
      return { success: false, message: 'Your semester advance is already pending admin approval.' };
    }

    const currentLevel = student.level || 100;
    const currentSemester = student.semester || 'First';

    let nextLevel = currentLevel;
    let nextSemester: Semester = 'Second';

    if (currentLevel === 300 && currentSemester === 'Second') {
      const archived = this.completeProgramme(studentUserId);
      student.pendingReassignment = false;
      this.users.set(studentUserId, student);

      this.addAuditLog({
        userId: student.id,
        userName: `${student.firstName} ${student.lastName}`,
        userRole: 'STUDENT',
        action: 'PROGRAMME_COMPLETED',
        details: `Student completed the entire STS Out Programme (Level 300, Second Semester).`
      });
      this.addNotification({
        userId: student.id,
        title: '🎓 Programme Completed!',
        message: `Congratulations! You have successfully completed the entire STS Out Programme. Your final certificate has been archived.`,
        type: 'APPROVAL'
      });
      this.saveToDisk();
      return { success: true, message: 'Programme completed! You have finished the entire STS Out Programme.', student };
    }

    if (currentSemester === 'Second') {
      nextLevel = currentLevel >= 300 ? 300 : ((currentLevel + 100) as StudyLevel);
      nextSemester = 'First';
    }
    this.completeProgramme(studentUserId);

    student.previousLevel = currentLevel as StudyLevel;
    student.previousAssignedSchoolId = student.assignedSchoolId;
    student.previousAssignedSchoolName = student.assignedSchoolName;
    student.level = nextLevel;
    student.semester = nextSemester;
    student.assignedSchoolId = undefined;
    student.assignedSchoolName = undefined;
    student.assignedSupervisorName = undefined;
    student.pendingReassignment = true;
    this.users.set(studentUserId, student);
    const previousSchool = student.previousAssignedSchoolId ? this.schools.get(student.previousAssignedSchoolId) : undefined;
    if (previousSchool) {
      previousSchool.studentCount = Array.from(this.users.values()).filter(user => user.role === 'STUDENT' && user.assignedSchoolId === previousSchool.id).length;
      this.schools.set(previousSchool.id, previousSchool);
    }

    this.addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'SEMESTER_ADVANCE_REQUESTED',
      details: `Completed ${currentSemester} Semester (Level ${currentLevel}). Requested ${nextSemester} Semester (Level ${nextLevel}). Awaiting admin reassignment.`
    });
    this.addNotification({
      userId: student.id,
      title: 'Semester Completed! 🎉',
      message: `Congratulations! You completed the ${currentSemester} Semester (Level ${currentLevel}). An administrator will approve and assign you to a different school for the ${nextSemester} Semester (Level ${nextLevel}).`,
      type: 'APPROVAL'
    });

    this.saveToDisk();
    return { success: true, message: 'Semester advanced. Awaiting admin approval for new school assignment.', student };
  }

  public addNotification(notif: Omit<SystemNotification, 'id' | 'isRead' | 'createdAt'>): SystemNotification {
    const newNotif: SystemNotification = {
      id: `notif-${Date.now()}-${Math.random()}`,
      ...notif,
      isRead: false,
      createdAt: new Date().toISOString()
    };
    this.notifications.push(newNotif);
    return newNotif;
  }

  public addAuditLog(log: Omit<AuditLog, 'id' | 'timestamp'>): AuditLog {
    const newLog: AuditLog = {
      id: `log-${Date.now()}-${Math.random()}`,
      ...log,
      timestamp: new Date().toISOString()
    };
    this.auditLogs.push(newLog);
    return newLog;
  }
}

export const dbStore = new DBStore();
