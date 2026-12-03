const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-hod-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(33000 + Math.floor(Math.random() * 800));
let child, base;
const sessions = {};

async function request(url, session, method = 'GET', body) {
  const h = {};
  if (session?.cookie) h.cookie = session.cookie;
  if (session?.csrf) h['x-csrf-token'] = session.csrf;
  if (body !== undefined) {
    h['content-type'] = 'application/json';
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
  assert.equal(res.data.temporaryPassword, 'password', 'Password automatically set to default password');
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
  const regularStaff = staffList.data.staff.find(s => s.user_id === sessions.tutor.user.id) || staffList.data.staff.find(s => s.user_id !== sessions.hod.user.id);
  assert.ok(regularStaff);

  const assignTutor = await request('/api/hod/tutors', sessions.hod, 'POST', {
    classGroupId: classItem.class_group_id,
    staffId: regularStaff.id
  });
  assert.equal(assignTutor.status, 200);

  // General Dept HoD accessing tutor-assignment is blocked with 403 Forbidden
  const genTutorRes = await request('/api/hod/tutor-assignment', sessions.hodGen);
  assert.equal(genTutorRes.status, 403);
  assert.ok(genTutorRes.data.error.includes('General Department (EN) does not manage batches, curriculum subjects, class tutors, approvals, or student progressions'));
});

