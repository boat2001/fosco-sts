import { randomUUID } from 'crypto';
import { supabaseAdmin, createIsolatedAuthClient } from './supabase';
import { AuthServiceError, authUnavailable, delay, isTransientAuthFailure } from './authErrors';
import { normalizeIndexNumber } from '../utils/identityValidation';
import { OutProgrammeSchoolControl } from '../utils/outProgramme';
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
  WeekAttendanceStatus,
  SemesterInfo,
  Semester,
  SemesterStatus,
  StudyLevel,
  ClassMember,
  AttendanceOverrideRequest,
  CheckinSettings,
  CheckinWeekday,
  CheckinWindowStatus,
  ProgrammeHistoryEntry,
  LevelDashboard,
  StudentSessionViewPayload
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
  assignLegacyAttendanceWeeks,
  calculateAttendanceMarks,
  calculateMarkedSessions,
  countUnlockedSessionWeeks,
  calculateStudentAttendance,
  finalizeAttendanceSession,
  getAttendanceRecordForWeek,
  getOfficialSessionWeeks,
  normalizeAttendanceStatus,
  normalizeStudentAttendance
} from '../utils/attendanceCalculations';
import {
  buildStudentWeekSummaries,
  canAutoMarkAbsentForSession,
  isUnfinishedZeroMarkAttendance,
  resolveStudentSessionView,
  shouldResetAttendanceForScheduleUpdate,
  sessionIdForWeek
} from '../utils/studentSessionState';
import { isWithinAttendanceRadius, normalizeAttendanceRadiusMeters } from '../utils/geofence';

async function resetAttendanceForScheduleTarget(options: {
  level?: StudyLevel;
  schoolId?: string;
  programmeId?: string;
  weekNumber?: number;
  scheduledDate?: string;
}): Promise<number> {
  let studentQuery = supabaseAdmin
    .from('users')
    .select('id')
    .eq('role', 'STUDENT')
    .eq('status', 'APPROVED')
    .eq('pending_reassignment', false);

  if (options.level) studentQuery = studentQuery.eq('level', options.level);
  if (options.schoolId) studentQuery = studentQuery.eq('assigned_school_id', options.schoolId);
  if (options.programmeId) studentQuery = studentQuery.eq('programme_id', options.programmeId);

  const { data: students, error: studentError } = await studentQuery;
  if (studentError) throw new Error(studentError.message);

  const studentIds = (students || []).map((student: any) => student.id);
  if (!studentIds.length) return 0;

  let deleteQuery = supabaseAdmin
    .from('attendance_records')
    .delete()
    .in('student_id', studentIds);

  if (options.weekNumber !== undefined) deleteQuery = deleteQuery.eq('week_number', options.weekNumber);
  if (options.scheduledDate) deleteQuery = deleteQuery.eq('scheduled_date', options.scheduledDate);

  const { error: deleteError } = await deleteQuery;
  if (deleteError) throw new Error(deleteError.message);

  return studentIds.length;
}

function mapUser(row: any): User {
  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    role: String(row.role || '').toUpperCase() as User['role'],
    firstName: row.first_name || row.name?.split(' ')[0] || 'User',
    middleName: row.middle_name,
    lastName: row.last_name || row.name?.split(' ').slice(1).join(' ') || 'Account',
    studentId: row.student_id,
    staffId: row.staff_id,
    status: row.status || (row.role === 'admin' ? 'APPROVED' : 'PENDING APPROVAL'),
    profilePhotoUrl: row.profile_photo_url,
    indexNumber: row.index_number,
    departmentId: row.department_id,
    departmentName: row.department_name,
    programmeId: row.programme_id,
    programmeName: row.programme_name,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
semester: row.semester,
    level: row.level,
    academicYear: row.academic_year || undefined,
  previousLevel: row.previous_level,
    assignedSchoolId: row.assigned_school_id,
    assignedSchoolName: row.assigned_school_name,
  previousAssignedSchoolId: row.previous_assigned_school_id,
  previousAssignedSchoolName: row.previous_assigned_school_name,
    assignedSupervisorName: row.assigned_supervisor_name,
    assignedLevels: Array.isArray(row.assigned_levels) ? row.assigned_levels.map(Number) as StudyLevel[] : [],
    active: row.active ?? true,
    pendingReassignment: row.pending_reassignment ?? false,
    mustChangePassword: row.must_change_password ?? false,
    passwordChangedAt: row.password_changed_at,
    defaultPasswordAssigned: row.default_password_assigned ?? false,
    createdAt: row.created_at,
    registrationRequestId: row.registration_request_id,
    promotedToSupervisorAt: row.promoted_to_supervisor_at,
    promotedById: row.promoted_by_id,
    promotedByName: row.promoted_by_name,
    supervisorStatus: row.supervisor_status
    ,outProgrammePlacementAt: row.out_programme_placement_at || undefined
  };
}

function mapConcern(row: any): AttendanceOverrideRequest {
  const submittedAt = row.submitted_at;
  const problemDescription = row.problem_description || '';
  const messages = Array.isArray(row.messages) && row.messages.length
    ? row.messages
    : [{ senderId: row.student_id, senderName: row.student_name, senderRole: 'STUDENT' as const, message: problemDescription, createdAt: submittedAt }];
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    indexNumber: row.index_number,
    schoolId: row.school_id,
    schoolName: row.school_name,
    level: row.level,
    programmeName: row.programme_name,
    date: row.date,
    issue: row.issue,
    problemDescription,
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    distanceMeters: row.distance_meters ?? undefined,
    faceAttempts: row.face_attempts,
    networkIssue: Boolean(row.network_issue),
    status: row.status,
    adminId: row.admin_id,
    adminNotes: row.admin_notes,
    isRead: Boolean(row.is_read),
    resolvedAt: row.resolved_at,
    archivedAt: row.archived_at,
    messages,
    submittedAt,
    reviewedAt: row.reviewed_at
  };
}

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

export function buildStudentSchoolAssignmentUpdate(params: {
  assignedSchoolId: string;
  assignedSchoolName: string;
  pendingReassignment: boolean;
  status?: StudentStatus;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    assigned_school_id: params.assignedSchoolId,
    assigned_school_name: params.assignedSchoolName,
    pending_reassignment: params.pendingReassignment
  };

  if (params.status) {
    payload.status = params.status;
  }

  return payload;
}

function mapSchool(row: any): School {
  return {
    id: row.id,
    name: row.name,
    district: row.district,
    departmentId: row.department_id,
    departmentName: row.department_name,
    latitude: row.latitude,
    longitude: row.longitude,
    attendanceRadiusMeters: normalizeAttendanceRadiusMeters(row.attendance_radius_meters),
    qrCodeToken: row.qr_code_token,
    imagePath: row.image_path || undefined,
    imageUrl: row.image_path
      ? supabaseAdmin.storage.from('school-images').getPublicUrl(row.image_path).data.publicUrl
      : undefined,
    status: row.status,
    createdAt: row.created_at,
    studentCount: row.student_count
  };
}

function mapIntroductionLetter(row: any): IntroductionLetter {
  return {
    id: row.id,
    schoolId: row.school_id,
    level: Number(row.level) as StudyLevel,
    sourceType: row.source_type === 'PDF' || (!row.source_type && row.storage_path) ? 'PDF' : 'TEXT',
    fileName: row.file_name,
    storagePath: row.storage_path,
    letterText: row.letter_text || '',
    signatoryName: row.signatory_name || undefined,
    signatoryDesignation: row.signatory_designation || undefined,
    isPublished: Boolean(row.is_published),
    uploadedBy: row.uploaded_by,
    uploadedAt: row.uploaded_at,
    updatedAt: row.updated_at
  };
}

async function hasIntroductionLetterSourceTypeColumn(): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('information_schema.columns')
    .select('column_name')
    .eq('table_schema', 'public')
    .eq('table_name', 'sts_introduction_letters')
    .eq('column_name', 'source_type');

  if (error) {
    console.warn('Unable to inspect introduction letter schema for source_type:', error.message);
    return true;
  }

  return (data || []).length > 0;
}

async function attachAssignedSupervisors(user: User): Promise<User> {
  if (user.role !== 'STUDENT' || !user.assignedSchoolId || !user.level) return user;
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('id, first_name, last_name, phone')
    .in('role', ['STAFF', 'SUPERVISOR'])
    .eq('active', true)
    .eq('assigned_school_id', user.assignedSchoolId)
    .contains('assigned_levels', [user.level])
    .order('first_name', { ascending: true })
    .order('last_name', { ascending: true });
  if (error) {
    console.error('Failed to load assigned supervisor contacts:', error.message);
    return { ...user, assignedSupervisors: [] };
  }
  const supervisors = (data || []).map(supervisor => ({
    id: supervisor.id,
    name: `${supervisor.first_name || ''} ${supervisor.last_name || ''}`.trim(),
    phone: supervisor.phone || undefined
  }));
  const lecturers = await supabaseStore.getStudentLinkLecturers(user).catch(error => {
    console.error('Failed to load assigned lecturer contacts:', error?.message || 'Unknown error');
    return [];
  });
  return {
    ...user,
    assignedSupervisors: supervisors,
    assignedLinkLecturers: lecturers,
    assignedSupervisorName: supervisors[0]?.name,
    assignedSupervisorPhone: supervisors[0]?.phone
  };
}

function mapDepartment(row: any): Department {
  return { id: row.id, name: row.name, code: row.code };
}

function mapProgramme(row: any): Programme {
  return { id: row.id, departmentId: row.department_id, name: row.name, code: row.code };
}

function mapAttendance(row: any): AttendanceRecord {
  const status = isUnfinishedZeroMarkAttendance(row.status, row.marks_awarded, row.check_out_timestamp)
    ? 'INCOMPLETE'
    : row.status;

  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    schoolId: row.school_id,
    schoolName: row.school_name,
    level: row.level,
    programmeId: row.programme_id,
    programmeName: row.programme_name,
    weekNumber: row.week_number ?? row.weekNumber,
    date: row.date,
    time: row.time,
    timestamp: row.timestamp,
    scheduledDay: row.scheduled_day ?? row.scheduledDay,
    scheduledDate: row.scheduled_date ?? row.scheduledDate,
    scheduledStartTime: row.scheduled_start_time ?? row.scheduledStartTime,
    checkInWindowDurationSeconds: row.check_in_window_duration_seconds ?? row.checkInWindowDurationSeconds,
    checkInWindowEnd: row.check_in_window_end ?? row.checkInWindowEnd,
    checkoutDurationSeconds: row.checkout_duration_seconds ?? row.checkoutDurationSeconds,
    checkInTimestamp: row.check_in_timestamp,
    checkOutTimestamp: row.check_out_timestamp,
    checkOutAvailableAt: row.check_out_available_at,
    requiredDurationMinutes: row.required_duration_minutes,
    marksAvailable: row.marks_available,
    latitude: row.latitude,
    longitude: row.longitude,
    checkOutLatitude: row.check_out_latitude,
    checkOutLongitude: row.check_out_longitude,
    distanceMeters: row.distance_meters,
    gpsVerified: row.gps_verified,
    checkOutGpsVerified: row.check_out_gps_verified,
    faceMatchScore: row.face_match_score,
    livenessVerified: row.liveness_verified,
    selfiePhotoUrl: row.selfie_photo_url,
    status,
    checkOutStatus: row.check_out_status,
    rejectionReason: row.rejection_reason,
    marksAwarded: row.marks_awarded || 0,
    isCheckedIn: Boolean(row.check_in_timestamp),
    isCheckedOut: Boolean(row.check_out_timestamp),
    isCompleted: status === 'PRESENT' || status === 'COMPLETED',
    sessionId: row.session_id ?? row.sessionId,
    resultAcknowledgedAt: row.result_acknowledged_at ?? row.resultAcknowledgedAt
  };
}

function mapAuditLog(row: any): AuditLog {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userRole: row.user_role,
    action: row.action,
    details: row.details,
    ipAddress: row.ip_address,
    timestamp: row.timestamp
  };
}

function mapNotification(row: any): SystemNotification {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    isRead: row.is_read,
    createdAt: row.created_at,
    type: row.type
  };
}


async function addAuditLog(log: Omit<AuditLog, 'id' | 'timestamp'>): Promise<AuditLog | null> {
  const { data, error } = await supabaseAdmin
    .from('audit_logs')
    .insert({
      id: `log-${Date.now()}-${Math.random()}`,
      user_id: log.userId,
      user_name: log.userName,
      user_role: log.userRole,
      action: log.action,
      details: log.details,
      ip_address: log.ipAddress,
      timestamp: new Date().toISOString()
    })
    .select()
    .single();

  if (error) {
    console.error('addAuditLog error:', error.message);
    return null;
  }
  return mapAuditLog(data);
}

