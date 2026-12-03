const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-faculty-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(34000 + Math.floor(Math.random() * 800));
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
      SESSION_SECRET: 'test-secret-long-enough-to-pass-local-faculty-portal'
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

  // Authenticate relevant test roles
  sessions.faculty = await login('faculty', 'IEToneFaculty!26');         // Arjun Menon (Academic Faculty, NOT tutor)
  sessions.tutor = await login('tutor', 'IEToneTutor!26');               // Meera Iyer (Class Tutor for CSE S1-A)
  sessions.faculty_gen = await login('faculty_gen', 'IEToneFacultyGen!26'); // Dr Sarah Varma (General Dept EN Faculty, NOT tutor)
  sessions.hod = await login('hod', 'IEToneHod!26');                     // Dr Anand Nair (CSE HoD)
  sessions.hodGen = await login('hod_gen', 'IEToneHodGen!26');           // Dr Thomas Mathew (General Dept EN HoD)
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Clean URLs: Faculty Portal routes return HTML shell 200', async () => {
  const routes = [
    '/portal/faculty/teaching',
    '/portal/faculty/my-class',
    '/portal/faculty/security',
    '/portal/tutor/admissions',
    '/portal/tutor/submissions',
    '/portal/tutor/security'
  ];
  for (const r of routes) {
    const res = await requestRaw(r, sessions.faculty);
    assert.equal(res.status, 200, `Route ${r} should return 200 HTML shell`);
    assert.ok(res.text.includes('/app.js'), 'Must link app.js');
    assert.ok(res.text.includes('/styles.css'), 'Must link styles.css');
  }
});

test('Workspace: Dynamic Class Tutor detection and strict boundary enforcement', async () => {
  // 1. Regular academic faculty (Arjun Menon)
  const facWs = await request('/api/faculty/workspace', sessions.faculty);
  assert.equal(facWs.status, 200);
  assert.equal(facWs.data.isClassTutor, false, 'Regular faculty must not be marked as Class Tutor');
  assert.equal(facWs.data.tutorClass, null);
  assert.ok(facWs.data.offerings.length >= 2, 'Should have assigned teaching offerings');

  // 2. General department faculty (Dr Sarah Varma)
  const genWs = await request('/api/faculty/workspace', sessions.faculty_gen);
  assert.equal(genWs.status, 200);
  assert.equal(genWs.data.isClassTutor, false, 'General Dept faculty must not be marked as Class Tutor');
  assert.equal(genWs.data.tutorClass, null);
  assert.equal(genWs.data.facultyProfile.is_general, 1, 'Should identify as General Dept faculty');

  // 3. Class Tutor faculty (Meera Iyer)
  const tutWs = await request('/api/faculty/workspace', sessions.tutor);
  assert.equal(tutWs.status, 200);
  assert.equal(tutWs.data.isClassTutor, true, 'Assigned tutor must have isClassTutor=true');
  assert.ok(tutWs.data.tutorClass, 'tutorClass metadata must be populated');
  assert.equal(tutWs.data.tutorClass.semester_no, 1);
  assert.equal(tutWs.data.tutorClass.department_code, 'CS');

  // 4. Strict 403 Forbidden for non-tutor faculty attempting My Class endpoints
  assert.equal((await request('/api/faculty/class/overview', sessions.faculty)).status, 403);
  assert.equal((await request('/api/faculty/class/students', sessions.faculty)).status, 403);
  assert.equal((await request('/api/faculty/class/students', sessions.faculty, 'POST', { legalName: 'Hacker', registerNumber: 'IET26CSE999' })).status, 403);
  assert.equal((await request('/api/faculty/class/submissions', sessions.faculty)).status, 403);
  assert.equal((await request('/api/faculty/class/progression', sessions.faculty)).status, 403);
  assert.equal((await request('/api/faculty/class/package/submit', sessions.faculty, 'POST', {})).status, 403);
  assert.equal((await request('/api/faculty/class/activity-attendance', sessions.faculty)).status, 403);

  // Same 403 for General Dept faculty without tutor role
  assert.equal((await request('/api/faculty/class/overview', sessions.faculty_gen)).status, 403);
});

test('My Teaching: Sub-Tab 1 - Attendance and Mandatory 6-Hour Daily Ceiling', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offering = ws.offerings[0];
  assert.ok(offering);

  // Fetch attendance workspace
  const attRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty);
  assert.equal(attRes.status, 200);
  assert.ok(Array.isArray(attRes.data.students));
  assert.ok(attRes.data.students.length > 0);
  const students = attRes.data.students;

  // Record a valid 1-hour session (60 mins)
  const session1 = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-01',
    periodNo: 1,
    durationMinutes: 60,
    topicCovered: 'Module 1: Matrix Inversion & Rank',
    entries: students.map((s, i) => ({ enrollmentId: s.enrollment_id, status: i === 0 ? 'PRESENT' : 'ABSENT' }))
  });
  assert.equal(session1.status, 201, JSON.stringify(session1.data));

  // Record a second valid 2-hour session (120 mins) on same date
  const session2 = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-01',
    periodNo: 2,
    durationMinutes: 120,
    topicCovered: 'Module 1: Vector Spaces',
    entries: students.map(s => ({ enrollmentId: s.enrollment_id, status: 'PRESENT' }))
  });
  assert.equal(session2.status, 201);

  // Total recorded so far on 2026-11-01: 60 + 120 = 180 minutes (3 hours). Max allowed is 360 minutes (6 hours).
  // Attempting to add 240 minutes (4 hours) on 2026-11-01 -> 180 + 240 = 420 mins > 360 mins -> MUST FAIL with 400
  const overSession = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-01',
    periodNo: 4,
    durationMinutes: 240,
    topicCovered: 'Over limit session',
    entries: students.map(s => ({ enrollmentId: s.enrollment_id, status: 'PRESENT' }))
  });
  assert.equal(overSession.status, 400, 'Adding sessions beyond 6-hour (360-min) daily ceiling must return 400 Bad Request');
  assert.ok(overSession.data.error.includes('ceiling of 6 hours'), 'Error must mention daily instruction ceiling');

  // Verify attendance summary calculations and below 75% flag
  const updatedAtt = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty);
  assert.equal(updatedAtt.status, 200);
  assert.ok(updatedAtt.data.students.some(s => s.below75 === true || s.below75 === false));
});

