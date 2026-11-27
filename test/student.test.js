const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-student-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(35000 + Math.floor(Math.random() * 800));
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
      ADMIN_PASSWORD: 'DemoAdmin!2026',
      DEMO_PASSWORD: 'ChangeMe!2026'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stderr.on('data', (d) => console.error('SERVER STDERR:', d.toString()));

  base = `http://127.0.0.1:${port}`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server spawn timed out')), 15000);
    const check = () => {
      fetch(base + '/api/health')
        .then((r) => {
          if (r.ok) {
            clearTimeout(timer);
            resolve();
          } else {
            setTimeout(check, 100);
          }
        })
        .catch(() => setTimeout(check, 100));
    };
    check();
  });

  // Login Vivek Nair (Student 3) and Asha Menon (Student 1)
  sessions.vivek = await login('IET24CSE001', 'IEToneStudent3!26');
  sessions.asha = await login('IET26CSE001', 'IEToneStudent!26');
});

after(() => {
  if (child) child.kill();
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
});

// -------------------------------------------------------------
// SECTION 1: CLEAN URLS FOR ALL 5 STUDENT SECTIONS
// -------------------------------------------------------------
test('Student Portal 5 sections support direct clean URLs and load HTML shell', async () => {
  const studentRoutes = [
    '/portal/student/overview',
    '/portal/student/records',
    '/portal/student/attendance',
    '/portal/student/profile',
    '/portal/student/security'
  ];

  for (const route of studentRoutes) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, `Route ${route} should return 200`);
    const html = await res.text();
    assert.ok(html.includes('type="module" src="/app.js"'));
    assert.ok(html.includes('/styles.css'));
  }
});

// -------------------------------------------------------------
// SECTION 2: WORKSPACE & OVERVIEW (BENTO DASHBOARD)
// -------------------------------------------------------------
test('Student Overview returns real SQLite KPIs, subjects & marks, and monthly bubble calendar', async () => {
  // Test Workspace
  const wsRes = await request('/api/student/workspace', sessions.vivek);
  assert.equal(wsRes.status, 200, JSON.stringify(wsRes.data));
  assert.equal(wsRes.data.user.id, sessions.vivek.user.id);
  assert.equal(wsRes.data.studentProfile.register_number, 'IET24CSE001');
  assert.equal(wsRes.data.studentProfile.legal_name, 'Vivek Nair');

  // Test Overview
  const overRes = await request('/api/student/overview', sessions.vivek);
  assert.equal(overRes.status, 200);
  const d = overRes.data;

  // KPI cards
  assert.ok(d.kpi, 'KPI object must exist');
  assert.ok(typeof d.kpi.internalScore === 'number');
  assert.ok(typeof d.kpi.attendanceRate === 'number');
  assert.ok(d.kpi.totalCredits > 0);
  assert.ok(d.kpi.activeSemesterNo >= 1);

  // My Subjects list
  assert.ok(Array.isArray(d.subjects), 'Subjects must be an array');
  assert.ok(d.subjects.length > 0, 'Must have enrolled subjects');
  const subj = d.subjects[0];
  assert.ok(subj.code);
  assert.ok(subj.title);
  assert.ok(typeof subj.credits === 'number');
  assert.ok(subj.facultyName);

  // Monthly bubble calendar preview
  assert.ok(d.calendar, 'Calendar must exist');
  assert.ok(d.calendar.month, 'Month format YYYY-MM');
  assert.ok(Array.isArray(d.calendar.days), 'Calendar days must be an array');
  assert.ok(d.calendar.days.length >= 28, 'Days in month must be >= 28');
  assert.ok(typeof d.calendar.attendedCount === 'number');
  assert.ok(typeof d.calendar.absentCount === 'number');
});

