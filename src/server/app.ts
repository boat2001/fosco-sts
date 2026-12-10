import express, { Request, Response } from 'express';
import { verifyLocalToken } from './localSessions';
import { randomUUID } from 'node:crypto';
import { store } from './store';
import { School, StudentStatus, StudyLevel, User } from '../types';
import { normalizeIndexNumber } from '../utils/identityValidation';
import { getOfficialSessionWeeks } from '../utils/attendanceCalculations';
import { computeCheckinWindowStatus } from '../utils/scheduleTiming';
import { normalizeAttendanceRadiusMeters } from '../utils/geofence';
import { createIsolatedAuthClient, supabaseAdmin } from './supabase';
import { AuthServiceError } from './authErrors';
import { finalizeClosedAttendanceSessions } from './attendanceFinalizer';
import { PDFDocument } from 'pdf-lib';
import { distributeStudents, inferProgrammeCategory } from '../utils/studentDistribution';
import { getOutProgrammeAvailability, getOutProgrammeCategory, OutProgrammeSchoolControl } from '../utils/outProgramme';

export const app = express();

async function authenticatedUser(req: Request) {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : '';
  if (!token) return undefined;
  if (!store.isSupabase) {
    const userId = verifyLocalToken(token);
    if (!userId) return undefined;
    const user = await store.getUserById(userId);
    return user?.active === false || (user?.role === 'STUDENT' && user.status === 'SUSPENDED') ? undefined : user;
  }
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return undefined;
  const user = await store.getUserById(data.user.id);
  return user?.active === false || (user?.role === 'STUDENT' && user.status === 'SUSPENDED') ? undefined : user;
}

function canManageCoordinatorPortal(user: User | undefined): user is User {
  return !!user && (user.role === 'ADMIN' || user.role === 'STS_COORDINATOR');
}

function isMissingSupabaseTable(error: { code?: string; message?: string } | null | undefined, table: string): boolean {
  const message = error?.message?.toLowerCase() || '';
  return Boolean(error && (
    message.includes(table) && (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.code === 'PGRST204' ||
      message.includes('schema cache') ||
      message.includes('does not exist')
    )
  ));
}

function studentImportSchemaMessage(error: { code?: string; message?: string } | null | undefined): string | undefined {
  if (!error) return undefined;
  const message = error.message?.toLowerCase() || '';
  if (
    ['student_import_batches', 'student_import_rows'].some(table => isMissingSupabaseTable(error, table)) ||
    (message.includes('academic_year') && (message.includes('users') || message.includes('student_import')))
  ) {
    return 'Student import database setup is incomplete. Run supabase/migration-admin-distribution-and-settings.sql in your Supabase SQL Editor, wait for the schema cache to refresh, then retry.';
  }
  return undefined;
}

function attendanceConfirmationDetails(user: User, school: School) {
  return {
    student: {
      fullName: `${user.firstName} ${user.middleName || ''} ${user.lastName}`.replace(/\s+/g, ' ').trim(),
      indexNumber: user.indexNumber || '',
      schoolName: school.name,
      programmeName: user.programmeName || '',
      profilePhotoUrl: user.profilePhotoUrl || ''
    },
    stsCode: school.qrCodeToken
  };
}


// Limit authentication work before parsing potentially large request bodies.
const authBuckets = new Map<string, { count: number; expires: number }>();
app.use('/api/auth', (req, res, next) => {
  if (req.method !== 'POST') return next();
  const now = Date.now();
  for (const [ip, bucket] of authBuckets) if (bucket.expires <= now) authBuckets.delete(ip);
  const ip = req.socket.remoteAddress || 'unknown';
  let bucket = authBuckets.get(ip);
  if (!bucket) {
    if (authBuckets.size >= 10000) return res.status(429).json({ error: 'Authentication is busy. Try again shortly.' });
    bucket = { count: 0, expires: now + 60000 };
    authBuckets.set(ip, bucket);
  }
  if (++bucket.count > 30) {
    res.setHeader('Retry-After', Math.ceil((bucket.expires - now) / 1000));
    return res.status(429).json({ error: 'Too many authentication requests. Try again shortly.' });
  }
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use((error: any, _req: Request, res: Response, next: express.NextFunction) => {
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
  next(error);
});


app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    app: 'STS Management System',
    storage: store.isSupabase ? 'SUPABASE' : 'LOCAL_JSON'
  });
});

function publicIntroductionLetter<T extends { fileBase64?: string }>(letter: T): Omit<T, 'fileBase64'> {
  const { fileBase64: _fileBase64, ...metadata } = letter;
  return metadata;
}

function safeDownloadName(schoolName: string, level: number): string {
  const school = schoolName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'School';
  return `STS_Introduction_Letter_${school}_Level_${level}.pdf`;
}

async function getIntroductionLetterStudents(schoolId: string, level: StudyLevel): Promise<Array<{ fullName: string; programmeName: string; indexNumber: string }>> {
  if (!store.isSupabase) {
    return (await store.getAllStudents())
      .filter(member => member.status === 'APPROVED' && !member.pendingReassignment && member.assignedSchoolId === schoolId && member.level === level)
      .sort((left, right) => `${left.lastName} ${left.firstName}`.localeCompare(`${right.lastName} ${right.firstName}`))
      .map(member => ({
        fullName: [member.firstName, member.middleName, member.lastName].filter(Boolean).join(' '),
        programmeName: member.programmeName || '—',
        indexNumber: member.indexNumber || '—'
      }));
  }

  const rows: Array<{ first_name: string; middle_name: string | null; last_name: string; programme_name: string | null; index_number: string | null }> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabaseAdmin.from('users')
      .select('first_name,middle_name,last_name,programme_name,index_number')
      .eq('role', 'STUDENT')
      .eq('status', 'APPROVED')
      .eq('pending_reassignment', false)
      .eq('assigned_school_id', schoolId)
      .eq('level', level)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows.map(row => ({
    fullName: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
    programmeName: row.programme_name || '—',
    indexNumber: row.index_number || '—'
  }));
}

const INTRODUCTION_LETTER_BUCKET = 'sts-introduction-letters';
const INTRODUCTION_LETTER_MAX_BYTES = 8 * 1024 * 1024;

function sanitizePdfFileName(value: unknown): string {
  const raw = String(value || 'STS_Approved_Introduction_Letter.pdf').split(/[\\/]/).pop() || 'STS_Approved_Introduction_Letter.pdf';
  const safe = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120).replace(/\.+$/, '') || 'STS_Approved_Introduction_Letter';
  return /\.pdf$/i.test(safe) ? safe : `${safe}.pdf`;
}

app.get('/api/admin/introduction-letters', async (req: Request, res: Response) => {
  try {
    const admin = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(admin)) return res.status(403).json({ error: 'Only administrators or STS coordinators can manage introduction letters.' });
    const [letters, schools] = await Promise.all([store.getIntroductionLetters(), store.getAllSchools()]);
    const schoolNames = new Map(schools.map(school => [school.id, school.name]));
    return res.json({ letters: letters.map(letter => ({ ...publicIntroductionLetter(letter), schoolName: schoolNames.get(letter.schoolId) || 'Unknown school' })) });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to load introduction letters.' });
  }
});

app.post('/api/admin/introduction-letters', async (req: Request, res: Response) => {
  let uploadedPath: string | undefined;
  try {
    const admin = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(admin)) return res.status(403).json({ error: 'Only administrators or STS coordinators can edit introduction letters.' });
    const schoolId = String(req.body?.schoolId || '');
    const level = Number(req.body?.level) as StudyLevel;
    const sourceType = req.body?.sourceType === 'PDF' ? 'PDF' : req.body?.sourceType === 'TEXT' ? 'TEXT' : 'TEXT';
    const letterText = typeof req.body?.letterText === 'string' ? req.body.letterText.trim() : '';
    const signatoryName = typeof req.body?.signatoryName === 'string' ? req.body.signatoryName.trim() : '';
    const signatoryDesignation = typeof req.body?.signatoryDesignation === 'string' ? req.body.signatoryDesignation.trim() : '';
    if (!schoolId || ![100, 200, 300, 400].includes(level) || !sourceType) {
      return res.status(400).json({ error: 'Choose a school, level, and letter source.' });
    }
    const school = await store.getSchoolById(schoolId);
    if (!school) return res.status(404).json({ error: 'Selected school was not found.' });
    const previous = await store.getIntroductionLetterBySchoolLevel(schoolId, level);
    let fileName: string | undefined;
    let storagePath: string | undefined;
    let fileBase64: string | undefined;
    if (sourceType === 'TEXT' && (!letterText || letterText.length > 20000)) {
      return res.status(400).json({ error: 'Enter the approved letter text (maximum 20,000 characters).' });
    }
    if (sourceType === 'PDF') {
      const base64 = req.body?.base64;
      if (typeof base64 === 'string' && base64.length) {
        fileName = sanitizePdfFileName(req.body?.fileName);
        if (base64.length > Math.ceil(INTRODUCTION_LETTER_MAX_BYTES / 3) * 4 + 8) {
          return res.status(400).json({ error: 'Choose an approved PDF no larger than 8 MB.' });
        }
        const pdfBytes = Buffer.from(base64, 'base64');
        if (!pdfBytes.length || pdfBytes.length > INTRODUCTION_LETTER_MAX_BYTES || pdfBytes.toString('base64') !== base64 || pdfBytes.toString('ascii', 0, 5) !== '%PDF-') {
          return res.status(400).json({ error: 'The selected file is not a valid PDF or exceeds 8 MB.' });
        }
        try {
          await PDFDocument.load(pdfBytes);
        } catch {
          return res.status(400).json({ error: 'This PDF could not be opened. Check that it is not damaged or password-protected.' });
        }
        if (store.isSupabase) {
          storagePath = `${schoolId}/${level}/${randomUUID()}.pdf`;
          const { error: uploadError } = await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).upload(storagePath, pdfBytes, {
            contentType: 'application/pdf',
            cacheControl: '0',
            upsert: false
          });
          if (uploadError) return res.status(500).json({ error: 'The PDF could not be saved to private storage. Apply the letter migration and try again.' });
          uploadedPath = storagePath;
        } else {
          fileBase64 = base64;
        }
      } else {
        if (previous?.sourceType !== 'PDF' || (!previous.storagePath && !previous.fileBase64)) {
          return res.status(400).json({ error: 'Choose the approved PDF file before saving this source.' });
        }
        fileName = previous.fileName;
        storagePath = previous.storagePath || undefined;
        fileBase64 = previous.fileBase64;
      }
    }
    const letter = await store.saveIntroductionLetter({
      schoolId,
      level,
      sourceType,
      letterText: sourceType === 'TEXT' ? letterText : '',
      signatoryName: sourceType === 'TEXT' ? signatoryName : '',
      signatoryDesignation: sourceType === 'TEXT' ? signatoryDesignation : '',
      fileName: sourceType === 'PDF' ? fileName : 'STS Introduction Letter',
      storagePath: sourceType === 'PDF' ? storagePath : undefined,
      fileBase64,
      uploadedBy: admin.id
    });
    uploadedPath = undefined;
    if (store.isSupabase && previous?.storagePath && previous.storagePath !== storagePath) {
      const { error: removeError } = await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).remove([previous.storagePath]);
      if (removeError) console.error('Previous introduction-letter PDF cleanup failed:', removeError.message);
    }
    return res.json({ letter: { ...publicIntroductionLetter(letter), schoolName: school.name } });
  } catch (error: any) {
    if (uploadedPath) await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).remove([uploadedPath]);
    console.error('Introduction-letter text save failed:', error?.message || 'Unknown error');
    return res.status(500).json({ error: error?.message || 'Unable to save approved letter text.' });
  }
});

app.get('/api/admin/introduction-letters/:id/preview', async (req: Request, res: Response) => {
  try {
    const admin = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(admin)) return res.status(403).json({ error: 'Only administrators or STS coordinators can preview introduction letters.' });
    const letter = await store.getIntroductionLetterById(req.params.id);
    if (!letter) return res.status(404).json({ error: 'Introduction letter not found.' });
    if (letter.sourceType === 'TEXT' && !letter.letterText?.trim()) return res.status(400).json({ error: 'Enter the approved letter text before previewing.' });
    const [school, students] = await Promise.all([
      store.getSchoolById(letter.schoolId),
      getIntroductionLetterStudents(letter.schoolId, letter.level)
    ]);
    let signedUrl: string | undefined;
    let base64 = letter.fileBase64;
    if (letter.sourceType === 'PDF' && store.isSupabase && letter.storagePath) {
      const { data, error } = await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).createSignedUrl(letter.storagePath!, 120);
      if (error || !data?.signedUrl) return res.status(500).json({ error: 'The approved PDF is temporarily unavailable.' });
      signedUrl = data.signedUrl;
      base64 = undefined;
    }
    if (letter.sourceType === 'PDF' && !signedUrl && !base64) return res.status(500).json({ error: 'The approved PDF is unavailable.' });
    return res.json({
      schoolName: school?.name || 'Assigned school',
      level: letter.level,
      sourceType: letter.sourceType,
      signedUrl,
      base64,
      fileName: letter.fileName,
      letterText: letter.letterText,
      signatoryName: letter.signatoryName || '',
      signatoryDesignation: letter.signatoryDesignation || '',
      students
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to preview the introduction letter.' });
  }
});