async function addNotification(notif: Omit<SystemNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SystemNotification | null> {
  const { data, error } = await supabaseAdmin
    .from('notifications')
    .insert({
      id: `notif-${Date.now()}-${Math.random()}`,
      user_id: notif.userId,
      title: notif.title,
      message: notif.message,
      type: notif.type,
      is_read: false,
      created_at: new Date().toISOString()
    })
    .select()
    .single();

  if (error) {
    console.error('addNotification error:', error.message);
    return null;
  }
  return mapNotification(data);
}

/** Haversine distance in meters (shared helper, sync). */
function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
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
export const supabaseStore = {
  async getOutProgrammeControls(): Promise<OutProgrammeSchoolControl[]> {
    const { data, error } = await supabaseAdmin.from('out_programme_school_controls').select('*');
    if (error) throw new Error(error.message);
    return (data || []).map((row: any) => ({
      schoolId: row.school_id,
      capacityJhs: Number(row.capacity_jhs) || 0,
      capacityPri: Number(row.capacity_pri) || 0,
      allowedProgrammeIds: Array.isArray(row.allowed_programme_ids) ? row.allowed_programme_ids : [],
      locked: Boolean(row.is_locked)
    }));
  },

  async saveOutProgrammeControl(control: OutProgrammeSchoolControl): Promise<OutProgrammeSchoolControl> {
    const { error } = await supabaseAdmin.from('out_programme_school_controls').upsert({
      school_id: control.schoolId,
      capacity_jhs: control.capacityJhs,
      capacity_pri: control.capacityPri,
      allowed_programme_ids: control.allowedProgrammeIds,
      is_locked: control.locked,
      updated_at: new Date().toISOString()
    }, { onConflict: 'school_id' });
    if (error) throw new Error(error.message);
    return control;
  },

  async selectOutProgrammeSchool(studentUserId: string, schoolId: string): Promise<{ success: boolean; message: string; user?: User }> {
    const { data, error } = await supabaseAdmin.rpc('select_out_programme_school', {
      p_student_id: studentUserId,
      p_school_id: schoolId
    });
    if (error) throw new Error(error.message);
    const result = data as { success?: boolean; message?: string } | null;
    if (!result?.success) return { success: false, message: result?.message || 'School placement could not be completed.' };
    const user = await this.getUserById(studentUserId);
    return { success: true, message: result.message || 'School placement completed.', user };
  },

  async getIntroductionLetters(): Promise<IntroductionLetter[]> {
    const { data, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .select('*')
      .order('uploaded_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(mapIntroductionLetter);
  },

  async getIntroductionLetterBySchoolLevel(schoolId: string, level: StudyLevel): Promise<IntroductionLetter | undefined> {
    const { data, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .select('*')
      .eq('school_id', schoolId)
      .eq('level', level)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapIntroductionLetter(data) : undefined;
  },

  async getIntroductionLetterById(id: string): Promise<IntroductionLetter | undefined> {
    const { data, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapIntroductionLetter(data) : undefined;
  },

  async saveIntroductionLetter(data: { schoolId: string; level: StudyLevel; sourceType: 'TEXT' | 'PDF'; letterText: string; signatoryName?: string; signatoryDesignation?: string; uploadedBy: string; fileName?: string; storagePath?: string; fileBase64?: string }): Promise<IntroductionLetter> {
    const now = new Date().toISOString();
    const hasSourceTypeColumn = await hasIntroductionLetterSourceTypeColumn();
    const insertData: Record<string, any> = {
      id: randomUUID(),
      school_id: data.schoolId,
      level: data.level,
      file_name: data.fileName || 'STS Introduction Letter',
      storage_path: data.storagePath || null,
      letter_text: data.letterText,
      signatory_name: data.signatoryName || null,
      signatory_designation: data.signatoryDesignation || null,
      is_published: false,
      uploaded_by: data.uploadedBy,
      uploaded_at: now,
      updated_at: now
    };

    if (hasSourceTypeColumn) {
      insertData.source_type = data.sourceType;
    }

    const { data: saved, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .upsert(insertData, { onConflict: 'school_id,level' })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapIntroductionLetter(saved);
  },

  async setIntroductionLetterPublished(id: string, isPublished: boolean): Promise<IntroductionLetter | undefined> {
    if (isPublished) {
      const existing = await this.getIntroductionLetterById(id);
      if (!existing) return undefined;
      if (existing.sourceType === 'TEXT' && !existing.letterText?.trim()) throw new Error('Enter the approved letter text before publishing.');
      if (existing.sourceType === 'PDF' && !existing.storagePath && !existing.fileBase64) throw new Error('Upload the approved PDF before publishing.');
    }
    const { data, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .update({ is_published: isPublished, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapIntroductionLetter(data) : undefined;
  },

  async deleteIntroductionLetter(id: string): Promise<IntroductionLetter | undefined> {
    const { data, error } = await supabaseAdmin
      .from('sts_introduction_letters')
      .delete()
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapIntroductionLetter(data) : undefined;
  },

  // --- REFERENCE DATA ---
  async getDepartments(): Promise<Department[]> {
    const { data, error } = await supabaseAdmin.from('departments').select('*');
    if (error) throw new Error(error?.message || 'Semester creation is disabled.');
    return (data || []).map(mapDepartment);
  },

  async getProgrammes(): Promise<Programme[]> {
    const { data, error } = await supabaseAdmin.from('programmes').select('*');
    if (error) throw new Error(error.message);
    return (data || []).map(mapProgramme);
  },

  async createStaff(data: { firstName: string; lastName: string; phone?: string; schoolId: string; assignedLevels: StudyLevel[]; adminId: string }): Promise<{ user: User; email: string; password: string }> {
    const email = `staff.${randomUUID().slice(0, 8)}@sts.edu`;
    const password = `${randomUUID().replace(/-/g, '').slice(0, 12)}A1!`;
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { firstName: data.firstName, lastName: data.lastName, role: 'STAFF' }
    });
    if (authError || !authData.user) throw new Error(authError?.message || 'Failed to create staff account.');
    const school = await this.getSchoolById(data.schoolId);
    if (!school) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
      throw new Error('Assigned school was not found.');
    }
    const staffId = `STS-STAFF-${authData.user.id.slice(0, 8).toUpperCase()}`;
    const { data: row, error } = await supabaseAdmin.from('users').insert({
      id: authData.user.id, auth_id: authData.user.id, staff_id: staffId, email,
      phone: data.phone || '', role: 'STAFF', first_name: data.firstName, last_name: data.lastName,
      assigned_school_id: school.id, assigned_school_name: school.name,
      assigned_levels: data.assignedLevels, active: true, status: 'APPROVED', created_at: new Date().toISOString()
    }).select().single();
    if (error || !row) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
      throw new Error(error?.message || 'Failed to create staff profile.');
    }
    await addAuditLog({ userId: data.adminId, userName: 'Administrator', userRole: 'ADMIN', action: 'STAFF_CREATED', details: `Created staff account ${staffId}.` });
    const { data: students } = await supabaseAdmin.from('users').select('id').eq('role', 'STUDENT').eq('assigned_school_id', school.id).in('level', data.assignedLevels);
    for (const student of students || []) await addNotification({ userId: student.id, title: 'Supervisor Assigned', message: `${data.firstName} ${data.lastName} is now your supervisor at ${school.name}.`, type: 'ASSIGNMENT' });
    return { user: mapUser(row), email, password };
  },

  async promoteSupervisor(lecturerId: string, data: { schoolIds: string[]; assignedLevels: StudyLevel[] }, promotedBy: { id: string; name: string }): Promise<User | null> {
    if (!data.schoolIds.length || !data.assignedLevels.length) return null;
    const lecturer = await this.getUserById(lecturerId);
    if (!lecturer || !['LECTURER', 'STAFF'].includes(lecturer.role)) return null;
    const schools = await Promise.all(data.schoolIds.map(id => this.getSchoolById(id)));
    if (schools.some(school => !school)) return null;
    const validSchools = schools.filter((school): school is School => !!school);
    const now = new Date().toISOString();
    const { data: row, error } = await supabaseAdmin.from('users').update({
      role: 'SUPERVISOR', assigned_school_id: validSchools[0].id,
      assigned_school_name: validSchools.map(school => school.name).join(', '),
      assigned_levels: data.assignedLevels, active: true, status: 'APPROVED',
      promoted_to_supervisor_at: now, promoted_by_id: promotedBy.id, promoted_by_name: promotedBy.name,
      supervisor_status: 'SUPERVISOR'
    }).eq('id', lecturerId).select().single();
    if (error || !row) return null;
    await addAuditLog({ userId: promotedBy.id, userName: promotedBy.name, userRole: 'STS_COORDINATOR', action: 'SUPERVISOR_PROMOTED', details: `Promoted ${lecturer.firstName} ${lecturer.lastName} to Supervisor for ${validSchools.map(school => school.name).join(', ')}.` });
    return mapUser(row);
  },

  async updateStaff(staffId: string, data: { schoolId: string; assignedLevels: StudyLevel[] }, adminName = 'Administrator'): Promise<User | null> {
    const school = await this.getSchoolById(data.schoolId);
    const staff = await this.getUserById(staffId);
    if (!school || !staff || !['STAFF', 'SUPERVISOR'].includes(staff.role) || !data.assignedLevels.length) return null;
    const { data: row, error } = await supabaseAdmin.from('users').update({ assigned_school_id: school.id, assigned_school_name: school.name, assigned_levels: data.assignedLevels }).eq('id', staffId).select().single();
    if (error || !row) return null;
    const { data: students } = await supabaseAdmin.from('users').select('id').eq('role', 'STUDENT').eq('assigned_school_id', school.id).in('level', data.assignedLevels);
    for (const student of students || []) await addNotification({ userId: student.id, title: 'Supervisor Assignment Updated', message: `${staff.firstName} ${staff.lastName} is assigned to your school and level.`, type: 'ASSIGNMENT' });
    await addAuditLog({ userId: staff.id, userName: `${staff.firstName} ${staff.lastName}`, userRole: 'STAFF', action: 'STAFF_UPDATED', details: `Updated supervisor assignment by ${adminName}.` });
    return mapUser(row);
  },

  async deleteStaff(staffId: string): Promise<boolean> {
    const staff = await this.getUserById(staffId);
    if (!staff || !['STAFF', 'SUPERVISOR'].includes(staff.role)) return false;

    // Remove dependent assessment records before deleting the supervisor profile.
    await supabaseAdmin.from('weekly_report_assessments').delete().eq('supervisor_id', staffId);
    await supabaseAdmin.from('supervisor_assessment_submissions').delete().eq('supervisor_id', staffId);
    await supabaseAdmin.from('supervisor_assessment_audit').delete().eq('actor_id', staffId);
    await supabaseAdmin.from('presentation_results').delete().eq('staff_id', staffId);
    await supabaseAdmin.from('users').update({ promoted_by_id: null }).eq('promoted_by_id', staffId);

    const { data: deletedUsers, error } = await supabaseAdmin
      .from('users')
      .delete()
      .eq('id', staffId)
      .in('role', ['STAFF', 'SUPERVISOR'])
      .select('id, auth_id');
    if (error) throw new Error(error.message);
    const deletedUser = deletedUsers?.[0];
    if (!deletedUser) return false;
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(deletedUser.auth_id || staffId);
    if (authError) throw new Error(authError.message);
    return true;
  },

  async createAssessmentOfficer(data: { firstName: string; lastName: string; phone?: string; adminId: string; requestId?: string }): Promise<{ user: User; email: string; password: string }> {
    if (data.requestId) {
      const { data: existing } = await supabaseAdmin.from('users').select('*').eq('registration_request_id', data.requestId).maybeSingle();
      if (existing) return { user: mapUser(existing), email: existing.email, password: '' };
    }
    const email = `assessment.${randomUUID().slice(0, 8)}@sts.edu`;
    const password = `${randomUUID().replace(/-/g, '').slice(0, 12)}A1!`;
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { firstName: data.firstName, lastName: data.lastName, role: 'ASSESSMENT_OFFICER' } });
    if (authError || !authData.user) throw new Error(authError?.message || 'Failed to create assessment officer account.');
    const { data: row, error } = await supabaseAdmin.from('users').insert({ id: authData.user.id, auth_id: authData.user.id, email, phone: data.phone || '', role: 'ASSESSMENT_OFFICER', first_name: data.firstName, last_name: data.lastName, active: true, status: 'APPROVED', registration_request_id: data.requestId || null, created_at: new Date().toISOString() }).select().single();
    if (error || !row) { await supabaseAdmin.auth.admin.deleteUser(authData.user.id); throw new Error(error?.message || 'Failed to create assessment officer profile.'); }
    await addAuditLog({ userId: data.adminId, userName: 'Administrator', userRole: 'ADMIN', action: 'ASSESSMENT_OFFICER_CREATED', details: `Created assessment officer account ${email}.` });
    return { user: mapUser(row), email, password };
  },

  async deleteAssessmentOfficer(officerId: string): Promise<boolean> {
    const officer = await this.getUserById(officerId);
    if (!officer || officer.role !== 'ASSESSMENT_OFFICER') return false;
    const { error } = await supabaseAdmin.from('users').update({ active: false }).eq('id', officerId).eq('role', 'ASSESSMENT_OFFICER');
    if (error) throw new Error(error.message);
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(officerId, { ban_duration: '876000h' });
    if (authError) throw new Error(authError.message);
    return true;
  },

  async getStaffStudents(staffId: string, level?: StudyLevel): Promise<User[]> {
    const staff = await this.getUserById(staffId);
    if (!staff || !['LECTURER', 'STAFF', 'SUPERVISOR'].includes(staff.role) || staff.active === false || !staff.assignedSchoolId) return [];
    const levels = level ? [level] : (staff.assignedLevels || []);
    if (level && !(staff.assignedLevels || []).includes(level)) return [];
    const { data, error } = await supabaseAdmin
      .from('users').select('*').eq('role', 'STUDENT').eq('status', 'APPROVED')
      .eq('pending_reassignment', false).eq('assigned_school_id', staff.assignedSchoolId).in('level', levels);
    if (error) throw new Error(error.message);
    return (data || []).map(mapUser);
  },

  async createPresentationAssessment(data: { level: StudyLevel; title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean; adminId: string }): Promise<PresentationAssessment> {
    const itemTotal = data.items.reduce((total, item) => total + item.maximumMark, 0);
    if (itemTotal !== data.totalMaximumMark) throw new Error(`Assessment items total ${itemTotal} must equal ${data.totalMaximumMark}.`);
    const now = new Date().toISOString();
    if (data.active) await supabaseAdmin.from('presentation_assessments').update({ active: false }).eq('level', data.level);
    const { data: row, error } = await supabaseAdmin.from('presentation_assessments').insert({ id: `assessment-${randomUUID()}`, level: data.level, title: data.title.trim(), total_maximum_mark: data.totalMaximumMark, items: data.items, active: data.active, created_by: data.adminId, created_at: now, updated_at: now }).select().single();
    if (error || !row) throw new Error(error?.message || 'Failed to save assessment.');
    return { id: row.id, level: row.level, title: row.title, totalMaximumMark: Number(row.total_maximum_mark), items: row.items || [], active: row.active, createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by };
  },

  async updatePresentationAssessment(assessmentId: string, data: { title: string; totalMaximumMark: number; items: PresentationAssessmentItem[]; active: boolean }): Promise<PresentationAssessment> {
    const itemTotal = data.items.reduce((total, item) => total + item.maximumMark, 0);
    if (itemTotal !== data.totalMaximumMark) throw new Error(`Assessment items total ${itemTotal} must equal ${data.totalMaximumMark}.`);
    const { data: existing, error: lookupError } = await supabaseAdmin.from('presentation_assessments').select('*').eq('id', assessmentId).single();
    if (lookupError || !existing) throw new Error(lookupError?.message || 'Presentation assessment not found.');
    if (data.active) await supabaseAdmin.from('presentation_assessments').update({ active: false }).eq('level', existing.level).neq('id', assessmentId);
    const now = new Date().toISOString();
    const { data: row, error } = await supabaseAdmin.from('presentation_assessments').update({ title: data.title.trim(), total_maximum_mark: data.totalMaximumMark, items: data.items, active: data.active, updated_at: now }).eq('id', assessmentId).select().single();
    if (error || !row) throw new Error(error?.message || 'Failed to update assessment.');
    return { id: row.id, level: row.level, title: row.title, totalMaximumMark: Number(row.total_maximum_mark), items: row.items || [], active: row.active, createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by };
  },

  async getPresentationAssessments(activeOnly = false): Promise<PresentationAssessment[]> {
    let query = supabaseAdmin.from('presentation_assessments').select('*').order('level').order('updated_at', { ascending: false });
    if (activeOnly) query = query.eq('active', true);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const existingLevels = new Set((data || []).map(row => Number(row.level)));
    const missingLevels = [100, 200, 300, 400].filter(level => !existingLevels.has(level));
    if (missingLevels.length > 0) {
      const { data: admin } = await supabaseAdmin.from('users').select('id').eq('role', 'ADMIN').order('created_at', { ascending: true }).limit(1).maybeSingle();
      if (admin?.id) {
        const now = new Date().toISOString();
        const items = [
          { id: 'heading-introduction', title: 'A. HEADING & INTRODUCTION', maximumMark: 2, order: 1 },
          { id: 'clarity', title: 'B. CLARITY', maximumMark: 8, order: 2 },
          { id: 'cohesion', title: 'C. COHESION', maximumMark: 10, order: 3 },
          { id: 'organization', title: 'D. ORGANIZATION', maximumMark: 10, order: 4 }
        ];
        await supabaseAdmin.from('presentation_assessments').upsert(missingLevels.map(level => ({
          id: `assessment-official-${level}`,
          level,
          title: 'OFFICIAL FOSCO FINAL PRESENTATION RUBRIC',
          total_maximum_mark: 30,
          items,
          active: true,
          created_by: admin.id,
          created_at: now,
          updated_at: now
        })));
        const retryQuery = supabaseAdmin.from('presentation_assessments').select('*').order('level').order('updated_at', { ascending: false });
        const retry = activeOnly ? await retryQuery.eq('active', true) : await retryQuery;
        if (!retry.error && retry.data) return retry.data.map(row => ({ id: row.id, level: row.level, title: row.title, totalMaximumMark: Number(row.total_maximum_mark), items: row.items || [], active: row.active, createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by }));
      }
    }
    return (data || []).map(row => ({ id: row.id, level: row.level, title: row.title, totalMaximumMark: Number(row.total_maximum_mark), items: row.items || [], active: row.active, createdAt: row.created_at, updatedAt: row.updated_at, createdBy: row.created_by }));
  },

  async deletePresentationAssessment(assessmentId: string): Promise<boolean> {
    const { data: existing, error: lookupError } = await supabaseAdmin.from('presentation_assessments').select('id').eq('id', assessmentId).maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (!existing) return false;
    const { error: resultsError } = await supabaseAdmin.from('presentation_results').delete().eq('assessment_id', assessmentId);
    if (resultsError) throw new Error(resultsError.message);
    const { error } = await supabaseAdmin.from('presentation_assessments').delete().eq('id', assessmentId);
    if (error) throw new Error(error.message);
    return true;
  },

  async getPresentationResults(filters?: { studentId?: string; schoolId?: string; level?: StudyLevel; staffId?: string; assessmentId?: string }): Promise<PresentationResult[]> {
    const { data, error } = await supabaseAdmin.from('presentation_results').select('*');
    if (error) throw new Error(error.message);
    const rows = data || [];
    return rows.filter(row => {
      if (filters?.studentId && row.student_id !== filters.studentId) return false;
      if (filters?.schoolId && row.school_id !== filters.schoolId) return false;
      if (filters?.level && Number(row.level) !== Number(filters.level)) return false;
      if (filters?.staffId && row.staff_id !== filters.staffId) return false;
      if (filters?.assessmentId && row.assessment_id !== filters.assessmentId) return false;
      return true;
    }).map(row => ({
      id: row.id,
      studentId: row.student_id,
      staffId: row.staff_id,
      schoolId: row.school_id,
      level: Number(row.level) as StudyLevel,
      assessmentId: row.assessment_id,
      itemMarks: row.item_marks || {},
      totalMark: Number(row.total_mark),
      maximumMark: Number(row.maximum_mark),
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at
    }));
  },

  async submitPresentationResult(data: { studentId: string; staffId: string; assessmentId: string; itemMarks: Record<string, number> }): Promise<PresentationResult> {
    const staff = await this.getUserById(data.staffId);
    const student = await this.getUserById(data.studentId);
    const assessments = await this.getPresentationAssessments(true);
    const assessment = assessments.find(item => item.id === data.assessmentId);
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
    const row = { id: `result-${randomUUID()}`, student_id: student.id, staff_id: staff.id, school_id: student.assignedSchoolId, level: student.level, assessment_id: assessment.id, item_marks: data.itemMarks, total_mark: total, maximum_mark: assessment.totalMaximumMark, submitted_at: now, updated_at: now };
    const { data: saved, error } = await supabaseAdmin.from('presentation_results').upsert(row, { onConflict: 'student_id,assessment_id' }).select().single();
    if (error || !saved) throw new Error(error?.message || 'Failed to save presentation result.');
    return { id: saved.id, studentId: saved.student_id, staffId: saved.staff_id, schoolId: saved.school_id, level: saved.level, assessmentId: saved.assessment_id, itemMarks: saved.item_marks || {}, totalMark: Number(saved.total_mark), maximumMark: Number(saved.maximum_mark), submittedAt: saved.submitted_at, updatedAt: saved.updated_at };
  },

  async updatePresentationResult(resultId: string, data: { staffId?: string; itemMarks: Record<string, number> }): Promise<PresentationResult> {
    const { data: existing, error: fetchError } = await supabaseAdmin.from('presentation_results').select('*').eq('id', resultId).maybeSingle();
    if (fetchError || !existing) throw new Error('Presentation result not found.');

    const current = {
      id: existing.id,
      studentId: existing.student_id,
      staffId: existing.staff_id,
      schoolId: existing.school_id,
      level: Number(existing.level) as StudyLevel,
      assessmentId: existing.assessment_id,
      itemMarks: existing.item_marks || {},
      totalMark: Number(existing.total_mark),
      maximumMark: Number(existing.maximum_mark),
      submittedAt: existing.submitted_at,
      updatedAt: existing.updated_at
    } satisfies PresentationResult;

    const assessment = (await this.getPresentationAssessments(true)).find(item => item.id === current.assessmentId);
    if (!assessment) throw new Error('Assessment no longer exists or is inactive.');

    let total = 0;
    for (const item of assessment.items) {
      const rawMark = data.itemMarks[item.id];
      if (rawMark === undefined || rawMark === null) throw new Error(`Enter a mark for ${item.title}.`);
      const mark = Number(rawMark);
      if (!Number.isFinite(mark) || mark < 0) throw new Error(`Enter a valid mark for ${item.title}.`);
      if (mark > item.maximumMark) throw new Error(`Mark for ${item.title} cannot exceed ${item.maximumMark}.`);
      total += mark;
    }

    const staffId = data.staffId || current.staffId;
    const staff = await this.getUserById(staffId);
    if (staff && ['STAFF', 'SUPERVISOR'].includes(staff.role) && staff.active !== false) {
      const student = await this.getUserById(current.studentId);
      if (!student || student.status !== 'APPROVED' || student.pendingReassignment || !student.level || student.assignedSchoolId !== staff.assignedSchoolId || !(staff.assignedLevels || []).includes(student.level)) {
        throw new Error('Staff is not authorized to correct this result.');
      }
    }

    const now = new Date().toISOString();
    const row = { staff_id: staffId, item_marks: data.itemMarks, total_mark: total, maximum_mark: assessment.totalMaximumMark, updated_at: now };
    const { data: saved, error } = await supabaseAdmin.from('presentation_results').update(row).eq('id', resultId).select().single();
    if (error || !saved) throw new Error(error?.message || 'Failed to update presentation result.');
    return { id: saved.id, studentId: saved.student_id, staffId: saved.staff_id, schoolId: saved.school_id, level: saved.level, assessmentId: saved.assessment_id, itemMarks: saved.item_marks || {}, totalMark: Number(saved.total_mark), maximumMark: Number(saved.maximum_mark), submittedAt: saved.submitted_at, updatedAt: saved.updated_at };
  },

async registerStudent(data: {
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
  }): Promise<{ user: User; studentId: string }> {
    const cleanIndexNumber = normalizeIndexNumber(data.indexNumber);
    const cleanEmail = data.email.trim().toLowerCase();
    const indexNumberOptional = data.semester === 'First' && data.level === 100;
    if (!cleanIndexNumber && !indexNumberOptional) {
      throw new Error('Enter an Index Number in the format FSCE/JHS/25/0023 or FSCE/PRI/25/0023.');
    }

    if (data.requestId) {
      const { data: existingRequest } = await supabaseAdmin.from('users').select('*').eq('registration_request_id', data.requestId).maybeSingle();
      if (existingRequest) return { user: mapUser(existingRequest), studentId: existingRequest.student_id };
    }

   
    const { data: existingIndex } = cleanIndexNumber
      ? await supabaseAdmin
        .from('users')
        .select('id')
        .eq('index_number', cleanIndexNumber)
        .maybeSingle()
      : { data: null };

    if (existingIndex) {
      throw new Error('This index number is already registered.');
    }

    const { data: existingEmail } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingEmail) {
      throw new Error('Registration could not be completed with these details. Please sign in or try again.');
    }

    const { data: nextNum, error: seqError } = await supabaseAdmin.rpc('get_next_student_number');
    let allocatedNumber = Number(nextNum);
    if (seqError || !Number.isInteger(allocatedNumber) || allocatedNumber < 1) {
      console.error('Student ID sequence RPC failed:', seqError?.message || 'Invalid sequence value');
      const { data: existingStudents, error: idQueryError } = await supabaseAdmin
        .from('users')
        .select('student_id')
        .like('student_id', 'STS/2026/%');

      if (idQueryError) {
        throw new Error('Failed to allocate Student ID. Please try again.');
      }

      const highestExistingNumber = (existingStudents || []).reduce((highest, student) => {
        const match = /^STS\/2026\/(\d+)$/.exec(student.student_id || '');
        return match ? Math.max(highest, Number(match[1])) : highest;
      }, 0);
      allocatedNumber = highestExistingNumber + 1;
    }

    const studentNumStr = String(allocatedNumber).padStart(4, '0');
    const studentId = `STS/2026/${studentNumStr}`;

    // Create Supabase Auth user (pending approval)
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        firstName: data.firstName,
        lastName: data.lastName,
        role: 'STUDENT'
      }
    });

    if (authError) {
      console.error('Supabase student auth creation failed:', authError.message);
      throw new Error('Registration could not be completed with these details. Please check them or try signing in.');
    }
    if (!authUser?.user) {
      throw new Error('Failed to create auth account.');
    }

const userId = authUser.user.id;

    // Look up department / programme names
    const dept = (await this.getDepartments()).find(d => d.id === data.departmentId);
    const prog = (await this.getProgrammes()).find(p => p.id === data.programmeId);
    const deptName = dept ? dept.name : 'General';
    const progName = prog ? prog.name : 'General';

    // Ensure the referenced department & programme rows exist in the DB so the
    // foreign key constraint (users_department_id_fkey / users_programme_id_fkey)
    // never fails. If the reference data hasn't been seeded yet, we upsert the
    // row on the fly. This makes registration robust against an unseeded seed.
    if (data.departmentId) {
      await supabaseAdmin
        .from('departments')
        .upsert(
          { id: data.departmentId, name: deptName, code: dept ? dept.code : 'GEN' },
          { onConflict: 'id' }
        );
    }
    if (data.programmeId) {
      await supabaseAdmin
        .from('programmes')
        .upsert(
          {
            id: data.programmeId,
            department_id: data.departmentId || null,
            name: progName,
            code: prog ? prog.code : 'GEN'
          },
          { onConflict: 'id' }
        );
    }

const userRow = {
      id: userId,
      auth_id: userId,
      email: cleanEmail,
      phone: data.phone,
      role: 'STUDENT',
      first_name: data.firstName,
      middle_name: data.middleName || '',
      last_name: data.lastName,
      student_id: studentId,
      index_number: cleanIndexNumber,
      department_id: data.departmentId,
      department_name: dept ? dept.name : 'General',
      programme_id: data.programmeId,
      programme_name: prog ? prog.name : 'General',
      gender: data.gender,
      date_of_birth: data.dateOfBirth,
      semester: data.semester || null,
      level: data.level || null,
      status: 'PENDING APPROVAL',
      profile_photo_url: data.profilePhotoUrl,
      registration_request_id: data.requestId || null,
      created_at: new Date().toISOString()
    };

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('users')
      .insert(userRow)
      .select()
      .single();

    if (insertError) {
      // Roll back auth user on profile insert failure
      await supabaseAdmin.auth.admin.deleteUser(userId);
      const indexNumberConflict = insertError.code === '23505'
        && /index_number/i.test(`${insertError.message || ''} ${insertError.details || ''}`);
      if (indexNumberConflict) throw new Error('This index number is already registered.');
      throw new Error('Failed to create student profile. Please try again.');
    }

    // Audit log
    await addAuditLog({
      userId,
      userName: `${data.firstName} ${data.lastName}`,
      userRole: 'STUDENT',
      action: 'REGISTRATION_SUBMITTED',
      details: `Student registered with Student ID ${studentId}. Pending approval.`
    });

    // Notification
    await addNotification({
      userId,
      title: 'Registration Submitted',
      message: 'Your registration is awaiting administrator approval. You will receive access once approved.',
      type: 'APPROVAL'
    });

    return { user: mapUser(inserted), studentId };
  },

  async loginUser(identifier: string, passwordStr: string): Promise<{ user: User; token: string } | null> {
    const cleanIdentifier = identifier.trim();
    let email = cleanIdentifier.toLowerCase();
    const normalizedIndexNumber = normalizeIndexNumber(cleanIdentifier);

    // Admin shortcut ('admin' → admin@sts.edu)
    if (email === 'admin' || email === 'admin@sts.edu') {
      email = 'admin@sts.edu';
    }

    // Resolve non-email identifiers server-side without exposing identity mappings.
    // A failed lookup is a service problem, not a wrong password: retry once, then report it.
    if (!email.includes('@')) {
      let resolved = false;
      for (let attempt = 0; attempt < 2 && !resolved; attempt++) {
        if (attempt > 0) await delay(400);
        const lookup = supabaseAdmin.from('users').select('email');
        const { data: accounts, error: lookupError } = normalizedIndexNumber
          ? await lookup.ilike('index_number', normalizedIndexNumber).limit(2)
          : await lookup.eq('phone', cleanIdentifier).limit(2);
        if (lookupError) {
          console.error('Login identifier lookup failed:', lookupError.message);
          continue;
        }
        resolved = true;
        if (accounts && accounts.length > 1) {
          console.error('Login identifier matches more than one account; refusing to guess.');
          return null;
        }
        if (!accounts?.[0]?.email) return null;
        email = accounts[0].email;
      }
      if (!resolved) throw authUnavailable();
    }

    // Each sign-in gets its own auth client: a shared client serialises
    // concurrent sign-ins behind one session lock and they time out under load.
    let session: { access_token: string; user: { id: string } } | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await delay(400);
      const { data, error } = await createIsolatedAuthClient().auth.signInWithPassword({
        email,
        password: passwordStr
      });
      if (!error && data.session) {
        session = data.session;
        break;
      }
      if (error) {
        const code = (error as { code?: string }).code;
        if (error.status === 429 || code === 'over_request_rate_limit') {
          throw new AuthServiceError('Too many sign-in attempts. Please wait a few minutes and try again.', 429, 'RATE_LIMITED');
        }
        if (code === 'email_not_confirmed') {
          throw new AuthServiceError('This account has not been activated yet. Check your email or contact the STS coordinator.', 403, 'ACCOUNT_NOT_CONFIRMED');
        }
        if (isTransientAuthFailure(error)) {
          console.error('Sign-in request failed (transient):', error.message);
          if (attempt === 1) throw authUnavailable();
          continue;
        }
      }
      // Invalid credentials (or no session returned): a genuine rejection.
      return null;
    }
    if (!session) throw authUnavailable();

    const authUserId = session.user.id;

    let { data: profile, error: profileError } = await supabaseAdmin
      .from('users')
      .select('*')
      .or(`id.eq.${authUserId},auth_id.eq.${authUserId}`)
      .maybeSingle();

    // Older production schemas do not have auth_id. Fall back to the primary
    // key so existing deployments remain usable while migration is pending.
    if (profileError?.message.includes('auth_id')) {
      const fallback = await supabaseAdmin.from('users').select('*').eq('id', authUserId).maybeSingle();
      profile = fallback.data;
      profileError = fallback.error;
    }

    if (profileError) {
      console.error('Profile lookup after sign-in failed:', profileError.message);
      throw authUnavailable();
    }
    if (!profile) {
      throw new AuthServiceError('Your sign-in worked, but no STS profile is linked to this account. Contact the STS coordinator.', 403, 'PROFILE_MISSING');
    }

    const user = await attachAssignedSupervisors(mapUser(profile));
    const token = session.access_token;

    // The audit trail must never turn a successful sign-in into a failure.
    try {
      await addAuditLog({
        userId: user.id,
        userName: `${user.firstName} ${user.lastName}`,
        userRole: user.role,
        action: 'USER_LOGIN',
        details: `Successful login as ${user.role}`
      });
    } catch (auditError: any) {
      console.error('Login audit log failed:', auditError?.message || auditError);
    }

    return { user, token };
  },

  async getUserById(id: string): Promise<User | undefined> {
    const { data: profile, error } = await supabaseAdmin.from('users').select('*').eq('id', id).maybeSingle();
    if (error) return undefined;
    if (profile) return mapUser(profile);

    const { data: authProfile, error: authError } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('auth_id', id)
      .maybeSingle();
    if (authError || !authProfile) return undefined;
    return mapUser(authProfile);
  },

  async getStudentSupervisors(student: User): Promise<Array<{ id: string; name: string; phone?: string }>> {
    if (student.role !== 'STUDENT' || !student.assignedSchoolId || !student.level) return [];
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('id, first_name, last_name, phone')
      .in('role', ['STAFF', 'SUPERVISOR'])
      .eq('active', true)
      .eq('assigned_school_id', student.assignedSchoolId)
      .contains('assigned_levels', [student.level])
      .order('first_name', { ascending: true })
      .order('last_name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map(supervisor => ({
      id: supervisor.id,
      name: `${supervisor.first_name || ''} ${supervisor.last_name || ''}`.trim(),
      phone: supervisor.phone || undefined
    }));
  },

  async getStudentLinkLecturers(student: User): Promise<Array<{ id: string; name: string; phone?: string }>> {
    if (student.role !== 'STUDENT' || !student.assignedSchoolId || !student.level) return [];
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('id, first_name, last_name, phone')
      .eq('role', 'LECTURER')
      .eq('active', true)
      .eq('assigned_school_id', student.assignedSchoolId)
      .contains('assigned_levels', [student.level])
      .order('first_name', { ascending: true })
      .order('last_name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map(lecturer => ({
      id: lecturer.id,
      name: `${lecturer.first_name || ''} ${lecturer.last_name || ''}`.trim(),
      phone: lecturer.phone || undefined
    }));
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const user = await this.getUserById(userId);
    if (!user) return { success: false, message: 'User not found.' };
    const verified = await this.loginUser(user.email, currentPassword);
    if (!verified) return { success: false, message: 'Current password is incorrect.' };
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: newPassword });
    if (error) return { success: false, message: error.message || 'Password change failed.' };
    const { error: profileError } = await supabaseAdmin.from('users').update({
      must_change_password: false,
      password_changed_at: new Date().toISOString()
    }).or(`id.eq.${userId},auth_id.eq.${userId}`);
    if (profileError?.message?.includes('must_change_password') || profileError?.message?.includes('password_changed_at')) {
      console.warn('Password metadata columns are pending migration:', profileError.message);
    } else if (profileError) {
      console.error('Failed to update password metadata:', profileError.message);
    }
    return { success: true, message: 'Password changed successfully.' };
  },