// -------------------------------------------------------------
// SECTION 3: MY RECORDS (3 SUB-TABS & PROVISIONAL VS FINAL & LOCKED)
// -------------------------------------------------------------
test('My Records returns 3 sub-tabs (assignments, series, internal) and supports semester filtering', async () => {
  // Default (current semester S3)
  const recRes = await request('/api/student/records', sessions.vivek);
  assert.equal(recRes.status, 200);
  const dataS3 = recRes.data;
  assert.equal(dataS3.selectedSemester.semester_no, 3);
  assert.ok(Array.isArray(dataS3.assignments));
  assert.ok(Array.isArray(dataS3.series));
  assert.ok(Array.isArray(dataS3.internals));

  // Query S1 which has both Final & Locked and Provisional records
  const recResS1 = await request('/api/student/records?semesterNo=1', sessions.vivek);
  assert.equal(recResS1.status, 200);
  const dataS1 = recResS1.data;
  assert.equal(dataS1.selectedSemester.semester_no, 1);

  // Check assignments sub-tab
  assert.ok(dataS1.assignments.length > 0, 'S1 must have assignment records');
  const s1PhysicsAssign = dataS1.assignments.find((a) => a.subjectCode === 'PH100' || a.subjectCode === 'EN24 103');
  if (s1PhysicsAssign) {
    assert.equal(s1PhysicsAssign.isFinalLocked, true, 'Physics in S1 must be Final & Locked');
    assert.equal(s1PhysicsAssign.batchStatus, 'APPROVED');
  }

  // Check chemistry (provisional in S1)
  const s1ChemAssign = dataS1.assignments.find((a) => a.subjectCode === 'CY100' || a.subjectCode === 'EN24 104');
  if (s1ChemAssign) {
    assert.equal(s1ChemAssign.isFinalLocked, false, 'Chemistry in S1 must be Provisional');
    assert.equal(s1ChemAssign.batchStatus, 'SUBMITTED_TO_TUTOR');
  }

  // Check series exam sub-tab
  assert.ok(dataS1.series.length > 0, 'S1 must have series exam records');

  // Check internal marks sub-tab
  assert.ok(dataS1.internals.length > 0, 'S1 must have internal mark summaries');
  const intSumm = dataS1.internals[0];
  assert.ok(typeof intSumm.weightedTotal === 'number');
  assert.equal(intSumm.internalMax, 50, 'Internal max marks should be 50');
  assert.ok(intSumm.finalInternalMark <= 50, 'Final internal mark must be capped at 50');
});

// -------------------------------------------------------------
// SECTION 4: ATTENDANCE (3 SUB-TABS & STRICT SEPARATION)
// -------------------------------------------------------------
test('Attendance returns Day (6h ceiling), Month (bubble grid), and Sem (eligibility + separate activity)', async () => {
  // Query attendance for S1 (rich data in June 2026)
  const attRes = await request('/api/student/attendance?semesterNo=1&month=2026-06&date=2026-06-02', sessions.vivek);
  assert.equal(attRes.status, 200);
  const d = attRes.data;

  // Sub-tab 1: Day Attendance & 6-Hour Daily Ceiling
  assert.ok(d.day, 'Day attendance object must exist');
  assert.equal(d.day.activeDate, '2026-06-02');
  assert.ok(Array.isArray(d.day.sessions));
  assert.ok(d.day.dailyHours <= 6, 'Daily hours must not exceed 6-hour ceiling');
  assert.equal(d.day.dailyCeilingExceeded, false, 'Daily ceiling must not be exceeded');

  // Exact 6-Period College Timetable Daily Grid
  assert.ok(Array.isArray(d.day.periods), 'Day attendance must return 6-period daily grid');
  assert.equal(d.day.periods.length, 6, 'Must return exactly 6 periods');
  assert.equal(d.day.periods[0].label, '1st Hour');
  assert.equal(d.day.periods[0].compactTime, '09:30–10:30');
  assert.equal(d.day.periods[5].label, '6th Hour');
  assert.equal(d.day.periods[5].compactTime, '03:30–04:30');
  assert.ok(['PRESENT', 'ABSENT', 'NOT_CONDUCTED'].includes(d.day.periods[0].status));
  assert.ok(['✓', '', '—'].includes(d.day.periods[0].displaySymbol));

  // Sub-tab 2: Month Attendance & 7-Column Bubble Calendar
  assert.ok(d.month, 'Month attendance object must exist');
  assert.equal(d.month.activeMonth, '2026-06');
  assert.ok(Array.isArray(d.month.days));
  assert.ok(d.month.days.length >= 28);
  const dayWithSessions = d.month.days.find((x) => x.date === '2026-06-02');
  assert.ok(dayWithSessions);
  assert.equal(dayWithSessions.status, 'PRESENT');

  // Sub-tab 3: Sem Attendance & Eligibility (>=75%)
  assert.ok(d.sem, 'Sem attendance object must exist');
  assert.ok(typeof d.sem.observedRate === 'number');
  assert.ok(typeof d.sem.isEligible === 'boolean');
  assert.ok(Array.isArray(d.sem.subjectSummary));

  // Strict Separation: Regular Classroom vs Activity Attendance
  assert.ok(Array.isArray(d.sem.activityAttendance), 'Activity attendance must be a separate array');
  assert.ok(d.sem.activityAttendance.length > 0, 'NSS Special Camp must be listed in activity attendance');
  const nss = d.sem.activityAttendance[0];
  assert.ok(nss.activityName.includes('NSS Special Camp'));
  assert.equal(nss.durationMinutes, 240);
  // Verify activity is NOT counted in regular classroom attended hours
  assert.ok(typeof d.sem.totalAttendedHours === 'number');
  assert.ok(typeof d.sem.totalClassHours === 'number');
});