app.patch('/api/admin/introduction-letters/:id', async (req: Request, res: Response) => {
  try {
    const admin = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(admin)) return res.status(403).json({ error: 'Only administrators or STS coordinators can publish introduction letters.' });
    if (typeof req.body?.isPublished !== 'boolean') return res.status(400).json({ error: 'A publication status is required.' });
    if (req.body.isPublished) {
      const draft = await store.getIntroductionLetterById(req.params.id);
      if (!draft) return res.status(404).json({ error: 'Introduction letter not found.' });
      if (draft.sourceType === 'TEXT' && !draft.letterText?.trim()) return res.status(400).json({ error: 'Enter and save the approved letter text before publishing.' });
      if (draft.sourceType === 'PDF' && !(draft.storagePath || draft.fileBase64)) return res.status(400).json({ error: 'Upload and save the approved PDF before publishing.' });
    }
    const letter = await store.setIntroductionLetterPublished(req.params.id, req.body.isPublished);
    if (!letter) return res.status(404).json({ error: 'Introduction letter not found.' });
    const school = await store.getSchoolById(letter.schoolId);
    return res.json({ letter: { ...publicIntroductionLetter(letter), schoolName: school?.name || 'Unknown school' } });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to update publication status.' });
  }
});

app.delete('/api/admin/introduction-letters/:id', async (req: Request, res: Response) => {
  try {
    const admin = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(admin)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete introduction letters.' });
    const letter = await store.deleteIntroductionLetter(req.params.id);
    if (!letter) return res.status(404).json({ error: 'Introduction letter not found.' });
    if (store.isSupabase && letter.storagePath) {
      const { error } = await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).remove([letter.storagePath]);
      if (error) console.error('Introduction-letter PDF cleanup failed:', error.message);
    }
    return res.json({ message: 'Introduction letter deleted.' });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to delete the introduction letter.' });
  }
});

app.get('/api/student/introduction-letter', async (req: Request, res: Response) => {
  try {
    const student = await authenticatedUser(req);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED') return res.status(403).json({ error: 'An approved student account is required.' });
    if (!student.assignedSchoolId || !student.level || student.pendingReassignment) {
      return res.json({ available: false, schoolName: student.assignedSchoolName || null, level: student.level || null });
    }
    const [school, letter] = await Promise.all([
      store.getSchoolById(student.assignedSchoolId),
      store.getIntroductionLetterBySchoolLevel(student.assignedSchoolId, student.level)
    ]);
    return res.json({
      available: Boolean(letter?.isPublished && (letter.sourceType === 'PDF' ? (letter.storagePath || letter.fileBase64) : letter.letterText?.trim())),
      schoolName: school?.name || student.assignedSchoolName || 'Assigned school',
      level: student.level
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to check introduction-letter availability.' });
  }
});

app.get('/api/student/introduction-letter/download', async (req: Request, res: Response) => {
  try {
    const student = await authenticatedUser(req);
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED') return res.status(403).json({ error: 'An approved student account is required.' });
    if (!student.assignedSchoolId || !student.level || student.pendingReassignment) {
      return res.status(400).json({ error: 'A current assigned school and level are required before downloading this letter.' });
    }
    const [school, letter] = await Promise.all([
      store.getSchoolById(student.assignedSchoolId),
      store.getIntroductionLetterBySchoolLevel(student.assignedSchoolId, student.level)
    ]);
    if (!school || !letter?.isPublished || (letter.sourceType === 'TEXT' && !letter.letterText?.trim())) return res.status(404).json({ error: 'The approved introduction letter for your assigned school and level has not been published yet.' });
    const students = await getIntroductionLetterStudents(student.assignedSchoolId, student.level);
    let signedUrl: string | undefined;
    let base64 = letter.fileBase64;
    if (letter.sourceType === 'PDF' && store.isSupabase && letter.storagePath) {
      const { data, error } = await supabaseAdmin.storage.from(INTRODUCTION_LETTER_BUCKET).createSignedUrl(letter.storagePath!, 120);
      if (error || !data?.signedUrl) return res.status(500).json({ error: 'The approved PDF is temporarily unavailable.' });
      signedUrl = data.signedUrl;
      base64 = undefined;
    }
    return res.json({
      sourceType: letter.sourceType,
      schoolName: school.name,
      level: student.level,
      letterText: letter.letterText,
      signatoryName: letter.signatoryName || '',
      signatoryDesignation: letter.signatoryDesignation || '',
      signedUrl,
      base64,
      students,
      fileName: safeDownloadName(school.name, student.level)
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to prepare the introduction-letter download.' });
  }
});


app.get('/api/departments-programmes', async (req: Request, res: Response) => {
  try {
    const [departments, programmes] = await Promise.all([
      store.getDepartments(),
      store.getProgrammes()
    ]);
    res.json({ departments, programmes });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load reference data' });
  }
});

app.get('/api/registration/semesters', async (_req: Request, res: Response) => {
  try {
    const semesters = await store.getSemesters();
    return res.json({ semesters });
  } catch {
    return res.status(500).json({ error: 'Failed to load registration semesters.' });
  }
});

app.post('/api/auth/register', async (_req: Request, res: Response) => {
  return res.status(403).json({ error: 'Student self-registration is disabled. Accounts must be created by an administrator.' });
});

// Legacy route retained only as an explicit closed endpoint.
app.post('/api/auth/register-legacy', async (_req: Request, res: Response) => {
  return res.status(403).json({ error: 'Student self-registration is disabled. Accounts must be created by an administrator.' });
});

app.post('/api/auth/change-password', async (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const authUser = await authenticatedUser(req);
    if (!authUser || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'A valid current password and a new password of at least 8 characters are required.' });
    }
    const result = await store.changePassword(authUser.id, currentPassword, newPassword);
    return result.success ? res.json(result) : res.status(400).json({ error: result.message });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Password change failed.' });
  }
});

app.get('/api/admin/system-settings', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can view system settings.' });
    if (!store.isSupabase) return res.json({ settings: {
      student_default_password: { password: 'STS@2026', mustChangeOnFirstLogin: true },
      student_distribution: { enabled: true, minimumPerLevel: 13, overflowPerLevel: 14, balanceDistribution: true }
    } });
    const { data, error } = await supabaseAdmin.from('system_settings').select('key,value').order('key');
    if (error) throw error;
    const settings = Object.fromEntries((data || []).map(row => [row.key, row.value || {}]));
    return res.json({ settings });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to load system settings.' });
  }
});

app.put('/api/admin/system-settings', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can update system settings.' });
    const entries = req.body?.settings;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return res.status(400).json({ error: 'Settings must be provided as an object.' });

    if (entries.student_default_password?.password) {
      const password = String(entries.student_default_password.password);
      if (password.length < 8) return res.status(400).json({ error: 'The default student password must contain at least 8 characters.' });
    }

    if (!store.isSupabase) return res.json({ settings: entries });
    for (const [key, value] of Object.entries(entries)) {
      const { error } = await supabaseAdmin.from('system_settings').upsert({ key, value, updated_by: authUser.id, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) throw error;
    }
    return res.json({ settings: entries });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to save system settings.' });
  }
});

app.post('/api/admin/students/reset-password', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can reset student passwords.' });
    const studentId = String(req.body?.studentId || '').trim();
    const requestedPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!studentId) return res.status(400).json({ error: 'Student is required.' });
    const student = await store.getUserById(studentId);
    if (!student || student.role !== 'STUDENT') return res.status(404).json({ error: 'Student account was not found.' });

    let password = requestedPassword;
    if (!password) {
      if (!store.isSupabase) return res.status(503).json({ error: 'Password reset requires Supabase Auth.' });
      const { data } = await supabaseAdmin.from('system_settings').select('value').eq('key', 'student_default_password').maybeSingle();
      password = String(data?.value?.password || 'STS@2026');
    }
    if (password.length < 8) return res.status(400).json({ error: 'The temporary password must contain at least 8 characters.' });

    const { error } = await supabaseAdmin.auth.admin.updateUserById(studentId, { password });
    if (error) throw error;
    const resetProfile = await supabaseAdmin.from('users').update({ must_change_password: true, password_changed_at: null }).or(`id.eq.${studentId},auth_id.eq.${studentId}`);
    if (resetProfile.error?.message?.includes("must_change_password") || resetProfile.error?.message?.includes("password_changed_at")) {
      console.warn('Password metadata columns are pending migration:', resetProfile.error.message);
    }
    return res.json({ message: 'Student password reset successfully.', mustChangePassword: true });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to reset the student password.' });
  }
});

app.post('/api/admin/student-import/preview', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can import students.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'Student imports require Supabase persistence.' });

    const students = Array.isArray(req.body?.students) ? req.body.students : [];
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'student-import.csv';
    const level = Number(req.body?.level);
    const academicYear = typeof req.body?.academicYear === 'string' ? req.body.academicYear.trim() : '';
    if (!students.length) return res.status(400).json({ error: 'The uploaded file contains no student records.' });
    if (![100, 200, 300, 400].includes(level)) return res.status(400).json({ error: 'Choose a valid student level before previewing the import.' });
    if (!/^\d{4}\/\d{4}$/.test(academicYear) || Number(academicYear.slice(5)) !== Number(academicYear.slice(0, 4)) + 1) {
      return res.status(400).json({ error: 'Choose a valid academic year, for example 2026/2027.' });
    }

    const [schools, usersResult] = await Promise.all([
      store.getAllSchools(),
      supabaseAdmin.from('users').select('id,index_number,role,assigned_school_id,level').eq('role', 'STUDENT')
    ]);
    if (usersResult.error) throw usersResult.error;

    const currentLevelCounts = new Map<string, Record<number, number>>();
    for (const student of usersResult.data || []) {
      if (!student.assigned_school_id || !student.level) continue;
      const counts = currentLevelCounts.get(student.assigned_school_id) || {};
      counts[Number(student.level)] = (counts[Number(student.level)] || 0) + 1;
      currentLevelCounts.set(student.assigned_school_id, counts);
    }
    const distributionSchools = schools.map(school => ({
      id: school.id,
      name: school.name,
      active: school.status === 'ACTIVE',
      currentLevelCounts: currentLevelCounts.get(school.id) || {}
    }));

    const existingIndexes = new Set((usersResult.data || []).map(row => normalizeIndexNumber(row.index_number)).filter(Boolean));
    const seenIndexes = new Set<string>();
    const normalizedStudents = students.map((row: any) => {
      const indexNumber = normalizeIndexNumber(row.indexNumber || row.index_number);
      return {
        fullName: String(row.fullName || row.name || '').trim(),
        indexNumber,
        departmentName: String(row.departmentName || row.department_name || '').trim() || undefined,
        programmeName: String(row.programmeName || row.programme || '').trim() || undefined,
        programmeId: row.programmeId || row.programme_id || undefined,
        programmeCategory: String(row.programmeCategory || row.category || '').trim().toUpperCase() || inferProgrammeCategory(indexNumber || '') || undefined,
        gender: (() => {
          const value = String(row.gender || row.sex || '').trim().toLowerCase();
          return value === 'female' || value === 'f' ? 'Female' : value === 'male' || value === 'm' ? 'Male' : null;
        })(),
        level
      };
    });

    const allocation = distributeStudents(normalizedStudents, distributionSchools, {
      ignoreEligibilityRules: true,
      ignoreCapacity: true
    });
    const batchId = `import-${randomUUID()}`;
    const { error: batchInsertError } = await supabaseAdmin.from('student_import_batches').insert({
      id: batchId,
      file_name: fileName,
      status: 'PREVIEW',
      uploaded_by: authUser.id,
      academic_year: academicYear,
      level,
      summary: {}
    });
    if (batchInsertError) throw batchInsertError;

    const rows: Array<Record<string, any>> = [];
    for (let index = 0; index < allocation.length; index++) {
      const item = allocation[index];
      const normalizedIndex = normalizeIndexNumber(item.student.indexNumber);
      let status = item.schoolId ? 'READY' : 'INVALID';
      let reason = item.reason;

      if (!normalizedIndex) {
        status = 'INVALID';
        reason = 'Invalid Index Number';
      } else if (seenIndexes.has(normalizedIndex)) {
        status = 'DUPLICATE';
        reason = 'Duplicate Index Number in uploaded file';
      } else if (existingIndexes.has(normalizedIndex)) {
        status = 'EXISTING';
        reason = 'Student account already exists';
      }
      if (normalizedIndex) seenIndexes.add(normalizedIndex);

      rows.push({
        id: `import-row-${randomUUID()}`,
        batch_id: batchId,
        index_number: normalizedIndex || null,
        full_name: item.student.fullName,
        programme_category: item.student.programmeCategory || null,
        department_name: item.student.departmentName || null,
        programme_name: item.student.programmeName || null,
        gender: item.student.gender || null,
        level: item.student.level || null,
        academic_year: academicYear,
        proposed_school_id: item.schoolId || null,
        proposed_school_name: item.schoolName || null,
        status,
        reason: status === 'READY' ? null : reason,
        account_created: false
      });
    }

    const { error: rowsError } = await supabaseAdmin.from('student_import_rows').insert(rows);
    if (rowsError) throw rowsError;

    const summary = {
      total: rows.length,
      ready: rows.filter(row => row.status === 'READY').length,
      existing: rows.filter(row => row.status === 'EXISTING').length,
      duplicates: rows.filter(row => row.status === 'DUPLICATE').length,
      invalid: rows.filter(row => row.status === 'INVALID').length,
      assigned: rows.filter(row => row.status === 'READY' && row.proposed_school_id).length,
      unassigned: rows.filter(row => row.status === 'READY' && !row.proposed_school_id).length
    };
    await supabaseAdmin.from('student_import_batches').update({ summary }).eq('id', batchId);
    return res.json({ batchId, summary, rows });
  } catch (error: any) {
    const migrationMessage = studentImportSchemaMessage(error);
    if (migrationMessage) return res.status(503).json({ error: migrationMessage });
    return res.status(500).json({ error: error?.message || 'Unable to preview student import.' });
  }
});