test('My Teaching: Sub-Tab 2 & 3 - Assignment Marks, Series Exam, and Maximum Bounds Validation', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offering = ws.offerings[0];

  // 1. Assignment components
  const assignRes = await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty);
  assert.equal(assignRes.status, 200);
  assert.ok(Array.isArray(assignRes.data.components));
  assert.ok(assignRes.data.components.length > 0);
  const comp = assignRes.data.components[0];
  const students = assignRes.data.students;

  // Attempting score greater than max_score -> MUST FAIL with 400
  const overScore = await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: students[0].enrollment_id, componentId: comp.id, score: comp.max_score + 10 }]
  });
  assert.equal(overScore.status, 400, 'Score exceeding component maximum must return 400 Bad Request');

  // Valid assignment scores -> status 200
  const validAssign = await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty, 'POST', {
    entries: students.map(s => ({ enrollmentId: s.enrollment_id, componentId: comp.id, score: comp.max_score * 0.85 }))
  });
  assert.equal(validAssign.status, 200);

  // 2. Series examination components
  const seriesRes = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty);
  assert.equal(seriesRes.status, 200);
  const seriesComp = seriesRes.data.components[0];

  // Exceeding series exam max score -> MUST FAIL with 400
  const overSeries = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: students[0].enrollment_id, componentId: seriesComp.id, score: seriesComp.max_score + 50 }]
  });
  assert.equal(overSeries.status, 400);

  // Valid series scores
  const validSeries = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty, 'POST', {
    entries: students.map(s => ({ enrollmentId: s.enrollment_id, componentId: seriesComp.id, score: seriesComp.max_score * 0.75 }))
  });
  assert.equal(validSeries.status, 200);

  // Verify normalized series scores
  const seriesCheck = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty);
  assert.equal(seriesCheck.status, 200);
  assert.ok(seriesCheck.data.students[0].normalizedScore > 0);
});

test('My Teaching: Sub-Tab 4 - Internal Calculation Sheet and Submit/Freeze Flow', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offering = ws.offerings[0];

  // Fetch internal calculation sheet
  const calc = await request(`/api/faculty/teaching/${offering.offering_id}/internal-calculation`, sessions.faculty);
  assert.equal(calc.status, 200);
  assert.ok(Array.isArray(calc.data.matrix));
  assert.ok(calc.data.internalMax > 0);
  const firstStudent = calc.data.matrix[0];
  assert.ok(firstStudent.finalInternalMark <= calc.data.internalMax, 'Final internal mark must be capped at internalMax');

  // Submit subject record to Class Tutor
  const subRes = await request(`/api/faculty/teaching/${offering.offering_id}/submit`, sessions.faculty, 'POST', {});
  assert.equal(subRes.status, 200);
  assert.ok(subRes.data.ok);

  // Verify batch status is now SUBMITTED_TO_TUTOR and locked for faculty edits
  const lockCheck = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty);
  assert.equal(lockCheck.data.isLocked, true, 'Submitted record must be locked for edits');

  // Attempting to post new attendance or marks to a locked record MUST return 403 Forbidden
  const forbiddenAtt = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-02',
    periodNo: 1,
    durationMinutes: 60,
    entries: [{ enrollmentId: firstStudent.enrollment_id, status: 'PRESENT' }]
  });
  assert.equal(forbiddenAtt.status, 403, 'Editing a submitted batch must be forbidden');
});

test('My Class: Sub-Tab 1 - Executive Overview (6 KPIs, Alerts, Snapshot & Role Isolation)', async () => {
  // 1. Fetch Class Tutor Overview
  const overRes = await request('/api/faculty/class/overview', sessions.tutor);
  assert.equal(overRes.status, 200);
  const data = overRes.data;

  // Verify tutorClass
  assert.ok(data.tutorClass, 'Must return tutorClass');
  assert.equal(data.tutorClass.class_name, 'CSE Semester 1 - A');

  // Verify 6 KPIs
  // 1. Admitted Students (total, regular, lateral)
  assert.ok(data.studentsCount, 'Must return studentsCount');
  assert.ok(data.studentsCount.total >= 2, 'Should have at least 2 students');
  assert.ok(data.studentsCount.regular >= 1, 'Should have regular students');
  assert.equal(typeof data.studentsCount.lateral, 'number', 'Lateral students must be a number');

  // 2. Subject Readiness
  assert.ok(data.subjectsReadiness, 'Must return subjectsReadiness');
  assert.ok(data.subjectsReadiness.total > 0, 'Total subjects must be > 0');
  assert.equal(typeof data.subjectsReadiness.verified, 'number');
  assert.equal(typeof data.subjectsReadiness.pendingReview, 'number');
  assert.equal(typeof data.subjectsReadiness.returned, 'number');

  // 3. Class Attendance Health
  assert.ok(data.attendanceHealth, 'Must return attendanceHealth');
  assert.equal(typeof data.attendanceHealth.averageRate, 'number');
  assert.equal(typeof data.attendanceHealth.shortageCount, 'number');

  // 4. Activity Attendance Hours Granted
  assert.equal(typeof data.activityHoursGranted, 'number');
  assert.ok(data.activityHoursGranted >= 0);

  // 5. Package Status
  assert.ok(data.packageStatus);

  // 6. HoD Progression Gate
  assert.ok(data.progressionGate);
  assert.ok(['OPEN', 'LOCKED'].includes(data.progressionGate.status));

  // Verify Alerts & Snapshot
  assert.ok(Array.isArray(data.alerts), 'Alerts must be an array');
  assert.ok(Array.isArray(data.subjects), 'Subjects snapshot must be an array');
  assert.ok(data.subjects.length > 0, 'Subjects snapshot must have offerings');
  assert.ok(data.subjects.every(s => s.subject_code && s.overall_status), 'Every subject must have code and overall_status');

  // Role Isolation: non-tutors (regular faculty & general dept faculty) get 403 Forbidden
  const regFacRes = await request('/api/faculty/class/overview', sessions.faculty);
  assert.equal(regFacRes.status, 403, 'Regular faculty must receive 403 Forbidden');

  const genFacRes = await request('/api/faculty/class/overview', sessions.faculty_gen);
  assert.equal(genFacRes.status, 403, 'General Dept faculty must receive 403 Forbidden');
});

test('My Class: Sub-Tab 2 - Student Admission, Uniqueness, and Password Reset (Tutor Only)', async () => {
  // Tutor admits new student into Class 1
  const newReg = 'IET26CSE090';
  const admitRes = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Gopika Krishnan',
    registerNumber: newReg,
    email: 'gopika.k@ietcalicut.edu'
  });
  assert.equal(admitRes.status, 201, JSON.stringify(admitRes.data));
  assert.equal(admitRes.data.temporaryPassword, 'password');
  assert.equal(admitRes.data.oneTime, true);

  // Student can immediately sign in with default password and must_change_password is set
  const initialStudentLogin = await login(newReg, 'password');
  assert.equal(initialStudentLogin.user.must_change_password, 1);

  // Attempting duplicate register number -> MUST return 409 Conflict
  const dupRes = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Duplicate Student',
    registerNumber: newReg
  });
  assert.equal(dupRes.status, 409, 'Duplicate register number must be rejected with 409 Conflict');

  // Tutor resets student password
  const resetRes = await request(`/api/faculty/class/students/${admitRes.data.studentId}/reset-password`, sessions.tutor, 'POST', {});
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.data.temporaryPassword);

  // Student can authenticate with new temporary password
  const studentLogin = await login(newReg, resetRes.data.temporaryPassword);
  assert.ok(studentLogin.user.roles.some(r => r.role_code === 'STUDENT'));

  // Tutor edits student profile
  const editRes = await request(`/api/faculty/class/students/${admitRes.data.studentId}`, sessions.tutor, 'PUT', {
    legalName: 'Gopika Krishnan Nair',
    email: 'gopika.nair@ietcalicut.edu'
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.legalName, 'Gopika Krishnan Nair');

  // Tutor toggles student status (disable then reactivate)
  const disableRes = await request(`/api/faculty/class/students/${admitRes.data.studentId}/status`, sessions.tutor, 'POST', {
    status: 'DISABLED'
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.status, 'DISABLED');

  const reactivateRes = await request(`/api/faculty/class/students/${admitRes.data.studentId}/status`, sessions.tutor, 'POST', {
    status: 'ACTIVE'
  });
  assert.equal(reactivateRes.status, 200);
  assert.equal(reactivateRes.data.status, 'ACTIVE');
});