async getAllStudents(): Promise<User[]> {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('role', 'STUDENT')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return deduplicateStudents((data || []).map(mapUser));
  },

async getAllUsers(): Promise<User[]> {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return deduplicateStudents((data || []).map(mapUser));
  },

async deleteUser(userId: string, adminName = 'Administrator'): Promise<{ success: boolean; message: string }> {
    // Load the target user first so we can guard against deleting the main admin.
    const user = await this.getUserById(userId);
    if (!user) {
      return { success: false, message: 'User not found.' };
    }

    // Prevent deleting the primary system administrator account.
    if (user.email && user.email.toLowerCase() === 'admin@sts.edu') {
      return { success: false, message: 'The primary system administrator account cannot be deleted.' };
    }

    const name = `${user.firstName} ${user.middleName || ''} ${user.lastName}`.trim();

    // Capture the school the student was assigned to (to refresh its count later).
    const prevAssignedSchoolId = user.assignedSchoolId;

    // Fetch the raw row to get the linked Supabase Auth id (auth_id).
    let authUserId: string | null = null;
    const { data: rawRow } = await supabaseAdmin
      .from('users')
      .select('auth_id')
      .eq('id', userId)
      .maybeSingle();
    authUserId = rawRow?.auth_id || null;

    // Remove staff/lecturer dependent records before hard deletion.
    await supabaseAdmin.from('weekly_report_assessments').delete().eq('supervisor_id', userId);
    await supabaseAdmin.from('supervisor_assessment_submissions').delete().eq('supervisor_id', userId);
    await supabaseAdmin.from('supervisor_assessment_audit').delete().eq('actor_id', userId);
    await supabaseAdmin.from('presentation_results').delete().eq('staff_id', userId);
    await supabaseAdmin.from('users').update({ promoted_by_id: null }).eq('promoted_by_id', userId);

    // Delete dependent records first (respect FK constraints).
    await supabaseAdmin.from('attendance_records').delete().eq('student_id', userId);
    await supabaseAdmin.from('student_assignments').delete().eq('student_id', userId);
    await supabaseAdmin.from('class_members').delete().eq('student_id', userId);
    await supabaseAdmin.from('notifications').delete().eq('user_id', userId);

    // Delete the users profile row.
    const { error: profileError } = await supabaseAdmin.from('users').delete().eq('id', userId);
    if (profileError) {
      return { success: false, message: `Failed to delete user profile: ${profileError.message}` };
    }

    // Delete the underlying Supabase Auth user (if linked).
    const authIdToDelete = authUserId || userId;
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(authIdToDelete);
    if (authError) {
      console.error('deleteUser auth delete error:', authError.message);
    }

    // Refresh the previous school's student_count.
    if (prevAssignedSchoolId) {
      const { count } = await supabaseAdmin
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('assigned_school_id', prevAssignedSchoolId)
        .eq('role', 'STUDENT');
      await supabaseAdmin
        .from('schools')
        .update({ student_count: count || 0 })
        .eq('id', prevAssignedSchoolId);
    }

    // Audit trail.
    await addAuditLog({
      userName: adminName,
      userRole: 'ADMIN',
      action: 'USER_DELETED',
      details: `Deleted ${user.role} account "${name}" (${user.studentId || user.email})`
    });

    return { success: true, message: `${name} (${user.role}) has been permanently deleted.` };
  },

  async updateStudentStatus(studentUserId: string, status: StudentStatus, adminName = 'Administrator'): Promise<User | null> {
    const { data, error } = await supabaseAdmin
      .from('users')
      .update({ status })
      .eq('id', studentUserId)
      .select()
      .single();

    if (error || !data) return null;

    const user = mapUser(data);

    await addAuditLog({
      userId: user.id,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: 'STUDENT',
      action: `STATUS_UPDATED_${status}`,
      details: `Student status set to ${status} by ${adminName}`
    });

    await addNotification({
      userId: user.id,
      title: `Account Status: ${status}`,
      message: status === 'APPROVED'
        ? 'Congratulations! Your account has been approved. You now have full access to the STS Management System.'
        : `Your account status has been updated to ${status}. Please contact system support if you have questions.`,
      type: 'APPROVAL'
    });

    if (user.role === 'STUDENT' && user.assignedSchoolId && user.level) {
      const { data: supervisor } = await supabaseAdmin.from('users').select('first_name, last_name').eq('role', 'STAFF').eq('assigned_school_id', user.assignedSchoolId).contains('assigned_levels', [user.level]).limit(1).maybeSingle();
      user.assignedSupervisorName = supervisor ? `${supervisor.first_name || ''} ${supervisor.last_name || ''}`.trim() : undefined;
    }
    return user;
  },

  // --- SCHOOL MANAGEMENT ---
  async getAllSchools(): Promise<School[]> {
    const { data, error } = await supabaseAdmin.from('schools').select('*');
    if (error) throw new Error(error.message);
    return (data || []).map(mapSchool);
  },

  async getSchoolById(id: string): Promise<School | undefined> {
    const { data, error } = await supabaseAdmin.from('schools').select('*').eq('id', id).maybeSingle();
    if (error || !data) return undefined;
    return mapSchool(data);
  },

  async createSchool(data: {
    name: string;
    district?: string;
    departmentId: string;
    latitude: number;
    longitude: number;
    attendanceRadiusMeters: number;
  }): Promise<School> {
    const schoolId = `sch-${Date.now()}`;
    const dept = (await this.getDepartments()).find(d => d.id === data.departmentId);
    const codeClean = (dept?.code || 'GEN').toUpperCase();
    const qrToken = `STS-SCH-${codeClean}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data: inserted, error } = await supabaseAdmin
      .from('schools')
      .insert({
        id: schoolId,
        name: data.name,
        district: data.district,
        department_id: data.departmentId,
        department_name: dept ? dept.name : 'General',
        latitude: data.latitude,
        longitude: data.longitude,
        attendance_radius_meters: data.attendanceRadiusMeters,
        qr_code_token: qrToken,
        status: 'ACTIVE',
        created_at: new Date().toISOString(),
        student_count: 0
      })
      .select()
      .single();

    if (error) throw new Error(error?.message || 'Semester creation is disabled.');

    await addAuditLog({
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'CREATE_SCHOOL',
      details: `Created school "${data.name}" with QR Code Token ${qrToken}`
    });

    return mapSchool(inserted);
  },

  async updateSchool(id: string, updates: Partial<School>): Promise<School | null> {
    const allowed: Record<string, any> = {};
    if (updates.name !== undefined) allowed.name = updates.name;
    if (updates.district !== undefined) allowed.district = updates.district;
    if (updates.latitude !== undefined) allowed.latitude = updates.latitude;
    if (updates.longitude !== undefined) allowed.longitude = updates.longitude;
    if (updates.attendanceRadiusMeters !== undefined) allowed.attendance_radius_meters = updates.attendanceRadiusMeters;
    if (updates.departmentId !== undefined) allowed.department_id = updates.departmentId;
    if (updates.status !== undefined) allowed.status = updates.status;
    if (updates.imagePath !== undefined) allowed.image_path = updates.imagePath;

    const { data, error } = await supabaseAdmin
      .from('schools')
      .update(allowed)
      .eq('id', id)
      .select()
      .single();

    if (error || !data) return null;
    return mapSchool(data);
  },

  async deleteSchool(id: string): Promise<boolean> {
    const { data: school } = await supabaseAdmin.from('schools').select('*').eq('id', id).maybeSingle();
    if (!school) return false;

    // Clear student assignments
    await supabaseAdmin
      .from('users')
      .update({ assigned_school_id: null, assigned_school_name: null })
      .eq('assigned_school_id', id);

    const { error } = await supabaseAdmin.from('schools').delete().eq('id', id);
    if (error) return false;

    await addAuditLog({
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'DELETE_SCHOOL',
      details: `Deleted school out-post "${school.name}"`
    });

    return true;
  },

  async assignStudentToSchool(studentUserId: string, schoolId: string, adminName = 'Administrator'): Promise<boolean> {
    const student = await this.getUserById(studentUserId);
    const school = await this.getSchoolById(schoolId);

    if (!student || student.role !== 'STUDENT' || !student.level || !school || school.status !== 'ACTIVE') return false;

    const { error: updateError } = await supabaseAdmin
      .from('users')
      .update(buildStudentSchoolAssignmentUpdate({
        assignedSchoolId: school.id,
        assignedSchoolName: school.name,
        pendingReassignment: false
      }))
      .eq('id', studentUserId);

    if (updateError) return false;

    const assignment = {
      id: `asgn-${Date.now()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      school_id: school.id,
      school_name: school.name,
      level: student.level,
      department_name: student.departmentName || 'General',
      programme_name: student.programmeName || 'General',
      assigned_date: new Date().toISOString(),
      assigned_by: adminName
    };

    const { error: assignmentError } = await supabaseAdmin.from('student_assignments').insert(assignment);
    if (assignmentError) throw new Error(`School was assigned but assignment history could not be saved: ${assignmentError.message}`);

    const { count } = await supabaseAdmin
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('assigned_school_id', school.id)
      .eq('role', 'STUDENT');

    await supabaseAdmin
      .from('schools')
      .update({ student_count: count || 0 })
      .eq('id', school.id);

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ASSIGN_SCHOOL',
      details: `Assigned permanently to school "${school.name}"`
    });