app.post('/api/admin/student-import/confirm', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can confirm student imports.' });
    const batchId = String(req.body?.batchId || '').trim();
    if (!batchId) return res.status(400).json({ error: 'Import batch is required.' });

    const { data: batch, error: batchError } = await supabaseAdmin.from('student_import_batches').select('*').eq('id', batchId).eq('uploaded_by', authUser.id).maybeSingle();
    if (batchError) throw batchError;
    if (!batch) return res.status(404).json({ error: 'Import batch was not found.' });
    if (batch.status === 'COMPLETED') return res.status(409).json({ error: 'This import batch has already been completed.' });

    const { data: setting } = await supabaseAdmin.from('system_settings').select('value').eq('key', 'student_default_password').maybeSingle();
    const defaultPassword = String(setting?.value?.password || 'STS@2026');
    const mustChange = setting?.value?.mustChangeOnFirstLogin !== false;

    const { data: rows, error: rowsError } = await supabaseAdmin.from('student_import_rows').select('*').eq('batch_id', batchId).eq('status', 'READY');
    if (rowsError) throw rowsError;

    let created = 0;
    let failed = 0;
    let assigned = 0;
    const warnings: string[] = [];
    for (const row of rows || []) {
      if (row.account_created) continue;
      const nameParts = String(row.full_name || '').trim().split(/\s+/);
      const firstName = nameParts.shift() || 'Student';
      const lastName = nameParts.pop() || 'Account';
      const middleName = nameParts.join(' ') || null;
      const normalizedIndex = normalizeIndexNumber(row.index_number);
      if (!normalizedIndex) {
        const { error: rowUpdateError } = await supabaseAdmin.from('student_import_rows').update({ status: 'INVALID', reason: 'Invalid Index Number' }).eq('id', row.id);
        if (rowUpdateError) throw rowUpdateError;
        failed++;
        continue;
      }
      const email = `${normalizedIndex.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')}@sts.edu`;

      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: defaultPassword,
        email_confirm: true,
        user_metadata: { firstName, middleName, lastName, role: 'STUDENT', indexNumber: normalizedIndex }
      });
      if (authError || !authData.user) {
        const reason = authError?.message || 'Authentication account could not be created';
        const { error: rowUpdateError } = await supabaseAdmin.from('student_import_rows').update({ status: 'FAILED', reason }).eq('id', row.id);
        if (rowUpdateError) throw rowUpdateError;
        failed++;
        continue;
      }

      const authId = authData.user.id;
      const studentId = `STS/2026/${authId.slice(0, 8).replace(/-/g, '').toUpperCase()}`;
      const profilePayload: Record<string, any> = {
        id: authId,
        auth_id: authId,
        student_id: studentId,
        email,
        role: 'STUDENT',
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        index_number: normalizedIndex,
        programme_name: row.programme_name || null,
        department_name: row.department_name || null,
        gender: row.gender || null,
        level: row.level || null,
        academic_year: row.academic_year || batch.academic_year || null,
        status: 'APPROVED',
        active: true,
        ...(mustChange ? { must_change_password: true } : {}),
        ...(mustChange ? { default_password_assigned: true } : {}),
        assigned_school_id: row.proposed_school_id || null,
        assigned_school_name: row.proposed_school_name || null,
        pending_reassignment: false,
        created_at: new Date().toISOString()
      };

      let profileError: any = null;
      const fullProfile = await supabaseAdmin.from('users').insert(profilePayload);
      profileError = fullProfile.error;
      if (profileError?.message?.includes('default_password_assigned') || profileError?.message?.includes('must_change_password')) {
        const baseProfile = { ...profilePayload };
        delete baseProfile.must_change_password;
        delete baseProfile.default_password_assigned;
        const fallbackProfile = await supabaseAdmin.from('users').insert(baseProfile);
        profileError = fallbackProfile.error;
      }
      if (profileError) {
        const { error: deleteAuthError } = await supabaseAdmin.auth.admin.deleteUser(authId);
        if (deleteAuthError) console.error('Failed to remove auth account after profile creation failed:', deleteAuthError.message);
        const { error: rowUpdateError } = await supabaseAdmin.from('student_import_rows').update({ status: 'FAILED', reason: profileError.message }).eq('id', row.id);
        if (rowUpdateError) throw rowUpdateError;
        failed++;
        continue;
      }

      const { error: createdRowError } = await supabaseAdmin.from('student_import_rows')
        .update({ account_created: true, user_id: authId })
        .eq('id', row.id);
      if (createdRowError) throw createdRowError;
      created++;

      if (row.proposed_school_id) {
        assigned++;
        const { error: assignmentError } = await supabaseAdmin.from('student_assignments').insert({
          id: `assignment-${randomUUID()}`,
          student_id: authId,
          student_name: row.full_name,
          school_id: row.proposed_school_id,
          school_name: row.proposed_school_name,
          level: row.level,
          department_name: row.department_name,
          programme_name: row.programme_name,
          assigned_by: authUser.id
        });
        if (assignmentError) {
          warnings.push(`${normalizedIndex}: the school is assigned, but assignment history could not be saved.`);
          console.error('Imported student assignment history could not be saved:', assignmentError.message);
        }
      }
    }

    const summary = { ...batch.summary, created, assigned, failed };
    const { error: completeError } = await supabaseAdmin.from('student_import_batches').update({ status: 'COMPLETED', summary, completed_at: new Date().toISOString() }).eq('id', batchId);
    if (completeError) throw completeError;
    const { error: auditError } = await supabaseAdmin.from('audit_logs').insert({
      id: `log-${randomUUID()}`,
      user_id: authUser.id,
      user_name: `${authUser.firstName} ${authUser.lastName}`,
      user_role: authUser.role,
      action: 'STUDENT_IMPORT_COMPLETED',
      details: `Imported ${created} student accounts; ${assigned} assigned to schools; ${failed} failed. Batch ${batchId}.`,
      timestamp: new Date().toISOString()
    });
    if (auditError) {
      warnings.push('The student import completed, but its audit log could not be saved.');
      console.error('Student import audit log could not be saved:', auditError.message);
    }

    return res.json({
      message: `Created ${created} of ${rows?.length || 0} student accounts; ${assigned} assigned to schools${failed ? `; ${failed} failed` : ''}.`,
      summary,
      warnings
    });
  } catch (error: any) {
    const migrationMessage = studentImportSchemaMessage(error);
    if (migrationMessage) return res.status(503).json({ error: migrationMessage });
    return res.status(500).json({ error: error?.message || 'Unable to confirm student import.' });
  }
});

app.post('/api/admin/student-import/assign', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can assign imported students.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'Student assignment requires Supabase persistence.' });
    const batchId = String(req.body?.batchId || '').trim();
    if (!batchId) return res.status(400).json({ error: 'Import batch is required.' });

    const { data: batch, error: batchError } = await supabaseAdmin
      .from('student_import_batches')
      .select('id,status,uploaded_by,assignment_completed_at')
      .eq('id', batchId)
      .eq('uploaded_by', authUser.id)
      .maybeSingle();
    if (batchError) throw batchError;
    if (!batch) return res.status(404).json({ error: 'Import batch was not found.' });
    if (batch.status !== 'COMPLETED') return res.status(409).json({ error: 'Confirm the student import before assigning students.' });
    if (batch.assignment_completed_at) return res.status(409).json({ error: 'Students from this import have already been assigned.' });

    const { data: rows, error: rowsError } = await supabaseAdmin
      .from('student_import_rows')
      .select('id,user_id,index_number,full_name,programme_category,department_name,programme_name,level')
      .eq('batch_id', batchId)
      .eq('status', 'READY')
      .eq('account_created', true);
    if (rowsError) throw rowsError;
    if (!rows?.length) return res.status(400).json({ error: 'This import contains no created student accounts to assign.' });

    const importedIds = rows.map(row => row.user_id).filter(Boolean);
    if (importedIds.length !== rows.length) return res.status(409).json({ error: 'Some imported accounts are missing. Review the import results before assigning schools.' });
    const importedIdSet = new Set<string>(importedIds);
    const [schools, usersResult] = await Promise.all([
      store.getAllSchools(),
      supabaseAdmin.from('users').select('id,assigned_school_id,level').eq('role', 'STUDENT')
    ]);
    if (usersResult.error) throw usersResult.error;
    const activeSchools = schools.filter(school => school.status === 'ACTIVE');
    if (!activeSchools.length) return res.status(400).json({ error: 'Add at least one active school before assigning students.' });

    const currentLevelCounts = new Map<string, Record<number, number>>();
    for (const student of usersResult.data || []) {
      if (!student.assigned_school_id || !student.level || importedIdSet.has(student.id)) continue;
      const counts = currentLevelCounts.get(student.assigned_school_id) || {};
      counts[Number(student.level)] = (counts[Number(student.level)] || 0) + 1;
      currentLevelCounts.set(student.assigned_school_id, counts);
    }

    const allocations = distributeStudents(
      rows.map(row => ({
        fullName: String(row.full_name || ''),
        indexNumber: normalizeIndexNumber(row.index_number) || '',
        programmeName: row.programme_name || undefined,
        programmeCategory: row.programme_category || inferProgrammeCategory(row.index_number || '') || undefined,
        level: Number(row.level)
      })),
      activeSchools.map(school => ({
        id: school.id,
        name: school.name,
        active: true,
        currentLevelCounts: currentLevelCounts.get(school.id) || {}
      })),
      { ignoreEligibilityRules: true, ignoreCapacity: true }
    );

    const assignmentErrors: string[] = [];
    let assigned = 0;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const allocation = allocations[index];
      const school = activeSchools.find(candidate => candidate.id === allocation.schoolId);
      if (!school || !row.user_id) {
        assignmentErrors.push(`${row.index_number || row.full_name}: no active school could be selected.`);
        continue;
      }

      const { error: updateError } = await supabaseAdmin.from('users').update({
        assigned_school_id: school.id,
        assigned_school_name: school.name,
        pending_reassignment: false
      }).eq('id', row.user_id);
      if (updateError) {
        assignmentErrors.push(`${row.index_number}: ${updateError.message}`);
        continue;
      }

      const { error: historyError } = await supabaseAdmin.from('student_assignments').insert({
        id: `assignment-${randomUUID()}`,
        student_id: row.user_id,
        student_name: row.full_name,
        school_id: school.id,
        school_name: school.name,
        level: row.level,
        department_name: row.department_name || null,
        programme_name: row.programme_name,
        assigned_by: authUser.id
      });
      if (historyError) {
        assignmentErrors.push(`${row.index_number}: school was set, but assignment history could not be saved (${historyError.message}).`);
        continue;
      }

      const { error: rowUpdateError } = await supabaseAdmin.from('student_import_rows').update({
        proposed_school_id: school.id,
        proposed_school_name: school.name
      }).eq('id', row.id);
      if (rowUpdateError) {
        assignmentErrors.push(`${row.index_number}: school was set, but import history could not be updated (${rowUpdateError.message}).`);
        continue;
      }
      assigned++;
    }

    if (assignmentErrors.length) {
      console.error('Student import school assignment was partially completed:', assignmentErrors);
      return res.status(500).json({
        error: `Assigned ${assigned} of ${rows.length} students. Resolve the reported errors and retry.`,
        assigned,
        total: rows.length,
        failures: assignmentErrors
      });
    }

    for (const school of activeSchools) {
      const { count, error: countError } = await supabaseAdmin.from('users')
        .select('id', { count: 'exact', head: true })
        .eq('assigned_school_id', school.id)
        .eq('role', 'STUDENT');
      if (countError) throw countError;
      const { error: schoolUpdateError } = await supabaseAdmin.from('schools')
        .update({ student_count: count || 0 })
        .eq('id', school.id);
      if (schoolUpdateError) throw schoolUpdateError;
    }

    const { error: completeError } = await supabaseAdmin.from('student_import_batches')
      .update({ assignment_completed_at: new Date().toISOString() })
      .eq('id', batchId);
    if (completeError) throw completeError;

    return res.json({ message: `Assigned all ${assigned} imported students across active schools.`, assigned, total: rows.length });
  } catch (error: any) {
    const migrationMessage = studentImportSchemaMessage(error);
    if (migrationMessage) return res.status(503).json({ error: migrationMessage });
    console.error('Student import school assignment failed:', error?.message || 'Unknown error');
    return res.status(500).json({ error: error?.message || 'Unable to assign imported students to schools.' });
  }
});