test('My Class: Sub-Tab 3 - Return with Reason, Resubmit, Verify, and Complete Class Package Submit', async () => {
  // Tutor checks submissions checklist
  const subs = await request('/api/faculty/class/submissions', sessions.tutor);
  assert.equal(subs.status, 200);
  assert.ok(Array.isArray(subs.data.items));

  // Find submitted batch from faculty in previous test
  const subjectItem = subs.data.items.find(s => s.overallStatus === 'SUBMITTED_TO_TUTOR' || s.attendance_batch_id);
  assert.ok(subjectItem, 'Must find a submitted or draft subject');

  const targetBatchId = subjectItem.attendance_batch_id || subjectItem.marks_batch_id;

  // 1. Inspect Batch Drawer
  const inspectRes = await request(`/api/faculty/class/submissions/${targetBatchId}/inspect`, sessions.tutor);
  assert.equal(inspectRes.status, 200);
  assert.ok(inspectRes.data.batch);

  // 2. Return to Faculty with Mandatory Reason Enforcement
  // Empty reason -> MUST FAIL with 400
  const failReturn = await request(`/api/faculty/class/submissions/${targetBatchId}/return`, sessions.tutor, 'POST', {
    reason: '   '
  });
  assert.equal(failReturn.status, 400, 'Return without reason must return 400');

  // Valid return reason
  const validReturn = await request(`/api/faculty/class/submissions/${targetBatchId}/return`, sessions.tutor, 'POST', {
    reason: 'Please correct session duration for June 15 and re-verify absent records.'
  });
  assert.equal(validReturn.status, 200);
  assert.equal(validReturn.data.status, 'RETURNED_TO_FACULTY');

  // 3. Verify Faculty sees return reason banner and editing is unlocked
  const facAtt = await request(`/api/faculty/teaching/${subjectItem.offering_id}/attendance`, sessions.faculty);
  assert.equal(facAtt.status, 200);
  assert.equal(facAtt.data.batchStatus, 'RETURNED_TO_FACULTY');
  assert.ok(facAtt.data.returnReason.includes('Please correct session duration'));
  assert.equal(facAtt.data.isLocked, false, 'Returned record must be unlocked for correction');

  // Faculty resubmits corrected record
  const resubmit = await request(`/api/faculty/teaching/${subjectItem.offering_id}/submit`, sessions.faculty, 'POST', {});
  assert.equal(resubmit.status, 200);

  // 4. Tutor verifies subject batch
  const verifyRes = await request(`/api/faculty/class/submissions/${targetBatchId}/verify`, sessions.tutor, 'POST', {});
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.status, 'ACCEPTED_BY_TUTOR');
});

test('My Class: Sub-Tab 4 - Progression Control and Strict HoD Permission Gate', async () => {
  const tutorWs = (await request('/api/faculty/workspace', sessions.tutor)).data;
  const tutorClassId = tutorWs.tutorClass.class_group_id;

  // HoD locks progression for Class 1 (CSE S1-A)
  const lockToggle = await request(`/api/hod/classes/${tutorClassId}/progression-toggle`, sessions.hod, 'POST', {
    allowed: false
  });
  assert.equal(lockToggle.status, 200);

  // Tutor attempts to submit progression while locked -> MUST FAIL with 403 Forbidden
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  assert.ok(students.length > 0);

  const blockedProg = await request('/api/faculty/class/progression', sessions.tutor, 'POST', {
    enrollmentId: students[0].enrollment_id,
    targetSemesterId: 2,
    reason: 'Attempting progression while locked'
  });
  assert.equal(blockedProg.status, 403, 'Progression while locked by HoD must be rejected with 403 Forbidden');
  assert.ok(blockedProg.data.error.includes('locked by the Department Head'));

  // HoD unlocks progression for Class 1
  const unlockToggle = await request(`/api/hod/classes/${tutorClassId}/progression-toggle`, sessions.hod, 'POST', {
    allowed: true
  });
  assert.equal(unlockToggle.status, 200);

  // Tutor submits progression -> SUCCESS with 201
  const allowedProg = await request('/api/faculty/class/progression', sessions.tutor, 'POST', {
    enrollmentId: students[0].enrollment_id,
    targetSemesterId: 2,
    reason: 'Eligible student with satisfactory attendance and internal marks.'
  });
  assert.equal(allowedProg.status, 201, JSON.stringify(allowedProg.data));
  assert.ok(allowedProg.data.id > 0);
});

test('My Class: Sub-Tab 5 - Activity Attendance is Strictly Isolated in Dedicated Table', async () => {
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  assert.ok(students.length > 0);

  // Record NSS Activity Attendance
  const actRes = await request('/api/faculty/class/activity-attendance', sessions.tutor, 'POST', {
    name: 'NSS Special Camp - Community Health Awareness',
    date: '2026-06-18',
    minutes: 240,
    enrollmentIds: [students[0].enrollment_id]
  });
  assert.equal(actRes.status, 201, JSON.stringify(actRes.data));
  assert.ok(actRes.data.id > 0);

  // Fetch activity attendance workspace
  const actList = await request('/api/faculty/class/activity-attendance', sessions.tutor);
  assert.equal(actList.status, 200);
  assert.ok(actList.data.sessions.some(s => s.activity_name.includes('NSS Special Camp')));

  // Verify in SQLite database that regular classroom attendance table was NOT touched
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const actCount = d.prepare('SELECT COUNT(*) as n FROM additional_activity_sessions WHERE id=?').get(actRes.data.id).n;
  assert.equal(actCount, 1, 'Must be stored in additional_activity_sessions');

  const regularAttMatch = d.prepare('SELECT COUNT(*) as n FROM attendance_sessions WHERE session_date=\'2026-06-18\' AND duration_minutes=240').get().n;
  assert.equal(regularAttMatch, 0, 'Must NOT be inserted into regular attendance_sessions');
  d.close();
});

test('My Class: Sub-Tab 6 - Security Audit Trail & Active Web Sessions', async () => {
  // Tutor checks class audit trail
  const auditRes = await request('/api/faculty/class/audit', sessions.tutor);
  assert.equal(auditRes.status, 200);
  assert.ok(Array.isArray(auditRes.data.items));
  assert.ok(auditRes.data.items.length > 0, 'Class audit events should reflect admissions, progression, and password actions');

  // Faculty checks active web sessions
  const sessRes = await request('/api/faculty/security/sessions', sessions.faculty);
  assert.equal(sessRes.status, 200);
  assert.ok(Array.isArray(sessRes.data.items));
  assert.ok(sessRes.data.items.some(s => s.is_current === 1));

  // Faculty revokes other sessions
  const revokeRes = await request('/api/faculty/security/revoke-others', sessions.faculty, 'POST', {});
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.ok, true);
});

