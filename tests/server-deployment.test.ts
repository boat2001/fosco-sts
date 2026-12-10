import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const dataDirectory = await mkdtemp(path.join(tmpdir(), 'sts-deployment-test-'));
const databaseFile = path.join(dataDirectory, 'isolated-db.json');
process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.STS_DB_FILE = databaseFile;
process.env.ADMIN_PASSWORD = 'deployment-test-only-password-2026';
process.env.CRON_SECRET = 'deployment-test-cron-secret';

const [{ app }, { store }] = await Promise.all([
  import('../src/server/app'),
  import('../src/server/store')
]);
const { finalizeClosedAttendanceSessions } = await import('../src/server/attendanceFinalizer');

let server: ReturnType<typeof app.listen>;
let baseUrl = '';
let adminToken = '';
let staffToken = '';
let studentToken = '';
let adminId = '';
let staffId = '';
let studentId = '';

async function databaseSnapshot() {
  return JSON.parse(await readFile(databaseFile, 'utf8')) as {
    attendance: Array<{ id: string; studentId: string; weekNumber: number; status: string; checkOutTimestamp?: string }>;
    notifications: Array<{ userId: string; title: string }>;
  };
}

before(async () => {
  const admin = await store.loginUser('admin', process.env.ADMIN_PASSWORD!);
  assert.ok(admin, 'isolated local admin should authenticate');
  adminToken = admin.token;
  adminId = admin.user.id;

  const student = await store.registerStudent({
    firstName: 'Test',
    lastName: 'Student',
    gender: 'Other',
    dateOfBirth: '2000-01-01',
    phone: '+233200000001',
    email: 'deployment-test-student@example.test',
    indexNumber: 'FSCE/JHS/26/0001',
    departmentId: 'dept-1',
    programmeId: 'prog-1',
    profilePhotoUrl: '',
    password: 'student-test-password-2026',
    semester: 'First',
    level: 100
  });
  const approval = await store.approveStudentAndAssignSchool(student.user.id, 'sch-1', 'Test Administrator');
  assert.equal(approval.success, true);
  studentId = student.user.id;
  const studentLogin = await store.loginUser(student.user.email, 'student-test-password-2026');
  assert.ok(studentLogin, 'isolated local student should authenticate');
  studentToken = studentLogin.token;

  const staff = await store.createStaff({
    firstName: 'Test',
    lastName: 'Staff',
    schoolId: 'sch-1',
    assignedLevels: [100],
    adminId: admin.user.id
  });
  const staffLogin = await store.loginUser(staff.email, staff.password);
  assert.ok(staffLogin, 'isolated local staff should authenticate');
  staffToken = staffLogin.token;
  staffId = staff.user.id;

  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await store.setCheckinWeekUnlocked(100, 1, true);
  await store.updateCheckinSettings({
    enabled: true,
    level: 100,
    weekNumber: 1,
    activeWeek: 1,
    weekday: 'Monday',
    startTime: '08:00',
    scheduledDate: yesterday,
    durationMinutes: 30
  });

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await rm(dataDirectory, { recursive: true, force: true });
});