app.post('/api/admin/lecturer-import', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can import lecturers.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'Lecturer imports require Supabase Auth.' });
    const input: Array<Record<string, unknown>> = Array.isArray(req.body?.lecturers) ? req.body.lecturers : [];
    if (!input.length || input.length > 500) return res.status(400).json({ error: 'Upload between 1 and 500 lecturer records.' });

    const schools = await store.getAllSchools();
    const schoolMap = new Map(schools.filter(school => school.status === 'ACTIVE').map(school => [school.id, school]));
    const lecturers = input.map((row: Record<string, unknown>) => {
      const fullName = String(row.fullName || '').trim().replace(/\s+/g, ' ');
      const schoolId = String(row.schoolId || '').trim();
      const email = String(row.email || '').trim().toLowerCase();
      const phone = String(row.phone || '').trim();
      const inputLevels = Array.isArray(row.assignedLevels) ? row.assignedLevels as unknown[] : [];
      const validLevels = inputLevels.map(value => Number(value)).filter((level): level is StudyLevel => [100, 200, 300, 400].includes(level));
      const genderValue = String(row.gender || '').trim().toLowerCase();
      const gender = genderValue === 'female' || genderValue === 'f' ? 'Female' : genderValue === 'male' || genderValue === 'm' ? 'Male' : null;
      const assignedLevels: StudyLevel[] = Array.from(new Set<StudyLevel>(validLevels));
      return { fullName, schoolId, email, phone, assignedLevels, gender };
    });
    if (lecturers.some(row => !row.fullName || !schoolMap.has(row.schoolId) || !row.assignedLevels.length || (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)))) {
      return res.status(400).json({ error: 'Each lecturer needs a name, active school, at least one valid level, and a valid email when provided.' });
    }
    const suppliedEmails = lecturers.map(row => row.email).filter(Boolean);
    if (new Set(suppliedEmails).size !== suppliedEmails.length) return res.status(400).json({ error: 'The file contains duplicate email addresses.' });

    const imported: Array<{ id: string; fullName: string; email: string; password: string; phone: string; schoolId: string; schoolName: string; assignedLevels: number[] }> = [];
    const failures: string[] = [];
    for (const lecturer of lecturers) {
      const [firstName, ...remainingNames] = lecturer.fullName.split(' ');
      const lastName = remainingNames.pop() || firstName;
      const middleName = remainingNames.join(' ') || null;
      const accountId = randomUUID();
      const email = lecturer.email || `lecturer.${accountId.slice(0, 8)}@sts.edu`;
      const password = `${randomUUID().replace(/-/g, '').slice(0, 12)}aA1!`;
      const school = schoolMap.get(lecturer.schoolId)!;
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { firstName, middleName, lastName, role: 'LECTURER' }
      });
      if (authError || !authData.user) {
        failures.push(`${lecturer.fullName}: ${authError?.message || 'Account creation failed.'}`);
        continue;
      }

      const profile = {
        id: authData.user.id,
        auth_id: authData.user.id,
        staff_id: `STS-LECT-${authData.user.id.slice(0, 8).toUpperCase()}`,
        email,
        phone: lecturer.phone,
        role: 'LECTURER',
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        gender: lecturer.gender,
        assigned_school_id: school.id,
        assigned_school_name: school.name,
        assigned_levels: lecturer.assignedLevels,
        active: true,
        status: 'APPROVED',
        must_change_password: true,
        created_at: new Date().toISOString()
      };
      let { error: profileError } = await supabaseAdmin.from('users').insert(profile);
      if (profileError?.message.includes('must_change_password')) {
        const fallbackProfile = { ...profile };
        delete (fallbackProfile as any).must_change_password;
        const fallback = await supabaseAdmin.from('users').insert(fallbackProfile);
        profileError = fallback.error;
      }
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
        failures.push(`${lecturer.fullName}: ${profileError.message}`);
        continue;
      }
      imported.push({ id: authData.user.id, fullName: lecturer.fullName, email, password, phone: lecturer.phone, schoolId: school.id, schoolName: school.name, assignedLevels: lecturer.assignedLevels });
    }

    await supabaseAdmin.from('audit_logs').insert({
      id: `log-${randomUUID()}`,
      user_id: authUser.id,
      user_name: `${authUser.firstName} ${authUser.lastName}`.trim(),
      user_role: authUser.role,
      action: 'LECTURER_IMPORT_COMPLETED',
      details: `Imported ${imported.length} lecturer accounts; ${failures.length} failed. File ${String(req.body?.fileName || 'unknown')}.`,
      timestamp: new Date().toISOString()
    });
    return res.status(201).json({
      lecturers: imported,
      failures,
      message: `Created ${imported.length} lecturer account${imported.length === 1 ? '' : 's'}${failures.length ? `; ${failures.length} failed` : ''}.`
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to import lecturers.' });
  }
});

app.post('/api/staff', async (req: Request, res: Response) => {
  try {
    const { firstName, lastName, phone, schoolId, assignedLevels } = req.body || {};
    const authUser = await authenticatedUser(req);
    const adminId = authUser?.id;
    const levels = Array.isArray(assignedLevels)
      ? assignedLevels.map(Number).filter((level): level is StudyLevel => [100, 200, 300, 400].includes(level))
      : [];
    if (!firstName || !lastName || !schoolId || !adminId || !levels.length) {
      return res.status(400).json({ error: 'Name, school, administrator, and at least one assigned level are required.' });
    }
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can create supervisor accounts.' });
    const result = await store.createStaff({ firstName, lastName, phone, schoolId, assignedLevels: levels, adminId });
    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to create staff account.' });
  }
});

app.post('/api/staff/promote', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR'].includes(authUser.role)) {
      return res.status(403).json({ error: 'Only authorized administrators or coordinators can promote supervisors.' });
    }
    const lecturerId = String(req.body?.lecturerId || '');
    const schoolIds = Array.isArray(req.body?.schoolIds) ? req.body.schoolIds.map(String).filter(Boolean) : [];
    const assignedLevels = Array.isArray(req.body?.assignedLevels)
      ? req.body.assignedLevels.map(Number).filter((level: number) => [100, 200, 300].includes(level))
      : [];
    if (!lecturerId || !schoolIds.length || !assignedLevels.length) {
      return res.status(400).json({ error: 'Lecturer, at least one school, and at least one approved level are required.' });
    }
    const user = await store.promoteSupervisor(lecturerId, { schoolIds, assignedLevels: assignedLevels as StudyLevel[] }, { id: authUser.id, name: `${authUser.firstName} ${authUser.lastName}`.trim() });
    if (!user) return res.status(404).json({ error: 'Lecturer account or school assignment was not found.' });
    return res.json({ user, message: 'Lecturer promoted to Supervisor successfully.' });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to promote supervisor.' });
  }
});

app.patch('/api/staff/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can update supervisor assignments.' });
    const { schoolId, assignedLevels } = req.body || {};
    const levels = Array.isArray(assignedLevels) ? assignedLevels.map(Number).filter((level): level is StudyLevel => [100, 200, 300, 400].includes(level)) : [];
    if (!schoolId || !levels.length) return res.status(400).json({ error: 'School and at least one assigned level are required.' });
    const updatedUser = await store.updateStaff(req.params.id, { schoolId, assignedLevels: levels }, `${authUser.firstName} ${authUser.lastName}`);
    if (!updatedUser) return res.status(404).json({ error: 'Staff account or school not found.' });
    return res.json({ user: updatedUser });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to update staff assignment.' });
  }
});

app.delete('/api/staff/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete supervisors.' });
    const deleted = await store.deleteStaff(req.params.id);
    return deleted ? res.json({ message: 'Supervisor deleted successfully.' }) : res.status(404).json({ error: 'Supervisor not found.' });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to delete supervisor.' });
  }
});

app.post('/api/assessment-officers', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can create assessment officer accounts.' });
    const { firstName, lastName, phone } = req.body || {};
    if (!firstName || !lastName) return res.status(400).json({ error: 'First name and last name are required.' });
    return res.status(201).json(await store.createAssessmentOfficer({ firstName, lastName, phone, adminId: authUser.id, requestId: typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined }));
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to create assessment officer account.' });
  }
});

app.delete('/api/assessment-officers/:id', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete assessment officers.' });
  const deleted = await store.deleteAssessmentOfficer(req.params.id);
  return deleted ? res.json({ message: 'Assessment officer deleted successfully.' }) : res.status(404).json({ error: 'Assessment officer not found.' });
});

app.get('/api/staff/:staffId/students', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['LECTURER', 'STAFF', 'SUPERVISOR'].includes(authUser.role) || authUser.id !== req.params.staffId) {
      return res.status(403).json({ error: 'Staff access is restricted to the authenticated account.' });
    }
    const rawLevel = req.query.level ? Number(req.query.level) : undefined;
    const level = [100, 200, 300, 400].includes(rawLevel as number) ? rawLevel as StudyLevel : undefined;
    const students = await store.getStaffStudents(req.params.staffId, level);
    return res.json({ students });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to load assigned students.' });
  }
});

app.get('/api/weekly-report-assessments', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR', 'LECTURER', 'STAFF', 'SUPERVISOR', 'ASSESSMENT_OFFICER'].includes(authUser.role)) return res.status(403).json({ error: 'Authentication is required to view weekly assessments.' });
    if (!store.isSupabase) return res.json({ assessments: [] });
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : '';
    let query = supabaseAdmin.from('weekly_report_assessments').select('*').order('week_number', { ascending: true });
    if (['LECTURER', 'STAFF', 'SUPERVISOR'].includes(authUser.role)) {
      if (!studentId) return res.status(400).json({ error: 'Select an assigned student to view weekly assessments.' });
      const student = await store.getUserById(studentId);
      if (!student || student.role !== 'STUDENT' || student.assignedSchoolId !== authUser.assignedSchoolId || !student.level || !(authUser.assignedLevels || []).includes(student.level)) {
        return res.status(403).json({ error: 'This student is outside your school or level assignment.' });
      }
      query = query.eq('student_id', studentId).eq('school_id', authUser.assignedSchoolId);
    } else if (authUser.role === 'ASSESSMENT_OFFICER') {
      const requestedLevel = req.query.level ? Number(req.query.level) : undefined;
      if (![100, 200, 300, 400].includes(requestedLevel || 0)) return res.status(400).json({ error: 'A valid dispatched level is required.' });
      const notifications = await store.getUserNotifications(authUser.id);
      const dispatched = notifications.some(notification => notification.title === `Final scores ready: Level ${requestedLevel}`);
      if (!dispatched) return res.status(403).json({ error: 'This final-score level has not been sent to you.' });
      query = query.eq('level', requestedLevel);
      if (studentId) query = query.eq('student_id', studentId);
    } else {
      if (studentId) query = query.eq('student_id', studentId);
      if (typeof req.query.schoolId === 'string') query = query.eq('school_id', req.query.schoolId);
      if (typeof req.query.academicYear === 'string') query = query.eq('academic_year', req.query.academicYear);
    }
    const { data, error } = await query;
    if (error) throw error;
    return res.json({ assessments: data || [] });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to load weekly assessments.' });
  }
});

app.post('/api/weekly-report-assessments', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['LECTURER', 'STAFF', 'SUPERVISOR'].includes(authUser.role)) return res.status(403).json({ error: 'Only assigned lecturers and supervisors can score weekly reports.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'Weekly report scoring requires Supabase persistence.' });
    const studentId = String(req.body?.studentId || '').trim();
    const weekNumber = Number(req.body?.weekNumber);
    const score = Number(req.body?.score);
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const student = studentId ? await store.getUserById(studentId) : undefined;
    if (!student || student.role !== 'STUDENT' || student.status !== 'APPROVED' || student.pendingReassignment || student.assignedSchoolId !== authUser.assignedSchoolId || !student.level || !(authUser.assignedLevels || []).includes(student.level)) {
      return res.status(403).json({ error: 'This student is outside your active school or level assignment.' });
    }
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6 || !Number.isFinite(score) || score < 0 || score > 5) {
      return res.status(400).json({ error: 'Choose a week from 1 to 6 and a score from 0 to 5.' });
    }
    const academicYear = String(req.body?.academicYear || student.academicYear || '').trim();
    if (!/^\d{4}\/\d{4}$/.test(academicYear)) return res.status(400).json({ error: 'The student needs a valid academic year before weekly scores can be saved.' });
    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin.from('weekly_report_assessments').upsert({
      id: `weekly-${randomUUID()}`,
      student_id: student.id,
      supervisor_id: authUser.id,
      school_id: student.assignedSchoolId,
      academic_year: academicYear,
      level: student.level,
      week_number: weekNumber,
      score,
      comment: comment || null,
      status: 'SUBMITTED',
      updated_at: now
    }, { onConflict: 'student_id,academic_year,week_number' }).select().single();
    if (error) throw error;
    return res.status(201).json({ assessment: data });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to save weekly assessment.' });
  }
});