test('Tutor Controls: Full Edit Student Profile with AES-256-GCM encrypted email and register duplicate check', async () => {
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  assert.ok(students.length >= 2);
  const target = students[0];

  // 1. Successful update of legalName, email, category
  const updateRes = await request(`/api/faculty/class/students/${target.student_id}`, sessions.tutor, 'PUT', {
    legalName: 'Aditi Sharma Updated',
    registerNumber: target.register_number,
    email: 'aditi.updated@ietcalicut.edu',
    admissionCategory: 'REGULAR',
    status: 'ACTIVE'
  });
  assert.equal(updateRes.status, 200, JSON.stringify(updateRes.data));
  assert.equal(updateRes.data.legalName, 'Aditi Sharma Updated');

  // Verify AES-256-GCM encryption and blind index in DB
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const userRow = d.prepare("SELECT email_encrypted, email_hash FROM users WHERE display_name='Aditi Sharma Updated'").get();
  assert.ok(userRow);
  assert.ok(userRow.email_encrypted.includes(':'), 'email must be AES-256-GCM encrypted');
  assert.ok(userRow.email_hash, 'email_hash blind index must exist');
  assert.notEqual(userRow.email_encrypted, 'aditi.updated@ietcalicut.edu');
  d.close();

  // 2. Duplicate register number rejection
  const dupReg = await request(`/api/faculty/class/students/${target.student_id}`, sessions.tutor, 'PUT', {
    legalName: 'Aditi Sharma',
    registerNumber: students[1].register_number // another student's register number
  });
  assert.equal(dupReg.status, 409, 'Duplicate register number must be rejected with 409');
});

test('Tutor Controls: Manual Custom Password Setting for Student & Login verification', async () => {
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  const target = students[0];

  const customPassword = 'Student#SecurePass2026!';
  const resetRes = await request(`/api/faculty/class/students/${target.student_id}/reset-password`, sessions.tutor, 'POST', {
    password: customPassword,
    mustChangePassword: true
  });
  assert.equal(resetRes.status, 200, JSON.stringify(resetRes.data));
  assert.equal(resetRes.data.password, customPassword);

  // Authenticate as the student with the newly set password
  const stuSession = await login(target.register_number.toLowerCase(), customPassword);
  assert.ok(stuSession.cookie, 'Student must be able to log in with new password');
  assert.equal(stuSession.user.must_change_password, 1);
});

test('Tutor Controls: Student Revoke (clean deletion for 0-record student vs soft deactivate for student with records)', async () => {
  // 1. Admit a brand-new student with ZERO records
  const admitRes = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    registerNumber: 'IET26CSE999',
    legalName: 'Test Undo Student',
    email: 'undo.student@ietcalicut.edu'
  });
  assert.equal(admitRes.status, 201, JSON.stringify(admitRes.data));
  const newStudentId = admitRes.data.studentId;

  // Revoke zero-record student -> MUST PERFORM CLEAN HARD DELETE
  const revokeZeroRes = await request(`/api/faculty/class/students/${newStudentId}/revoke`, sessions.tutor, 'POST', {});
  assert.equal(revokeZeroRes.status, 200, JSON.stringify(revokeZeroRes.data));
  assert.equal(revokeZeroRes.data.deleted, true, 'Zero-record student must be cleanly deleted');

  // Verify student is completely gone from DB
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const count = d.prepare('SELECT COUNT(*) as n FROM student_profiles WHERE id=?').get(newStudentId).n;
  assert.equal(count, 0, 'Clean hard delete must erase student profile');
  d.close();

  // 2. Revoke an existing student who HAS academic records (Aditi Sharma)
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  const existingStudent = students.find(s => s.register_number !== 'IET26CSE999');
  assert.ok(existingStudent);

  const revokeExistingRes = await request(`/api/faculty/class/students/${existingStudent.student_id}/revoke`, sessions.tutor, 'POST', {});
  assert.equal(revokeExistingRes.status, 200);
  assert.equal(revokeExistingRes.data.deleted, false, 'Student with academic records must NOT be deleted');
  assert.ok(/deactivated/i.test(revokeExistingRes.data.message));
});

test('Tutor Controls: Edit and Delete Activity Attendance Sessions', async () => {
  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  // Create an activity session
  const createRes = await request('/api/faculty/class/activity-attendance', sessions.tutor, 'POST', {
    name: 'College Sports Meet 2026',
    date: '2026-06-20',
    minutes: 180,
    enrollmentIds: [students[0].enrollment_id]
  });
  assert.equal(createRes.status, 201);
  const actId = createRes.data.id;

  // Edit the activity session
  const editRes = await request(`/api/faculty/class/activity-attendance/${actId}`, sessions.tutor, 'PUT', {
    name: 'Inter-College Sports Championship',
    date: '2026-06-21',
    minutes: 240,
    enrollmentIds: [students[0].enrollment_id]
  });
  assert.equal(editRes.status, 200, JSON.stringify(editRes.data));
  assert.equal(editRes.data.ok, true);

  // Verify update
  const listAfter = (await request('/api/faculty/class/activity-attendance', sessions.tutor)).data.sessions;
  const updated = listAfter.find(s => s.id === actId);
  assert.ok(updated);
  assert.equal(updated.activity_name, 'Inter-College Sports Championship');
  assert.equal(updated.duration_minutes, 240);

  // Delete the activity session
  const delRes = await request(`/api/faculty/class/activity-attendance/${actId}`, sessions.tutor, 'DELETE');
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.ok, true);

  // Verify gone
  const listAfterDel = (await request('/api/faculty/class/activity-attendance', sessions.tutor)).data.sessions;
  assert.ok(!listAfterDel.some(s => s.id === actId));
});

test('Tutor Controls: Submit & Withdraw Complete Class Package from HoD', async () => {
  // First ensure all subjects are accepted
  const subs = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  for (const s of subs) {
    if (s.attendance_batch_id) {
      await request(`/api/faculty/class/submissions/${s.attendance_batch_id}/verify`, sessions.tutor, 'POST', {});
    }
    if (s.marks_batch_id) {
      await request(`/api/faculty/class/submissions/${s.marks_batch_id}/verify`, sessions.tutor, 'POST', {});
    }
  }

  // Submit package
  const submitPkg = await request('/api/faculty/class/package/submit', sessions.tutor, 'POST', {});
  assert.equal(submitPkg.status, 201, JSON.stringify(submitPkg.data));

  // Verify status is SUBMITTED_TO_HOD
  const afterSubmit = (await request('/api/faculty/class/submissions', sessions.tutor)).data;
  assert.equal(afterSubmit.latestPackage.status, 'SUBMITTED_TO_HOD');

  // Withdraw package
  const withdrawPkg = await request('/api/faculty/class/package/withdraw', sessions.tutor, 'POST', {});
  assert.equal(withdrawPkg.status, 200, JSON.stringify(withdrawPkg.data));
  assert.equal(withdrawPkg.data.ok, true);

  // Verify status is DRAFT (withdrawn to draft)
  const afterWithdraw = (await request('/api/faculty/class/submissions', sessions.tutor)).data;
  assert.equal(afterWithdraw.latestPackage.status, 'DRAFT');
});

