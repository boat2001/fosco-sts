 

import { dbStore } from './dbStore';
import { supabaseStore } from './supabaseStore';
import { supabaseConfigured } from './supabase';
import {
  User,
  School,
  AttendanceRecord,
  Department,
  Programme,
  AuditLog,
  SystemNotification,
  StudentStats,
  AdminDashboardStats,
  StudentStatus,
  SchoolCohortMember,
  SemesterInfo,
  Semester,
  AttendanceOverrideRequest,
SemesterStatus,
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
import { OutProgrammeSchoolControl } from '../utils/outProgramme';

const useSupabase = supabaseConfigured();
if (process.env.NODE_ENV === 'production' && !useSupabase) {
  throw new Error('Supabase configuration is required in production. Local JSON storage is disabled.');
}

const asPromise = <T>(value: T): Promise<T> => Promise.resolve(value);

export const store = {
  isSupabase: useSupabase,


  getDepartments(): Promise<Department[]> {
    return useSupabase ? supabaseStore.getDepartments() : asPromise(dbStore.getDepartments());
  },
  getProgrammes(): Promise<Programme[]> {
    return useSupabase ? supabaseStore.getProgrammes() : asPromise(dbStore.getProgrammes());
  },


  registerStudent(data: Parameters<typeof dbStore.registerStudent>[0] & { requestId?: string }): Promise<{ user: User; studentId: string }> {
    return useSupabase ? supabaseStore.registerStudent(data) : asPromise(dbStore.registerStudent(data));
  },
  loginUser(identifier: string, passwordStr: string): Promise<{ user: User; token: string } | null> {
    return useSupabase ? supabaseStore.loginUser(identifier, passwordStr) : asPromise(dbStore.loginUser(identifier, passwordStr));
  },
  getUserById(id: string): Promise<User | undefined> {
    return useSupabase ? supabaseStore.getUserById(id) : asPromise(dbStore.getUserById(id));
  },
  getStudentSupervisors(student: User): Promise<Array<{ id: string; name: string; phone?: string }>> {
    return useSupabase ? supabaseStore.getStudentSupervisors(student) : asPromise(dbStore.getStudentSupervisors(student));
  },
  getStudentLinkLecturers(student: User): Promise<Array<{ id: string; name: string; phone?: string }>> {
    return useSupabase ? supabaseStore.getStudentLinkLecturers(student) : asPromise(dbStore.getStudentLinkLecturers(student));
  },
  createStaff(data: { firstName: string; lastName: string; phone?: string; schoolId: string; assignedLevels: StudyLevel[]; adminId: string }): Promise<{ user: User; email: string; password: string }> {
    return useSupabase ? supabaseStore.createStaff(data) : asPromise(dbStore.createStaff(data));
  },
  promoteSupervisor(lecturerId: string, data: { schoolIds: string[]; assignedLevels: StudyLevel[] }, promotedBy: { id: string; name: string }): Promise<User | null> {
    return useSupabase ? supabaseStore.promoteSupervisor(lecturerId, data, promotedBy) : asPromise(dbStore.promoteSupervisor(lecturerId, data, promotedBy));
  },
  updateStaff(staffId: string, data: { schoolId: string; assignedLevels: StudyLevel[] }, adminName?: string): Promise<User | null> {
    return useSupabase ? supabaseStore.updateStaff(staffId, data, adminName) : asPromise(dbStore.updateStaff(staffId, data, adminName));
  },
  deleteStaff(staffId: string): Promise<boolean> {
    return useSupabase ? supabaseStore.deleteStaff(staffId) : asPromise(dbStore.deleteStaff(staffId));
  },
  createAssessmentOfficer(data: { firstName: string; lastName: string; phone?: string; adminId: string; requestId?: string }): Promise<{ user: User; email: string; password: string }> {
    return useSupabase ? supabaseStore.createAssessmentOfficer(data) : asPromise(dbStore.createAssessmentOfficer(data));
  },
  deleteAssessmentOfficer(officerId: string): Promise<boolean> {
    return useSupabase ? supabaseStore.deleteAssessmentOfficer(officerId) : asPromise(dbStore.deleteAssessmentOfficer(officerId));
  },
  getStaffStudents(staffId: string, level?: StudyLevel): Promise<User[]> {
    return useSupabase ? supabaseStore.getStaffStudents(staffId, level) : asPromise(dbStore.getStaffStudents(staffId, level));
  },
  createPresentationAssessment(data: { level: StudyLevel; title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean; adminId: string }): Promise<PresentationAssessment> {
    return useSupabase ? supabaseStore.createPresentationAssessment(data) : asPromise(dbStore.createPresentationAssessment(data));
  },
  updatePresentationAssessment(assessmentId: string, data: { title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean }): Promise<PresentationAssessment> {
    return useSupabase ? supabaseStore.updatePresentationAssessment(assessmentId, data) : asPromise(dbStore.updatePresentationAssessment(assessmentId, data));
  },
  getPresentationAssessments(activeOnly = false): Promise<PresentationAssessment[]> {
    return useSupabase ? supabaseStore.getPresentationAssessments(activeOnly) : asPromise(dbStore.getPresentationAssessments(activeOnly));
  },
  deletePresentationAssessment(assessmentId: string): Promise<boolean> {
    return useSupabase ? supabaseStore.deletePresentationAssessment(assessmentId) : asPromise(dbStore.deletePresentationAssessment(assessmentId));
  },
  submitPresentationResult(data: { studentId: string; staffId: string; assessmentId: string; itemMarks: Record<string, number> }): Promise<PresentationResult> {
    return useSupabase ? supabaseStore.submitPresentationResult(data) : asPromise(dbStore.submitPresentationResult(data));
  },
  getPresentationResults(filters?: { studentId?: string; schoolId?: string; level?: StudyLevel; staffId?: string; assessmentId?: string }): Promise<PresentationResult[]> {
    return useSupabase
      ? supabaseStore.getPresentationResults(filters)
      : asPromise(dbStore.getPresentationResults(filters));
  },
  updatePresentationResult(resultId: string, data: { staffId?: string; itemMarks: Record<string, number> }): Promise<PresentationResult> {
    return useSupabase
      ? supabaseStore.updatePresentationResult(resultId, data)
      : asPromise(dbStore.updatePresentationResult(resultId, data));
  },
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    return useSupabase
      ? supabaseStore.changePassword(userId, currentPassword, newPassword)
      : asPromise(dbStore.changePassword(userId, currentPassword, newPassword));
  },
getAllStudents(): Promise<User[]> {
    return useSupabase ? supabaseStore.getAllStudents() : asPromise(dbStore.getAllStudents());
  },
  getAllUsers(): Promise<User[]> {
    return useSupabase ? supabaseStore.getAllUsers() : asPromise(dbStore.getAllUsers());
  },
  deleteUser(userId: string, adminName?: string): Promise<{ success: boolean; message: string }> {
    return useSupabase
      ? supabaseStore.deleteUser(userId, adminName)
      : asPromise(dbStore.deleteUser(userId, adminName));
  },
  updateStudentStatus(studentUserId: string, status: StudentStatus, adminName?: string): Promise<User | null> {
    return useSupabase
      ? supabaseStore.updateStudentStatus(studentUserId, status, adminName)
      : asPromise(dbStore.updateStudentStatus(studentUserId, status, adminName));
  },

  getAllSchools(): Promise<School[]> {
    return useSupabase ? supabaseStore.getAllSchools() : asPromise(dbStore.getAllSchools());
  },
  getOutProgrammeControls(): Promise<OutProgrammeSchoolControl[]> {
    return useSupabase ? supabaseStore.getOutProgrammeControls() : asPromise(dbStore.getOutProgrammeControls());
  },
  saveOutProgrammeControl(control: OutProgrammeSchoolControl): Promise<OutProgrammeSchoolControl> {
    return useSupabase ? supabaseStore.saveOutProgrammeControl(control) : asPromise(dbStore.saveOutProgrammeControl(control));
  },
  selectOutProgrammeSchool(studentUserId: string, schoolId: string): Promise<{ success: boolean; message: string; user?: User }> {
    return useSupabase
      ? supabaseStore.selectOutProgrammeSchool(studentUserId, schoolId)
      : asPromise(dbStore.selectOutProgrammeSchool(studentUserId, schoolId));
  },
  getSchoolById(id: string): Promise<School | undefined> {
    return useSupabase ? supabaseStore.getSchoolById(id) : asPromise(dbStore.getSchoolById(id));
  },
  getIntroductionLetters(): Promise<IntroductionLetter[]> {
    return useSupabase ? supabaseStore.getIntroductionLetters() : asPromise(dbStore.getIntroductionLetters());
  },
  getIntroductionLetterBySchoolLevel(schoolId: string, level: StudyLevel): Promise<IntroductionLetter | undefined> {
    return useSupabase
      ? supabaseStore.getIntroductionLetterBySchoolLevel(schoolId, level)
      : asPromise(dbStore.getIntroductionLetterBySchoolLevel(schoolId, level));
  },
  getIntroductionLetterById(id: string): Promise<IntroductionLetter | undefined> {
    return useSupabase ? supabaseStore.getIntroductionLetterById(id) : asPromise(dbStore.getIntroductionLetterById(id));
  },
  saveIntroductionLetter(data: { schoolId: string; level: StudyLevel; sourceType: 'TEXT' | 'PDF'; letterText: string; signatoryName?: string; signatoryDesignation?: string; uploadedBy: string; fileName?: string; storagePath?: string; fileBase64?: string }): Promise<IntroductionLetter> {
    return useSupabase ? supabaseStore.saveIntroductionLetter(data) : asPromise(dbStore.saveIntroductionLetter(data));
  },
  setIntroductionLetterPublished(id: string, isPublished: boolean): Promise<IntroductionLetter | undefined> {
    return useSupabase
      ? supabaseStore.setIntroductionLetterPublished(id, isPublished)
      : asPromise(dbStore.setIntroductionLetterPublished(id, isPublished));
  },
  deleteIntroductionLetter(id: string): Promise<IntroductionLetter | undefined> {
    return useSupabase ? supabaseStore.deleteIntroductionLetter(id) : asPromise(dbStore.deleteIntroductionLetter(id));
  },
  createSchool(data: Parameters<typeof dbStore.createSchool>[0] & { district?: string }): Promise<School> {
    return useSupabase ? supabaseStore.createSchool(data) : asPromise(dbStore.createSchool(data));
  },
  updateSchool(id: string, updates: Partial<School>): Promise<School | null> {
    return useSupabase ? supabaseStore.updateSchool(id, updates) : asPromise(dbStore.updateSchool(id, updates));
  },
  deleteSchool(id: string): Promise<boolean> {
    return useSupabase ? supabaseStore.deleteSchool(id) : asPromise(dbStore.deleteSchool(id));
  },

  assignStudentToSchool(studentUserId: string, schoolId: string, adminName?: string): Promise<boolean> {
    return useSupabase
      ? supabaseStore.assignStudentToSchool(studentUserId, schoolId, adminName)
      : asPromise(dbStore.assignStudentToSchool(studentUserId, schoolId, adminName));
  },

  unassignStudentFromSchool(studentUserId: string, adminName?: string): Promise<boolean> {
    return useSupabase
      ? supabaseStore.unassignStudentFromSchool(studentUserId, adminName)
      : asPromise(dbStore.unassignStudentFromSchool(studentUserId, adminName));
  },

  approveStudentAndAssignSchool(studentUserId: string, schoolId: string, adminName?: string): Promise<{ success: boolean; message: string; user?: User }> {
    return useSupabase
      ? supabaseStore.approveStudentAndAssignSchool(studentUserId, schoolId, adminName)
      : asPromise(dbStore.approveStudentAndAssignSchool(studentUserId, schoolId, adminName));
  },

  recordAttendance(data: Parameters<typeof dbStore.recordAttendance>[0]): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    return useSupabase ? supabaseStore.recordAttendance(data) : asPromise(dbStore.recordAttendance(data));
  },
  checkoutAttendance(data: Parameters<typeof dbStore.checkoutAttendance>[0]): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    return useSupabase ? supabaseStore.checkoutAttendance(data) : asPromise(dbStore.checkoutAttendance(data));
  },
  updateAttendanceMarks(recordId: string, marksAwarded: number): Promise<AttendanceRecord | null> {
    return useSupabase
      ? supabaseStore.updateAttendanceMarks(recordId, marksAwarded)
      : asPromise(dbStore.updateAttendanceMarks(recordId, marksAwarded));
  },
  resetAttendance(recordId: string): Promise<boolean> { return useSupabase ? supabaseStore.resetAttendance(recordId) : asPromise(dbStore.resetAttendance(recordId)); },
  deleteAttendance(recordId: string): Promise<boolean> { return useSupabase ? supabaseStore.deleteAttendance(recordId) : asPromise(dbStore.deleteAttendance(recordId)); },
  manualOverrideAttendance(data: Parameters<typeof dbStore.manualOverrideAttendance>[0]): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    return useSupabase ? supabaseStore.manualOverrideAttendance(data) : asPromise(dbStore.manualOverrideAttendance(data));
  },
  getAttendanceHistory(studentUserId?: string): Promise<AttendanceRecord[]> {
    return useSupabase ? supabaseStore.getAttendanceHistory(studentUserId) : asPromise(dbStore.getAttendanceHistory(studentUserId));
  },
  submitAttendanceOverrideRequest(data: Parameters<typeof dbStore.submitAttendanceOverrideRequest>[0]): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest; cooldownSeconds?: number; submissionCount?: number }> {
    return useSupabase
      ? supabaseStore.submitAttendanceOverrideRequest(data)
      : asPromise(dbStore.submitAttendanceOverrideRequest(data));
  },
  listAttendanceOverrideRequests(limit?: number, offset = 0): Promise<AttendanceOverrideRequest[]> {
    return useSupabase
      ? supabaseStore.listAttendanceOverrideRequests(limit, offset)
      : asPromise(dbStore.listAttendanceOverrideRequests(limit, offset));
  },
  getStudentConcerns(studentId: string, limit?: number, offset = 0): Promise<AttendanceOverrideRequest[]> {
    return useSupabase ? supabaseStore.getStudentConcerns(studentId, limit, offset) : asPromise(dbStore.getStudentConcerns(studentId, limit, offset));
  },
  addConcernMessage(requestId: string, senderId: string, message: string): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest }> {
    return useSupabase ? supabaseStore.addConcernMessage(requestId, senderId, message) : asPromise(dbStore.addConcernMessage(requestId, senderId, message));
  },
  updateConcernStatus(requestId: string, adminId: string, status: AttendanceOverrideRequest['status']): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest }> {
    return useSupabase ? supabaseStore.updateConcernStatus(requestId, adminId, status) : asPromise(dbStore.updateConcernStatus(requestId, adminId, status));
  },
  approveAttendanceOverrideRequest(requestId: string, adminUserId: string): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    return useSupabase
      ? supabaseStore.approveAttendanceOverrideRequest(requestId, adminUserId)
      : asPromise(dbStore.approveAttendanceOverrideRequest(requestId, adminUserId));
  },

  getStudentStats(studentUserId: string): Promise<StudentStats> {
    return useSupabase ? supabaseStore.getStudentStats(studentUserId) : asPromise(dbStore.getStudentStats(studentUserId));
  },
  getAdminStats(): Promise<AdminDashboardStats> {
    return useSupabase ? supabaseStore.getAdminStats() : asPromise(dbStore.getAdminStats());
  },
  getSchoolCohort(schoolId: string, level?: StudyLevel): Promise<SchoolCohortMember[]> {
    return useSupabase ? supabaseStore.getSchoolCohort(schoolId, level) : asPromise(dbStore.getSchoolCohort(schoolId, level));
  },
  getUserNotifications(userId: string, limit?: number): Promise<SystemNotification[]> {
    return useSupabase ? supabaseStore.getUserNotifications(userId, limit) : asPromise(dbStore.getUserNotifications(userId, limit));
  },
  markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    return useSupabase ? supabaseStore.markNotificationRead(userId, notificationId) : asPromise(dbStore.markNotificationRead(userId, notificationId));
  },
  addNotification(data: Omit<SystemNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SystemNotification | null> {
    return useSupabase ? supabaseStore.addNotification(data) : asPromise(dbStore.addNotification(data));
  },
getAuditLogs(): Promise<AuditLog[]> {
    return useSupabase ? supabaseStore.getAuditLogs() : asPromise(dbStore.getAuditLogs());
  },

  getSemesters(): Promise<SemesterInfo[]> {
    return useSupabase ? supabaseStore.getSemesters() : asPromise(dbStore.getSemesters());
  },
  createSemester(data: { name: Semester; academicYear: string }): Promise<SemesterInfo> {
    return useSupabase ? supabaseStore.createSemester(data) : asPromise(dbStore.createSemester(data));
  },
  updateSemesterStatus(id: string, status: SemesterStatus): Promise<SemesterInfo | null> {
    return useSupabase ? supabaseStore.updateSemesterStatus(id, status) : asPromise(dbStore.updateSemesterStatus(id, status));
  },

  addClassMember(studentUserId: string, schoolId: string, level: StudyLevel, semester: Semester, adminName?: string): Promise<ClassMember | null> {
    return useSupabase
      ? supabaseStore.addClassMember(studentUserId, schoolId, level, semester, adminName)
      : asPromise(dbStore.addClassMember(studentUserId, schoolId, level, semester, adminName));
  },
  getClassMembers(schoolId: string, level?: StudyLevel, semester?: Semester): Promise<ClassMember[]> {
    return useSupabase
      ? supabaseStore.getClassMembers(schoolId, level, semester)
      : asPromise(dbStore.getClassMembers(schoolId, level, semester));
  },

  getCheckinSettings(level?: StudyLevel, weekNumber?: number): Promise<CheckinSettings | null> {
    return useSupabase ? supabaseStore.getCheckinSettings(level, weekNumber) : asPromise(dbStore.getCheckinSettings(level, weekNumber));
  },
  setCheckinWeekUnlocked(level: StudyLevel, weekNumber: number, isUnlocked: boolean): Promise<CheckinSettings> {
    return useSupabase
      ? supabaseStore.setCheckinWeekUnlocked(level, weekNumber, isUnlocked)
      : asPromise(dbStore.setCheckinWeekUnlocked(level, weekNumber, isUnlocked));
  },
  updateCheckinSettings(data: {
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
  }): Promise<CheckinSettings> {
    return useSupabase
      ? supabaseStore.updateCheckinSettings(data)
      : asPromise(dbStore.updateCheckinSettings(data));
  },
  getCheckinWindowStatus(level?: StudyLevel, weekNumber?: number): Promise<CheckinWindowStatus> {
    return useSupabase
      ? supabaseStore.getCheckinWindowStatus(level, weekNumber)
      : asPromise(dbStore.getCheckinWindowStatus(level, weekNumber));
  },
  async autoMarkAbsentForEligibleStudents(settingsOrLevel?: CheckinSettings | StudyLevel): Promise<number> {
    let settings: CheckinSettings | null = null;
    if (typeof settingsOrLevel === 'number' || settingsOrLevel === undefined) {
      settings = await this.getCheckinSettings(settingsOrLevel);
    } else {
      settings = settingsOrLevel;
    }
    if (!settings) return 0;
    return useSupabase
      ? supabaseStore.autoMarkAbsentForEligibleStudents(settings)
      : asPromise(dbStore.autoMarkAbsentForEligibleStudents(settings));
  },

  getLevelDashboard(level: StudyLevel, schoolId: string): Promise<LevelDashboard> {
    return useSupabase
      ? supabaseStore.getLevelDashboard(level, schoolId)
      : asPromise(dbStore.getLevelDashboard(level, schoolId));
  },

  promoteStudent(studentUserId: string, newLevel: StudyLevel, adminName?: string): Promise<{ success: boolean; message: string; student?: User }> {
    return useSupabase
      ? supabaseStore.promoteStudent(studentUserId, newLevel, adminName)
      : asPromise(dbStore.promoteStudent(studentUserId, newLevel, adminName));
  },

  getProgrammeHistory(studentUserId?: string): Promise<ProgrammeHistoryEntry[]> {
    return useSupabase
      ? supabaseStore.getProgrammeHistory(studentUserId)
      : asPromise(dbStore.getProgrammeHistory(studentUserId));
  },
completeProgramme(studentUserId: string): Promise<ProgrammeHistoryEntry | null> {
    return useSupabase
      ? supabaseStore.completeProgramme(studentUserId)
      : asPromise(dbStore.completeProgramme(studentUserId));
  },

  advanceSemester(studentUserId: string): Promise<{ success: boolean; message: string; student?: User }> {
    return useSupabase
      ? supabaseStore.advanceSemester(studentUserId)
      : asPromise(dbStore.advanceSemester(studentUserId));
  }
};

export { useSupabase };