app.get('/api/presentation-results', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR', 'STAFF', 'SUPERVISOR', 'ASSESSMENT_OFFICER'].includes(authUser.role)) return res.status(403).json({ error: 'Only administrators, coordinators, supervisors, or assessment officers can view presentation results.' });
    const filters: { studentId?: string; schoolId?: string; level?: StudyLevel; staffId?: string; assessmentId?: string } = {};
    if (req.query.studentId) filters.studentId = String(req.query.studentId);
    if (req.query.schoolId) filters.schoolId = String(req.query.schoolId);
    if (req.query.level) {
      const level = Number(req.query.level);
      if ([100, 200, 300, 400].includes(level)) filters.level = level as StudyLevel;
    }
    if (req.query.assessmentId) filters.assessmentId = String(req.query.assessmentId);
    if (authUser.role === 'ASSESSMENT_OFFICER') {
      if (!filters.level) return res.status(400).json({ error: 'A dispatched level is required.' });
      const notifications = await store.getUserNotifications(authUser.id);
      if (!notifications.some(notification => notification.title === `Final scores ready: Level ${filters.level}`)) return res.status(403).json({ error: 'This final-score level has not been sent to you.' });
    }
    if (['STAFF', 'SUPERVISOR'].includes(authUser.role)) filters.staffId = authUser.id;
    const results = await store.getPresentationResults(filters);
    return res.json({ results });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to load presentation results.' }); }
});

app.patch('/api/presentation-results/:resultId', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || (!['ADMIN', 'STS_COORDINATOR', 'STAFF', 'SUPERVISOR'].includes(authUser.role))) return res.status(403).json({ error: 'Only administrators, coordinators, or supervisors can update presentation results.' });
    const { itemMarks } = req.body || {};
    if (!itemMarks || typeof itemMarks !== 'object') return res.status(400).json({ error: 'Updated assessment marks are required.' });
    const result = await store.updatePresentationResult(req.params.resultId, { staffId: ['ADMIN', 'STS_COORDINATOR'].includes(authUser.role) ? undefined : authUser.id, itemMarks });
    return res.json({ result });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to update presentation result.' }); }
});

app.get('/api/presentation-assessments', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR', 'STAFF', 'SUPERVISOR', 'STUDENT'].includes(authUser.role)) return res.status(403).json({ error: 'Authentication required.' });
    return res.json({ assessments: await store.getPresentationAssessments(!canManageCoordinatorPortal(authUser)) });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to load assessments.' }); }
});

app.post('/api/presentation-assessments', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can configure assessments.' });
    const { level, title, totalMaximumMark, items, active } = req.body || {};
    const validLevels = [100, 200, 300, 400];
    if (!validLevels.includes(Number(level)) || !title || !Array.isArray(items) || !items.length || Number(totalMaximumMark) < 0) return res.status(400).json({ error: 'A level, title, total maximum, and assessment items are required.' });
    const normalizedItems = items.map((item: any, index: number) => ({ id: String(item.id || `item-${index + 1}`), title: String(item.title || '').trim(), maximumMark: Number(item.maximumMark), order: index + 1 }));
    if (normalizedItems.some((item: any) => !item.title || !Number.isFinite(item.maximumMark) || item.maximumMark < 0)) return res.status(400).json({ error: 'Each assessment item needs a title and non-negative maximum mark.' });
    return res.status(201).json({ assessment: await store.createPresentationAssessment({ level: Number(level) as StudyLevel, title, totalMaximumMark: Number(totalMaximumMark), items: normalizedItems, active: Boolean(active), adminId: authUser.id }) });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to save assessment.' }); }
});

app.patch('/api/presentation-assessments/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can configure assessments.' });
    const { title, totalMaximumMark, items, active } = req.body || {};
    if (!title || !Array.isArray(items) || !items.length || Number(totalMaximumMark) < 0) return res.status(400).json({ error: 'A title, total maximum, and assessment items are required.' });
    const normalizedItems = items.map((item: any, index: number) => ({ id: String(item.id || `item-${index + 1}`), title: String(item.title || '').trim(), maximumMark: Number(item.maximumMark), order: index + 1 }));
    if (normalizedItems.some((item: any) => !item.title || !Number.isFinite(item.maximumMark) || item.maximumMark < 0)) return res.status(400).json({ error: 'Each assessment item needs a title and non-negative maximum mark.' });
    return res.json({ assessment: await store.updatePresentationAssessment(req.params.id, { title, totalMaximumMark: Number(totalMaximumMark), items: normalizedItems, active: Boolean(active) }) });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to update assessment.' }); }
});

app.delete('/api/presentation-assessments/:id', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete assessment configurations.' });
  const deleted = await store.deletePresentationAssessment(req.params.id);
  return deleted ? res.json({ message: 'Assessment configuration deleted successfully.' }) : res.status(404).json({ error: 'Assessment configuration not found.' });
});

app.post('/api/presentation-results', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['STAFF', 'SUPERVISOR'].includes(authUser.role)) return res.status(403).json({ error: 'Only authorized supervisors can submit presentation marks.' });
    const { studentId, assessmentId, itemMarks } = req.body || {};
    if (!studentId || !assessmentId || !itemMarks || typeof itemMarks !== 'object') return res.status(400).json({ error: 'Student, assessment, and item marks are required.' });
    return res.status(201).json({ result: await store.submitPresentationResult({ studentId, staffId: authUser.id, assessmentId, itemMarks }) });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to submit presentation marks.' }); }
});

app.post('/api/final-scores/send', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can send final-score lists.' });
    const level = Number(req.body?.level);
    if (![100, 200, 300, 400].includes(level)) return res.status(400).json({ error: 'A valid student level is required.' });
    const officers = (await store.getAllUsers()).filter(user => user.role === 'ASSESSMENT_OFFICER' && user.active !== false);
    if (!officers.length) return res.status(400).json({ error: 'No active assessment officer account is available.' });
    for (const officer of officers) {
      await store.addNotification({ userId: officer.id, title: `Final scores ready: Level ${level}`, message: `The final-score list for Level ${level} is ready for assessment processing.`, type: 'SYSTEM' });
    }
    return res.json({ message: `Final-score list sent to ${officers.length} assessment officer account${officers.length === 1 ? '' : 's'}.` });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to send final-score list.' }); }
});

app.post('/api/assessment-officer/feedback', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!authUser || authUser.role !== 'ASSESSMENT_OFFICER') return res.status(403).json({ error: 'Only assessment officers can send feedback.' });
    if (!message) return res.status(400).json({ error: 'Feedback message is required.' });
    const admins = (await store.getAllUsers()).filter(user => user.role === 'ADMIN' && user.active !== false);
    for (const admin of admins) await store.addNotification({ userId: admin.id, title: `Assessment Officer Report: ${authUser.firstName} ${authUser.lastName}`, message, type: 'SYSTEM' });
    return res.json({ message: 'Feedback sent to the administrator.' });
  } catch (err: any) { return res.status(400).json({ error: err?.message || 'Failed to send feedback.' }); }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { identifier, password } = req.body;
    if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
      return res.status(400).json({ error: 'Enter your index number or email and password.', code: 'VALIDATION' });
    }

    const authResult = await store.loginUser(identifier.trim(), password);
    if (!authResult) {
      return res.status(401).json({ error: 'Incorrect index number/email or password.', code: 'INVALID_CREDENTIALS' });
    }
    if (authResult.user.role === 'STUDENT' && authResult.user.status === 'SUSPENDED') {
      return res.status(403).json({ error: 'This account has been suspended. Contact the STS coordinator for assistance.', code: 'ACCOUNT_SUSPENDED' });
    }

    return res.json({
      message: 'Login successful',
      user: authResult.user,
      token: authResult.token
    });
  } catch (err: any) {
    if (err instanceof AuthServiceError) {
      if (err.status === 429) res.setHeader('Retry-After', '60');
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('Login failed unexpectedly:', err?.message || err);
    return res.status(503).json({ error: 'The sign-in service is temporarily unavailable. Please try again in a moment.', code: 'SERVICE_UNAVAILABLE' });
  }
});

app.post('/api/auth/password-recovery', async (req: Request, res: Response) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  if (!identifier) return res.status(400).json({ error: 'Enter your email, phone number or index number.' });
  if (!store.isSupabase) return res.status(503).json({ error: 'Password recovery is temporarily unavailable.' });

  try {
    let email = identifier.includes('@') ? identifier.toLowerCase() : '';
    if (!email) {
      const indexNumber = normalizeIndexNumber(identifier);
      const lookup = supabaseAdmin.from('users').select('email');
      const { data, error } = indexNumber
        ? await lookup.ilike('index_number', indexNumber).maybeSingle()
        : await lookup.eq('phone', identifier).maybeSingle();
      if (error) throw error;
      email = data?.email || '';
    }

    if (email) {
      const configuredAppUrl = process.env.PUBLIC_APP_URL;
      if (!configuredAppUrl) {
        return res.status(503).json({ error: 'Password recovery is temporarily unavailable.' });
      }
      const appUrl = configuredAppUrl.replace(/\/$/, '');
      const authClient = createIsolatedAuthClient();
      const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo: `${appUrl}/reset-password` });
      if (error) {
        const status = (error as any).status;
        if (status === 429) return res.status(429).json({ error: 'Too many recovery requests. Please wait and try again.' });
        console.error('Password recovery request failed:', error.message);
        return res.status(503).json({ error: 'Password recovery email could not be sent right now. Please try again later.' });
      }
    }

    return res.json({ message: 'If an account matches that identifier, password recovery instructions will be sent to its registered email.' });
  } catch (err: any) {
    console.error('Password recovery lookup failed:', err?.message || 'Unknown error');
    return res.status(503).json({ error: 'Password recovery is temporarily unavailable. Please try again later.' });
  }
});

app.post('/api/auth/password-reset', async (req: Request, res: Response) => {
  const { accessToken, refreshToken, newPassword } = req.body || {};
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'This password reset link is invalid or expired. Request a new link and try again.' });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ error: 'Your new password must be between 8 and 128 characters.' });
  }
  if (!store.isSupabase) return res.status(503).json({ error: 'Password reset is temporarily unavailable.' });

  try {
    const authClient = createIsolatedAuthClient();
    const { data: sessionData, error: sessionError } = await authClient.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (sessionError || !sessionData.session) {
      return res.status(400).json({ error: 'This password reset link is invalid or expired. Request a new link and try again.' });
    }
    const { error } = await authClient.auth.updateUser({ password: newPassword });
    if (error) return res.status(400).json({ error: 'The new password could not be saved. Check the password requirements and try again.' });
    return res.json({ message: 'Your password has been updated. Sign in with your new password.' });
  } catch (err: any) {
    console.error('Password reset failed:', err?.message || 'Unknown error');
    return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please try again.' });
  }
});

app.get('/api/auth/me/:userId', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!authUser || (authUser.role !== 'ADMIN' && authUser.id !== req.params.userId)) return res.status(403).json({ error: 'You can only access your own profile.' });
  let user = authUser.id === req.params.userId ? authUser : await store.getUserById(req.params.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  if (authUser.id === user.id && user.role === 'STUDENT') {
    try {
      const [supervisors, lecturers] = await Promise.all([
        store.getStudentSupervisors(user),
        store.getStudentLinkLecturers(user)
      ]);
      user = {
        ...user,
        assignedSupervisors: supervisors,
        assignedLinkLecturers: lecturers,
        assignedSupervisorName: supervisors[0]?.name,
        assignedSupervisorPhone: supervisors[0]?.phone
      };
    } catch (error: any) {
      console.error('Failed to load student supervisor contacts:', error?.message || 'Unknown error');
      user = { ...user, assignedSupervisors: [], assignedLinkLecturers: [] };
    }
  }
  return res.json({ user });
});

app.get('/api/students', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR', 'ASSESSMENT_OFFICER'].includes(authUser.role)) {
      return res.status(403).json({ error: 'Only administrators and coordinators can view all students.' });
    }
    const requestedLevel = req.query.level ? Number(req.query.level) : undefined;
    if (authUser.role === 'ASSESSMENT_OFFICER') {
      const notifications = await store.getUserNotifications(authUser.id);
      const hasDispatch = notifications.some(notification => notification.title.startsWith('Final scores ready:') && (!requestedLevel || notification.title === `Final scores ready: Level ${requestedLevel}`));
      if (!hasDispatch) return res.json({ students: [] });
    }
    const students = await store.getAllStudents();
    return res.json({ students: requestedLevel ? students.filter(student => student.level === requestedLevel) : students });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load students' });
  }
});