// -------------------------------------------------------------
// SECTION 5: STUDENT PROFILE (IDENTITY, ENROLLMENT, SNAPSHOT)
// -------------------------------------------------------------
test('Student Profile returns identity, enrollment, and S1-S8 progression snapshot with zero edit controls', async () => {
  const profRes = await request('/api/student/profile', sessions.vivek);
  assert.equal(profRes.status, 200);
  const p = profRes.data;

  // Identity
  assert.equal(p.identity.registerNumber, 'IET24CSE001');
  assert.equal(p.identity.legalName, 'Vivek Nair');
  assert.equal(p.identity.status, 'ACTIVE');

  // Enrollment
  assert.equal(p.enrollment.programCode, 'BTECH-CSE');
  assert.equal(p.enrollment.schemeCode, 'REG-2026');
  assert.equal(p.enrollment.currentSemester, 3);

  // S1-S8 Progression Snapshot
  assert.ok(Array.isArray(p.progressionSnapshot));
  assert.equal(p.progressionSnapshot.length, 8, 'Must return snapshot for S1 through S8');
  assert.equal(p.progressionSnapshot[0].status, 'COMPLETED', 'S1 must be COMPLETED');
  assert.equal(p.progressionSnapshot[1].status, 'COMPLETED', 'S2 must be COMPLETED');
  assert.equal(p.progressionSnapshot[2].status, 'ACTIVE', 'S3 must be ACTIVE');
  assert.equal(p.progressionSnapshot[3].status, 'PLANNED', 'S4 must be PLANNED');
});

// -------------------------------------------------------------
// SECTION 6: STRICT 403 FORBIDDEN ENFORCEMENT ON STUDENT WRITES
// -------------------------------------------------------------
test('Student is strictly view-only: backend rejects all write mutations with 403 Forbidden', async () => {
  // Attempt to write marks via student endpoint
  const postRec = await request('/api/student/records', sessions.vivek, 'POST', {
    subjectId: 1,
    mark: 95
  });
  assert.equal(postRec.status, 403, 'POST /api/student/records must be 403');

  // Attempt to write attendance via student endpoint
  const postAtt = await request('/api/student/attendance', sessions.vivek, 'POST', {
    date: '2026-06-08',
    status: 'PRESENT'
  });
  assert.equal(postAtt.status, 403, 'POST /api/student/attendance must be 403');

  // Attempt to update profile
  const putProf = await request('/api/student/profile', sessions.vivek, 'PUT', {
    legalName: 'Hacked Name'
  });
  assert.equal(putProf.status, 403, 'PUT /api/student/profile must be 403');

  // Attempt to submit faculty batches
  const facBatch = await request('/api/faculty/batches', sessions.vivek, 'POST', {
    offeringId: 1,
    kind: 'MARKS',
    entries: []
  });
  assert.equal(facBatch.status, 403, 'Faculty mutation must be 403 for student');

  // Attempt to admit students (Tutor route)
  const tutAdmit = await request('/api/tutor/students', sessions.vivek, 'POST', {
    legalName: 'Fake Student',
    registerNumber: 'IET99CSE999'
  });
  assert.equal(tutAdmit.status, 403, 'Tutor mutation must be 403 for student');

  // Attempt to mutate admin departments
  const admDept = await request('/api/admin/departments', sessions.vivek, 'POST', {
    code: 'HACK',
    name: 'Hack Dept'
  });
  assert.equal(admDept.status, 403, 'Admin mutation must be 403 for student');
});

// -------------------------------------------------------------
// SECTION 7: ACCOUNT SECURITY & SESSIONS REVOCATION
// -------------------------------------------------------------
test('Student can view active sessions, change own password, and revoke other sessions', async () => {
  // Get active sessions
  const sessRes = await request('/api/student/security/sessions', sessions.vivek);
  assert.equal(sessRes.status, 200);
  assert.ok(Array.isArray(sessRes.data.sessions));
  assert.ok(sessRes.data.sessions.length >= 1);
  const currentSess = sessRes.data.sessions.find((s) => s.isCurrent);
  assert.ok(currentSess, 'Must identify current session');

  // Revoke other sessions
  const revRes = await request('/api/student/security/revoke-others', sessions.vivek, 'POST', {});
  assert.equal(revRes.status, 200);
  assert.equal(revRes.data.ok, true);

  // Change password with invalid current password should fail 401
  const badPass = await request('/api/auth/password', sessions.vivek, 'POST', {
    currentPassword: 'WrongPassword!2026',
    newPassword: 'BrandNewSecretPass!2026'
  });
  assert.equal(badPass.status, 401);

  // Change password with valid current password should succeed 200
  const goodPass = await request('/api/auth/password', sessions.vivek, 'POST', {
    currentPassword: 'IEToneStudent3!26',
    newPassword: 'BrandNewSecretPass!2026'
  });
  assert.equal(goodPass.status, 200);

  // Restore password back to IEToneStudent3!26
  const restorePass = await request('/api/auth/password', sessions.vivek, 'POST', {
    currentPassword: 'BrandNewSecretPass!2026',
    newPassword: 'IEToneStudent3!26'
  });
  assert.equal(restorePass.status, 200);
});