test('Tutor Controls: Submit & Withdraw Progression Request while Pending', async () => {
  const tutorWs = (await request('/api/faculty/workspace', sessions.tutor)).data;
  const tutorClassId = tutorWs.tutorClass.class_group_id;

  // Ensure progression is unlocked by HoD
  await request(`/api/hod/classes/${tutorClassId}/progression-toggle`, sessions.hod, 'POST', { allowed: true });

  const students = (await request('/api/faculty/class/students', sessions.tutor)).data.items;
  const progRes = await request('/api/faculty/class/progression', sessions.tutor, 'POST', {
    enrollmentId: students[0].enrollment_id,
    targetSemesterId: 2,
    reason: 'Progression request for withdraw test'
  });
  assert.equal(progRes.status, 201);
  const reqId = progRes.data.id;

  // Withdraw the pending request
  const withdrawRes = await request('/api/faculty/class/progression/withdraw', sessions.tutor, 'POST', {
    id: reqId
  });
  assert.equal(withdrawRes.status, 200, JSON.stringify(withdrawRes.data));
  assert.equal(withdrawRes.data.ok, true);

  // Check history reflects CANCELLED (withdrawn status)
  const progWs = (await request('/api/faculty/class/progression', sessions.tutor)).data;
  const item = progWs.history.find(h => h.id === reqId);
  assert.ok(item);
  assert.equal(item.status, 'CANCELLED');
});

