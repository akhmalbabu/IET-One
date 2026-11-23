const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-faculty-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(38000 + Math.floor(Math.random() * 2000));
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
    sessionDate: '2026-06-15',
    periodNo: 1,
    durationMinutes: 60,
    topicCovered: 'Module 1: Matrix Inversion & Rank',
    entries: students.map((s, i) => ({ enrollmentId: s.enrollment_id, status: i === 0 ? 'PRESENT' : 'ABSENT' }))
  });
  assert.equal(session1.status, 201, JSON.stringify(session1.data));

  // Record a second valid 2-hour session (120 mins) on same date
  const session2 = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-06-15',
    periodNo: 2,
    durationMinutes: 120,
    topicCovered: 'Module 1: Vector Spaces',
    entries: students.map(s => ({ enrollmentId: s.enrollment_id, status: 'PRESENT' }))
  });
  assert.equal(session2.status, 201);

  // Total recorded so far on 2026-06-15: 60 + 120 = 180 minutes (3 hours). Max allowed is 360 minutes (6 hours).
  // Attempting to add 240 minutes (4 hours) on 2026-06-15 -> 180 + 240 = 420 mins > 360 mins -> MUST FAIL with 400
  const overSession = await request(`/api/faculty/teaching/${offering.offering_id}/attendance`, sessions.faculty, 'POST', {
    sessionDate: '2026-06-15',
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
    sessionDate: '2026-06-16',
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
  assert.ok(admitRes.data.temporaryPassword);
  assert.equal(admitRes.data.oneTime, true);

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