app.post('/api/admin/administrative-users', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only super administrators can create administrative accounts.' });
    }
    if (!store.isSupabase) {
      return res.status(503).json({ error: 'Administrative account creation requires the Supabase production database.' });
    }

    const role = req.body?.role;
    const firstName = String(req.body?.firstName || '').trim();
    const lastName = String(req.body?.lastName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (!['STS_COORDINATOR', 'LECTURER'].includes(role)) {
      return res.status(400).json({ error: 'Only STS Coordinator and Lecturer roles can be created here.' });
    }
    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ error: 'First name, last name, email, and temporary password are required.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'The temporary password must contain 8 to 128 characters.' });
    }

    const { data: existing } = await supabaseAdmin.from('users').select('id').eq('email', email).maybeSingle();
    if (existing) return res.status(409).json({ error: 'An account already exists with this email address.' });

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { firstName, lastName, phone, role }
    });
    if (authError || !authData.user) {
      return res.status(400).json({ error: authError?.message || 'Authentication account could not be created.' });
    }

    const authId = authData.user.id;
    const baseProfile = {
      id: authId,
      auth_id: authId,
      email,
      phone,
      role,
      first_name: firstName,
      last_name: lastName,
      active: true,
      status: 'APPROVED',
      created_at: new Date().toISOString()
    };

    let profileError: any = null;
    const fullProfile = await supabaseAdmin.from('users').insert({
      ...baseProfile,
      must_change_password: true,
      default_password_assigned: true
    });
    profileError = fullProfile.error;

    if (profileError?.message?.includes("default_password_assigned") || profileError?.message?.includes("must_change_password")) {
      const fallbackProfile = await supabaseAdmin.from('users').insert(baseProfile);
      profileError = fallbackProfile.error;
    }

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authId);
      return res.status(400).json({ error: profileError.message });
    }

    await supabaseAdmin.from('audit_logs').insert({
      id: `log-${randomUUID()}`,
      user_id: authUser.id,
      user_name: `${authUser.firstName} ${authUser.lastName}`,
      user_role: authUser.role,
      action: `${role}_CREATED`,
      details: `Created ${role} account ${email}.`,
      timestamp: new Date().toISOString()
    });

    return res.status(201).json({ message: `${role === 'STS_COORDINATOR' ? 'STS Coordinator' : 'Lecturer'} account created.`, userId: authId });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to create administrative account.' });
  }
});

app.get('/api/users', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || !['ADMIN', 'STS_COORDINATOR'].includes(authUser.role)) {
      return res.status(403).json({ error: 'Only administrators and coordinators can view user records.' });
    }
    const users = await store.getAllUsers();
    return res.json({ users });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load users' });
  }
});

app.delete('/api/users/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) {
      return res.status(403).json({ error: 'Only administrators or STS coordinators can delete user records.' });
    }
    const { adminName } = req.body || {};
    const result = await store.deleteUser(req.params.id, adminName);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }
    return res.json({ message: result.message });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to delete user' });
  }
});

app.patch('/api/students/:id/status', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) {
    return res.status(403).json({ error: 'Only administrators or STS coordinators can update student status.' });
  }
  const { status, adminName } = req.body;
  if (!['PENDING APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const updatedUser = await store.updateStudentStatus(req.params.id, status, adminName);
  if (!updatedUser) {
    return res.status(404).json({ error: 'Student not found' });
  }

  return res.json({ message: `Student status updated to ${status}`, user: updatedUser });
});

app.post('/api/students/:id/assign', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) {
    return res.status(403).json({ error: 'Only administrators or STS coordinators can assign students.' });
  }
  const { schoolId, adminName } = req.body;
  if (!schoolId) {
    return res.status(400).json({ error: 'School ID is required' });
  }

  const success = await store.assignStudentToSchool(req.params.id, schoolId, adminName);
  if (!success) {
    return res.status(400).json({ error: 'Assignment failed. Check student or school ID.' });
  }

const updatedUser = await store.getUserById(req.params.id);
  return res.json({ message: 'Student successfully assigned to school', user: updatedUser });
});

app.post('/api/students/bulk-actions', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can perform bulk student actions.' });
    const rawStudentIds: unknown[] = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
    const studentIds: string[] = Array.from(new Set(rawStudentIds.map(id => String(id || '').trim()).filter(id => Boolean(id))));
    const action = String(req.body?.action || '').trim().toUpperCase();
    if (!studentIds.length) return res.status(400).json({ error: 'Select at least one student.' });
    if (!['DELETE', 'UNASSIGN', 'REASSIGN', 'STATUS'].includes(action)) return res.status(400).json({ error: 'Invalid bulk action.' });

    const adminName = String(req.body?.adminName || 'System Administrator').trim();
    const schoolId = typeof req.body?.schoolId === 'string' ? req.body.schoolId : '';
    const status = typeof req.body?.status === 'string' ? req.body.status : '';
    let successCount = 0;
    const failures: string[] = [];

    for (const studentId of studentIds) {
      const student = await store.getUserById(studentId);
      if (!student || student.role !== 'STUDENT') { failures.push(studentId); continue; }
      try {
        let success = false;
        if (action === 'DELETE') {
          const result = await store.deleteUser(studentId, adminName);
          success = result.success;
        } else if (action === 'UNASSIGN') {
          success = await store.unassignStudentFromSchool(studentId, adminName);
        } else if (action === 'REASSIGN') {
          success = !!schoolId && await store.assignStudentToSchool(studentId, schoolId, adminName);
        } else if (action === 'STATUS') {
          success = ['PENDING APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(status) && !!await store.updateStudentStatus(studentId, status as StudentStatus, adminName);
        }
        if (success) successCount += 1; else failures.push(`${student.firstName} ${student.lastName}`);
      } catch {
        failures.push(`${student.firstName} ${student.lastName}`);
      }
    }

    return res.json({ successCount, failureCount: failures.length, failures, message: `${successCount} student${successCount === 1 ? '' : 's'} updated successfully.` });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Bulk student action failed.' });
  }
});

app.post('/api/students/:id/approve-and-assign', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) {
    return res.status(403).json({ error: 'Only administrators or STS coordinators can approve and assign students.' });
  }
  const { schoolId, adminName } = req.body;
  if (!schoolId) {
    return res.status(400).json({ error: 'School ID is required' });
  }

  const result = await store.approveStudentAndAssignSchool(req.params.id, schoolId, adminName);
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }

  return res.json({ message: result.message, user: result.user });
});

app.get('/api/schools', async (req: Request, res: Response) => {
  try {
    const schools = await store.getAllSchools();
    return res.json({ schools });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load schools' });
  }
});

app.get('/api/admin/out-programme/controls', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can manage Out Programme controls.' });
    const [schools, controls, students, programmes] = await Promise.all([
      store.getAllSchools(),
      store.getOutProgrammeControls(),
      store.getAllStudents(),
      store.getProgrammes()
    ]);
    const controlBySchool = new Map(controls.map(control => [control.schoolId, control]));
    const entries = schools.map(school => {
      const control = controlBySchool.get(school.id) || {
        schoolId: school.id,
        capacityJhs: 0,
        capacityPri: 0,
        allowedProgrammeIds: [],
        locked: false
      };
      const assigned = students.filter(student => student.level === 300 && student.assignedSchoolId === school.id);
      return {
        school,
        control,
        assignedJhs: assigned.filter(student => getOutProgrammeCategory(student.indexNumber) === 'JHS').length,
        assignedPri: assigned.filter(student => getOutProgrammeCategory(student.indexNumber) === 'PRI').length
      };
    });
    return res.json({ schools: entries, programmes });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to load Out Programme controls.' });
  }
});

app.put('/api/admin/out-programme/controls/:schoolId', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'ADMIN') return res.status(403).json({ error: 'Only super administrators can update Out Programme controls.' });
    const school = await store.getSchoolById(req.params.schoolId);
    if (!school) return res.status(404).json({ error: 'School not found.' });

    const { capacityJhs, capacityPri, allowedProgrammeIds, locked } = req.body || {};
    const capacitiesAreValid = [capacityJhs, capacityPri].every(value => Number.isInteger(value) && value >= 0 && value <= 5000);
    if (!capacitiesAreValid || !Array.isArray(allowedProgrammeIds) || typeof locked !== 'boolean') {
      return res.status(400).json({ error: 'Provide non-negative JHS/PRI capacities, a programme list, and a lock status.' });
    }
    if (!allowedProgrammeIds.every((id: unknown) => typeof id === 'string')) {
      return res.status(400).json({ error: 'Programme selections must contain valid programme IDs.' });
    }
    const programmes = await store.getProgrammes();
    const validProgrammeIds = new Set(programmes.map(programme => programme.id));
    if (!allowedProgrammeIds.every((id: string) => validProgrammeIds.has(id))) {
      return res.status(400).json({ error: 'One or more selected programmes are not available.' });
    }

    const control: OutProgrammeSchoolControl = {
      schoolId: school.id,
      capacityJhs,
      capacityPri,
      allowedProgrammeIds: [...new Set(allowedProgrammeIds as string[])],
      locked
    };
    await store.saveOutProgrammeControl(control);
    return res.json({ control });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to save this school control.' });
  }
});

app.get('/api/out-programme/availability', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT' || authUser.status !== 'APPROVED' || authUser.level !== 300) {
      return res.status(403).json({ error: 'Out Programme selection is available to approved Level 300 students only.' });
    }
    const semesters = await store.getSemesters();
    const active = semesters.some(semester => semester.name === 'Second' && semester.status === 'OPEN');
    if (!active) return res.json({ active: false, placed: Boolean(authUser.outProgrammePlacementAt), schools: [] });

    const [schools, controls, students] = await Promise.all([
      store.getAllSchools(),
      store.getOutProgrammeControls(),
      store.getAllStudents()
    ]);
    const controlBySchool = new Map(controls.map(control => [control.schoolId, control]));
    const category = getOutProgrammeCategory(authUser.indexNumber);
    const availableSchools = schools.filter(school => school.status === 'ACTIVE').map(school => {
      const control = controlBySchool.get(school.id);
      const assignedCount = category ? students.filter(student =>
        student.level === 300 && student.assignedSchoolId === school.id && getOutProgrammeCategory(student.indexNumber) === category
      ).length : 0;
      const availability = control
        ? getOutProgrammeAvailability({ control, indexNumber: authUser.indexNumber, programmeId: authUser.programmeId, assignedCount })
        : { available: false, capacity: 0, remaining: 0, reason: 'NOT_CONFIGURED' as const };
      return {
        id: school.id,
        name: school.name,
        district: school.district,
        departmentName: school.departmentName,
        control: control || null,
        assignedCount,
        capacity: availability.capacity,
        remaining: availability.remaining,
        canSelect: availability.available,
        reason: availability.reason || null
      };
    });
    return res.json({
      active: true,
      placed: Boolean(authUser.outProgrammePlacementAt),
      canChoose: !authUser.assignedSchoolId || Boolean(authUser.pendingReassignment),
      assignedSchoolId: authUser.assignedSchoolId || null,
      assignedSchoolName: authUser.assignedSchoolName || null,
      schools: availableSchools
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to check Out Programme availability.' });
  }
});

app.post('/api/out-programme/select-school', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT' || authUser.status !== 'APPROVED' || authUser.level !== 300) {
      return res.status(403).json({ error: 'Out Programme selection is available to approved Level 300 students only.' });
    }
    const schoolId = typeof req.body?.schoolId === 'string' ? req.body.schoolId : '';
    if (!schoolId) return res.status(400).json({ error: 'Select a school before continuing.' });
    const result = await store.selectOutProgrammeSchool(authUser.id, schoolId);
    if (!result.success) return res.status(400).json({ error: result.message });
    return res.json({ message: result.message, user: result.user });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to complete school placement.' });
  }
});

app.get('/api/schools/:schoolId/cohort', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT' || authUser.assignedSchoolId !== req.params.schoolId || !authUser.level || authUser.pendingReassignment) {
      return res.status(403).json({ error: 'Students can only view the cohort for their current school and level.' });
    }
    const cohort = await store.getSchoolCohort(req.params.schoolId, authUser.level);
    return res.json({ cohort });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch school cohort members' });
  }
});

app.post('/api/schools', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can create schools.' });
    const { name, district, departmentId, latitude, longitude, attendanceRadiusMeters, requiredDurationMinutes, marksAvailable } = req.body;
    if (!name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'School name, latitude, and longitude are required.' });
    }
    const radiusMeters = normalizeAttendanceRadiusMeters(attendanceRadiusMeters);
    if (!Number.isFinite(radiusMeters) || radiusMeters < 30 || radiusMeters > 5000) {
      return res.status(400).json({ error: 'Attendance radius must be between 30 and 5,000 meters.' });
    }

    const school = await store.createSchool({
      name,
      district,
      departmentId: departmentId || 'dept-4',
      latitude: Number(latitude),
      longitude: Number(longitude),
      attendanceRadiusMeters: radiusMeters,
      requiredDurationMinutes: requiredDurationMinutes !== undefined ? Number(requiredDurationMinutes) : 60,
      marksAvailable: marksAvailable !== undefined ? Number(marksAvailable) : 1
    });

    return res.status(201).json({ message: 'School created successfully', school });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to create school' });
  }
});