describe('self-hosted deployment API', () => {
  it('rejects forged and modified local session tokens', async () => {
    for (const token of [`jwt_token_${adminId}_${Date.now()}`, `${adminToken.slice(0, -1)}!`]) {
      const response = await fetch(`${baseUrl}/api/auth/me/${adminId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      assert.ok([401, 403].includes(response.status));
    }
  });

  it('returns JSON for malformed request bodies', async () => {
    const response = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken'
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Invalid JSON body.' });
  });
  it('returns a clear message when login credentials are incorrect', async () => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'unknown@example.test', password: 'incorrect-password' })
    });

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Incorrect index number/email or password.', code: 'INVALID_CREDENTIALS' });
  });

  it('blocks suspended students from new and existing sessions until unsuspended', async () => {
    const suspendResponse = await fetch(`${baseUrl}/api/students/${studentId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'SUSPENDED', adminName: 'Test Administrator' })
    });
    assert.equal(suspendResponse.status, 200);

    const existingSession = await fetch(`${baseUrl}/api/auth/me/${studentId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(existingSession.status, 403);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'deployment-test-student@example.test', password: 'student-test-password-2026' })
    });
    assert.equal(newLogin.status, 403);

    const unsuspendResponse = await fetch(`${baseUrl}/api/students/${studentId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED', adminName: 'Test Administrator' })
    });
    assert.equal(unsuspendResponse.status, 200);

    const restoredSession = await fetch(`${baseUrl}/api/auth/me/${studentId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(restoredSession.status, 200);
  });

  it('disables public student self-registration', async () => {
    store.getSemesters();
    store.updateSemesterStatus('semester-1', 'OPEN');

    const eligibleRegistration = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Eligible',
        lastName: 'Student',
        email: 'eligible-registration@example.test',
        phone: '+233200000010',
        password: 'student-test-password-2026',
        semester: 'First',
        level: 100,
        departmentId: 'dept-1',
        programmeId: 'prog-1'
      })
    });
    assert.equal(eligibleRegistration.status, 403);

    const ineligibleRegistration = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Ineligible',
        lastName: 'Student',
        email: 'ineligible-registration@example.test',
        phone: '+233200000011',
        password: 'student-test-password-2026',
        semester: 'First',
        level: 200,
        departmentId: 'dept-1',
        programmeId: 'prog-1'
      })
    });
    assert.equal(ineligibleRegistration.status, 403);
  });

  it('limits student profiles and attendance history to the authenticated student', async () => {
    const ownProfile = await fetch(`${baseUrl}/api/auth/me/${studentId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(ownProfile.status, 200);

    const otherProfile = await fetch(`${baseUrl}/api/auth/me/${adminId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(otherProfile.status, 403);

    const ownHistory = await fetch(`${baseUrl}/api/attendance/history?studentUserId=${studentId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(ownHistory.status, 200);

    const otherHistory = await fetch(`${baseUrl}/api/attendance/history?studentUserId=${adminId}`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(otherHistory.status, 403);
  });

  it('limits staff student listings to the authenticated staff member and assignment', async () => {
    const ownAssignments = await fetch(`${baseUrl}/api/staff/${staffId}/students`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    assert.equal(ownAssignments.status, 200);
    const payload = await ownAssignments.json() as { students: Array<{ id: string }> };
    assert.deepEqual(payload.students.map(user => user.id), [studentId]);

    const studentRequest = await fetch(`${baseUrl}/api/staff/${staffId}/students`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(studentRequest.status, 403);
  });

  it('restricts class member records to administrators', async () => {
    const anonymousResponse = await fetch(`${baseUrl}/api/schools/sch-1/class-members?level=100`);
    assert.equal(anonymousResponse.status, 403);

    const studentResponse = await fetch(`${baseUrl}/api/schools/sch-1/class-members?level=100`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(studentResponse.status, 403);

    const adminResponse = await fetch(`${baseUrl}/api/schools/sch-1/class-members?level=100`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminResponse.status, 200);
    assert.ok(Array.isArray((await adminResponse.json() as { members: unknown[] }).members));
  });

  it('lets admins save approved text and gives students only their assigned school-level checklist', async () => {
    const deniedList = await fetch(`${baseUrl}/api/admin/introduction-letters`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(deniedList.status, 403);

    const beforeUpload = await fetch(`${baseUrl}/api/student/introduction-letter`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal((await beforeUpload.json() as { available: boolean }).available, false);

    const letterText = 'Approved official letter wording\n\nPlease receive the assigned STS mentees.';
    const save = await fetch(`${baseUrl}/api/admin/introduction-letters`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: 'sch-1', level: 100, letterText, signatoryName: 'Approved Coordinator', signatoryDesignation: 'STS Coordinator' })
    });
    assert.equal(save.status, 200);
    const savedPayload = await save.json() as { letter: { id: string; isPublished: boolean; letterText: string } };
    assert.equal(savedPayload.letter.isPublished, false);
    assert.equal(savedPayload.letter.letterText, letterText);

    const preview = await fetch(`${baseUrl}/api/admin/introduction-letters/${savedPayload.letter.id}/preview`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(preview.status, 200);
    const previewPayload = await preview.json() as { letterText: string; students: Array<{ fullName: string }> };
    assert.equal(previewPayload.letterText, letterText);
    assert.ok(previewPayload.students.some(member => member.fullName === 'Test Student'));

    const publish = await fetch(`${baseUrl}/api/admin/introduction-letters/${savedPayload.letter.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublished: true })
    });
    assert.equal(publish.status, 200);

    const otherSchool = await store.registerStudent({
      firstName: 'Other', lastName: 'School', gender: 'Other', dateOfBirth: '2000-01-02', phone: '+233200000002',
      email: 'other-school@example.test', indexNumber: 'FSCE/JHS/26/0002', departmentId: 'dept-1', programmeId: 'prog-1',
      profilePhotoUrl: '', password: 'student-test-password-2026', semester: 'First', level: 100
    });
    const otherSchoolApproval = await store.approveStudentAndAssignSchool(otherSchool.user.id, 'sch-2', 'Test Administrator');
    assert.equal(otherSchoolApproval.success, true);
    const otherLevel = await store.registerStudent({
      firstName: 'Other', lastName: 'Level', gender: 'Other', dateOfBirth: '2000-01-03', phone: '+233200000003',
      email: 'other-level@example.test', indexNumber: 'FSCE/JHS/26/0003', departmentId: 'dept-1', programmeId: 'prog-1',
      profilePhotoUrl: '', password: 'student-test-password-2026', semester: 'First', level: 200
    });
    const otherLevelApproval = await store.approveStudentAndAssignSchool(otherLevel.user.id, 'sch-1', 'Test Administrator');
    assert.equal(otherLevelApproval.success, true);

    const studentView = await fetch(`${baseUrl}/api/student/introduction-letter`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    const studentLetter = await studentView.json() as { available: boolean; level: number; schoolName: string };
    assert.equal(studentLetter.available, true);
    assert.equal(studentLetter.level, 100);

    const download = await fetch(`${baseUrl}/api/student/introduction-letter/download?schoolId=other-school&level=400`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(download.status, 200);
    const downloadPayload = await download.json() as {
      schoolName: string;
      level: number;
      letterText: string;
      students: Array<{ fullName: string }>;
    };
    assert.equal(downloadPayload.level, 100);
    assert.equal(downloadPayload.schoolName, studentLetter.schoolName);
    assert.equal(downloadPayload.letterText, letterText);
    assert.ok(downloadPayload.students.some(member => member.fullName === 'Test Student'));
    assert.equal(downloadPayload.students.some(member => member.fullName === 'Other School'), false);
    assert.equal(downloadPayload.students.some(member => member.fullName === 'Other Level'), false);

    await store.deleteUser(otherSchool.user.id);
    await store.deleteUser(otherLevel.user.id);

    const unpublish = await fetch(`${baseUrl}/api/admin/introduction-letters/${savedPayload.letter.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublished: false })
    });
    assert.equal(unpublish.status, 200);
    const unavailable = await fetch(`${baseUrl}/api/student/introduction-letter`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal((await unavailable.json() as { available: boolean }).available, false);
  });

  it('does not mutate attendance when an unauthenticated client polls status', async () => {
    const response = await fetch(`${baseUrl}/api/checkin-status?level=100&week=1`);
    assert.equal(response.status, 200);
    assert.equal((await databaseSnapshot()).attendance.some(record => record.status === 'ABSENT'), false);
  });

  it('allows admins to edit marks on completed attendance only', async () => {
    const attendanceDate = new Date().toISOString().slice(0, 10);
    const created = await fetch(`${baseUrl}/api/admin/attendance/override`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentUserId: studentId,
        status: 'PRESENT',
        overrideReason: 'Create completed attendance for marks edit test',
        date: attendanceDate
      })
    });
    assert.equal(created.status, 200);
    const { record } = await created.json() as { record: { id: string; marksAwarded: number } };

    const denied = await fetch(`${baseUrl}/api/admin/attendance/${record.id}/marks`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${staffToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ marksAwarded: 3 })
    });
    assert.equal(denied.status, 403);

    const invalid = await fetch(`${baseUrl}/api/admin/attendance/${record.id}/marks`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ marksAwarded: -1 })
    });
    assert.equal(invalid.status, 400);

    const updated = await fetch(`${baseUrl}/api/admin/attendance/${record.id}/marks`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ marksAwarded: 3 })
    });
    assert.equal(updated.status, 200);
    const updatedPayload = await updated.json() as { record: { marksAwarded: number } };
    assert.equal(updatedPayload.record.marksAwarded, 3);

    const history = await store.getAttendanceHistory(studentId);
    assert.equal(history.find(item => item.id === record.id)?.marksAwarded, 3);
  });

  it('denies absence processing to staff and unauthenticated clients', async () => {
    const staffResponse = await fetch(`${baseUrl}/api/attendance/auto-absent`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 100 })
    });
    assert.equal(staffResponse.status, 403);

    const anonymousResponse = await fetch(`${baseUrl}/api/attendance/auto-absent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 100 })
    });
    assert.equal(anonymousResponse.status, 401);

    const studentResponse = await fetch(`${baseUrl}/api/attendance/auto-absent`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 100 })
    });
    assert.equal(studentResponse.status, 403);
    assert.equal((await databaseSnapshot()).attendance.some(record => record.status === 'ABSENT'), false);
  });

  it('allows an administrator to finalize a closed session exactly once', async () => {
    const request = () => fetch(`${baseUrl}/api/attendance/auto-absent`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 100 })
    });

    assert.equal((await request()).status, 200);
    const firstSnapshot = await databaseSnapshot();
    const absent = firstSnapshot.attendance.filter(record => record.status === 'ABSENT' && record.weekNumber === 1);
    assert.equal(absent.length, 1);
    const absenceNoticeCount = firstSnapshot.notifications.filter(notification => notification.title.includes('Absent')).length;
    assert.equal(absenceNoticeCount, 1);

    assert.equal((await request()).status, 200);
    const secondSnapshot = await databaseSnapshot();
    assert.equal(secondSnapshot.attendance.filter(record => record.status === 'ABSENT' && record.weekNumber === 1).length, 1);
    assert.equal(secondSnapshot.notifications.filter(notification => notification.title.includes('Absent')).length, 1);
  });

  it('requires the configured secret for scheduled attendance finalization', async () => {
    const unauthorized = await fetch(`${baseUrl}/api/cron/attendance-finalizer`);
    assert.equal(unauthorized.status, 401);

    const authorized = await fetch(`${baseUrl}/api/cron/attendance-finalizer`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }
    });
    assert.equal(authorized.status, 200);
    assert.equal((await authorized.json()).status, 'ok');
  });

  it('rejects spoofed Vercel cron headers without the secret', async () => {
    const response = await fetch(`${baseUrl}/api/cron/attendance-finalizer`, {
      headers: {
        'user-agent': 'vercel-cron/1.0',
        'x-vercel-cron-schedule': '0 23 * * *'
      }
    });
    assert.equal(response.status, 401);
  });

  it('ignores one broken schedule and still finalizes valid closed windows', async () => {
    const originalGetCheckinSettings = store.getCheckinSettings.bind(store);
    const originalAutoMark = store.autoMarkAbsentForEligibleStudents.bind(store);

    const validSettings = {
      id: 'chk-lvl-100-week-2',
      level: 100,
      weekNumber: 2,
      schoolId: undefined,
      programmeId: undefined,
      enabled: true,
      weekday: 'Monday',
      startTime: '08:00',
      checkInWindowDurationSeconds: 1800,
      durationMinutes: 30,
      checkoutDurationSeconds: 3600,
      checkoutDurationMinutes: 60,
      timerStartedAt: null,
      timerEndsAt: null,
      activeWeek: 2,
      sessionId: 'session-week-2',
      scheduledDate: '2000-01-01',
      updatedAt: new Date().toISOString(),
      isUnlocked: true
    } as any;

    try {
      store.getCheckinSettings = async (level?: any, weekNumber?: number) => {
        if (level === 100 && weekNumber === 1) {
          throw new Error('Broken schedule row');
        }
        if (level === 100 && weekNumber === 2) return validSettings;
        return originalGetCheckinSettings(level, weekNumber);
      };

      store.autoMarkAbsentForEligibleStudents = async (settingsOrLevel?: any) => {
        if (settingsOrLevel && settingsOrLevel.weekNumber === 2) return 3;
        return originalAutoMark(settingsOrLevel as any);
      };

      assert.equal(await finalizeClosedAttendanceSessions(), 3);
    } finally {
      store.getCheckinSettings = originalGetCheckinSettings;
      store.autoMarkAbsentForEligibleStudents = originalAutoMark;
    }
  });

  it('returns server-confirmed check-in and check-out slips without changing the check-in time', async () => {
    const openingTime = new Date(Date.now() - 120_000);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(openingTime);
    const part = (type: string) => parts.find(item => item.type === type)?.value || '';
    const scheduledDate = `${part('year')}-${part('month')}-${part('day')}`;
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Accra', weekday: 'long' }).format(openingTime);
    const school = await store.getSchoolById('sch-1');
    assert.ok(school?.latitude !== undefined && school.longitude !== undefined);

    for (const record of await store.getAttendanceHistory(studentId)) {
      if (Number(record.weekNumber) === 1 || (!record.weekNumber && record.date === scheduledDate)) {
        await store.deleteAttendance(record.id);
      }
    }

    store.setCheckinWeekUnlocked(100, 1, true);
    await store.updateCheckinSettings({
      enabled: true,
      level: 100,
      weekNumber: 1,
      activeWeek: 1,
      weekday: weekday as any,
      scheduledDate,
      startTime: `${part('hour')}:${part('minute')}`,
      durationMinutes: 30,
      checkInWindowDurationSeconds: 1800,
      checkoutDurationSeconds: 1
    });

    const checkInResponse = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentUserId: studentId,
        scannedQrCode: school.qrCodeToken,
        latitude: school.latitude,
        longitude: school.longitude,
        livenessVerified: true,
        faceDetected: true,
        faceMatchScore: 90,
        selfiePhotoUrl: ''
      })
    });
    const checkIn = await checkInResponse.json();
    assert.equal(checkInResponse.status, 200, JSON.stringify(checkIn));
    assert.equal(checkIn.action, 'CHECK-IN');
    assert.equal(checkIn.stsCode, school.qrCodeToken);
    assert.equal(checkIn.student.fullName, 'Test Student');
    assert.equal(checkIn.student.indexNumber, 'FSCE/JHS/26/0001');
    assert.equal(checkIn.student.schoolName, school.name);
    assert.ok(checkIn.record.checkInTimestamp);

    await new Promise(resolve => setTimeout(resolve, 1100));
    const checkoutRequest = () => fetch(`${baseUrl}/api/attendance/check-out`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude: school.latitude, longitude: school.longitude })
    });
    const checkoutBurst = await Promise.all(Array.from({ length: 25 }, checkoutRequest));
    assert.equal(checkoutBurst.filter(response => response.status === 200).length, 1, 'concurrent checkout must award only once');
    assert.equal(checkoutBurst.filter(response => response.status === 400).length, 24);
    const checkOutResponse = checkoutBurst.find(response => response.status === 200)!;
    assert.equal(checkOutResponse.status, 200);
    const checkOut = await checkOutResponse.json();
    assert.equal(checkOut.action, 'CHECK-OUT');
    assert.equal(checkOut.stsCode, school.qrCodeToken);
    assert.equal(checkOut.student.indexNumber, checkIn.student.indexNumber);
    assert.equal(checkOut.record.checkInTimestamp, checkIn.record.checkInTimestamp);
    assert.ok(Date.parse(checkOut.record.checkOutTimestamp) > Date.parse(checkIn.record.checkInTimestamp));

    const duplicateCheckout = await checkoutRequest();
    assert.equal(duplicateCheckout.status, 400);
    assert.equal((await databaseSnapshot()).attendance.find(record => record.id === checkIn.record.id)?.checkOutTimestamp, checkOut.record.checkOutTimestamp);
  });

  it('lets Level 300 students choose an Out Programme school only while Second Semester is open and enforces capacity', async () => {
    const secondSemester = (await store.getSemesters()).find(semester => semester.name === 'Second');
    assert.ok(secondSemester);
    await store.updateSemesterStatus(secondSemester.id, 'OPEN');

    const school = (await store.getAllSchools()).find(item => item.status === 'ACTIVE');
    const programme = (await store.getProgrammes())[0];
    assert.ok(school && programme);
    await store.saveOutProgrammeControl({
      schoolId: school.id,
      capacityJhs: 1,
      capacityPri: 0,
      allowedProgrammeIds: [programme.id],
      locked: false
    });

    const createLevel300Student = async (suffix: string) => {
      const email = `out-programme-${suffix}@example.test`;
      const registered = await store.registerStudent({
        firstName: 'Out Programme',
        lastName: suffix,
        gender: 'Other',
        dateOfBirth: '2000-01-01',
        phone: `+233200000${suffix === 'One' ? '101' : '102'}`,
        email,
        indexNumber: `FSCE/JHS/26/${suffix === 'One' ? '0301' : '0302'}`,
        departmentId: programme.departmentId,
        programmeId: programme.id,
        profilePhotoUrl: '',
        password: 'student-test-password-2026',
        semester: 'Second',
        level: 300
      });
      await store.updateStudentStatus(registered.user.id, 'APPROVED', 'Test Administrator');
      const login = await store.loginUser(email, 'student-test-password-2026');
      assert.ok(login);
      return { id: registered.user.id, token: login.token };
    };

    const first = await createLevel300Student('One');
    const availabilityResponse = await fetch(`${baseUrl}/api/out-programme/availability`, {
      headers: { Authorization: `Bearer ${first.token}` }
    });
    const availability = await availabilityResponse.json();
    assert.equal(availabilityResponse.status, 200);
    assert.equal(availability.active, true);
    assert.equal(availability.schools.find((item: { id: string }) => item.id === school.id)?.canSelect, true);

    const placementResponse = await fetch(`${baseUrl}/api/out-programme/select-school`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${first.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: school.id })
    });
    assert.equal(placementResponse.status, 200);
    const placedUser = await store.getUserById(first.id);
    assert.equal(placedUser?.assignedSchoolId, school.id);
    assert.equal(placedUser?.semester, 'Second');
    assert.ok(placedUser?.outProgrammePlacementAt);

    const second = await createLevel300Student('Two');
    const fullResponse = await fetch(`${baseUrl}/api/out-programme/select-school`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${second.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolId: school.id })
    });
    assert.equal(fullResponse.status, 400);
    assert.match((await fullResponse.json()).error, /capacity/i);

    const adminOnlyResponse = await fetch(`${baseUrl}/api/admin/out-programme/controls`, {
      headers: { Authorization: `Bearer ${first.token}` }
    });
    assert.equal(adminOnlyResponse.status, 403);
    await store.updateSemesterStatus(secondSemester.id, 'CLOSED');
  });
});
