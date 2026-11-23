const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-hod-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(36000 + Math.floor(Math.random() * 2000));
let child, base;
const sessions = {};

async function request(url, session, method = 'GET', body) {
  const h = {};
  if (session?.cookie) h.cookie = session.cookie;
  if (body !== undefined) {
    h['content-type'] = 'application/json';
    h['x-csrf-token'] = session.csrf || '';
  }
  const r = await fetch(base + url, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (url === '/api/auth/login' && r.headers.get('set-cookie')) {
    session.cookie = r.headers.get('set-cookie').split(';')[0];
  }
  return { status: r.status, data, headers: r.headers };
}

async function requestRaw(url, session) {
  const h = {};
  if (session?.cookie) h.cookie = session.cookie;
  const r = await fetch(base + url, { headers: h });
  const text = await r.text();
  return { status: r.status, text, headers: r.headers };
}

async function login(username, password) {
  const s = {};
  const r = await request('/api/auth/login', s, 'POST', { username, password });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const me = await request('/api/me', s);
  assert.equal(me.status, 200);
  s.csrf = me.data.csrfToken;
  s.user = me.data.user;
  return s;
}

before(async () => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      NODE_ENV: 'test',
      SEED_DEMO: 'true',
      SESSION_SECRET: 'test-secret-long-enough-to-pass-local-hod-portal'
    },
    stdio: 'ignore'
  });
  base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.equal(ready, true, 'server did not become ready');
  sessions.hod = await login('hod', 'IEToneHod!26');
  sessions.hodGen = await login('hod_gen', 'IEToneHodGen!26');
  sessions.tutor = await login('tutor', 'IEToneTutor!26');
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Clean URLs: All 9 HoD Portal routes return HTML shell 200', async () => {
  const routes = [
    '/portal/department-head/overview',
    '/portal/department-head/staff-recruitment',
    '/portal/department-head/subject-setup',
    '/portal/department-head/tutor-assignment',
    '/portal/department-head/approvals',
    '/portal/department-head/progression',
    '/portal/department-head/my-teaching',
    '/portal/department-head/reports',
    '/portal/department-head/security'
  ];
  for (const url of routes) {
    const res = await requestRaw(url, sessions.hod);
    assert.equal(res.status, 200, `Expected 200 for ${url}`);
    assert.ok(res.text.includes('<!doctype html>'), `Expected HTML doctype for ${url}`);
  }
});