test('Faculty Controls: Attendance Session Edit (with 6h ceiling check) & Revoke', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offeringId = ws.offerings[0].offering_id;

  // Unlock editing if previously verified in earlier package tests
  const subs = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  const sub = subs.find(s => s.offering_id === offeringId);
  if (sub?.attendance_batch_id) {
    await request(`/api/faculty/class/submissions/${sub.attendance_batch_id}/return`, sessions.tutor, 'POST', {
      reason: 'Returned for session attendance updates'
    });
  }

  // Create attendance session
  const saveRes = await request(`/api/faculty/teaching/${offeringId}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-03',
    periodNo: 2,
    durationMinutes: 120,
    topicCovered: 'Graph Algorithms & Shortest Path',
    entries: [{ enrollmentId: 1, status: 'PRESENT' }]
  });
  assert.equal(saveRes.status, 201, JSON.stringify(saveRes.data));
  const sessionId = saveRes.data.sessionId;

  // Edit attendance session: exceeding 360-min daily max -> 400
  const overCeiling = await request(`/api/faculty/teaching/${offeringId}/attendance/${sessionId}`, sessions.faculty, 'PUT', {
    sessionDate: '2026-11-03',
    periodNo: 3,
    durationMinutes: 400, // 400 mins > 360
    topicCovered: 'Over ceiling topic',
    entries: [{ enrollmentId: 1, status: 'PRESENT' }]
  });
  assert.equal(overCeiling.status, 400);

  // Edit attendance session with valid 180 mins
  const validEdit = await request(`/api/faculty/teaching/${offeringId}/attendance/${sessionId}`, sessions.faculty, 'PUT', {
    sessionDate: '2026-11-03',
    periodNo: 3,
    durationMinutes: 180,
    topicCovered: 'Dijkstra and Bellman-Ford Algorithms',
    entries: [{ enrollmentId: 1, status: 'PRESENT' }]
  });
  assert.equal(validEdit.status, 200, JSON.stringify(validEdit.data));

  // Revoke / Delete attendance session
  const delRes = await request(`/api/faculty/teaching/${offeringId}/attendance/${sessionId}`, sessions.faculty, 'DELETE');
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.ok, true);
});

test('Faculty Controls: Submit & Withdraw Teaching Subject Record from Tutor', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offeringId = ws.offerings[0].offering_id;

  // Submit to tutor
  const submitRes = await request(`/api/faculty/teaching/${offeringId}/submit`, sessions.faculty, 'POST', {});
  assert.equal(submitRes.status, 200);

  // Withdraw submission
  const withdrawRes = await request(`/api/faculty/teaching/${offeringId}/withdraw`, sessions.faculty, 'POST', {});
  assert.equal(withdrawRes.status, 200, JSON.stringify(withdrawRes.data));
  assert.equal(withdrawRes.data.ok, true);

  // Verify batches are now DRAFT
  const calcData = (await request(`/api/faculty/teaching/${offeringId}/calculation`, sessions.faculty)).data;
  assert.equal(calcData.isSubmitted, false);
});

test('Subject Submission Routing: General Dept (EN) faculty teaching CS class routes to CS Tutor and CS Branch HoD', async () => {
  // 1. CSE HoD assigns General Dept Faculty (Dr Sarah Varma, staff_id: 6) to CSE S1 EN subject (GEN101, scheme_subject_id: 2)
  const setup = (await request('/api/hod/subjects-setup', sessions.hod)).data;
  const enOffering = setup.offerings.find(o => (o.owning_dept_code === 'EN' || o.is_general_owned === 1) && o.scheme_subject_id === 2);
  assert.ok(enOffering, 'Must have an EN subject offering in CSE S1 (GEN101)');
  const genStaff = setup.generalFaculty.find(f => f.employee_no === 'EMP-2002');
  assert.ok(genStaff, 'Must have Sarah Varma in general faculty');

  const assignRes = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: enOffering.class_group_id,
    schemeSubjectId: enOffering.scheme_subject_id,
    staffId: genStaff.id
  });
  assert.ok(assignRes.status === 200 || assignRes.status === 201, `Failed to assign EN faculty: ${JSON.stringify(assignRes.data)}`);

  // 2. EN Faculty opens My Teaching and sees this offering
  const facWs = (await request('/api/faculty/workspace', sessions.faculty_gen)).data;
  const offering = facWs.offerings.find(o => o.offering_id === enOffering.offering_id || o.scheme_subject_id === enOffering.scheme_subject_id);
  assert.ok(offering, 'EN Faculty must see the CSE subject offering in My Teaching');

  // Ensure the batch is editable by returning it if needed
  const initialSubs = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  const initialSub = initialSubs.find(s => s.offering_id === offering.offering_id);
  if (initialSub?.attendance_batch_id) {
    await request(`/api/faculty/class/submissions/${initialSub.attendance_batch_id}/return`, sessions.tutor, 'POST', {
      reason: 'Returned for session attendance updates'
    });
  }

  // 3. EN Faculty records attendance and submits to Class Tutor
  const attRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty_gen, 'POST', {
    sessionDate: '2026-11-04',
    periodNo: 1,
    durationMinutes: 60,
    topicCovered: 'Technical Communication & Ethics',
    entries: [{ enrollmentId: 1, status: 'PRESENT' }]
  });
  assert.ok(attRes.status === 200 || attRes.status === 201, `Failed to save attendance: ${JSON.stringify(attRes.data)}`);

  const submitRes = await request(`/api/faculty/teaching/${offering.offering_id}/submit`, sessions.faculty_gen, 'POST', {});
  assert.equal(submitRes.status, 200, `Failed to submit to tutor: ${JSON.stringify(submitRes.data)}`);

  // 4. CSE Class Tutor sees this in My Class submissions checklist
  const tutorSubs = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  const targetSub = tutorSubs.find(s => s.offering_id === offering.offering_id);
  assert.ok(targetSub, 'CSE Tutor must see the EN faculty submission in class submissions');
  assert.equal(targetSub.overallStatus, 'SUBMITTED_TO_TUTOR');

  // Verify EN HoD CANNOT see this in approvals (and is 403 blocked from approvals)
  const enHodAppr = await request('/api/hod/approvals', sessions.hodGen);
  assert.equal(enHodAppr.status, 403, 'EN HoD must be 403 blocked from Approvals inbox');

  // 5. CSE Class Tutor verifies the EN faculty submission (both attendance and marks batches)
  if (targetSub.attendance_batch_id) {
    const vAtt = await request(`/api/faculty/class/submissions/${targetSub.attendance_batch_id}/verify`, sessions.tutor, 'POST', {});
    assert.equal(vAtt.status, 200);
    assert.equal(vAtt.data.status, 'ACCEPTED_BY_TUTOR');
  }
  if (targetSub.marks_batch_id) {
    const vMarks = await request(`/api/faculty/class/submissions/${targetSub.marks_batch_id}/verify`, sessions.tutor, 'POST', {});
    assert.equal(vMarks.status, 200);
    assert.equal(vMarks.data.status, 'ACCEPTED_BY_TUTOR');
  }

  // 6. Verify overall offering status is now VERIFIED_BY_TUTOR
  const verifyCheck = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  const verifiedSub = verifyCheck.find(s => s.offering_id === offering.offering_id);
  assert.equal(verifiedSub.overallStatus, 'VERIFIED_BY_TUTOR');
});

test('6-Period College Timetable Tick-Mark Attendance Register: Exact Period Slots, Lab Multi-Hour, Conflict Prevention, Day Grid & Draft Edit/Revoke', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offering = ws.offerings[0];
  assert.ok(offering);

  // Return to Draft if submitted so we can test clean recording
  const subs = (await request('/api/faculty/class/submissions', sessions.tutor)).data.items;
  const sub = subs.find(s => s.offering_id === offering.offering_id);
  if (sub?.attendance_batch_id) {
    await request(`/api/faculty/class/submissions/${sub.attendance_batch_id}/return`, sessions.tutor, 'POST', {
      reason: 'Return for 6-period timetable tests'
    });
  }

  const attWs = (await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty)).data;
  const students = attWs.students;
  assert.ok(students.length >= 2, 'Must have at least 2 students in class');
  const st1 = students[0];
  const st2 = students[1];

  // 1. Check clean Day Grid endpoint for 2026-11-05
  const testDate1 = '2026-11-05';
  const gridRes1 = await request(`/api/faculty/attendance/day-grid?offeringId=${offering.offering_id}&date=${testDate1}`, sessions.faculty);
  assert.equal(gridRes1.status, 200, JSON.stringify(gridRes1.data));
  assert.equal(gridRes1.data.periods.length, 6, 'Must return exact 6 periods');
  assert.equal(gridRes1.data.periods[0].label, '1st Hour');
  assert.equal(gridRes1.data.periods[0].compactTime, '09:30–10:30');
  assert.equal(gridRes1.data.periods[5].label, '6th Hour');
  assert.equal(gridRes1.data.periods[5].compactTime, '03:30–04:30');
  assert.equal(gridRes1.data.periods.every(p => !p.taken), true, 'All periods initially free on fresh date');

  // 2. Log single 1st Hour session (09:30 AM – 10:30 AM · 1 hr)
  const singleRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: testDate1,
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Unit 1: Introduction & Architecture',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [1] }, // Ticked Present
      { enrollmentId: st2.enrollment_id, periods: [] }   // Blank Absent
    ]
  });
  assert.equal(singleRes.status, 201, JSON.stringify(singleRes.data));
  assert.equal(singleRes.data.hoursConducted, 1);
  const singleSessionId = singleRes.data.sessionId;

  // Verify Day Grid reflects 1st Hour as Taken and records student tick state
  const gridCheck1 = (await request(`/api/faculty/attendance/day-grid?offeringId=${offering.offering_id}&date=${testDate1}`, sessions.faculty)).data;
  assert.equal(gridCheck1.periods[0].taken, true, 'Period 1 must be marked taken');
  assert.equal(gridCheck1.periods[0].subjectCode, offering.subject_code);
  assert.equal(gridCheck1.periods[1].taken, false, 'Period 2 must be free');
  const gridSt1 = gridCheck1.students.find(s => s.enrollmentId === st1.enrollment_id);
  const gridSt2 = gridCheck1.students.find(s => s.enrollmentId === st2.enrollment_id);
  assert.equal(gridSt1.periodTicks[1], true, 'Student 1 must be ticked (true) for period 1');
  assert.equal(gridSt2.periodTicks[1], false, 'Student 2 must be blank (false) for period 1');

  // 3. Log a 3-hour Lab session (1st to 3rd Hour · 09:30 AM – 12:30 PM · 3 hrs) on 2026-11-06
  const testDate2 = '2026-11-06';
  const labRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: testDate2,
    startPeriod: 1,
    endPeriod: 3,
    topicCovered: 'Lab Practical: Data Structures in Memory',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [1, 2, 3] }, // All 3 hours ticked (3/3)
      { enrollmentId: st2.enrollment_id, periods: [1, 2] }      // 2 hours ticked, 1 blank (2/3)
    ]
  });
  assert.equal(labRes.status, 201, JSON.stringify(labRes.data));
  assert.equal(labRes.data.hoursConducted, 3);
  const labSessionId = labRes.data.sessionId;

  // 4. Double-Booking Conflict Rejection: Attempting to log Period 2 on 2026-11-06 -> MUST RETURN 409
  const conflictRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: testDate2,
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'Conflicting Period Session',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [2] }
    ]
  });
  assert.equal(conflictRes.status, 409, 'Overlapping period booking must return 409 Conflict');
  assert.ok(conflictRes.data.error.includes('already logged'), 'Error message must specify already logged period');

  // Also conflict rejection for spanning range (2nd to 4th Hour) -> MUST RETURN 409
  const spanConflict = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: testDate2,
    startPeriod: 2,
    endPeriod: 4,
    topicCovered: 'Overlapping Lab Session',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [2, 3, 4] }
    ]
  });
  assert.equal(spanConflict.status, 409);

  // 5. Edit session in Draft: Move lab session from periods 1..3 to periods 4..6
  const editLabRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${labSessionId}`, sessions.faculty, 'PUT', {
    sessionDate: testDate2,
    startPeriod: 4,
    endPeriod: 6,
    topicCovered: 'Afternoon Lab Practical: Advanced Algorithms',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [4, 5, 6] },
      { enrollmentId: st2.enrollment_id, periods: [4, 5] }
    ]
  });
  assert.equal(editLabRes.status, 200, JSON.stringify(editLabRes.data));
  assert.equal(editLabRes.data.startPeriod, 4);
  assert.equal(editLabRes.data.endPeriod, 6);

  // After edit, periods 1..3 on 2026-11-06 are now free!
  const freePeriodRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: testDate2,
    startPeriod: 1,
    endPeriod: 2,
    topicCovered: 'Morning Lecture (Freed Slot)',
    entries: [
      { enrollmentId: st1.enrollment_id, periods: [1, 2] }
    ]
  });
  assert.equal(freePeriodRes.status, 201, 'Freed slots can now be booked cleanly');
  const morningSessionId = freePeriodRes.data.sessionId;

  // 6. Revoke / Delete attendance session in Draft
  const delMorningRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${morningSessionId}`, sessions.faculty, 'DELETE');
  assert.equal(delMorningRes.status, 200);

  const delLabRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${labSessionId}`, sessions.faculty, 'DELETE');
  assert.equal(delLabRes.status, 200);

  const delSingleRes = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${singleSessionId}`, sessions.faculty, 'DELETE');
  assert.equal(delSingleRes.status, 200);

  // 7. Strict immutability check: Once submitted to tutor, editing or deleting must return 403 Forbidden
  const testSession = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-11-07',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Final Session for Submission',
    entries: [{ enrollmentId: st1.enrollment_id, periods: [1] }]
  });
  assert.equal(testSession.status, 201);
  const testSessionId = testSession.data.sessionId;

  // Submit to tutor
  await request(`/api/faculty/teaching/${offering.offering_id}/submit`, sessions.faculty, 'POST', {});

  // Try edit on locked batch -> 403
  const lockedEdit = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${testSessionId}`, sessions.faculty, 'PUT', {
    sessionDate: '2026-11-07',
    startPeriod: 1,
    endPeriod: 1,
    entries: [{ enrollmentId: st1.enrollment_id, periods: [1] }]
  });
  assert.equal(lockedEdit.status, 403, 'Editing a submitted attendance session must return 403');

  // Try delete on locked batch -> 403
  const lockedDel = await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${testSessionId}`, sessions.faculty, 'DELETE');
  assert.equal(lockedDel.status, 403, 'Deleting a submitted attendance session must return 403');

  // Withdraw to leave clean state
  await request(`/api/faculty/teaching/${offering.offering_id}/withdraw`, sessions.faculty, 'POST', {});
  await request(`/api/faculty/teaching/${offering.offering_id}/attendance/${testSessionId}`, sessions.faculty, 'DELETE');
});

test('Assessment & Internal Mark Calculation: Theory Exact Math, Series Best-2, Custom Items, Lab Math, Bounds Checking & Immutability', async () => {
  const ws = (await request('/api/faculty/workspace', sessions.faculty)).data;
  const offering = ws.offerings[0];

  // 1. Assessment Items CRUD
  const itemsGet = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items`, sessions.faculty);
  assert.equal(itemsGet.status, 200);
  assert.equal(itemsGet.data.ok, true);
  assert.ok(Array.isArray(itemsGet.data.items));

  // Add custom assessment item (Seminar)
  const addItemRes = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items`, sessions.faculty, 'POST', {
    item_type: 'SEMINAR',
    title: 'Research Paper Presentation',
    max_marks: 15,
    due_date: '2026-11-15',
    description: '10-minute presentation on Operating Systems'
  });
  assert.equal(addItemRes.status, 200, JSON.stringify(addItemRes.data));
  const newItemId = addItemRes.data.item.id;

  // Bounds rejection on item creation (>15 for assignment/seminar)
  const badItemRes = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items`, sessions.faculty, 'POST', {
    item_type: 'SEMINAR',
    title: 'Invalid Big Seminar',
    max_marks: 25
  });
  assert.equal(badItemRes.status, 400, 'Assignment/Seminar items exceeding 15 marks must be rejected');

  // Edit custom assessment item
  const editItemRes = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items/${newItemId}`, sessions.faculty, 'PUT', {
    title: 'Updated Research Presentation',
    max_marks: 12
  });
  assert.equal(editItemRes.status, 200);
  assert.equal(editItemRes.data.item.title, 'Updated Research Presentation');

  // Delete custom assessment item
  const delItemRes = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items/${newItemId}`, sessions.faculty, 'DELETE');
  assert.equal(delItemRes.status, 200);

  // 2. Theory Exact Math (50 Marks Total)
  const assignData = (await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty)).data;
  const seriesData = (await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty)).data;
  const st1 = assignData.students[0];
  const st2 = assignData.students[1] || assignData.students[0];

  const assignComp1 = assignData.components[0];
  const assignComp2 = assignData.components[1] || assignData.components[0];
  const seriesComp1 = seriesData.components[0];
  const seriesComp2 = seriesData.components[1];
  const seriesComp3 = seriesData.components[2] || seriesData.components[1];

  // Save Assignment Marks: A1 = 14, A2 = 12 for st1 -> Final Assignment = (14+12)/2 = 13
  const saveAssign = await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty, 'POST', {
    entries: [
      { enrollmentId: st1.enrollment_id, componentId: assignComp1.id, score: 14 },
      { enrollmentId: st1.enrollment_id, componentId: assignComp2.id, score: 12 }
    ]
  });
  assert.equal(saveAssign.status, 200);

  // Save Series Marks: S1 = 20, S2 = 28, S3 = 26 for st1 -> Best 2 are 28 and 26 -> Final Series = (28+26)/2 = 27
  // And for st2: S1 = 24, S2 = 18, S3 = 0 -> Best 2 are 24 and 18 -> Final Series = (24+18)/2 = 21
  const saveSeries = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty, 'POST', {
    entries: [
      { enrollmentId: st1.enrollment_id, componentId: seriesComp1.id, score: 20 },
      { enrollmentId: st1.enrollment_id, componentId: seriesComp2.id, score: 28 },
      { enrollmentId: st1.enrollment_id, componentId: seriesComp3.id, score: 26 },
      { enrollmentId: st2.enrollment_id, componentId: seriesComp1.id, score: 24 },
      { enrollmentId: st2.enrollment_id, componentId: seriesComp2.id, score: 18 },
      { enrollmentId: st2.enrollment_id, componentId: seriesComp3.id, score: 0 }
    ]
  });
  assert.equal(saveSeries.status, 200);

  // Save Regularity in Class: 5 marks for st1, 3 marks for st2
  const saveReg = await request(`/api/faculty/teaching/${offering.offering_id}/internal-calculation`, sessions.faculty, 'POST', {
    entries: [
      { enrollmentId: st1.enrollment_id, regularityMark: 5 },
      { enrollmentId: st2.enrollment_id, regularityMark: 3 }
    ]
  });
  assert.equal(saveReg.status, 200);

  // Verify Theory calculation sheet
  const calcRes = await request(`/api/faculty/teaching/${offering.offering_id}/internal-calculation`, sessions.faculty);
  assert.equal(calcRes.status, 200);
  const row1 = calcRes.data.matrix.find(m => m.enrollment_id === st1.enrollment_id);
  assert.ok(row1);
  assert.equal(row1.finalAssignment, 13, 'Final Assignment should be (14+12)/2 = 13');
  assert.equal(row1.finalSeries, 27, 'Final Series should be Best 2 average (28+26)/2 = 27');
  assert.equal(row1.regularityMark, 5, 'Regularity mark should be 5');
  assert.equal(row1.finalInternalMark, 45, 'Total Theory Internal should be 13 + 27 + 5 = 45');

  const row2 = calcRes.data.matrix.find(m => m.enrollment_id === st2.enrollment_id);
  if (row2 && st2.enrollment_id !== st1.enrollment_id) {
    assert.equal(row2.finalSeries, 21, 'Partial Series Best 2 average should be (24+18)/2 = 21');
  }

  // 3. Maximum Bounds Rejection (400 Bad Request)
  // Regularity > 5 -> 400
  const badReg = await request(`/api/faculty/teaching/${offering.offering_id}/internal-calculation`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, regularityMark: 6 }]
  });
  assert.equal(badReg.status, 400, 'Regularity score > 5 must return 400 Bad Request');

  // Series score > 30 -> 400
  const badSeries = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, componentId: seriesComp3.id, score: 35 }]
  });
  assert.equal(badSeries.status, 400, 'Series score > 30 must return 400 Bad Request');

  // 4. Lab Evaluation Exact Math (Practical 30 + Exam 15 + Reg 5 = 50)
  const saveLab = await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty, 'POST', {
    entries: [
      {
        enrollmentId: st1.enrollment_id,
        practicalRecordViva: 27,
        internalExam: 13,
        regularityMark: 4,
        remarks: 'Excellent practical and viva performance'
      }
    ]
  });
  assert.equal(saveLab.status, 200);

  // Bounds rejection on Lab marks
  const badLabPractical = await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, practicalRecordViva: 35 }]
  });
  assert.equal(badLabPractical.status, 400, 'Lab practical > 30 must return 400');

  const badLabExam = await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, internalExam: 18 }]
  });
  assert.equal(badLabExam.status, 400, 'Lab exam > 15 must return 400');

  const badLabReg = await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, regularityMark: 7 }]
  });
  assert.equal(badLabReg.status, 400, 'Lab regularity > 5 must return 400');

  // Fetch Lab marks to verify total = 27 + 13 + 4 = 44
  const labData = (await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty)).data;
  const labSt1 = labData.students.find(s => s.enrollment_id === st1.enrollment_id);
  assert.ok(labSt1);
  assert.equal(labSt1.practicalRecordViva, 27);
  assert.equal(labSt1.internalExam, 13);
  assert.equal(labSt1.regularityMark, 4);
  assert.equal(labSt1.totalInternal, 44, 'Total Lab Internal should be 27 + 13 + 4 = 44');

  // 5. Immutability on Submitted Records (403 Forbidden)
  const submitRes = await request(`/api/faculty/teaching/${offering.offering_id}/submit`, sessions.faculty, 'POST', {});
  assert.equal(submitRes.status, 200);

  // Try to add assessment item -> 403
  const lockedAddItem = await request(`/api/faculty/teaching/${offering.offering_id}/assessment-items`, sessions.faculty, 'POST', {
    item_type: 'ASSIGNMENT',
    title: 'Locked Assignment',
    max_marks: 15
  });
  assert.equal(lockedAddItem.status, 403, 'Adding assessment items to submitted record must return 403');

  // Try to save assignments -> 403
  const lockedAssign = await request(`/api/faculty/teaching/${offering.offering_id}/assignments`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, componentId: assignComp1.id, score: 10 }]
  });
  assert.equal(lockedAssign.status, 403, 'Saving assignments to submitted record must return 403');

  // Try to save series -> 403
  const lockedSeries = await request(`/api/faculty/teaching/${offering.offering_id}/series`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, componentId: seriesComp1.id, score: 20 }]
  });
  assert.equal(lockedSeries.status, 403, 'Saving series to submitted record must return 403');

  // Try to save lab marks -> 403
  const lockedLab = await request(`/api/faculty/teaching/${offering.offering_id}/lab-marks`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, practicalRecordViva: 20 }]
  });
  assert.equal(lockedLab.status, 403, 'Saving lab marks to submitted record must return 403');

  // Try to save internal calculation -> 403
  const lockedCalc = await request(`/api/faculty/teaching/${offering.offering_id}/internal-calculation`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: st1.enrollment_id, regularityMark: 4 }]
  });
  assert.equal(lockedCalc.status, 403, 'Saving regularity to submitted record must return 403');

  // Withdraw to restore clean state for other test runs
  await request(`/api/faculty/teaching/${offering.offering_id}/withdraw`, sessions.faculty, 'POST', {});
});