app.put('/api/schools/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can update schools.' });
    const { name, district, latitude, longitude, attendanceRadiusMeters, departmentId, status, requiredDurationMinutes, marksAvailable } = req.body;
    const updates: any = {};
    if (name !== undefined) updates.name = name;
    if (district !== undefined) updates.district = district;
    if (latitude !== undefined) updates.latitude = Number(latitude);
    if (longitude !== undefined) updates.longitude = Number(longitude);
    if (attendanceRadiusMeters !== undefined) {
      const radiusMeters = normalizeAttendanceRadiusMeters(attendanceRadiusMeters);
      if (!Number.isFinite(radiusMeters) || radiusMeters < 30 || radiusMeters > 5000) {
        return res.status(400).json({ error: 'Attendance radius must be between 30 and 5,000 meters.' });
      }
      updates.attendanceRadiusMeters = radiusMeters;
    }
    if (departmentId !== undefined) updates.departmentId = departmentId;
    if (status !== undefined) updates.status = status;
    if (requiredDurationMinutes !== undefined) updates.requiredDurationMinutes = Number(requiredDurationMinutes);
    if (marksAvailable !== undefined) updates.marksAvailable = Number(marksAvailable);

    const updated = await store.updateSchool(req.params.id, updates);
    if (!updated) {
      return res.status(404).json({ error: 'School not found' });
    }
    return res.json({ message: 'School updated successfully', school: updated });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update school' });
  }
});

app.post('/api/schools/:id/image', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can update school images.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'School image storage is unavailable.' });

    const { mimeType, base64 } = req.body || {};
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) || typeof base64 !== 'string' || base64.length > 7000000) {
      return res.status(400).json({ error: 'Choose a JPEG, PNG, or WebP image no larger than 5 MB.' });
    }
    const image = Buffer.from(base64, 'base64');
    if (!image.length || image.length > 5 * 1024 * 1024 || image.toString('base64') !== base64) {
      return res.status(400).json({ error: 'The selected image is invalid or exceeds the 5 MB limit.' });
    }
    const isJpeg = image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
    const isPng = image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP';
    if ((mimeType === 'image/jpeg' && !isJpeg) || (mimeType === 'image/png' && !isPng) || (mimeType === 'image/webp' && !isWebp)) {
      return res.status(400).json({ error: 'The selected image content does not match its file type.' });
    }

    const school = await store.getSchoolById(req.params.id);
    if (!school) return res.status(404).json({ error: 'School not found.' });
    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
    const imagePath = `${school.id}/image-${randomUUID()}.${extension}`;
    const { error: uploadError } = await supabaseAdmin.storage.from('school-images').upload(imagePath, image, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: false
    });
    if (uploadError) {
      console.error('School image upload failed:', uploadError.message);
      return res.status(500).json({ error: 'The school image could not be saved. Please try again.' });
    }

    const updated = await store.updateSchool(school.id, { imagePath });
    if (!updated) {
      await supabaseAdmin.storage.from('school-images').remove([imagePath]);
      return res.status(500).json({ error: 'The school image could not be linked to the school.' });
    }
    if (school.imagePath) {
      const { error: removeError } = await supabaseAdmin.storage.from('school-images').remove([school.imagePath]);
      if (removeError) console.error('Previous school image cleanup failed:', removeError.message);
    }
    return res.json({ school: updated });
  } catch (err: any) {
    console.error('School image update failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'The school image could not be saved. Please try again.' });
  }
});

app.delete('/api/schools/:id/image', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can remove school images.' });
    if (!store.isSupabase) return res.status(503).json({ error: 'School image storage is unavailable.' });
    const school = await store.getSchoolById(req.params.id);
    if (!school) return res.status(404).json({ error: 'School not found.' });
    if (!school.imagePath) return res.json({ school });
    const updated = await store.updateSchool(school.id, { imagePath: null });
    if (!updated) return res.status(500).json({ error: 'The school image could not be removed.' });
    const { error } = await supabaseAdmin.storage.from('school-images').remove([school.imagePath]);
    if (error) console.error('School image object cleanup failed:', error.message);
    return res.json({ school: updated });
  } catch (err: any) {
    console.error('School image removal failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'The school image could not be removed. Please try again.' });
  }
});

app.delete('/api/schools/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete schools.' });
    const success = await store.deleteSchool(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'School not found' });
    }
    return res.json({ message: 'School deleted successfully' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete school' });
  }
});

app.post('/api/attendance/check-in', async (req: Request, res: Response) => {
  try {
    const { studentUserId, scannedQrCode, latitude, longitude, livenessVerified, faceDetected, faceMatchScore, selfiePhotoUrl } = req.body;
    const authUser = await authenticatedUser(req);

    if (!authUser) return res.status(401).json({ error: 'Your session has expired. Please sign in again before checking in.' });
    if (authUser.role !== 'STUDENT' || authUser.id !== studentUserId) return res.status(403).json({ error: 'This check-in request does not belong to the signed-in student.' });
    if (!studentUserId || !scannedQrCode || latitude === undefined || longitude === undefined) return res.status(400).json({ error: 'Check-in could not start because the QR token or GPS location is missing. Please retry the scan and location check.' });

    const assignedSchool = authUser.assignedSchoolId ? await store.getSchoolById(authUser.assignedSchoolId) : undefined;
    if (!assignedSchool) return res.status(400).json({ error: 'Assigned school record not found.' });

    // A real face must have been detected by the client during liveness verification.
    if (faceDetected !== true) {
      return res.status(400).json({
        error: 'Face verification failed — no face was detected during the liveness check. Please retry.'
      });
    }

    const result = await store.recordAttendance({
      studentUserId,
      scannedQrCode,
      latitude: Number(latitude),
      longitude: Number(longitude),
      livenessVerified: Boolean(livenessVerified),
      faceDetected: Boolean(faceDetected),
      faceMatchScore: Number(faceMatchScore),
      selfiePhotoUrl
    });

    if (!result.success || !result.record) {
      return res.status(400).json({ error: result.message });
    }

    return res.json({
      ...result,
      action: 'CHECK-IN',
      ...attendanceConfirmationDetails(authUser, assignedSchool)
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Attendance recording failed' });
  }
});

app.post('/api/attendance/check-out', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    const { latitude, longitude } = req.body || {};
    if (!authUser || authUser.role !== 'STUDENT' || latitude === undefined || longitude === undefined) return res.status(400).json({ error: 'Authenticated student and GPS coordinates are required.' });
    const assignedSchool = authUser.assignedSchoolId ? await store.getSchoolById(authUser.assignedSchoolId) : undefined;
    if (!assignedSchool) return res.status(400).json({ error: 'Assigned school record not found.' });
    const result = await store.checkoutAttendance({ studentUserId: authUser.id, latitude: Number(latitude), longitude: Number(longitude) });
    return result.success && result.record
      ? res.json({ ...result, action: 'CHECK-OUT', ...attendanceConfirmationDetails(authUser, assignedSchool) })
      : res.status(400).json({ error: result.message });
  } catch (err: any) { return res.status(500).json({ error: err?.message || 'Attendance check-out failed.' }); }
});

app.post('/api/admin/attendance/:id/reset', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can reset attendance.' });
  return (await store.resetAttendance(req.params.id)) ? res.json({ message: 'Attendance reset successfully.' }) : res.status(404).json({ error: 'Attendance record not found.' });
});

app.patch('/api/admin/attendance/:id/marks', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can edit attendance marks.' });
  const marksAwarded = Number(req.body?.marksAwarded);
  if (!Number.isSafeInteger(marksAwarded) || marksAwarded < 0 || marksAwarded > 2147483647) {
    return res.status(400).json({ error: 'Marks must be a non-negative whole number.' });
  }
  try {
    const record = await store.updateAttendanceMarks(req.params.id, marksAwarded);
    if (!record) return res.status(404).json({ error: 'Completed attendance record not found.' });
    return res.json({ message: 'Attendance mark updated.', record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to update attendance mark.' });
  }
});

app.delete('/api/admin/attendance/:id', async (req: Request, res: Response) => {
  const authUser = await authenticatedUser(req);
  if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can delete attendance.' });
  return (await store.deleteAttendance(req.params.id)) ? res.json({ message: 'Attendance deleted successfully.' }) : res.status(404).json({ error: 'Attendance record not found.' });
});

// Attendance: Get history or student stats
app.get('/api/attendance/history', async (req: Request, res: Response) => {
  const { studentUserId } = req.query;
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || (
      !['ADMIN', 'STS_COORDINATOR', 'ASSESSMENT_OFFICER'].includes(authUser.role) &&
      (authUser.role !== 'STUDENT' || (studentUserId && studentUserId !== authUser.id))
    )) {
      return res.status(403).json({ error: 'You can only access your own attendance history.' });
    }
    let history = await store.getAttendanceHistory(authUser.role === 'STUDENT' ? authUser.id : studentUserId as string | undefined);
    if (authUser.role === 'ASSESSMENT_OFFICER') {
      const requestedLevel = req.query.level ? Number(req.query.level) : undefined;
      if (![100, 200, 300, 400].includes(requestedLevel || 0)) return res.status(400).json({ error: 'A valid dispatched level is required.' });
      const notifications = await store.getUserNotifications(authUser.id);
      if (!notifications.some(notification => notification.title === `Final scores ready: Level ${requestedLevel}`)) return res.status(403).json({ error: 'This final-score level has not been sent to you.' });
      const students = await store.getAllStudents();
      const allowedStudentIds = new Set(students.filter(student => student.status === 'APPROVED' && Number(student.level) === requestedLevel).map(student => student.id));
      history = history.filter(record => allowedStudentIds.has(record.studentId));
    }
    return res.json({ history, serverNow: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load attendance history' });
  }
});

app.get('/api/students/:studentId/attendance-sheet', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT' || authUser.id !== req.params.studentId) {
      return res.status(403).json({ error: 'Students can only access their own attendance sheet.' });
    }
    if (!authUser.assignedSchoolId || !authUser.level) {
      return res.status(400).json({ error: 'Your school and level assignment is incomplete.' });
    }
    const history = (await store.getAttendanceHistory(authUser.id)).filter(record => record.schoolId === authUser.assignedSchoolId);
    return res.json({ user: authUser, history });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load attendance sheet.' });
  }
});

// Attendance: Admin Manual Attendance Override
app.post('/api/admin/attendance/override', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can override attendance.' });
    const { studentUserId, status, overrideReason, adminUserId, date } = req.body;
    if (!studentUserId || !status || !overrideReason) {
      return res.status(400).json({ error: 'Missing required parameters: studentUserId, status, overrideReason.' });
    }

    const result = await store.manualOverrideAttendance({
      studentUserId,
      status,
      overrideReason,
      adminUserId: authUser.id,
      date
    });

    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }

    return res.json({ message: result.message, record: result.record });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process manual attendance override' });
  }
});

app.post('/api/attendance/override-request', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT') {
      return res.status(403).json({ error: 'Only students can submit attendance concerns.' });
    }

    const { issue, problemDescription, latitude, longitude, distanceMeters, faceAttempts, networkIssue } = req.body || {};
    if (!issue || !problemDescription) {
      return res.status(400).json({ error: 'Please choose the issue and describe what happened.' });
    }

    const result = await store.submitAttendanceOverrideRequest({
      studentUserId: authUser.id,
      issue: String(issue),
      problemDescription: String(problemDescription),
      latitude: latitude !== undefined ? Number(latitude) : undefined,
      longitude: longitude !== undefined ? Number(longitude) : undefined,
      distanceMeters: distanceMeters !== undefined ? Number(distanceMeters) : undefined,
      faceAttempts: faceAttempts !== undefined ? Number(faceAttempts) : undefined,
      networkIssue: Boolean(networkIssue)
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.message,
        cooldownSeconds: result.cooldownSeconds,
        submissionCount: result.submissionCount
      });
    }

    return res.status(201).json({
      message: result.message,
      request: result.request,
      submissionCount: result.submissionCount
    });
  } catch (err: any) {
    console.error('Concern submission failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to submit your concern right now. Please try again.' });
  }
});

app.get('/api/admin/attendance/override-requests', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) {
      return res.status(403).json({ error: 'Only administrators or STS coordinators can review attendance override requests.' });
    }
    const limitValue = Number(req.query.limit);
    const offsetValue = Number(req.query.offset);
    const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(limitValue, 50)) : 50;
    const offset = Number.isInteger(offsetValue) ? Math.max(0, offsetValue) : 0;
    const page = await store.listAttendanceOverrideRequests(limit, offset);
    return res.json({ requests: page.slice(0, limit), hasMore: page.length > limit, offset, limit });
  } catch (err: any) {
    console.error('Admin concern list failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to load attendance concerns right now.' });
  }
});