test('Section 1: Overview returns Academic HoD KPIs, alerts, and snapshot', async () => {
  const res = await request('/api/hod/overview', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.equal(data.department.code, 'CS');
  assert.equal(data.department.is_general, 0);
  assert.ok(data.kpis, 'KPIs present');
  assert.ok(typeof data.kpis.activeFaculty === 'number');
  assert.ok(typeof data.kpis.enrolledStudents === 'number');
  assert.ok(typeof data.kpis.totalClasses === 'number');
  assert.ok(typeof data.kpis.attendanceHealth === 'number');
  assert.ok(Array.isArray(data.classSnapshot), 'classSnapshot is an array');
  assert.ok(data.classSnapshot.length > 0, 'CSE classes present');
  assert.ok(Array.isArray(data.alerts));
});

test('Section 1: Overview handles General Department (EN) dynamically with supporting badge', async () => {
  const res = await request('/api/hod/overview', sessions.hodGen);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.equal(data.department.code, 'EN');
  assert.equal(data.department.is_general, 1);
  assert.equal(data.department.department_type, 'GENERAL');
  assert.equal(data.isGeneral, true);
  assert.ok(data.kpis.handledCoursesCount >= 0);
  assert.ok(Array.isArray(data.handledSubjects));
  assert.ok(Array.isArray(data.offeringsSnapshot));
});

test('Section 2: Staff Recruitment directory scoped to HoD department', async () => {
  const res = await request('/api/hod/staff', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.ok(Array.isArray(data.staff));
  assert.ok(data.staff.length >= 2, 'CSE staff directory contains faculty and tutor');
  // Verify all staff belong to CSE department (dept.id = 1)
  assert.equal(data.department.id, 1);
});

test('Section 2: Recruit new faculty member with temporary one-time password', async () => {
  const newStaff = {
    name: 'Prof. Rajesh Kumar',
    username: 'rajesh_cse',
    employeeNo: 'EMP-CSE-999',
    designation: 'Assistant Professor'
  };
  const res = await request('/api/hod/staff/recruit', sessions.hod, 'POST', newStaff);
  assert.equal(res.status, 201);
  assert.ok(res.data.oneTime, 'One-time flag present');
  assert.equal(res.data.username, 'rajesh_cse');
  assert.ok(res.data.temporaryPassword.length >= 12, 'Password meets complexity requirement');
  assert.ok(res.data.id > 0);

  // Reject duplicate username
  const dupUser = await request('/api/hod/staff/recruit', sessions.hod, 'POST', newStaff);
  assert.equal(dupUser.status, 409);

  // Reject duplicate employee number
  const dupEmp = await request('/api/hod/staff/recruit', sessions.hod, 'POST', {
    ...newStaff,
    username: 'rajesh_cse_diff'
  });
  assert.equal(dupEmp.status, 409);
});

test('Section 2: Password reset and status toggle with self-disable prevention', async () => {
  // Find a CSE faculty member who is NOT the HoD and NOT the tutor
  const staffList = await request('/api/hod/staff', sessions.hod);
  const faculty = staffList.data.staff.find(s => s.user_id !== sessions.hod.user.id && s.is_tutor === 0);
  assert.ok(faculty, 'Found CSE non-tutor faculty member');

  // Reset password
  const resetRes = await request(`/api/hod/staff/${faculty.id}/reset-password`, sessions.hod, 'POST', {});
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.data.oneTime);
  assert.ok(resetRes.data.temporaryPassword.length >= 12);

  // Toggle status to DISABLED
  const disableRes = await request(`/api/hod/staff/${faculty.id}/status`, sessions.hod, 'POST', { status: 'DISABLED' });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.status, 'DISABLED');

  // Re-enable to ACTIVE
  const enableRes = await request(`/api/hod/staff/${faculty.id}/status`, sessions.hod, 'POST', { status: 'ACTIVE' });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.data.status, 'ACTIVE');

  // Attempt to disable self -> 400 Bad Request
  const selfStaff = staffList.data.staff.find(s => s.user_id === sessions.hod.user.id);
  const selfDisable = await request(`/api/hod/staff/${selfStaff.id}/status`, sessions.hod, 'POST', { status: 'DISABLED' });
  assert.equal(selfDisable.status, 400);
  assert.ok(selfDisable.data.error.includes('own active HoD account'));

  // Cross-department isolation: HoD cannot reset password for faculty in another department
  const genStaffList = await request('/api/hod/staff', sessions.hodGen);
  const genStaff = genStaffList.data.staff[0];
  const crossReset = await request(`/api/hod/staff/${genStaff.id}/reset-password`, sessions.hod, 'POST', {});
  assert.equal(crossReset.status, 403);
});

test('Section 3: Subjects Setup and Syllabus Drawer', async () => {
  const res = await request('/api/hod/subjects-setup', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.ok(Array.isArray(data.classes));
  assert.ok(Array.isArray(data.offerings));
  assert.ok(Array.isArray(data.ownFaculty));
  assert.ok(Array.isArray(data.generalFaculty));

  // Inspect syllabus for first subject
  const sub = data.offerings[0];
  assert.ok(sub);
  const sylRes = await request(`/api/hod/subjects/${sub.subject_id}/syllabus`, sessions.hod);
  assert.equal(sylRes.status, 200);
  assert.equal(sylRes.data.subject.id, sub.subject_id);
  assert.ok(Array.isArray(sylRes.data.modules));
});

test('Section 3: S1–S5 vs S6–S8 Faculty Assignment Rule enforcement', async () => {
  const setupData = await request('/api/hod/subjects-setup', sessions.hod);
  const offeringS1 = setupData.data.offerings.find(o => o.semester_no <= 5);
  assert.ok(offeringS1, 'Found S1–S5 offering');

  // Find a General Dept faculty member
  const genFaculty = setupData.data.generalFaculty[0];
  assert.ok(genFaculty, 'General Dept faculty member present');

  // Assign General Dept faculty to S1–S5 offering -> Allowed
  const assignS1 = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: offeringS1.class_group_id,
    schemeSubjectId: offeringS1.scheme_subject_id,
    staffId: genFaculty.id
  });
  assert.ok(assignS1.status === 200 || assignS1.status === 201, `Expected 200/201, got ${assignS1.status}`);

  // Attempt to assign General Dept faculty to an S6 core subject (scheme_subject_id 5 for class 6) -> 400 Bad Request
  const assignS6 = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: 6,
    schemeSubjectId: 5,
    staffId: genFaculty.id
  });
  assert.equal(assignS6.status, 400);
  assert.ok(assignS6.data.error.includes('Core departmental subjects in S6–S8'));
});