test('Section 5: Approvals Inbox and Package Final Locking', async () => {
  const res = await request('/api/hod/approvals', sessions.hod);
  assert.equal(res.status, 200);
  const data = res.data;

  assert.equal(data.isGeneral, false);
  assert.ok(Array.isArray(data.packages));

  // General Dept HoD accessing approvals is blocked with 403 Forbidden
  const genApprRes = await request('/api/hod/approvals', sessions.hodGen);
  assert.equal(genApprRes.status, 403);
  assert.ok(genApprRes.data.error.includes('General Department (EN) does not manage batches, curriculum subjects, class tutors, approvals, or student progressions'));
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

test('Section 7b: HoD My Teaching Workspace authorization — Roster, components, and mark-preview endpoints succeed with 200 OK (zero 403 regression)', async () => {
  const teachRes = await request('/api/hod/my-teaching', sessions.hod);
  assert.equal(teachRes.status, 200);
  const offering = teachRes.data.offerings[0];
  assert.ok(offering, 'HoD has assigned teaching subject offering');

  // 1. Roster fetch for assigned class group succeeds with 200 OK
  const rosterRes = await request(`/api/classes/${offering.class_group_id}/roster`, sessions.hod);
  assert.equal(rosterRes.status, 200, JSON.stringify(rosterRes.data));
  assert.ok(Array.isArray(rosterRes.data.items));
  assert.ok(rosterRes.data.items.length > 0);

  // 2. Components fetch for assigned offering succeeds with 200 OK
  const compRes = await request(`/api/offerings/${offering.offering_id}/components`, sessions.hod);
  assert.equal(compRes.status, 200, JSON.stringify(compRes.data));
  assert.ok(Array.isArray(compRes.data.items));

  // 3. Mark preview for assigned offering succeeds with 200 OK
  const previewRes = await request(`/api/offerings/${offering.offering_id}/mark-preview`, sessions.hod);
  assert.equal(previewRes.status, 200, JSON.stringify(previewRes.data));
  assert.ok(previewRes.data.offering);

  // 4. Faculty workspace endpoint succeeds with 200 OK for HoD
  const facWs = await request('/api/faculty/workspace', sessions.hod);
  assert.equal(facWs.status, 200, JSON.stringify(facWs.data));
  assert.ok(Array.isArray(facWs.data.offerings));

  // 5. Unassigned class group is rejected with 403 Forbidden
  const unassignedRes = await request('/api/classes/99999/roster', sessions.hod);
  assert.equal(unassignedRes.status, 403);
  assert.ok(/outside your assignments/i.test(unassignedRes.data.error));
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

test('HoD Controls: Full Edit Staff Profile with AES-256-GCM encryption & blind indexing', async () => {
  const staffList = (await request('/api/hod/staff', sessions.hod)).data.staff;
  const staff = staffList.find(s => s.employee_no === 'EMP-1003' || s.legal_name === 'Arjun Menon'); // Arjun Menon
  assert.ok(staff);

  const updateRes = await request(`/api/hod/staff/${staff.id}`, sessions.hod, 'PUT', {
    legalName: 'Arjun K. Menon',
    username: 'faculty_updated',
    email: 'arjun.menon.updated@ietcalicut.edu',
    designation: 'Associate Professor',
    status: 'ACTIVE'
  });
  assert.equal(updateRes.status, 200, JSON.stringify(updateRes.data));
  assert.equal(updateRes.data.legalName, 'Arjun K. Menon');
  assert.equal(updateRes.data.username, 'faculty_updated');

  // Verify encryption in DB
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const userRow = d.prepare("SELECT u.email_encrypted, u.email_hash FROM users u JOIN user_identifiers ui ON ui.user_id=u.id WHERE ui.kind='USERNAME' AND ui.value_normalized='faculty_updated'").get();
  assert.ok(userRow);
  assert.ok(userRow.email_encrypted.includes(':'), 'email must be AES-256-GCM encrypted');
  assert.ok(userRow.email_hash, 'email_hash blind index must exist');
  assert.notEqual(userRow.email_encrypted, 'arjun.menon.updated@ietcalicut.edu');
  d.close();
});

test('HoD Controls: Manual Custom Password Setting for Staff & Login verification', async () => {
  const staffList = (await request('/api/hod/staff', sessions.hod)).data.staff;
  const staff = staffList.find(s => s.username === 'faculty_updated' || s.employee_no === 'EMP-1003');
  assert.ok(staff);

  const customPassword = 'Staff#SecurePass2026!';
  const resetRes = await request(`/api/hod/staff/${staff.id}/reset-password`, sessions.hod, 'POST', {
    password: customPassword,
    mustChangePassword: true
  });
  assert.equal(resetRes.status, 200, JSON.stringify(resetRes.data));
  assert.equal(resetRes.data.password, customPassword);

  // Authenticate as faculty with newly set custom password
  const facSession = await login('faculty_updated', customPassword);
  assert.ok(facSession.cookie, 'Faculty must log in with newly set password');
  assert.equal(facSession.user.must_change_password, 1);
});

test('HoD Controls: Revoke / Unassign Faculty from Subject Offering', async () => {
  const setup = (await request('/api/hod/subjects-setup', sessions.hod)).data;
  const assigned = setup.offerings.find(o => o.assigned_faculty_name);
  assert.ok(assigned, 'Should have an active unapproved offering');

  const revokeRes = await request(`/api/hod/offerings/${assigned.offering_id}/revoke`, sessions.hod, 'POST', {});
  assert.equal(revokeRes.status, 200, JSON.stringify(revokeRes.data));
  assert.equal(revokeRes.data.ok, true);

  // Verify offering is now unassigned
  const afterSetup = (await request('/api/hod/subjects-setup', sessions.hod)).data;
  const afterOffering = afterSetup.offerings.find(o => o.offering_id === assigned.offering_id);
  assert.equal(afterOffering.assigned_faculty_name, null, 'Faculty must be unassigned from offering');
});

test('HoD Controls: Revoke Class Tutor & verify revoked tutor gets 403 on My Class', async () => {
  // Tutor session is currently Meera Iyer for CSE S1-A (class_group_id: 1)
  const myClassBefore = await request('/api/faculty/class/overview', sessions.tutor);
  assert.equal(myClassBefore.status, 200, 'Tutor must have initial access to My Class');

  // HoD revokes the tutor assignment for class group 1
  const revokeTutorRes = await request('/api/hod/tutors/1/revoke', sessions.hod, 'POST', {});
  assert.equal(revokeTutorRes.status, 200, JSON.stringify(revokeTutorRes.data));
  assert.equal(revokeTutorRes.data.ok, true);

  // Former tutor tries to access My Class -> MUST FAIL with 403 Forbidden
  const myClassAfter = await request('/api/faculty/class/overview', sessions.tutor);
  assert.equal(myClassAfter.status, 403, 'Revoked tutor must receive 403 Forbidden on My Class');
});

test('HoD Controls: Prevent HoD Self-Disable & Cross-Department Staff Edit Block', async () => {
  // 1. HoD attempts to disable their own staff profile -> 400 Bad Request
  const myProfile = (await request('/api/hod/security', sessions.hod)).data.profile;
  const selfDisable = await request(`/api/hod/staff/${myProfile.staff_id}/status`, sessions.hod, 'POST', {
    status: 'DISABLED'
  });
  assert.equal(selfDisable.status, 400, 'HoD cannot disable their own profile');

  // 2. Academic HoD attempts to edit General Dept (EN) staff member -> 403 Forbidden
  const genStaffList = (await request('/api/hod/staff', sessions.hodGen)).data.staff;
  assert.ok(genStaffList.length > 0);
  const genStaff = genStaffList[0];

  const crossDeptEdit = await request(`/api/hod/staff/${genStaff.id}`, sessions.hod, 'PUT', {
    legalName: 'Unauthorized Cross Edit'
  });
  assert.equal(crossDeptEdit.status, 403, 'Cross-department staff editing must be rejected with 403');
});

test('General Dept (EN) HoD strictly blocked (403 Forbidden) from Subjects Setup, Tutor Assignment, Approvals, and Progression', async () => {
  // 1. Subjects Setup
  const setupGet = await request('/api/hod/subjects-setup', sessions.hodGen);
  assert.equal(setupGet.status, 403);
  assert.ok(setupGet.data.error.includes('General Department (EN) does not manage batches'));

  const setupPost = await request('/api/hod/offerings', sessions.hodGen, 'POST', { classGroupId: 1, schemeSubjectId: 1, staffId: 5 });
  assert.equal(setupPost.status, 403);
  assert.ok(setupPost.data.error.includes('General Department (EN) does not manage batches'));

  const setupRevoke = await request('/api/hod/offerings/1/revoke', sessions.hodGen, 'POST', {});
  assert.equal(setupRevoke.status, 403);
  assert.ok(setupRevoke.data.error.includes('General Department (EN) does not manage batches'));

  // 2. Class Tutor Assignment
  const tutorGet = await request('/api/hod/tutor-assignment', sessions.hodGen);
  assert.equal(tutorGet.status, 403);
  assert.ok(tutorGet.data.error.includes('General Department (EN) does not manage batches'));

  const tutorPost = await request('/api/hod/tutors', sessions.hodGen, 'POST', { classGroupId: 1, staffId: 5 });
  assert.equal(tutorPost.status, 403);
  assert.ok(tutorPost.data.error.includes('General Department (EN) does not manage batches'));

  const tutorRevoke = await request('/api/hod/tutors/1/revoke', sessions.hodGen, 'POST', {});
  assert.equal(tutorRevoke.status, 403);
  assert.ok(tutorRevoke.data.error.includes('General Department (EN) does not manage batches'));

  // 3. Approvals Inbox
  const apprGet = await request('/api/hod/approvals', sessions.hodGen);
  assert.equal(apprGet.status, 403);
  assert.ok(apprGet.data.error.includes('General Department (EN) does not manage batches'));

  const pkgGet = await request('/api/hod/packages/1', sessions.hodGen);
  assert.equal(pkgGet.status, 403);
  assert.ok(pkgGet.data.error.includes('General Department (EN) does not manage batches'));

  const pkgApprove = await request('/api/hod/packages/1/approve', sessions.hodGen, 'POST', {});
  assert.equal(pkgApprove.status, 403);
  assert.ok(pkgApprove.data.error.includes('General Department (EN) does not manage batches'));

  const pkgReturn = await request('/api/hod/packages/1/return', sessions.hodGen, 'POST', { reason: 'Test' });
  assert.equal(pkgReturn.status, 403);
  assert.ok(pkgReturn.data.error.includes('General Department (EN) does not manage batches'));

  // 4. Progression
  const progGet = await request('/api/hod/progression', sessions.hodGen);
  assert.equal(progGet.status, 403);
  assert.ok(progGet.data.error.includes('General Department (EN) does not manage batches'));

  const progPerm = await request('/api/hod/classes/1/progression-permission', sessions.hodGen, 'POST', { allowed: true });
  assert.equal(progPerm.status, 403);
  assert.ok(progPerm.data.error.includes('General Department (EN) does not manage batches'));

  const progToggle = await request('/api/hod/classes/1/progression-toggle', sessions.hodGen, 'POST', { allowed: true });
  assert.equal(progToggle.status, 403);
  assert.ok(progToggle.data.error.includes('General Department (EN) does not manage batches'));
});

test('General Dept (EN) HoD has full access (200 OK) to strictly the 5 allowed tabs', async () => {
  // 1. Overview
  const overview = await request('/api/hod/overview', sessions.hodGen);
  assert.equal(overview.status, 200);
  assert.equal(overview.data.department.code, 'EN');
  assert.equal(overview.data.isGeneral, true);

  // 2. Staff Recruitment
  const staff = await request('/api/hod/staff', sessions.hodGen);
  assert.equal(staff.status, 200);
  assert.ok(Array.isArray(staff.data.staff));
  assert.equal(staff.data.department.code, 'EN');

  // 3. My Teaching
  const teaching = await request('/api/faculty/workspace', sessions.hodGen);
  assert.equal(teaching.status, 200);

  // 4. Reports
  const reports = await request('/api/hod/reports', sessions.hodGen);
  assert.equal(reports.status, 200);
  assert.ok(reports.data.department);

  // 5. Security
  const security = await request('/api/hod/security', sessions.hodGen);
  assert.equal(security.status, 200);
  assert.ok(security.data.profile);
});

test('Academic Branch HoD: S1–S8 EN Staff Assignment & Cross-Branch Faculty Blocks', async () => {
  // Branch HoD (CSE) can fetch subjects setup with own faculty and general faculty
  const setup = await request('/api/hod/subjects-setup', sessions.hod);
  assert.equal(setup.status, 200);
  assert.ok(setup.data.generalFaculty.length > 0, 'General Faculty must be provided');

  // Verify EN HoD is included in generalFaculty
  const enHodInGeneral = setup.data.generalFaculty.find(f => f.employee_no === 'EMP-2001' || f.legal_name === 'Dr Thomas Mathew');
  assert.ok(enHodInGeneral, 'EN HoD must be eligible in general faculty pool for EN subjects');

  // Find an unlocked EN subject offering in CSE (GEN101, scheme_subject_id: 2)
  const enOffering = setup.data.offerings.find(o => (o.owning_dept_code === 'EN' || o.is_general_owned === 1) && o.scheme_subject_id === 2);
  assert.ok(enOffering, 'Must find unlocked EN subject offering (GEN101)');

  // Assign EN HoD to this EN subject
  const assignEnHod = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: enOffering.class_group_id,
    schemeSubjectId: enOffering.scheme_subject_id,
    staffId: enHodInGeneral.id
  });
  assert.ok(assignEnHod.status === 200 || assignEnHod.status === 201, `Failed assigning EN HoD: ${JSON.stringify(assignEnHod.data)}`);

  // Assigning EN staff to an S6 core subject (not general owned) must be rejected with 400
  const s6Offering = setup.data.offerings.find(o => o.semester_no >= 6 && o.owning_dept_code !== 'EN');
  if (s6Offering) {
    const s6Assign = await request('/api/hod/offerings', sessions.hod, 'POST', {
      classGroupId: s6Offering.class_group_id,
      schemeSubjectId: s6Offering.scheme_subject_id,
      staffId: enHodInGeneral.id
    });
    assert.equal(s6Assign.status, 400);
    assert.ok(s6Assign.data.error.includes('General Department faculty cannot be assigned to core S6–S8 courses'));
  }
});

test('General Department (EN) Subjects Universal Sharing & Multi-Branch Independent Allotments', async () => {
  // 1. Authenticate Admin and Faculty
  sessions.admin = await login('admin', 'IEToneAdmin!26');
  sessions.facultyGen = await login('faculty_gen', 'IEToneFacultyGen!26');
  const studentSession = await login('IET26CSE001', 'IEToneStudent!26');

  // 2. Recruit EC HoD to test multi-branch independent allotments
  const ecHodRes = await request('/api/admin/users', sessions.admin, 'POST', {
    name: 'Dr Suresh Kumar',
    username: 'hod_ec_test',
    employeeNo: 'EMP-3001',
    email: 'hod_ec@ietcalicut.edu',
    departmentId: 3, // EC Department
    role: 'DEPARTMENT_HEAD'
  });
  assert.equal(ecHodRes.status, 201);
  const ecHodId = ecHodRes.data.id;

  // Set manual password for EC HoD
  await request(`/api/admin/users/${ecHodId}/reset-password`, sessions.admin, 'POST', {
    password: 'IEToneHodEc!26'
  });
  const sessionHodEc = await login('hod_ec_test', 'IEToneHodEc!26');
  assert.ok(sessionHodEc.csrf);

  // 3. Admin Portal: Select General Department (EN, id 2) in Academic Setup
  const genDeptCurriculum = await request('/api/admin/curriculum?schemeId=1&departmentId=2&semesterNo=1', sessions.admin);
  assert.equal(genDeptCurriculum.status, 200);
  assert.equal(genDeptCurriculum.data.isGeneralDepartment, true);

  // Admin creates a shared EN subject for Semester 1 under Scheme 2024
  const createSharedSub = await request('/api/admin/curriculum/subject', sessions.admin, 'POST', {
    code: 'EN24 109',
    title: 'Universal Professional Ethics & Communication',
    departmentId: 2, // General Department
    category: 'HSMC',
    lectureHours: 2,
    tutorialHours: 0,
    practicalHours: 0,
    credits: 2,
    internalMaxMarks: 50,
    endSemMaxMarks: 100,
    syllabusKind: 'THEORY',
    syllabus: {
      kind: 'THEORY',
      modules: [
        { moduleNo: 1, title: 'Professional Responsibility', content: 'Engineering ethics and standards' },
        { moduleNo: 2, title: 'Ethical Dilemmas', content: 'Whistleblowing and conflict of interest' },
        { moduleNo: 3, title: 'Environmental Sustainability', content: 'Green engineering and carbon footprints' },
        { moduleNo: 4, title: 'Intellectual Property', content: 'Patents, copyright, and open source' },
        { moduleNo: 5, title: 'Global Engineering Ethics', content: 'Cross-cultural practices and international norms' }
      ]
    },
    schemeId: 1,
    branchDepartmentId: 2,
    semesterNo: 1
  });
  assert.equal(createSharedSub.status, 201, JSON.stringify(createSharedSub.data));

  // 4. Automatic Availability across ALL Academic Branches:
  // Check CS S1 (departmentId 1)
  const csCur = await request('/api/admin/curriculum?schemeId=1&departmentId=1&semesterNo=1', sessions.admin);
  assert.equal(csCur.status, 200);
  const csSharedSub = csCur.data.subjects.find(s => s.subject_code === 'EN24 109');
  assert.ok(csSharedSub, 'EN24 109 must be present in CS S1 curriculum');
  assert.ok(csSharedSub.is_common_all_branches || csSharedSub.is_shared, 'Must be marked as common/shared');

  // Check EC S1 (departmentId 3)
  const ecCur = await request('/api/admin/curriculum?schemeId=1&departmentId=3&semesterNo=1', sessions.admin);
  assert.equal(ecCur.status, 200);
  const ecSharedSub = ecCur.data.subjects.find(s => s.subject_code === 'EN24 109');
  assert.ok(ecSharedSub, 'EN24 109 must be present in EC S1 curriculum');
  assert.ok(ecSharedSub.is_common_all_branches || ecSharedSub.is_shared, 'Must be marked as common/shared');

  // Verify single-source: Both branches point to the same underlying subject_id
  assert.equal(csSharedSub.subject_id, ecSharedSub.subject_id);

  // 5. HoD Portal: Independent per-branch allotment of EN staff
  // A. CS HoD opens Subjects Setup
  const csSetup = await request('/api/hod/subjects-setup', sessions.hod);
  assert.equal(csSetup.status, 200);
  const csOfferingItem = csSetup.data.offerings.find(o => o.subject_code === 'EN24 109' && o.class_group_id === 1) ||
                         csSetup.data.offerings.find(o => o.subject_code === 'EN24 109' && o.semester_no === 1);
  assert.ok(csOfferingItem, 'CS HoD must see EN24 109 offering slot in S1');
  assert.equal(csOfferingItem.is_general_owned, 1, 'Must be identified as general owned');

  // CS HoD assigns General Dept Faculty (Dr Sarah Varma, staffId 6)
  const csAssignRes = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: csOfferingItem.class_group_id,
    schemeSubjectId: csOfferingItem.scheme_subject_id,
    staffId: 6 // Dr Sarah Varma
  });
  assert.equal(csAssignRes.status, 201);
  const csOfferingId = csAssignRes.data.offeringId;

  // B. EC HoD opens Subjects Setup
  const ecSetup = await request('/api/hod/subjects-setup', sessionHodEc);
  assert.equal(ecSetup.status, 200);
  const ecOfferingItem = ecSetup.data.offerings.find(o => o.subject_code === 'EN24 109' && o.semester_no === 1);
  assert.ok(ecOfferingItem, 'EC HoD must see EN24 109 offering slot in S1');
  assert.equal(ecOfferingItem.is_general_owned, 1, 'Must be identified as general owned');

  // EC HoD assigns General Dept HoD (Dr Thomas Mathew, staffId 5)
  const ecAssignRes = await request('/api/hod/offerings', sessionHodEc, 'POST', {
    classGroupId: ecOfferingItem.class_group_id,
    schemeSubjectId: ecOfferingItem.scheme_subject_id,
    staffId: 5 // Dr Thomas Mathew
  });
  assert.equal(ecAssignRes.status, 201);
  const ecOfferingId = ecAssignRes.data.offeringId;

  // Verify offering IDs are distinct per branch class group
  assert.notEqual(csOfferingId, ecOfferingId);

  // C. Verify Independent Allotment Persistence (Zero Clashing/Overwriting)
  const csCheck = (await request('/api/hod/subjects-setup', sessions.hod)).data.offerings.find(o => o.subject_code === 'EN24 109' && o.class_group_id === csOfferingItem.class_group_id);
  assert.equal(csCheck.assigned_faculty_name, 'Dr Sarah Varma');

  const ecCheck = (await request('/api/hod/subjects-setup', sessionHodEc)).data.offerings.find(o => o.subject_code === 'EN24 109' && o.class_group_id === ecOfferingItem.class_group_id);
  assert.equal(ecCheck.assigned_faculty_name, 'Dr Thomas Mathew');

  // 6. Faculty Continuity in My Teaching:
  // Dr Sarah Varma sees CS S1 offering
  const varmaWs = await request('/api/faculty/workspace', sessions.facultyGen);
  assert.equal(varmaWs.status, 200);
  assert.ok(varmaWs.data.offerings.some(o => o.offering_id === csOfferingId && o.subject_code === 'EN24 109'));

  // Dr Thomas Mathew sees EC S1 offering
  const mathewWs = await request('/api/faculty/workspace', sessions.hodGen);
  assert.equal(mathewWs.status, 200);
  assert.ok(mathewWs.data.offerings.some(o => o.offering_id === ecOfferingId && o.subject_code === 'EN24 109'));

  // 7. Student Portal Reflection: CS S1 student sees EN24 109 with Dr Sarah Varma
  const s2Session = await login('IET26CSE002', 'IEToneStudent2!26');
  const s2Overview = await request('/api/student/overview', s2Session);
  assert.equal(s2Overview.status, 200);
  const studentSub = s2Overview.data.subjects.find(s => s.subjectCode === 'EN24 109');
  assert.ok(studentSub, 'Student in CS S1 sees shared EN24 109 course');
  assert.equal(studentSub.facultyName, 'Dr Sarah Varma');

  // 8. Revoke / Unassign Controls:
  // CS HoD revokes Dr Sarah Varma from CS S1 offering
  const revokeCs = await request(`/api/hod/offerings/${csOfferingId}/revoke`, sessions.hod, 'POST', {});
  assert.equal(revokeCs.status, 200);

  // EC offering remains untouched and active with Dr Thomas Mathew
  const ecAfterRevoke = (await request('/api/hod/subjects-setup', sessionHodEc)).data.offerings.find(o => o.subject_code === 'EN24 109');
  assert.equal(ecAfterRevoke.assigned_faculty_name, 'Dr Thomas Mathew');

  // Admin revokes shared subject EN24 109 universally from S1
  const unlinkRes = await request('/api/admin/curriculum/unlink', sessions.admin, 'POST', {
    subjectId: csSharedSub.subject_id,
    schemeId: 1,
    departmentId: 2, // General Dept
    semesterNo: 1
  });
  assert.equal(unlinkRes.status, 200);

  // Verify subject removed across all branches
  const csCurAfter = await request('/api/admin/curriculum?schemeId=1&departmentId=1&semesterNo=1', sessions.admin);
  assert.ok(!csCurAfter.data.subjects.some(s => s.subject_code === 'EN24 109'));

  const ecCurAfter = await request('/api/admin/curriculum?schemeId=1&departmentId=3&semesterNo=1', sessions.admin);
  assert.ok(!ecCurAfter.data.subjects.some(s => s.subject_code === 'EN24 109'));
});