test('Optional Email: Admitting multiple students with blank/omitted email succeeds with zero collision', async () => {
  // 1. Invalid non-empty email is rejected with 400
  const invalidRes = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Invalid Email Student',
    registerNumber: 'IET26CSE091',
    email: 'not-an-email-at-all'
  });
  assert.equal(invalidRes.status, 400, 'Invalid email format must return 400');

  // 2. Student 1 with blank email succeeds
  const blank1 = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Student Blank Email One',
    registerNumber: 'IET26CSE092',
    email: ''
  });
  assert.equal(blank1.status, 201, JSON.stringify(blank1.data));

  // 3. Student 2 with omitted email succeeds
  const blank2 = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Student Blank Email Two',
    registerNumber: 'IET26CSE093'
  });
  assert.equal(blank2.status, 201, JSON.stringify(blank2.data));

  // 4. Student 3 with valid @uoc.ac.in email succeeds
  const validUoc = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Student Uoc Email',
    registerNumber: 'IET26CSE094',
    email: 'ietstudent@uoc.ac.in'
  });
  assert.equal(validUoc.status, 201, JSON.stringify(validUoc.data));

  // 5. Verify in SQLite that blank/omitted students have null email
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const rows = d.prepare("SELECT u.id, u.email_encrypted, u.email_hash FROM users u JOIN user_identifiers ui ON ui.user_id=u.id WHERE ui.kind='USERNAME' AND ui.value_normalized IN ('iet26cse092', 'iet26cse093')").all();
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.email_encrypted, null, 'email_encrypted must be null');
    assert.equal(r.email_hash, null, 'email_hash must be null');
  }

  // 6. Student 1 can log in cleanly via register number
  const studentLogin = await login('IET26CSE092', blank1.data.temporaryPassword);
  assert.ok(studentLogin.cookie, 'Student with null email logs in cleanly');
  d.close();
});