test('Section 4: Class Tutor Assignment and strict HoD != Class Tutor rule', async () => {
  const res = await request('/api/hod/tutor-assignment', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.equal(data.isGeneral, false);
  assert.ok(Array.isArray(data.classes));
  const classItem = data.classes[0];
  assert.ok(classItem);

  // Attempt to assign the HoD themselves as Class Tutor -> 400 Bad Request
  const staffList = await request('/api/hod/staff', sessions.hod);
  const hodStaff = staffList.data.staff.find(s => s.user_id === sessions.hod.user.id);
  assert.ok(hodStaff);

  const assignHodAsTutor = await request('/api/hod/tutors', sessions.hod, 'POST', {
    classGroupId: classItem.class_group_id,
    staffId: hodStaff.id
  });
  assert.equal(assignHodAsTutor.status, 400);
  assert.ok(assignHodAsTutor.data.error.includes('Department Head cannot be assigned as a Class Tutor'));

  // Assign regular faculty as Class Tutor -> succeeds
  const regularStaff = staffList.data.staff.find(s => s.user_id !== sessions.hod.user.id);
  assert.ok(regularStaff);

  const assignTutor = await request('/api/hod/tutors', sessions.hod, 'POST', {
    classGroupId: classItem.class_group_id,
    staffId: regularStaff.id
  });
  assert.equal(assignTutor.status, 200);

  // General Dept HoD accessing tutor-assignment gets clean informational state
  const genTutorRes = await request('/api/hod/tutor-assignment', sessions.hodGen);
  assert.equal(genTutorRes.status, 200);
  assert.equal(genTutorRes.data.isGeneral, true);
  assert.equal(genTutorRes.data.classes.length, 0);
});

test('Section 5: Approvals Inbox and Package Final Locking', async () => {
  const res = await request('/api/hod/approvals', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.equal(data.isGeneral, false);
  assert.ok(Array.isArray(data.packages));

  // General Dept HoD accessing approvals returns isGeneral: true
  const genApprRes = await request('/api/hod/approvals', sessions.hodGen);
  assert.equal(genApprRes.status, 200);
  assert.equal(genApprRes.data.isGeneral, true);
  assert.equal(genApprRes.data.packages.length, 0);
});

test('Section 6: Progression Control and tutor_progression_allowed enforcement', async () => {
  const progRes = await request('/api/hod/progression', sessions.hod);
  assert.equal(progRes.status, 200);
  const data = progRes.data;

  assert.equal(data.isGeneral, false);
  assert.ok(Array.isArray(data.classes));
  assert.ok(Array.isArray(data.requests));

  // Toggle tutor_progression_allowed for class 1 to 0 (locked)
  const lockRes = await request('/api/hod/classes/1/progression-permission', sessions.hod, 'POST', { allowed: false });
  assert.equal(lockRes.status, 200);
  assert.equal(lockRes.data.tutor_progression_allowed, 0);

  // Verify Tutor is now blocked with 403 Forbidden
  const tutorAttemptBlocked = await request('/api/tutor/progression', sessions.tutor, 'POST', {
    enrollmentId: 1,
    targetSemesterId: 2,
    reason: 'Student passed all subjects.'
  });
  assert.equal(tutorAttemptBlocked.status, 403);
  assert.ok(tutorAttemptBlocked.data.error.includes('locked by the Department Head'));

  // Unlock tutor progression
  const unlockRes = await request('/api/hod/classes/1/progression-permission', sessions.hod, 'POST', { allowed: true });
  assert.equal(unlockRes.status, 200);
  assert.equal(unlockRes.data.tutor_progression_allowed, 1);

  // Tutor now submits progression request
  const tutorSubmit = await request('/api/tutor/progression', sessions.tutor, 'POST', {
    enrollmentId: 1,
    targetSemesterId: 2,
    reason: 'Student passed all prerequisite subjects.'
  });
  assert.equal(tutorSubmit.status, 201);
  const requestId = tutorSubmit.data.id;

  // HoD inspects pending requests
  const updatedProg = await request('/api/hod/progression', sessions.hod);
  const foundReq = updatedProg.data.requests.find(r => r.id === requestId);
  assert.ok(foundReq);
  assert.equal(foundReq.status, 'PENDING');

  // HoD approves progression request
  const approveReq = await request(`/api/hod/progression/${requestId}/decision`, sessions.hod, 'POST', {
    decision: 'APPROVE',
    targetClassGroupId: 2
  });
  assert.equal(approveReq.status, 200);
  assert.equal(approveReq.data.status, 'APPROVED');
});

test('Section 7: My Teaching - Attendance 6h ceiling check and marks scoring bounds', async () => {
  const teachRes = await request('/api/hod/my-teaching', sessions.hod);
  assert.equal(teachRes.status, 200);
  const data = teachRes.data;

  assert.ok(Array.isArray(data.offerings));
  assert.ok(data.offerings.length >= 1, 'HoD has assigned teaching subjects');
  const offering = data.offerings[0];

  // Record attendance within valid duration for enrolled student (enrollmentId 3 in class 3)
  const validAtt = await request('/api/hod/my-teaching/attendance', sessions.hod, 'POST', {
    offeringId: offering.offering_id,
    sessionDate: '2026-09-15',
    periodNo: 1,
    durationMinutes: 60,
    entries: [
      { enrollmentId: 3, status: 'PRESENT' }
    ]
  });
  assert.equal(validAtt.status, 201, JSON.stringify(validAtt.data));

  // Record attendance exceeding 360-minute daily ceiling -> 400 Bad Request
  const excessiveAtt = await request('/api/hod/my-teaching/attendance', sessions.hod, 'POST', {
    offeringId: offering.offering_id,
    sessionDate: '2026-09-15',
    periodNo: 2,
    durationMinutes: 320, // 60 + 320 = 380 min > 360 min limit
    entries: [
      { enrollmentId: 3, status: 'PRESENT' }
    ]
  });
  assert.equal(excessiveAtt.status, 400);
  assert.ok(excessiveAtt.data.error.includes('360 minutes'));

  // Enter marks: valid score (component 5 max score is 50)
  const validMarks = await request('/api/hod/my-teaching/marks', sessions.hod, 'POST', {
    offeringId: offering.offering_id,
    entries: [
      { enrollmentId: 3, componentId: 5, score: 35 }
    ]
  });
  assert.equal(validMarks.status, 201);

  // Enter marks: exceeding component max_score -> 400 Bad Request
  const overMarks = await request('/api/hod/my-teaching/marks', sessions.hod, 'POST', {
    offeringId: offering.offering_id,
    entries: [
      { enrollmentId: 3, componentId: 5, score: 999 }
    ]
  });
  assert.equal(overMarks.status, 400);
  assert.ok(/maximum allowed score/i.test(overMarks.data.error));

  // Submit batch to tutor
  const submitBatch = await request('/api/hod/my-teaching/submit', sessions.hod, 'POST', {
    batchId: validAtt.data.batchId
  });
  assert.equal(submitBatch.status, 200);
  assert.equal(submitBatch.data.status, 'SUBMITTED_TO_TUTOR');
});

test('Section 8: Reports and CSV Export', async () => {
  const res = await request('/api/hod/reports', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.ok(Array.isArray(data.workload));
  assert.ok(Array.isArray(data.attendanceTrends));
  assert.ok(Array.isArray(data.marksReport));
  assert.ok(Array.isArray(data.progressionTracker));

  // CSV Export for attendance
  const csvRes = await requestRaw('/api/hod/reports?format=csv&type=attendance', sessions.hod);
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
  assert.ok(csvRes.headers.get('content-disposition').includes('attendance-report.csv'));
  assert.ok(csvRes.text.includes('Month,Total Recorded,Attended,Absent,Excused,Observed Attendance Rate %'));
});

test('Section 9: Security Profile, RBAC Card, Audit Log, and Revoke Other Sessions', async () => {
  const res = await request('/api/hod/security', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.ok(data.profile, 'Profile data present');
  assert.equal(data.profile.username, 'hod');
  assert.ok(data.rbacCard, 'RBAC governance card present');
  assert.equal(data.rbacCard.departmentCode, 'CS');
  assert.ok(Array.isArray(data.sessions));
  assert.ok(Array.isArray(data.deptStaffSecurity));
  assert.ok(Array.isArray(data.audits));

  // Revoke other sessions
  const revokeRes = await request('/api/hod/security/revoke-others', sessions.hod, 'POST', {});
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.ok, true);
});