app.get('/api/student/concerns', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT') return res.status(403).json({ error: 'Students can only view their own concerns.' });
    const limitValue = Number(req.query.limit);
    const offsetValue = Number(req.query.offset);
    const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(limitValue, 50)) : 50;
    const offset = Number.isInteger(offsetValue) ? Math.max(0, offsetValue) : 0;
    const page = await store.getStudentConcerns(authUser.id, limit, offset);
    return res.json({ requests: page.slice(0, limit), hasMore: page.length > limit, offset, limit });
  } catch (err: any) {
    console.error('Student concern list failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to load your concerns right now.' });
  }
});

app.post('/api/student/concerns/:requestId/messages', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || authUser.role !== 'STUDENT') return res.status(403).json({ error: 'Only students can reply to concerns.' });
    const result = await store.addConcernMessage(req.params.requestId, authUser.id, String(req.body?.message || ''));
    return result.success ? res.json(result) : res.status(400).json({ error: result.message });
  } catch (err: any) {
    console.error('Student concern reply failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to send your follow-up right now.' });
  }
});

app.post('/api/admin/attendance/override-requests/:requestId/respond', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can respond to concerns.' });
    const result = await store.addConcernMessage(req.params.requestId, authUser.id, String(req.body?.message || ''));
    return result.success ? res.json(result) : res.status(400).json({ error: result.message });
  } catch (err: any) {
    console.error('Admin concern reply failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to send the response right now.' });
  }
});

app.patch('/api/admin/attendance/override-requests/:requestId/status', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can update concern status.' });
    const result = await store.updateConcernStatus(req.params.requestId, authUser.id, req.body?.status);
    return result.success ? res.json(result) : res.status(400).json({ error: result.message });
  } catch (err: any) {
    console.error('Concern status update failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to update concern status right now.' });
  }
});

app.post('/api/admin/attendance/override-requests/:requestId/approve', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) {
      return res.status(403).json({ error: 'Only administrators or STS coordinators can approve attendance concerns.' });
    }

    const result = await store.approveAttendanceOverrideRequest(req.params.requestId, authUser.id);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }

    return res.json({ message: result.message, record: result.record });
  } catch (err: any) {
    console.error('Concern approval failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Unable to approve this concern right now.' });
  }
});

app.get('/api/attendance/stats/:studentUserId', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || (!['ADMIN', 'STS_COORDINATOR'].includes(authUser.role) && (authUser.role !== 'STUDENT' || authUser.id !== req.params.studentUserId))) {
      return res.status(403).json({ error: 'You can only access your own attendance stats.' });
    }
    const stats = await store.getStudentStats(req.params.studentUserId);
    return res.json({ stats });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load student stats' });
  }
});

app.get('/api/admin/dashboard-stats', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can view dashboard statistics.' });
    const stats = await store.getAdminStats();
    return res.json({ stats });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load dashboard stats' });
  }
});

app.get('/api/audit-logs', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can view audit logs.' });
    const logs = await store.getAuditLogs();
    return res.json({ logs });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

app.get('/api/notifications/:userId', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || (authUser.role !== 'ADMIN' && authUser.id !== req.params.userId)) return res.status(403).json({ error: 'You can only access your own notifications.' });
    const notifications = await store.getUserNotifications(req.params.userId, 50);
    return res.json({ notifications });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load notifications' });
  }
});

app.patch('/api/notifications/:notificationId/read', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser) return res.status(401).json({ error: 'Sign in to update notifications.' });
    const updated = await store.markNotificationRead(authUser.id, req.params.notificationId);
    return updated ? res.json({ success: true }) : res.status(404).json({ error: 'Notification not found.' });
  } catch {
    return res.status(500).json({ error: 'Unable to update this notification right now.' });
  }
});

app.get('/api/admin/semesters', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can view semester controls.' });
    const semesters = await store.getSemesters();
    return res.json({ semesters });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load semesters' });
  }
});

app.post('/api/admin/semesters', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can manage semesters.' });
    return res.status(405).json({ error: 'Semesters are fixed system options and cannot be created.' });
  } catch (err: any) {
    console.error('createSemester error:', err?.message || err);
    return res.status(500).json({ error: `Failed to create semester: ${err?.message || 'unknown error'}` });
  }
});

app.patch('/api/admin/semesters/:id', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can manage semesters.' });
    const { status } = req.body;
    if (!status || !['OPEN', 'CLOSED'].includes(status)) {
      return res.status(400).json({ error: 'Valid status (OPEN or CLOSED) is required.' });
    }
    const semester = await store.updateSemesterStatus(req.params.id, status);
    if (!semester) {
      return res.status(404).json({ error: 'Semester not found' });
    }
    return res.json({ message: `Semester status updated to ${status}`, semester });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update semester status' });
  }
});

app.get('/api/schools/:schoolId/class-members', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) {
      return res.status(403).json({ error: 'Only administrators or STS coordinators can view class member records.' });
    }
    const { level, semester } = req.query;
    const members = await store.getClassMembers(
      req.params.schoolId,
      level ? Number(level) as any : undefined,
      semester as any || undefined
    );
    return res.json({ members });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load class members' });
  }
});

app.get('/api/checkin-settings', async (req: Request, res: Response) => {
  try {
    const level = req.query.level ? Number(req.query.level) as StudyLevel : undefined;
    const weekNumber = req.query.week ? Number(req.query.week) : undefined;
    if (weekNumber !== undefined && (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6)) {
      return res.status(400).json({ error: 'Week must be between 1 and 6.' });
    }
    const settings = await store.getCheckinSettings(level, weekNumber);
    const status = await store.getCheckinWindowStatus(level, weekNumber);
    const weeks = level
      ? await Promise.all(getOfficialSessionWeeks().map(async configuredWeek => {
          const weekSettings = await store.getCheckinSettings(level, configuredWeek);
          return {
            weekNumber: configuredWeek,
            settings: weekSettings,
            status: computeCheckinWindowStatus(weekSettings)
          };
        }))
      : [];
    return res.json({ settings, status, weeks });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load check-in settings' });
  }
});

app.patch('/api/checkin-week-access', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can change week access.' });
    const level = Number(req.body?.level);
    const weekNumber = Number(req.body?.weekNumber);
    if (![100, 200, 300, 400].includes(level) || !Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6 || typeof req.body?.isUnlocked !== 'boolean') {
      return res.status(400).json({ error: 'A valid level, week, and unlock state are required.' });
    }
    const settings = await store.setCheckinWeekUnlocked(level as StudyLevel, weekNumber, req.body.isUnlocked);
    return res.json({ message: `Level ${level} Week ${weekNumber} access updated.`, settings });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to update week access.' });
  }
});

app.post('/api/checkin-settings', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can update check-in settings.' });
    const {
      enabled,
      level,
      weekday,
      startTime,
      scheduledDate,
      durationMinutes,
      activeWeek,
      weekNumber,
      checkInWindowDurationSeconds,
      checkoutDurationSeconds,
      checkoutDurationMinutes,
      schoolId,
      programmeId
    } = req.body;
    if (!weekday || !startTime) {
      return res.status(400).json({ error: 'Weekday and start time are required.' });
    }
    const requestedLevel = [100, 200, 300, 400].includes(Number(level)) ? Number(level) as StudyLevel : undefined;
    const requestedWeek = Number(weekNumber ?? activeWeek);
    if (requestedLevel && (!Number.isInteger(requestedWeek) || requestedWeek < 1 || requestedWeek > 6)) {
      return res.status(400).json({ error: 'A valid week number is required for a level schedule.' });
    }
    if (!['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].includes(weekday)) {
      return res.status(400).json({ error: 'Invalid weekday selected.' });
    }
    if (scheduledDate !== undefined && (typeof scheduledDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) || Number.isNaN(Date.parse(`${scheduledDate}T00:00:00.000Z`)))) {
      return res.status(400).json({ error: 'A valid schedule date is required.' });
    }
    if (Boolean(enabled) && scheduledDate && scheduledDate < new Date().toISOString().slice(0, 10)) {
      return res.status(400).json({ error: 'A schedule cannot be published for a date that has already passed.' });
    }

    const settings = await store.updateCheckinSettings({
      enabled: Boolean(enabled),
      level: requestedLevel,
      weekday,
      startTime,
      scheduledDate,
      durationMinutes: Number(durationMinutes) || 60,
      activeWeek: requestedWeek,
      weekNumber: requestedLevel ? requestedWeek : undefined,
      checkInWindowDurationSeconds: checkInWindowDurationSeconds !== undefined ? Number(checkInWindowDurationSeconds) : undefined,
      checkoutDurationSeconds: checkoutDurationSeconds !== undefined ? Number(checkoutDurationSeconds) : undefined,
      checkoutDurationMinutes: checkoutDurationMinutes !== undefined ? Number(checkoutDurationMinutes) : undefined,
      schoolId: schoolId || undefined,
      programmeId: programmeId || undefined
    });
    return res.json({ message: 'Check-in schedule updated successfully', settings });
  } catch (err: any) {
    console.error('Failed to update check-in settings:', err);
    return res.status(500).json({ error: err?.message || 'Failed to update check-in settings' });
  }
});

app.get('/api/checkin-status', async (req: Request, res: Response) => {
  try {
    const level = req.query.level ? Number(req.query.level) as StudyLevel : undefined;
    const weekNumber = req.query.week ? Number(req.query.week) : undefined;
    if (weekNumber !== undefined && (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 6)) {
      return res.status(400).json({ error: 'Week must be between 1 and 6.' });
    }
    const status = await store.getCheckinWindowStatus(level, weekNumber);
    return res.json({ status });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load check-in window status' });
  }
});

app.get('/api/cron/attendance-finalizer', async (req: Request, res: Response) => {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || '';
  const isAuthorizedSecret = !!cronSecret && authorization === `Bearer ${cronSecret}`;

  if (!isAuthorizedSecret) {
    return res.status(401).json({ error: 'Unauthorized scheduled task.' });
  }

  try {
    const markedCount = await finalizeClosedAttendanceSessions();
    return res.json({ status: 'ok', markedCount });
  } catch (err: any) {
    console.error('Scheduled attendance finalization failed:', err?.message || 'Unknown error');
    return res.status(500).json({ error: 'Attendance finalization failed.' });
  }
});

app.post('/api/attendance/auto-absent', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser) return res.status(401).json({ error: 'Authentication required.' });
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can process attendance absences.' });

    const requestedLevel = req.body?.level;
    if (requestedLevel !== undefined && ![100, 200, 300, 400].includes(Number(requestedLevel))) {
      return res.status(400).json({ error: 'A valid study level is required.' });
    }
    const targetLevel = requestedLevel === undefined ? undefined : Number(requestedLevel) as StudyLevel;

    const markedCount = await store.autoMarkAbsentForEligibleStudents(targetLevel);
    const windowStatus = await store.getCheckinWindowStatus(targetLevel);

    return res.json({
      message: 'Absent verification completed',
      markedCount,
      windowStatus
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process auto-absent' });
  }
});

app.get('/api/levels/:level/dashboard', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can view level dashboards.' });
    const level = Number(req.params.level) as any;
    if (![100, 200, 300].includes(level)) {
      return res.status(400).json({ error: 'Invalid study level. Must be 100, 200 or 300.' });
    }
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : '';
    if (!schoolId) return res.status(400).json({ error: 'Select a school to view its level cohort.' });
    const dashboard = await store.getLevelDashboard(level, schoolId);
    return res.json({ dashboard });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load level dashboard' });
  }
});

app.post('/api/students/:id/promote', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can promote students.' });
    const { newLevel, adminName } = req.body;
    if (![100, 200, 300].includes(Number(newLevel))) {
      return res.status(400).json({ error: 'Invalid new level. Must be 100, 200 or 300.' });
    }

    const result = await store.promoteStudent(req.params.id, Number(newLevel) as any, adminName);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }
    return res.json({ message: result.message, student: result.student });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to promote student' });
  }
});

app.get('/api/programme-history/:studentId', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!authUser || (!['ADMIN', 'STS_COORDINATOR'].includes(authUser.role) && (authUser.role !== 'STUDENT' || authUser.id !== req.params.studentId))) {
      return res.status(403).json({ error: 'Students can only view their own programme history.' });
    }
    const history = await store.getProgrammeHistory(req.params.studentId);
    return res.json({ history });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load programme history' });
  }
});

app.get('/api/programme-history', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can view programme history records.' });
    const { studentId } = req.query;
    const history = await store.getProgrammeHistory(studentId as string || undefined);
    return res.json({ history });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load programme history' });
  }
});

app.post('/api/students/:id/advance-semester', async (req: Request, res: Response) => {
  try {
    const authUser = await authenticatedUser(req);
    if (!canManageCoordinatorPortal(authUser)) return res.status(403).json({ error: 'Only administrators or STS coordinators can advance students.' });
    const result = await store.advanceSemester(req.params.id);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }
    return res.json({ message: result.message, student: result.student });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to advance semester' });
  }
});