await addNotification({
      userId: student.id,
      title: 'School Assigned',
      message: `You have been assigned to ${school.name} for your STS Out Programme attendance.`,
      type: 'ASSIGNMENT'
    });

    if (student.level && student.semester) {
      await this.addClassMember(studentUserId, schoolId, student.level, student.semester, adminName);
    }

    return true;
  },

  async unassignStudentFromSchool(studentUserId: string, adminName = 'Administrator'): Promise<boolean> {
    const student = await this.getUserById(studentUserId);
    if (!student || student.role !== 'STUDENT') return false;
    const { error } = await supabaseAdmin.from('users').update({
      assigned_school_id: null,
      assigned_school_name: null,
      pending_reassignment: false
    }).eq('id', studentUserId);
    if (error) return false;
    await supabaseAdmin.from('student_assignments').delete().eq('student_id', studentUserId);
    await addAuditLog({ userId: student.id, userName: `${student.firstName} ${student.lastName}`, userRole: 'STUDENT', action: 'UNASSIGN_SCHOOL', details: `Unassigned by ${adminName}` });
    return true;
  },

  async approveStudentAndAssignSchool(studentUserId: string, schoolId: string, adminName = 'Administrator'): Promise<{ success: boolean; message: string; user?: User }> {
    const student = await this.getUserById(studentUserId);
    const school = await this.getSchoolById(schoolId);

    if (!student || student.role !== 'STUDENT' || !student.level) {
      return { success: false, message: 'Student not found.' };
    }
    if (!school || school.status !== 'ACTIVE') {
      return { success: false, message: 'Assigned school not found. Please select a valid school.' };
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('users')
      .update(buildStudentSchoolAssignmentUpdate({
        assignedSchoolId: school.id,
        assignedSchoolName: school.name,
        pendingReassignment: false,
        status: 'APPROVED'
      }))
      .eq('id', studentUserId)
      .select()
      .single();

    if (updateError || !updated) {
      return { success: false, message: updateError?.message || 'Failed to approve and assign the student.' };
    }

    const user = mapUser(updated);

    await supabaseAdmin.from('student_assignments').insert({
      id: `asgn-${Date.now()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      school_id: school.id,
      school_name: school.name,
      level: student.level,
      department_name: student.departmentName || 'General',
      programme_name: student.programmeName || 'General',
      assigned_date: new Date().toISOString(),
      assigned_by: adminName
    });

    const { count } = await supabaseAdmin
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('assigned_school_id', school.id)
      .eq('role', 'STUDENT');

    await supabaseAdmin
      .from('schools')
      .update({ student_count: count || 0 })
      .eq('id', school.id);

    if (student.level && student.semester) {
      await this.addClassMember(studentUserId, schoolId, student.level, student.semester, adminName);
    }

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'APPROVED_AND_ASSIGNED',
      details: `Student approved and assigned permanently to school "${school.name}" by ${adminName}`
    });

    await addNotification({
      userId: student.id,
      title: 'Account Approved + School Assigned',
      message: `Congratulations! Your account has been approved and you have been assigned to ${school.name} for your STS Out Programme attendance.`,
      type: 'APPROVAL'
    });

    return { success: true, message: `${student.firstName} ${student.lastName} approved and assigned to ${school.name}.`, user };
  },

  calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    return calculateDistanceMeters(lat1, lon1, lat2, lon2);
  },

  async recordAttendance(data: {
    studentUserId: string;
    scannedQrCode: string;
    latitude: number;
    longitude: number;
    livenessVerified: boolean;
    faceDetected?: boolean;
    faceMatchScore?: number;
    selfiePhotoUrl?: string;
  }): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    const student = await this.getUserById(data.studentUserId);
    if (!student) {
      return { success: false, message: 'Student account not found.' };
    }

    if (student.status !== 'APPROVED' || student.pendingReassignment || !student.level) {
      return { success: false, message: 'Your account is pending approval or inactive.' };
    }

    if (!student.assignedSchoolId) {
      return { success: false, message: 'You have not been assigned to an STS Out Programme School yet.' };
    }

const assignedSchool = await this.getSchoolById(student.assignedSchoolId);
    if (!assignedSchool) {
      return { success: false, message: 'Assigned school record not found.' };
    }
    const windowStatus = await this.getCheckinWindowStatus(student.level);
    const targetWeek = windowStatus.activeWeek || 1;
    const settings = windowStatus.settings;

    if (settings && settings.isUnlocked === false) {
      return { success: false, message: `Week ${targetWeek} is locked and unavailable for attendance.` };
    }

    const { data: activeSessionRows } = await supabaseAdmin
      .from('attendance_records')
      .select('id, status, week_number, check_out_timestamp, date')
      .eq('student_id', student.id)
      .in('status', ['INCOMPLETE', 'CHECKED_IN'])
      .is('check_out_timestamp', null);

    const activeSession = (activeSessionRows || []).find((record: any) =>
      Number(record.week_number) === targetWeek ||
      (!record.week_number && record.date === windowStatus.scheduledDate)
    );

    if (activeSession) {
      return {
        success: false,
        message: `You already checked in for Week ${activeSession.week_number || targetWeek}. Please finish your ongoing check-out before another check-in can be recorded.`
      };
    }

    if (!windowStatus.open) {
      if (windowStatus.state === 'CLOSED' && settings && settings.enabled) {
        await this.autoMarkAbsentForEligibleStudents(settings, windowStatus);
      }
      return { success: false, message: windowStatus.message };
    }

    const nowMs = Date.now();
    const windowEndMs = Date.parse(windowStatus.checkInEndsAt);
    if (settings && settings.enabled && nowMs >= windowEndMs) {
      await this.autoMarkAbsentForEligibleStudents(settings, windowStatus);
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
      await addAuditLog({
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
    const distanceMeters = calculateDistanceMeters(
      data.latitude,
      data.longitude,
      assignedSchool.latitude,
      assignedSchool.longitude
    );

    const gpsVerified = isWithinAttendanceRadius(distanceMeters, assignedSchool.attendanceRadiusMeters);

    if (!gpsVerified) {
      await addAuditLog({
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
    const { data: existingRecords } = await supabaseAdmin
      .from('attendance_records')
      .select('id, status, week_number, date')
      .eq('student_id', student.id);

    const existingForWeek = getAttendanceRecordForWeek(existingRecords || [], targetWeek);

    if (existingForWeek) {
      if (existingForWeek.status === 'ABSENT') {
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
      await addAuditLog({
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

    const record: Record<string, any> = {
      id: `att-${Date.now()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      school_id: assignedSchool.id,
      school_name: assignedSchool.name,
      week_number: targetWeek,
      date: windowStatus.scheduledDate || new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString('en-US', { hour12: false }),
      timestamp: checkInTimestamp,
      check_in_timestamp: checkInTimestamp,
      check_out_available_at: checkOutAvailableAt,
      scheduled_day: windowStatus.scheduledDay,
      scheduled_date: windowStatus.scheduledDate,
      scheduled_start_time: windowStatus.startTime,
      check_in_window_duration_seconds: windowStatus.checkInWindowDurationSeconds,
      checkout_duration_seconds: checkoutDurationSec,
      latitude: data.latitude,
      longitude: data.longitude,
      distance_meters: distanceMeters,
      gps_verified: true,
      face_match_score: faceMatchScore,
      liveness_verified: data.livenessVerified,
      selfie_photo_url: data.selfiePhotoUrl || student.profilePhotoUrl,
      status: 'INCOMPLETE',
      marks_awarded: 0
    };

    let insertedRow: any = null;

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('attendance_records')
      .insert(record)
      .select()
      .single();

    if (insertError) {
      console.warn('Attendance insert with full columns failed, retrying with core schema columns:', insertError.message);
      const coreRecord = {
        id: record.id,
        student_id: record.student_id,
        student_name: record.student_name,
        school_id: record.school_id,
        school_name: record.school_name,
        week_number: targetWeek,
        date: record.date,
        time: record.time,
        timestamp: record.timestamp,
        latitude: record.latitude,
        longitude: record.longitude,
        distance_meters: record.distance_meters,
        gps_verified: true,
        face_match_score: record.face_match_score,
        liveness_verified: record.liveness_verified,
        selfie_photo_url: record.selfie_photo_url,
        status: 'INCOMPLETE',
        marks_awarded: 0
      };

      const fallbackResult = await supabaseAdmin
        .from('attendance_records')
        .insert(coreRecord)
        .select()
        .single();

      if (fallbackResult.error) {
        console.error('Supabase attendance core insert also failed:', fallbackResult.error);
        return { success: false, message: fallbackResult.error.message || 'Failed to record attendance.' };
      }
      insertedRow = { ...fallbackResult.data, week_number: targetWeek, check_out_available_at: checkOutAvailableAt };
    } else {
      insertedRow = inserted;
    }

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ATTENDANCE_CHECK_IN_SUCCESS',
      details: `Checked in for Week ${targetWeek} at ${assignedSchool.name}. Check-out required after ${requiredDurationMinutes} mins. Face Score: ${faceMatchScore}%, GPS Distance: ${distanceMeters}m`
    });

    await addNotification({
      userId: student.id,
      title: 'Check-in Successful',
      message: `You checked in for Week ${targetWeek} at ${assignedSchool.name}. Check-out is required after ${requiredDurationMinutes} minutes before attendance becomes Complete.`,
      type: 'ATTENDANCE'
    });

    return {
      success: true,
      message: `Congratulations! You have successfully checked in for Week ${targetWeek}. Remember to check out after ${requiredDurationMinutes} minutes before leaving. Your attendance will not be marked as Complete until you check out.`,
      record: mapAttendance(insertedRow)
    };
  },

  async checkoutAttendance(data: { studentUserId: string; latitude: number; longitude: number }): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    const student = await this.getUserById(data.studentUserId);
    if (!student || student.status !== 'APPROVED' || student.pendingReassignment || !student.assignedSchoolId) {
      return { success: false, message: 'An approved student with an active school assignment is required.' };
    }

    // Find active check-in session for the student
    const { data: sessionRows } = await supabaseAdmin
      .from('attendance_records')
      .select('*')
      .eq('student_id', data.studentUserId)
      .in('status', ['INCOMPLETE', 'CHECKED_IN'])
      .is('check_out_timestamp', null)
      .order('timestamp', { ascending: false })
      .limit(1);

    let session = sessionRows?.[0];

    if (!session) {
      const { data: recoveredRows } = await supabaseAdmin
        .from('attendance_records')
        .select('*')
        .eq('student_id', data.studentUserId)
        .eq('status', 'PRESENT')
        .eq('marks_awarded', 0)
        .is('check_out_timestamp', null)
        .order('timestamp', { ascending: false })
        .limit(1);
      session = recoveredRows?.[0];
    }

    if (!session) {
      // Check if student was marked absent
      const { data: absentRows } = await supabaseAdmin
        .from('attendance_records')
        .select('id')
        .eq('student_id', data.studentUserId)
        .eq('status', 'ABSENT')
        .limit(1);

      if (absentRows && absentRows.length > 0) {
        return { success: false, message: 'ABSENT: Check-out is unavailable for this session.' };
      }
      return { success: false, message: 'No active check-in session is available for checkout.' };
    }

    if (student.assignedSchoolId !== session.school_id) {
      return { success: false, message: 'The attendance session does not match your current school assignment.' };
    }

    const school = await this.getSchoolById(session.school_id);
    if (!school) return { success: false, message: 'Assigned school record not found.' };
    if (school.latitude == null || school.longitude == null) {
      return { success: false, message: 'Check-out is unavailable because this school has no configured location.' };
    }

    const checkoutDurationSec = session.checkout_duration_seconds || ((school.requiredDurationMinutes || 60) * 60);
    const availableAt = new Date(session.check_out_available_at || (new Date(session.check_in_timestamp || session.timestamp).getTime() + checkoutDurationSec * 1000));

    if (Date.now() < availableAt.getTime()) {
      const remainingSec = Math.ceil((availableAt.getTime() - Date.now()) / 1000);
      const remainingMin = Math.ceil(remainingSec / 60);
      return {
        success: false,
        message: `Check-out is locked. You must complete your required attendance duration (${remainingMin} minute${remainingMin === 1 ? '' : 's'} remaining).`
      };
    }

    const distanceMeters = calculateDistanceMeters(data.latitude, data.longitude, school.latitude, school.longitude);
    if (!isWithinAttendanceRadius(distanceMeters, school.attendanceRadiusMeters)) {
      return { success: false, message: `Check-out unavailable. You are ${distanceMeters}m away from ${school.name}. You must be within ${school.attendanceRadiusMeters}m.` };
    }

    const marksAwarded = 1; // +1 mark awarded
    const { data: updated, error } = await supabaseAdmin
      .from('attendance_records')
      .update({
        check_out_timestamp: new Date().toISOString(),
        check_out_latitude: data.latitude,
        check_out_longitude: data.longitude,
        check_out_gps_verified: true,
        status: 'COMPLETED',
        marks_awarded: marksAwarded
      })
      .eq('id', session.id)
      .is('check_out_timestamp', null)
      .select()
      .maybeSingle();

    if (error || !updated) {
      console.error('Supabase checkout update error:', error);
      return { success: false, message: !updated && !error ? 'This attendance session has already been checked out.' : error?.message || 'The attendance session could not be checked out.' };
    }

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'ATTENDANCE_CHECK_OUT_SUCCESS',
      details: `Checked out successfully at ${school.name}. Week ${session.week_number || 1} Complete. Marks awarded: ${marksAwarded}, GPS Distance: ${distanceMeters}m`
    });

    await addNotification({
      userId: data.studentUserId,
      title: 'Attendance Complete (+1 Mark)',
      message: `Congratulations! Your Week ${session.week_number || 1} attendance check-out is complete and ${marksAwarded} mark has been awarded. Thank you!`,
      type: 'ATTENDANCE'
    });

    return {
      success: true,
      message: `Congratulations! Your attendance check-out is complete and ${marksAwarded} mark has been awarded for Week ${session.week_number || 1}. Thank you!`,
      record: mapAttendance(updated)
    };
  },

  async resetAttendance(recordId: string): Promise<boolean> {
    const { error } = await supabaseAdmin.from('attendance_records').delete().eq('id', recordId);
    return !error;
  },

  async updateAttendanceMarks(recordId: string, marksAwarded: number): Promise<AttendanceRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('attendance_records')
      .update({ marks_awarded: marksAwarded })
      .eq('id', recordId)
      .in('status', ['PRESENT', 'COMPLETED', 'CHECKED_OUT'])
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapAttendance(data) : null;
  },

  async deleteAttendance(recordId: string): Promise<boolean> {
    const { error } = await supabaseAdmin.from('attendance_records').delete().eq('id', recordId);
    return !error;
  },

  async manualOverrideAttendance(data: {
    studentUserId: string;
    status: 'PRESENT' | 'LATE' | 'REJECTED';
    overrideReason: string;
    adminUserId?: string;
    date?: string;
  }): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    const student = await this.getUserById(data.studentUserId);
    if (!student) {
      return { success: false, message: 'Student account not found.' };
    }

    const assignedSchool = student.assignedSchoolId
      ? await this.getSchoolById(student.assignedSchoolId)
      : (await this.getAllSchools())[0];

    const targetDate = data.date || new Date().toISOString().split('T')[0];

    const { data: existing } = await supabaseAdmin
      .from('attendance_records')
      .select('id')
      .eq('student_id', student.id)
      .eq('date', targetDate)
      .maybeSingle();

    const record = {
      id: existing?.id || `att-override-${Date.now()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      school_id: assignedSchool?.id || 'manual-override',
      school_name: assignedSchool?.name || 'Admin Manual Override',
      date: targetDate,
      time: new Date().toLocaleTimeString('en-US', { hour12: false }),
      timestamp: new Date().toISOString(),
      latitude: assignedSchool?.latitude || 5.6037,
      longitude: assignedSchool?.longitude || -0.187,
      distance_meters: 0,
      gps_verified: true,
      face_match_score: 99.9,
      liveness_verified: true,
      selfie_photo_url: student.profilePhotoUrl,
      status: data.status,
      marks_awarded: data.status === 'PRESENT' ? 1 : 0,
      rejection_reason: data.status === 'REJECTED' ? data.overrideReason : null
    };

    const { data: upserted, error: upsertError } = await supabaseAdmin
      .from('attendance_records')
      .upsert(record, { onConflict: 'id' })
      .select()
      .single();

    if (upsertError) {
      return { success: false, message: 'Failed to save manual attendance override.' };
    }

    await addAuditLog({
      userId: data.adminUserId || 'admin-system',
      userName: 'Administrator',
      userRole: 'ADMIN',
      action: 'ADMIN_MANUAL_ATTENDANCE_OVERRIDE',
      details: `Manual attendance override for ${student.firstName} ${student.lastName} (${student.studentId || student.indexNumber}). Status: ${data.status}. Reason: ${data.overrideReason}`
    });

    await addNotification({
      userId: student.id,
      title: `Attendance Record Corrected (${data.status})`,
      message: `An administrator manually updated your attendance status to ${data.status}. Reason: ${data.overrideReason}`,
      type: 'ATTENDANCE'
    });

    return {
      success: true,
      message: `Manual attendance successfully updated for ${student.firstName} ${student.lastName}.`,
      record: mapAttendance(upserted)
    };
  },
  async getStudentStats(studentUserId: string): Promise<StudentStats> {
    const student = await this.getUserById(studentUserId);
    const { data, error } = await supabaseAdmin
      .from('attendance_records')
      .select('*')
      .eq('student_id', studentUserId);

    if (error) throw new Error(error.message);

    const rawRecords = (data || []).map(mapAttendance);
    const activeSettings = student?.level ? await this.getCheckinSettings(student.level) : null;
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
  },

  async getAdminStats(): Promise<AdminDashboardStats> {
    const students = await this.getAllStudents();
    const totalStudents = students.length;
    const pendingApprovals = students.filter(s => s.status === 'PENDING APPROVAL').length;
    const approvedStudents = students.filter(s => s.status === 'APPROVED').length;
    const rejectedStudents = students.filter(s => s.status === 'REJECTED').length;
    const suspendedStudents = students.filter(s => s.status === 'SUSPENDED').length;

    const schools = await this.getAllSchools();
    const totalSchools = schools.length;

    const todayStr = new Date().toISOString().split('T')[0];
    const { data: todayRecords } = await supabaseAdmin
      .from('attendance_records')
      .select('id')
      .eq('date', todayStr)
      .eq('status', 'PRESENT');

    const attendanceToday = todayRecords?.length || 0;
    const { data: checkoutRecords } = await supabaseAdmin
      .from('attendance_records')
      .select('id')
      .eq('date', todayStr)
      .not('check_out_timestamp', 'is', null);
    const checkoutToday = checkoutRecords?.length || 0;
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
  },

  async getAttendanceHistory(studentUserId?: string): Promise<AttendanceRecord[]> {
    let query = supabaseAdmin.from('attendance_records').select('*');
    if (studentUserId) {
      query = query.eq('student_id', studentUserId);
    }
    const { data, error } = await query.order('timestamp', { ascending: false });
    if (error) throw new Error(error.message);
    const attendance = (data || []).map(mapAttendance);
    const unique = new Map<string, AttendanceRecord>();
    for (const record of attendance) {
      const weekKey = record.weekNumber ? `week-${record.weekNumber}` : 'legacy';
      const duplicateKey = `${record.studentId}:${record.date}:${weekKey}`;
      if (!unique.has(duplicateKey)) unique.set(duplicateKey, record);
    }
    return [...unique.values()];
  },

  async submitAttendanceOverrideRequest(data: {
    studentUserId: string;
    issue: string;
    problemDescription: string;
    latitude?: number;
    longitude?: number;
    distanceMeters?: number;
    faceAttempts?: number;
    networkIssue?: boolean;
  }): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest; cooldownSeconds?: number; submissionCount?: number }> {
    const student = await this.getUserById(data.studentUserId);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment) return { success: false, message: 'An approved, actively assigned student account is required.' };
    if (!student.assignedSchoolId) return { success: false, message: 'You must be assigned to a school before requesting a manual approval.' };
    const school = await this.getSchoolById(student.assignedSchoolId);
    if (!school) return { success: false, message: 'Assigned school could not be resolved.' };

    const request: AttendanceOverrideRequest = {
      id: `override-${randomUUID()}`,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      indexNumber: student.indexNumber,
      schoolId: school.id,
      schoolName: school.name,
      level: student.level,
      programmeName: student.programmeName,
      date: new Date().toISOString().split('T')[0],
      issue: data.issue,
      problemDescription: data.problemDescription,
      latitude: data.latitude,
      longitude: data.longitude,
      distanceMeters: data.distanceMeters,
      faceAttempts: data.faceAttempts,
      networkIssue: Boolean(data.networkIssue),
      status: 'PENDING',
      messages: [{ senderId: student.id, senderName: `${student.firstName} ${student.lastName}`, senderRole: 'STUDENT', message: data.problemDescription.trim(), createdAt: new Date().toISOString() }],
      submittedAt: new Date().toISOString()
    };

    const { error } = await supabaseAdmin.from('attendance_override_requests').insert({
        id: request.id,
        student_id: request.studentId,
        student_name: request.studentName,
        index_number: request.indexNumber,
        school_id: request.schoolId,
        school_name: request.schoolName,
        level: request.level,
        programme_name: request.programmeName,
        date: request.date,
        issue: request.issue,
        problem_description: request.problemDescription,
        latitude: request.latitude,
        longitude: request.longitude,
        distance_meters: request.distanceMeters,
        face_attempts: request.faceAttempts,
        network_issue: request.networkIssue,
        status: request.status,
        submitted_at: request.submittedAt,
        messages: request.messages
      });
    if (error) throw new Error(`Unable to save attendance concern: ${error.message}`);

    await addNotification({
      userId: student.id,
      title: 'Check-in Concern Submitted',
      message: 'Your override request is pending admin approval. You will be notified once it is reviewed.',
      type: 'APPROVAL'
    });

    const { data: admins } = await supabaseAdmin.from('users').select('id').eq('role', 'ADMIN').or('active.is.null,active.eq.true');
    for (const admin of admins || []) {
      await addNotification({ userId: admin.id, title: `Check-in concern: ${student.firstName} ${student.lastName}`, message: `${student.firstName} ${student.lastName} submitted a concern for ${school.name}.`, type: 'APPROVAL' });
    }

    return { success: true, message: 'Your concern has been submitted and is waiting for admin approval.', request, submissionCount: 1 };
  },

  async listAttendanceOverrideRequests(limit?: number, offset = 0): Promise<AttendanceOverrideRequest[]> {
    let query = supabaseAdmin.from('attendance_override_requests').select('*').order('submitted_at', { ascending: false });
    if (limit !== undefined) query = query.range(offset, offset + limit);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []).map(mapConcern);
  },

  async getStudentConcerns(studentId: string, limit?: number, offset = 0): Promise<AttendanceOverrideRequest[]> {
    let query = supabaseAdmin.from('attendance_override_requests').select('*').eq('student_id', studentId).order('submitted_at', { ascending: false });
    if (limit !== undefined) query = query.range(offset, offset + limit);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []).map(mapConcern);
  },

  async addConcernMessage(requestId: string, senderId: string, text: string): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest }> {
    const sender = await this.getUserById(senderId);
    const { data: row, error: loadError } = await supabaseAdmin.from('attendance_override_requests').select('*').eq('id', requestId).maybeSingle();
    if (loadError) throw new Error(loadError.message);
    if (!row || !sender || !['ADMIN', 'STUDENT'].includes(sender.role) || !text.trim()) return { success: false, message: 'Concern, sender, or message was not valid.' };
    if (sender.role === 'STUDENT' && row.student_id !== sender.id) return { success: false, message: 'Students can only reply to their own concerns.' };
    if (row.archived_at) return { success: false, message: 'This concern is archived.' };

    const current = mapConcern(row);
    const messages = [...(current.messages || []), { senderId: sender.id, senderName: `${sender.firstName} ${sender.lastName}`, senderRole: sender.role as 'ADMIN' | 'STUDENT', message: text.trim(), createdAt: new Date().toISOString() }];
    const status = sender.role === 'STUDENT' ? 'PENDING' : current.status;
    const { data: updated, error } = await supabaseAdmin.from('attendance_override_requests').update({
      messages,
      status,
      is_read: sender.role === 'ADMIN' ? current.isRead : false,
      admin_id: sender.role === 'ADMIN' ? sender.id : row.admin_id,
      admin_notes: sender.role === 'ADMIN' ? text.trim() : row.admin_notes
    }).eq('id', requestId).select('*').single();
    if (error || !updated) throw new Error(error?.message || 'Failed to save concern response.');

    const { data: recipients } = sender.role === 'ADMIN'
      ? await supabaseAdmin.from('users').select('id').eq('id', row.student_id)
      : await supabaseAdmin.from('users').select('id').eq('role', 'ADMIN').or('active.is.null,active.eq.true');
    for (const recipient of recipients || []) {
      await addNotification({ userId: recipient.id, title: sender.role === 'ADMIN' ? 'Admin replied to your concern' : `Student follow-up: ${row.student_name}`, message: text.trim(), type: 'APPROVAL' });
    }
    return { success: true, message: 'Concern response saved.', request: mapConcern(updated) };
  },

  async updateConcernStatus(requestId: string, adminId: string, status: AttendanceOverrideRequest['status']): Promise<{ success: boolean; message: string; request?: AttendanceOverrideRequest }> {
    const admin = await this.getUserById(adminId);
    if (!admin || admin.role !== 'ADMIN') return { success: false, message: 'Only administrators can update concern status.' };
    if (!['PENDING', 'READ', 'RESOLVED', 'ARCHIVED'].includes(status)) return { success: false, message: 'Invalid concern status.' };
    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin.from('attendance_override_requests').update({
      status,
      is_read: status !== 'PENDING',
      admin_id: admin.id,
      reviewed_at: now,
      resolved_at: status === 'RESOLVED' ? now : null,
      archived_at: status === 'ARCHIVED' ? now : null
    }).eq('id', requestId).select('*').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { success: false, message: 'Concern was not found.' };
    await addNotification({ userId: data.student_id, title: `Concern ${status.toLowerCase()}`, message: `Your concern status is now ${status.toLowerCase()}.`, type: 'APPROVAL' });
    return { success: true, message: `Concern marked ${status.toLowerCase()}.`, request: mapConcern(data) };
  },

  async approveAttendanceOverrideRequest(requestId: string, adminUserId: string): Promise<{ success: boolean; message: string; record?: AttendanceRecord }> {
    const admin = await this.getUserById(adminUserId);
    if (!admin || admin.role !== 'ADMIN') return { success: false, message: 'Only administrators can approve override requests.' };

    const { data: row, error: requestError } = await supabaseAdmin.from('attendance_override_requests').select('*').eq('id', requestId).maybeSingle();
    if (requestError) throw new Error(requestError.message);
    if (!row) return { success: false, message: 'Override request was not found.' };
    if (row.status === 'APPROVED') return { success: false, message: 'This override request has already been approved.' };

    const request = mapConcern(row);
    const student = await this.getUserById(request.studentId);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || !student.assignedSchoolId) {
      return { success: false, message: 'The student must have an active school assignment before an approved check-in can be created.' };
    }
    if (request.date !== new Date().toISOString().split('T')[0]) {
      return { success: false, message: 'Only a concern submitted today can be approved as a timed check-in. Use attendance correction for a past date.' };
    }
    if (request.schoolId !== student.assignedSchoolId) {
      return { success: false, message: 'The concern school no longer matches the student’s current assignment.' };
    }
    const school = await this.getSchoolById(student.assignedSchoolId);
    if (!school) return { success: false, message: 'The student’s assigned school could not be resolved.' };

    const { data: existing, error: existingError } = await supabaseAdmin
      .from('attendance_records')
      .select('id')
      .eq('student_id', student.id)
      .eq('date', request.date)
      .in('status', ['PRESENT', 'INCOMPLETE'])
      .limit(1)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing) return { success: false, message: 'The student already has an attendance check-in for today.' };

    const now = new Date();
    const availableAt = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    const record = {
      id: `att-admin-${randomUUID()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      school_id: school.id,
      school_name: school.name,
      date: request.date,
      time: now.toLocaleTimeString('en-US', { hour12: false }),
      timestamp: now.toISOString(),
      check_in_timestamp: now.toISOString(),
      check_out_available_at: availableAt.toISOString(),
      latitude: request.latitude ?? null,
      longitude: request.longitude ?? null,
      distance_meters: request.distanceMeters ?? null,
      gps_verified: false,
      face_match_score: null,
      liveness_verified: false,
      selfie_photo_url: null,
      status: 'INCOMPLETE',
      marks_awarded: 0
    };
    const { data: inserted, error: insertError } = await supabaseAdmin.from('attendance_records').insert(record).select().single();
    if (insertError) {
      if (insertError.code === '23505') return { success: false, message: 'The student already has an active check-in for today.' };
      throw new Error(insertError.message);
    }

    const { error: statusError } = await supabaseAdmin.from('attendance_override_requests').update({
      status: 'APPROVED',
      is_read: true,
      admin_id: admin.id,
      admin_notes: 'Admin approved a timed check-in; GPS and face verification were not recorded.',
      reviewed_at: now.toISOString()
    }).eq('id', requestId).neq('status', 'APPROVED');
    if (statusError) console.error('Approved check-in concern status update failed:', statusError.message);

    const checkoutTime = availableAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    await addNotification({
      userId: student.id,
      title: 'Check-in Approved — Check-out Required',
      message: `An administrator approved your check-in at ${school.name}. You can check out after the required six-hour period, at approximately ${checkoutTime}. You cannot check in again today.`,
      type: 'ATTENDANCE'
    });
    await addAuditLog({
      userId: admin.id,
      userName: `${admin.firstName} ${admin.lastName}`,
      userRole: 'ADMIN',
      action: 'ATTENDANCE_OVERRIDE_APPROVED',
      details: `Created a timed check-in for ${student.firstName} ${student.lastName} at ${school.name}; checkout opens at ${availableAt.toISOString()}.`
    });

    return {
      success: true,
      message: `Check-in approved. The student can check out after ${checkoutTime}, following the six-hour attendance period.`,
      record: mapAttendance(inserted)
    };
  },

  async getSchoolCohort(schoolId: string, level?: StudyLevel): Promise<SchoolCohortMember[]> {
    let query = supabaseAdmin
      .from('users')
      .select('*')
      .eq('role', 'STUDENT')
      .eq('assigned_school_id', schoolId)
      .eq('status', 'APPROVED')
      .eq('pending_reassignment', false);
    if (level) query = query.eq('level', level);
    const { data, error } = await query;

    if (error) throw new Error(error.message);

    const students = (data || []).map(mapUser);
    if (students.length === 0) return [];

    const activeSettings = await this.getCheckinSettings(level);
    const currentActiveWeek = activeSettings?.activeWeek || 1;
    const windowStatus = computeCheckinWindowStatus(activeSettings);

    let weekSettingsQuery = supabaseAdmin.from('checkin_settings').select('*');
    if (level) weekSettingsQuery = weekSettingsQuery.eq('level', level);
    const { data: weekSettingsRows, error: weekSettingsError } = await weekSettingsQuery;
    if (weekSettingsError) throw new Error(weekSettingsError.message);
    const unlockedWeeks = countUnlockedSessionWeeks((weekSettingsRows || []).map(row => ({
      weekNumber: row.week_number ?? row.active_week,
      isUnlocked: row.is_unlocked ?? Boolean(row.enabled),
      enabled: Boolean(row.enabled)
    })));

    const { data: attendanceRows, error: attendanceError } = await supabaseAdmin
        .from('attendance_records')
        .select('*')
        .in('student_id', students.map(student => student.id))
        .eq('school_id', schoolId)
        .order('date', { ascending: true });
    if (attendanceError) throw new Error(attendanceError.message);

    const attendanceByStudent = new Map<string, AttendanceRecord[]>();
    for (const row of attendanceRows || []) {
      const record = mapAttendance(row);
      const records = attendanceByStudent.get(record.studentId) || [];
      records.push(record);
      attendanceByStudent.set(record.studentId, records);
    }

    const members: SchoolCohortMember[] = students.map(student => {
      const studentRecords = assignLegacyAttendanceWeeks(attendanceByStudent.get(student.id) || []);
      const cohortId = `${schoolId}_${student.level ?? 'all'}_${student.programmeId || 'programme'}`;
      const closedSessionCount = Math.max(0, (currentActiveWeek ?? 1) - 1);
      const normalizedRecords = normalizeStudentAttendance(student.id, cohortId, studentRecords, closedSessionCount);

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

      const totalMarks = normalizedRecords.reduce((sum, record) => {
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

    return members;
  },

  async getUserNotifications(userId: string, limit?: number): Promise<SystemNotification[]> {
    let query = supabaseAdmin
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (limit !== undefined) query = query.limit(limit);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []).map(mapNotification);
  },

  async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  },

  async addNotification(notif: Omit<SystemNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SystemNotification | null> {
    return addNotification(notif);
  },

async getAuditLogs(): Promise<AuditLog[]> {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .select('*')
      .order('timestamp', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(mapAuditLog);
  },

  async getSemesters(): Promise<SemesterInfo[]> {
    const { data, error } = await supabaseAdmin.from('semesters').select('*').in('name', ['First', 'Second']);
    if (error) throw new Error(error.message);
    if (!(data || []).length) {
      const now = new Date().toISOString();
      const { data: seeded, error: seedError } = await supabaseAdmin.from('semesters').insert([
        { id: 'semester-1', name: 'First', academic_year: 'Current', status: 'CLOSED', created_at: now },
        { id: 'semester-2', name: 'Second', academic_year: 'Current', status: 'CLOSED', created_at: now }
      ]).select('*');
      if (seedError) throw new Error(seedError.message);
      return (seeded || []).map((row: any) => ({ id: row.id, name: row.name, academicYear: row.academic_year, status: row.status, createdAt: row.created_at }));
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      academicYear: row.academic_year,
      status: row.status,
      createdAt: row.created_at
    }));
  },

  async createSemester(data: { name: Semester; academicYear: string }): Promise<SemesterInfo> {
    throw new Error('Semesters are fixed system options and cannot be created.');
  },

  async updateSemesterStatus(id: string, status: SemesterStatus): Promise<SemesterInfo | null> {
    const { data, error } = await supabaseAdmin
      .from('semesters')
      .update({ status })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) return null;
    return {
      id: data.id,
      name: data.name,
      academicYear: data.academic_year,
      status: data.status,
      createdAt: data.created_at
    };
  },

  async addClassMember(studentUserId: string, schoolId: string, level: StudyLevel, semester: Semester, adminName = 'Administrator'): Promise<ClassMember | null> {
    const student = await this.getUserById(studentUserId);
    const school = await this.getSchoolById(schoolId);
    if (!student || !school) return null;

    // Check if already exists
    const { data: existing } = await supabaseAdmin
      .from('class_members')
      .select('id')
      .eq('student_id', studentUserId)
      .eq('school_id', schoolId)
      .eq('level', level)
      .eq('semester', semester)
      .maybeSingle();

    if (existing) return null;

    const { data: inserted, error } = await supabaseAdmin
      .from('class_members')
      .insert({
        id: `cm-${Date.now()}`,
        student_id: studentUserId,
        student_name: `${student.firstName} ${student.lastName}`,
        school_id: schoolId,
        school_name: school.name,
        level,
        semester,
        assigned_date: new Date().toISOString(),
        assigned_by: adminName
      })
      .select()
      .single();

    if (error) return null;
    return {
      id: inserted.id,
      studentId: inserted.student_id,
      studentName: inserted.student_name,
      schoolId: inserted.school_id,
      schoolName: inserted.school_name,
      level: inserted.level,
      semester: inserted.semester,
      assignedDate: inserted.assigned_date,
      assignedBy: inserted.assigned_by,
      student
    };
  },

async getClassMembers(schoolId: string, level?: StudyLevel, semester?: Semester): Promise<ClassMember[]> {
    let query = supabaseAdmin.from('class_members').select('*').eq('school_id', schoolId);
    if (level) query = query.eq('level', level);
    if (semester) query = query.eq('semester', semester);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const members: ClassMember[] = [];
    for (const row of (data || [])) {
      const student = await this.getUserById(row.student_id);
      if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || student.assignedSchoolId !== schoolId || student.level !== row.level) continue;
      members.push({
        id: row.id,
        studentId: row.student_id,
        studentName: row.student_name,
        schoolId: row.school_id,
        schoolName: row.school_name,
        level: row.level,
        semester: row.semester,
        assignedDate: row.assigned_date,
        assignedBy: row.assigned_by,
        student
      });
    }
    return members;
  },
  async getCheckinSettings(level?: StudyLevel, weekNumber?: number): Promise<CheckinSettings | null> {
    const mapRow = (data: any): CheckinSettings => {
      const checkInWindowSec = data.check_in_window_duration_seconds || (data.duration_minutes ? data.duration_minutes * 60 : 1800);
      const checkoutSec = data.checkout_duration_seconds || (data.checkout_duration_minutes ? data.checkout_duration_minutes * 60 : 3600);

      return {
        id: data.id,
        level: data.level,
        weekNumber: data.week_number ?? data.active_week,
        isUnlocked: data.is_unlocked ?? Boolean(data.enabled),
        schoolId: data.school_id,
        programmeId: data.programme_id,
        enabled: Boolean(data.enabled),
        weekday: data.weekday,
        startTime: data.start_time,
        checkInWindowDurationSeconds: checkInWindowSec,
        durationMinutes: Math.round(checkInWindowSec / 60),
        checkoutDurationSeconds: checkoutSec,
        checkoutDurationMinutes: Math.round(checkoutSec / 60),
        timerStartedAt: data.timer_started_at,
        timerEndsAt: data.timer_ends_at,
        activeWeek: data.active_week || 1,
        sessionId: data.session_id || sessionIdForWeek(data.active_week || 1),
        scheduledDate: data.scheduled_session_date || data.scheduled_date,
        updatedAt: data.updated_at
      };
    };

    const fetchExactLevelSettings = async (): Promise<CheckinSettings | null> => {
      if (!level) return null;
      try {
        let levelQuery = supabaseAdmin
          .from('checkin_settings')
          .select('*')
          .eq('level', level);
        if (weekNumber !== undefined) levelQuery = levelQuery.eq('week_number', weekNumber);
        const { data: levelRows, error: levelErr } = await levelQuery.order('updated_at', { ascending: false });

        if (!levelErr && levelRows?.length) {
          const selected = weekNumber === undefined
            ? selectRelevantCheckinSettings(levelRows.map(mapRow))
            : mapRow(levelRows[0]);
          if (selected) return selected;
        }

        const { data: legacyLevelData, error: legacyLevelErr } = await supabaseAdmin
          .from('checkin_settings')
          .select('*')
          .eq('id', `chk-lvl-${level}`)
          .maybeSingle();
        if (!legacyLevelErr && legacyLevelData && (weekNumber === undefined || Number(legacyLevelData.active_week || 1) === weekNumber)) return mapRow(legacyLevelData);
        return null;
      } catch {
        return null;
      }
    };

    const fetchGlobalSettings = async (): Promise<CheckinSettings | null> => {
      try {
        const { data, error } = await supabaseAdmin
          .from('checkin_settings')
          .select('*')
          .is('level', null)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error || !data) {
          const fallback = await supabaseAdmin
            .from('checkin_settings')
            .select('*')
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (fallback.error || !fallback.data) return null;
          return mapRow(fallback.data);
        }

        return mapRow(data);
      } catch {
        return null;
      }
    };

    if (level) {
      return await fetchExactLevelSettings();
    }

    return fetchGlobalSettings();
  },

  async updateCheckinSettings(data: {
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
    isUnlocked?: boolean;
  }): Promise<CheckinSettings> {
    const now = new Date().toISOString();
    const mapRow = (row: any): CheckinSettings => {
      const checkInWindowSec = row.check_in_window_duration_seconds || (row.duration_minutes ? row.duration_minutes * 60 : 1800);
      const checkoutSec = row.checkout_duration_seconds || (row.checkout_duration_minutes ? row.checkout_duration_minutes * 60 : 3600);

      return {
        id: row.id,
        level: row.level,
        weekNumber: row.week_number ?? row.active_week,
        isUnlocked: row.is_unlocked ?? Boolean(row.enabled),
        schoolId: row.school_id,
        programmeId: row.programme_id,
        enabled: Boolean(row.enabled),
        weekday: row.weekday,
        startTime: row.start_time,
        checkInWindowDurationSeconds: checkInWindowSec,
        durationMinutes: Math.round(checkInWindowSec / 60),
        checkoutDurationSeconds: checkoutSec,
        checkoutDurationMinutes: Math.round(checkoutSec / 60),
        timerStartedAt: row.timer_started_at,
        timerEndsAt: row.timer_ends_at,
        activeWeek: row.active_week || 1,
        sessionId: row.session_id || sessionIdForWeek(row.active_week || 1),
        scheduledDate: row.scheduled_session_date || row.scheduled_date,
        updatedAt: row.updated_at
      };
    };

    const weekNumber = data.weekNumber ?? data.activeWeek;
    const existing = data.level
      ? await (async () => {
          let exactQuery = supabaseAdmin
            .from('checkin_settings')
            .select('*')
            .eq('level', data.level);
          if (weekNumber !== undefined) exactQuery = exactQuery.eq('week_number', weekNumber);
          const { data: exactData, error: exactErr } = await exactQuery
            .order('updated_at', { ascending: false }).limit(1).maybeSingle();
          if (!exactErr && exactData) return mapRow(exactData);

          const { data: legacyLevelData, error: legacyLevelErr } = await supabaseAdmin
            .from('checkin_settings')
            .select('*')
            .eq('id', `chk-lvl-${data.level}`)
            .maybeSingle();
          if (!legacyLevelErr && legacyLevelData && (weekNumber === undefined || Number(legacyLevelData.active_week || 1) === weekNumber)) return mapRow(legacyLevelData);
          return null;
        })()
      : null;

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
      id: existing?.id || (data.level ? `chk-lvl-${data.level}-week-${weekNumber || 1}` : 'chk-global'),
      level: data.level,
      weekNumber,
      isUnlocked: data.isUnlocked ?? existing?.isUnlocked ?? Boolean(existing?.enabled),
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

    draft.sessionId = sessionIdForWeek(draft.activeWeek);
    const status = computeCheckinWindowStatus(draft);
    draft.scheduledDate = data.scheduledDate || status.scheduledDate;
    draft.timerStartedAt = status.checkInOpensAt;
    draft.timerEndsAt = status.checkInEndsAt;

    if (existing && shouldResetAttendanceForScheduleUpdate(existing, draft)) {
      await resetAttendanceForScheduleTarget({
        level: draft.level,
        schoolId: draft.schoolId,
        programmeId: draft.programmeId,
        weekNumber: draft.weekNumber ?? draft.activeWeek,
        scheduledDate: draft.scheduledDate
      });
    }

    let inserted: any = null;

    const fullPayload = {
      id: draft.id,
      level: draft.level,
      week_number: draft.weekNumber,
      is_unlocked: draft.isUnlocked,
      school_id: draft.schoolId,
      programme_id: draft.programmeId,
      enabled: draft.enabled,
      weekday: draft.weekday,
      start_time: draft.startTime,
      check_in_window_duration_seconds: draft.checkInWindowDurationSeconds,
      duration_minutes: draft.durationMinutes,
      checkout_duration_seconds: draft.checkoutDurationSeconds,
      checkout_duration_minutes: draft.checkoutDurationMinutes,
      timer_started_at: draft.timerStartedAt,
      timer_ends_at: draft.timerEndsAt,
      active_week: draft.activeWeek,
      session_id: draft.sessionId,
      scheduled_date: draft.scheduledDate,
      updated_at: now
    };

    const { data: upserted, error: upsertError } = await supabaseAdmin
      .from('checkin_settings')
      .upsert(fullPayload, { onConflict: 'id' })
      .select()
      .single();

    if (!upsertError && upserted) {
      inserted = upserted;
    } else {
      if (data.level && weekNumber !== undefined) {
        throw new Error('Week-specific schedules require the latest Supabase migration. Apply migration-week-level-attendance-access.sql before saving this week.');
      }
      console.warn('Checkin settings upsert (full) failed, trying payload without level/school/programme columns:', upsertError?.message);

      const timerColumnsPayload = {
        id: draft.id,
        enabled: draft.enabled,
        weekday: draft.weekday,
        start_time: draft.startTime,
        scheduled_date: draft.scheduledDate,
        check_in_window_duration_seconds: draft.checkInWindowDurationSeconds,
        duration_minutes: draft.durationMinutes,
        checkout_duration_seconds: draft.checkoutDurationSeconds,
        checkout_duration_minutes: draft.checkoutDurationMinutes,
        timer_started_at: draft.timerStartedAt,
        timer_ends_at: draft.timerEndsAt,
        active_week: draft.activeWeek,
        updated_at: now
      };

      const { data: timerUpserted, error: timerError } = await supabaseAdmin
        .from('checkin_settings')
        .upsert(timerColumnsPayload, { onConflict: 'id' })
        .select()
        .single();

      if (!timerError && timerUpserted) {
        inserted = timerUpserted;
      } else {
        console.warn('Checkin settings upsert (timer columns) failed, trying core baseline schema:', timerError?.message);

        const corePayload = {
          id: draft.id,
          enabled: draft.enabled,
          weekday: draft.weekday,
          start_time: draft.startTime,
          duration_minutes: draft.durationMinutes,
          timer_started_at: draft.timerStartedAt,
          timer_ends_at: draft.timerEndsAt,
          active_week: draft.activeWeek,
          updated_at: now
        };

        const { data: coreUpserted, error: coreError } = await supabaseAdmin
          .from('checkin_settings')
          .upsert(corePayload, { onConflict: 'id' })
          .select()
          .single();

        if (coreError) {
          console.error('All checkin_settings upsert strategies failed:', coreError);
          throw new Error(coreError.message);
        }
        inserted = coreUpserted;
      }
    }

    return {
      id: inserted.id,
      level: inserted.level ?? draft.level,
      schoolId: inserted.school_id || draft.schoolId,
      programmeId: inserted.programme_id || draft.programmeId,
      enabled: inserted.enabled,
      weekday: inserted.weekday,
      startTime: inserted.start_time,
      checkInWindowDurationSeconds: inserted.check_in_window_duration_seconds || draft.checkInWindowDurationSeconds,
      durationMinutes: inserted.duration_minutes || draft.durationMinutes,
      checkoutDurationSeconds: inserted.checkout_duration_seconds || draft.checkoutDurationSeconds,
      checkoutDurationMinutes: inserted.checkout_duration_minutes || draft.checkoutDurationMinutes,
      timerStartedAt: inserted.timer_started_at,
      timerEndsAt: inserted.timer_ends_at,
      activeWeek: inserted.active_week,
      weekNumber: inserted.week_number ?? draft.weekNumber,
      isUnlocked: inserted.is_unlocked ?? draft.isUnlocked,
      scheduledDate: inserted.scheduled_date || draft.scheduledDate,
      updatedAt: inserted.updated_at
    };
  },

  async setCheckinWeekUnlocked(level: StudyLevel, weekNumber: number, isUnlocked: boolean): Promise<CheckinSettings> {
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6) throw new Error('Week number must be between 1 and 6.');
    const existing = await this.getCheckinSettings(level, weekNumber);
    if (!isUnlocked && existing?.enabled) throw new Error('A scheduled week cannot be locked. Disable or complete its schedule first.');
    return this.updateCheckinSettings({
      enabled: existing?.enabled ?? false,
      level,
      weekNumber,
      weekday: existing?.weekday || 'Monday',
      startTime: existing?.startTime || '08:00',
      durationMinutes: existing?.durationMinutes || 30,
      checkInWindowDurationSeconds: existing?.checkInWindowDurationSeconds,
      checkoutDurationSeconds: existing?.checkoutDurationSeconds,
      checkoutDurationMinutes: existing?.checkoutDurationMinutes,
      isUnlocked
    });
  },

  async getCheckinWindowStatus(level?: StudyLevel, weekNumber?: number): Promise<CheckinWindowStatus> {
    const settings = await this.getCheckinSettings(level, weekNumber);
    return computeCheckinWindowStatus(settings);
  },

  async autoMarkAbsentForEligibleStudents(
    settings: CheckinSettings,
    statusOverride?: CheckinWindowStatus
  ): Promise<number> {
    const status = statusOverride || computeCheckinWindowStatus(settings);
    if (!settings.enabled || status.state !== 'CLOSED') return 0;

    const targetWeek = settings.activeWeek || 1;
    const scheduledDate = status.scheduledDate;

    let query = supabaseAdmin
      .from('users')
      .select('*')
      .eq('role', 'STUDENT')
      .eq('status', 'APPROVED')
      .eq('pending_reassignment', false);

    if (settings.level) query = query.eq('level', settings.level);
    if (settings.schoolId) query = query.eq('assigned_school_id', settings.schoolId);
    if (settings.programmeId) query = query.eq('programme_id', settings.programmeId);

    const { data: eligibleUsers } = await query;
    if (!eligibleUsers || eligibleUsers.length === 0) return 0;

    const studentIds = eligibleUsers.map((u: any) => u.id);
    const { data: existingAttendance } = await supabaseAdmin
      .from('attendance_records')
      .select('*')
      .in('student_id', studentIds);

    const finalized = finalizeAttendanceSession(
      (existingAttendance || []).map((record: any) => ({
        id: record.id,
        studentId: record.student_id,
        cohortId: record.cohort_id || record.cohortId || 'cohort',
        sessionId: record.session_id || record.sessionId,
        weekNumber: Number(record.week_number ?? record.weekNumber ?? 0),
        status: record.status,
        marksAwarded: Number(record.marks_awarded ?? record.marksAwarded ?? 0),
        marksAvailable: Number(record.marks_available ?? record.marksAvailable ?? 1),
        timestamp: record.timestamp || new Date().toISOString()
      })),
      eligibleUsers.map(u => ({ id: u.id })),
      targetWeek,
      settings.level ? `${settings.schoolId || 'cohort'}_${settings.level}_${settings.programmeId || 'programme'}` : 'cohort'
    );

    const finalRows = finalized.records.map((record: any) => ({
      id: record.id,
      student_id: record.studentId,
      student_name: record.studentName || '',
      school_id: record.schoolId || settings.schoolId || 'sch-1',
      school_name: record.schoolName || 'STS Out-Post',
      week_number: record.weekNumber,
      date: record.date || scheduledDate,
      time: record.time || settings.startTime,
      timestamp: record.timestamp || new Date().toISOString(),
      scheduled_day: record.scheduledDay || settings.weekday,
      scheduled_date: record.scheduledDate || scheduledDate,
      scheduled_start_time: record.scheduledStartTime || settings.startTime,
      latitude: record.latitude ?? 0,
      longitude: record.longitude ?? 0,
      distance_meters: record.distanceMeters ?? 0,
      gps_verified: Boolean(record.gpsVerified),
      face_match_score: Number(record.faceMatchScore ?? 0),
      liveness_verified: Boolean(record.livenessVerified),
      selfie_photo_url: record.selfiePhotoUrl,
      status: record.status,
      marks_awarded: Number(record.marksAwarded ?? 0),
      rejection_reason: record.rejectionReason || null
    }));

    const existingByStudent = new Map((existingAttendance || [])
      .filter((item: any) => Number(item.week_number ?? 0) === targetWeek)
      .map((item: any) => [String(item.student_id), item]));
    const existingIds = new Set((existingAttendance || []).map((item: any) => item.id));
    const inserts = finalRows.filter(row => !existingIds.has(row.id));
    const updates = finalRows.filter(row => existingIds.has(row.id));
    const absentStudentIds = new Set<string>();

    if (inserts.length > 0) {
      const { error: insertErr } = await supabaseAdmin.from('attendance_records').insert(inserts);
      if (insertErr) throw new Error(insertErr.message);
    }

    for (const row of updates) {
      const previousStatus = existingByStudent.get(String(row.student_id))?.status;
      if (Number(row.week_number) === targetWeek && row.status === 'ABSENT' && previousStatus !== 'ABSENT') {
        absentStudentIds.add(String(row.student_id));
      }
      const { error: updateErr } = await supabaseAdmin
        .from('attendance_records')
        .update({
          student_id: row.student_id,
          school_id: row.school_id,
          school_name: row.school_name,
          week_number: row.week_number,
          date: row.date,
          time: row.time,
          timestamp: row.timestamp,
          scheduled_day: row.scheduled_day,
          scheduled_date: row.scheduled_date,
          scheduled_start_time: row.scheduled_start_time,
          latitude: row.latitude,
          longitude: row.longitude,
          distance_meters: row.distance_meters,
          gps_verified: row.gps_verified,
          face_match_score: row.face_match_score,
          liveness_verified: row.liveness_verified,
          selfie_photo_url: row.selfie_photo_url,
          status: row.status,
          marks_awarded: row.marks_awarded,
          rejection_reason: row.rejection_reason
        })
        .eq('id', row.id);

      if (updateErr) throw new Error(updateErr.message);
    }

    for (const row of inserts) {
      if (Number(row.week_number) === targetWeek && row.status === 'ABSENT') absentStudentIds.add(String(row.student_id));
    }

    for (const studentId of Array.from(absentStudentIds)) {
      const student = eligibleUsers.find((user: any) => String(user.id) === studentId);
      if (!student) continue;
      await addNotification({
        userId: student.id,
        title: 'Attendance Marked Absent (0 Marks)',
        message: `Your attendance for Week ${targetWeek} was marked absent because the check-in window closed before a successful check-in. This session is recorded as 0 marks.`,
        type: 'ATTENDANCE'
      });
      await addAuditLog({
        userId: student.id,
        userName: `${student.first_name || student.firstName || ''} ${student.last_name || student.lastName || ''}`.trim() || 'Student',
        userRole: 'STUDENT',
        action: 'ATTENDANCE_AUTO_MARKED_ABSENT',
        details: `Attendance for Week ${targetWeek} was auto-marked as ABSENT after the check-in window closed.`
      });
    }

    return finalized.markedAbsentCount;
  },

  async getLevelDashboard(level: StudyLevel, schoolId: string): Promise<LevelDashboard> {
    const { data: students, error } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('role', 'STUDENT')
      .eq('status', 'APPROVED')
      .eq('pending_reassignment', false)
      .eq('level', level)
      .eq('assigned_school_id', schoolId);
    if (error) throw new Error(error.message);

    const activeSettings = await this.getCheckinSettings(level);
    const currentActiveWeek = activeSettings?.activeWeek || 1;
    const windowStatus = computeCheckinWindowStatus(activeSettings);

    const members: LevelDashboard['students'] = [];
    for (const row of (students || [])) {
      const student = mapUser(row);
      const { data: records } = await supabaseAdmin
        .from('attendance_records')
        .select('*')
        .eq('student_id', student.id)
        .eq('school_id', schoolId)
        .order('date', { ascending: true });
      const studentRecords = assignLegacyAttendanceWeeks((records || []).map(mapAttendance));

      const weeks: WeekAttendanceStatus[] = [1, 2, 3, 4, 5, 6].map(weekNum => {
        const record = studentRecords.find(r => r.weekNumber === weekNum) ||
          (studentRecords[weekNum - 1]?.weekNumber === undefined ? studentRecords[weekNum - 1] : undefined);

        if (!record) {
          let status: WeekAttendanceStatus['status'] = 'PENDING';
          if (weekNum < currentActiveWeek) {
            status = 'ABSENT';
          } else if (weekNum === currentActiveWeek) {
            status = (activeSettings?.enabled && windowStatus.state === 'CLOSED') ? 'ABSENT' : 'PENDING';
          } else {
            status = 'PENDING';
          }

          return {
            weekNumber: weekNum,
            status,
            date: null,
            time: null,
            checkInTime: null,
            checkOutTime: null,
            marks: 0
          };
        }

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

        const isCompleted = record.status === 'PRESENT' || record.status === 'COMPLETED';
        const checkInTime = record.time || (record.checkInTimestamp ? new Date(record.checkInTimestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null);
        const checkOutTime = record.checkOutTimestamp ? new Date(record.checkOutTimestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;

        let status: WeekAttendanceStatus['status'] = 'COMPLETED';
        if (!isCompleted) {
          const availableAt = record.checkOutAvailableAt ? Date.parse(record.checkOutAvailableAt) : 0;
          status = (availableAt > 0 && Date.now() >= availableAt) ? 'READY_FOR_CHECKOUT' : 'CHECKED_IN';
        }

        return {
          weekNumber: weekNum,
          status,
          date: record.date,
          time: record.time,
          checkInTime,
          checkOutTime,
          marks: isCompleted ? Number(record.marksAwarded ?? record.marksAvailable ?? 1) : 0
        };
      });

      const completedWeeks = weeks.filter(w => w.status === 'COMPLETED').length;
      const totalMarks = weeks.reduce((sum, w) => sum + w.marks, 0);
      members.push({
        student,
        weeks,
        totalMarks,
        completedWeeks,
        attendancePercentage: Number(((completedWeeks / 6) * 100).toFixed(1))
      });
    }

    const semester = (students || []).find(s => s.semester)?.semester || null;
    return { level, semester, students: members };
  },

  async promoteStudent(studentUserId: string, newLevel: StudyLevel, adminName = 'Administrator'): Promise<{ success: boolean; message: string; student?: User }> {
    const student = await this.getUserById(studentUserId);
    if (!student || student.role !== 'STUDENT') {
      return { success: false, message: 'Student not found.' };
    }
    if (student.level === newLevel) {
      return { success: false, message: `Student is already at Level ${newLevel}.` };
    }
    if (student.level && newLevel < student.level) {
      return { success: false, message: 'A student cannot be promoted to a lower level.' };
    }

    const { data, error } = await supabaseAdmin
      .from('users')
      .update({
        previous_level: student.level ?? null,
        previous_assigned_school_id: student.assignedSchoolId ?? null,
        previous_assigned_school_name: student.assignedSchoolName ?? null,
        level: newLevel,
        assigned_school_id: null,
        assigned_school_name: null,
        pending_reassignment: true
      })
      .eq('id', studentUserId)
      .select()
      .single();
    if (error || !data) {
      return { success: false, message: 'Failed to promote student.' };
    }

    if (student.assignedSchoolId) {
      const { count } = await supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('assigned_school_id', student.assignedSchoolId).eq('role', 'STUDENT');
      await supabaseAdmin.from('schools').update({ student_count: count || 0 }).eq('id', student.assignedSchoolId);
    }

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'PROMOTED',
      details: `Student promoted from Level ${student.level ?? 'unknown'} to Level ${newLevel} by ${adminName}. Assignment cleared pending explicit school reassignment.`
    });
    await addNotification({
      userId: student.id,
      title: `🎉 Congratulations! You are now Level ${newLevel}`,
      message: `Congratulations! You have completed ${student.level ? `Level ${student.level}` : 'your previous level'} and have been promoted to Level ${newLevel}. You have not yet been assigned to a school for your new level. Please wait for an administrator to assign your new school.`,
      type: 'APPROVAL'
    });

    return { success: true, message: `${student.firstName} ${student.lastName} promoted to Level ${newLevel}.`, student: mapUser(data) };
  },

  async getProgrammeHistory(studentUserId?: string): Promise<ProgrammeHistoryEntry[]> {
    let query = supabaseAdmin.from('programme_history').select('*');
    if (studentUserId) query = query.eq('student_id', studentUserId);
    const { data, error } = await query.order('completed_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map((row: any) => ({
      id: row.id,
      studentId: row.student_id,
      studentName: row.student_name,
      indexNumber: row.index_number,
      programmeName: row.programme_name,
      departmentName: row.department_name,
      level: row.level,
      semester: row.semester,
      schoolName: row.school_name,
      totalMarks: row.total_marks,
      completedWeeks: row.completed_weeks,
      attendancePercentage: row.attendance_percentage,
      completedAt: row.completed_at,
      certificateFrame: row.certificate_frame,
      status: row.status
    }));
  },

  async completeProgramme(studentUserId: string): Promise<ProgrammeHistoryEntry | null> {
    const student = await this.getUserById(studentUserId);
    if (!student || student.role !== 'STUDENT') return null;

    const { data: records } = await supabaseAdmin
      .from('attendance_records')
      .select('*')
      .eq('student_id', student.id)
      .eq('status', 'PRESENT')
      .order('date', { ascending: true });
    const sorted = (records || []).map(mapAttendance);
    const completedWeeks = Math.min(sorted.length, 6);
    const totalMarks = sorted.length;
    const attendancePercentage = Number(((completedWeeks / 6) * 100).toFixed(1));

    const { data: existing } = await supabaseAdmin
      .from('programme_history')
      .select('id')
      .eq('student_id', student.id)
      .eq('level', student.level)
      .eq('semester', student.semester)
      .maybeSingle();
    if (existing) return null;

    const entry = {
      id: `hist-${Date.now()}`,
      student_id: student.id,
      student_name: `${student.firstName} ${student.lastName}`,
      index_number: student.indexNumber || '',
      programme_name: student.programmeName || 'STS Out Programme',
      department_name: student.departmentName || 'General',
      level: student.level || 100,
      semester: student.semester || 'First',
      school_name: student.assignedSchoolName || 'STS Out-Post',
      total_marks: totalMarks,
      completed_weeks: completedWeeks,
      attendance_percentage: attendancePercentage,
      completed_at: new Date().toISOString(),
      certificate_frame: 'gold',
      status: 'COMPLETED'
    };

    const { data: inserted, error } = await supabaseAdmin
      .from('programme_history')
      .insert(entry)
      .select()
      .single();
    if (error || !inserted) return null;

return {
      id: inserted.id,
      studentId: inserted.student_id,
      studentName: inserted.student_name,
      indexNumber: inserted.index_number,
      programmeName: inserted.programme_name,
      departmentName: inserted.department_name,
      level: inserted.level,
      semester: inserted.semester,
      schoolName: inserted.school_name,
      totalMarks: inserted.total_marks,
      completedWeeks: inserted.completed_weeks,
      attendancePercentage: inserted.attendance_percentage,
      completedAt: inserted.completed_at,
      certificateFrame: inserted.certificate_frame,
      status: inserted.status
    };
  },

  
  async advanceSemester(studentUserId: string): Promise<{ success: boolean; message: string; student?: User }> {
    const student = await this.getUserById(studentUserId);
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

    // Determine the next semester & level.
    let nextLevel = currentLevel;
    let nextSemester: Semester = 'Second';
    if (currentSemester === 'Second') {
      nextLevel = currentLevel >= 300 ? 300 : ((currentLevel + 100) as StudyLevel);
      nextSemester = 'First';
    }

    await this.completeProgramme(studentUserId);

    const { data, error } = await supabaseAdmin
      .from('users')
      .update({
        previous_level: student.level ?? null,
        previous_assigned_school_id: student.assignedSchoolId ?? null,
        previous_assigned_school_name: student.assignedSchoolName ?? null,
        level: nextLevel,
        semester: nextSemester,
        assigned_school_id: null,
        assigned_school_name: null,
        pending_reassignment: true
      })
      .eq('id', studentUserId)
      .select()
      .single();
    if (error || !data) {
      return { success: false, message: 'Failed to advance semester.' };
    }

    if (student.assignedSchoolId) {
      const { count } = await supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('assigned_school_id', student.assignedSchoolId).eq('role', 'STUDENT');
      await supabaseAdmin.from('schools').update({ student_count: count || 0 }).eq('id', student.assignedSchoolId);
    }

    await addAuditLog({
      userId: student.id,
      userName: `${student.firstName} ${student.lastName}`,
      userRole: 'STUDENT',
      action: 'SEMESTER_ADVANCE_REQUESTED',
      details: `Completed ${currentSemester} Semester (Level ${currentLevel}). Requested ${nextSemester} Semester (Level ${nextLevel}). Awaiting admin reassignment.`
    });
    await addNotification({
      userId: student.id,
      title: 'Semester Completed! 🎉',
      message: `Congratulations! You completed the ${currentSemester} Semester (Level ${currentLevel}). An administrator will approve and assign you to a different school for the ${nextSemester} Semester (Level ${nextLevel}).`,
      type: 'APPROVAL'
    });

    return { success: true, message: 'Semester advanced. Awaiting admin approval for new school assignment.', student: mapUser(data) };
  }
};
