const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-lifecycle-test-'));
const dbPath = path.join(tmp, 'clean_lifecycle.sqlite');
const port = Number(38000 + Math.floor(Math.random() * 800));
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
  // Start server on a completely CLEAN database (SEED_DEMO='false' -> bootstrapProductionDb only)
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      NODE_ENV: 'test',
      SEED_DEMO: 'false',
      ADMIN_INITIAL_PASSWORD: 'IEToneAdmin!26',
      SESSION_SECRET: 'test-secret-clean-db-academic-batches-lifecycle-test'
    },
    stdio: 'inherit'
  });
  base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.equal(ready, true, 'server did not become ready');

  // Login as bootstrapped Admin
  sessions.admin = await login('admin', 'IEToneAdmin!26');
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Clean-DB Full Lifecycle: Scheme -> Dept -> Batch -> HoD Assignment -> Admin Live Reflection -> Faculty Admission -> Progression', async (t) => {
  let schemeId, deptId, hodUserId, facultyUserId, facultyStaffId, batchId, classGroupId, studentEnrollmentId;

  await t.test('1. Admin creates Scheme 2024', async () => {
    const res = await request('/api/admin/academic-schemes', sessions.admin, 'POST', {
      name: '2024 Scheme Regulations',
      code: '2024',
      totalSemesters: 8,
      maxDurationYears: 6,
      totalCredits: 170,
      activityPointsRegular: 100,
      activityPointsLateral: 75,
      activityCredits: 1,
      status: 'ACTIVE'
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.ok(res.data.id);
    schemeId = res.data.id;
  });

  await t.test('2. Admin creates Academic Branch department DDD', async () => {
    const res = await request('/api/admin/departments', sessions.admin, 'POST', {
      name: 'Data Design & Development',
      code: 'DDD',
      departmentType: 'ACADEMIC_BRANCH',
      description: 'Specialized computing and design engineering department'
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.ok(res.data.id);
    deptId = res.data.id;
  });

  await t.test('3. Admin recruits HoD for department DDD', async () => {
    const res = await request('/api/admin/users', sessions.admin, 'POST', {
      name: 'Dr. Dan HoD',
      username: 'dhod_user',
      employeeNo: 'EMP-DDD-01',
      email: 'dan.hod@iet.edu',
      departmentId: deptId,
      role: 'DEPARTMENT_HEAD'
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.equal(res.data.temporaryPassword, 'password');
    assert.ok(res.data.id);
    hodUserId = res.data.id;
  });

  await t.test('4. Admin recruits Faculty for department DDD', async () => {
    const res = await request('/api/admin/users', sessions.admin, 'POST', {
      name: 'Prof. Dave Faculty',
      username: 'dfac_user',
      employeeNo: 'EMP-DDD-02',
      email: 'dave.fac@iet.edu',
      departmentId: deptId,
      role: 'FACULTY'
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.equal(res.data.temporaryPassword, 'password');
    assert.ok(res.data.id);
    assert.ok(res.data.staffId, 'Staff ID must be returned on creation');
    facultyUserId = res.data.id;
    facultyStaffId = res.data.staffId;
  });

  await t.test('5. Admin generates S1 Academic Batch DDD-2026', async () => {
    const res = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
      schemeId,
      departmentId: deptId,
      admissionAcademicYear: '2026–2027',
      section: 'A',
      batchCode: 'DDD-2026',
      batchName: 'DDD 2026 Batch',
      startDate: '2026-06-01',
      startingSemester: 1
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.ok(res.data.batchId);
    batchId = res.data.batchId;
    assert.ok(res.data.classGroupId, 'Linked classGroupId must be returned');
    classGroupId = res.data.classGroupId;

    // Check Admin table: status ACTIVE, tutor is Pending HoD Assign, student_count is 0
    const listRes = await request('/api/admin/academic-years/batches', sessions.admin);
    assert.equal(listRes.status, 200);
    const bRow = listRes.data.items.find(b => b.id === batchId);
    assert.ok(bRow, 'Generated batch must appear in Admin batches');
    assert.equal(bRow.batch_code, 'DDD-2026');
    assert.equal(bRow.status, 'ACTIVE');
    assert.equal(bRow.current_semester, 1);
    assert.equal(bRow.student_count, 0);
    assert.equal(bRow.tutor_name, null, 'Tutor must initially be null / Pending HoD Assign');
  });

  await t.test('6. HoD of DDD opens Class Tutor Assignment and sees the batch', async () => {
    // Login as HoD
    sessions.hod = await login('dhod_user', 'password');

    const tutorView = await request('/api/hod/tutor-assignment', sessions.hod);
    assert.equal(tutorView.status, 200, JSON.stringify(tutorView.data));
    assert.equal(tutorView.data.isGeneral, false);
    assert.ok(Array.isArray(tutorView.data.classes));
    assert.equal(tutorView.data.classes.length, 1, 'HoD must see exactly 1 class batch configured');

    const c0 = tutorView.data.classes[0];
    assert.equal(c0.semester_no, 1);
    assert.equal(c0.student_count, 0);
    assert.equal(c0.tutor_name, null, 'Class Tutor must be vacant');
    assert.equal(c0.class_group_id, classGroupId);

    // Verify eligible faculty list includes Prof. Dave Faculty
    assert.ok(tutorView.data.eligibleFaculty.some(f => f.id === facultyStaffId));
  });

  await t.test('7. HoD assigns Prof. Dave Faculty as Class Tutor for DDD-2026', async () => {
    const assignRes = await request('/api/hod/tutors', sessions.hod, 'POST', {
      classGroupId,
      staffId: facultyStaffId
    });
    assert.equal(assignRes.status, 200, JSON.stringify(assignRes.data));

    // Verify HoD tutor view reflects assigned tutor
    const tutorView = await request('/api/hod/tutor-assignment', sessions.hod);
    assert.equal(tutorView.status, 200);
    const c0 = tutorView.data.classes[0];
    assert.equal(c0.tutor_name, 'Prof. Dave Faculty');
  });

  await t.test('8. Admin table immediately reflects assigned tutor name', async () => {
    const listRes = await request('/api/admin/academic-years/batches', sessions.admin);
    assert.equal(listRes.status, 200);
    const bRow = listRes.data.items.find(b => b.id === batchId);
    assert.ok(bRow);
    assert.equal(bRow.tutor_name, 'Prof. Dave Faculty', 'Admin must show tutor name instead of Pending HoD Assign');
    assert.equal(bRow.student_count, 0);
  });

  await t.test('9. Faculty logs in, sees My Class unlocked, and admits a student', async () => {
    // Login as Faculty
    sessions.faculty = await login('dfac_user', 'password');

    // Check workspace
    const ws = await request('/api/faculty/workspace', sessions.faculty);
    assert.equal(ws.status, 200, JSON.stringify(ws.data));
    assert.ok(ws.data.tutorClass, 'Tutor class must be active for assigned faculty in workspace');
    assert.equal(ws.data.tutorClass.semester_no, 1);
    assert.equal(ws.data.tutorClass.class_group_id, classGroupId);

    // Check class overview
    const overview = await request('/api/faculty/class/overview', sessions.faculty);
    assert.equal(overview.status, 200, JSON.stringify(overview.data));
    assert.equal(overview.data.tutorClass.class_group_id, classGroupId);

    // Admit new student
    const admitRes = await request('/api/faculty/class/students', sessions.faculty, 'POST', {
      legalName: 'Alice Student',
      name: 'Alice Student',
      registerNumber: 'DDD26001',
      email: 'alice.student@iet.edu'
    });
    assert.equal(admitRes.status, 201, JSON.stringify(admitRes.data));
    assert.ok(admitRes.data.studentId);
    assert.ok(admitRes.data.enrollmentId);
    studentEnrollmentId = admitRes.data.enrollmentId;

    // Verify student is in My Class roster
    const roster = await request('/api/faculty/class/students', sessions.faculty);
    assert.equal(roster.status, 200);
    const students = roster.data.students || roster.data.items || [];
    assert.equal(students.length, 1);
    assert.equal(students[0].register_number, 'DDD26001');
  });

  await t.test('10. Admin table immediately reflects live student_count = 1', async () => {
    const listRes = await request('/api/admin/academic-years/batches', sessions.admin);
    assert.equal(listRes.status, 200);
    const bRow = listRes.data.items.find(b => b.id === batchId);
    assert.ok(bRow);
    assert.equal(bRow.student_count, 1, 'Admin batch row must reflect enrolled student count of 1');
    assert.equal(bRow.tutor_name, 'Prof. Dave Faculty');
  });

  await t.test('11. HoD enables progression permission and Faculty advances cohort S1 -> S2', async () => {
    // HoD grants progression permission
    const permRes = await request(`/api/hod/classes/${classGroupId}/progression-permission`, sessions.hod, 'POST', {
      allowed: true
    });
    assert.equal(permRes.status, 200);
    assert.equal(permRes.data.tutor_progression_allowed, 1);

    // Faculty executes progression advance S1 -> S2
    const advRes = await request('/api/faculty/class/progression/advance', sessions.faculty, 'POST', {
      detainedIds: [],
      reason: 'Regular end-of-semester promotion to Semester 2'
    });
    assert.equal(advRes.status, 200, JSON.stringify(advRes.data));
    assert.equal(advRes.data.upgradedSemester, 2);
    assert.equal(advRes.data.promotedCount, 1);

    // Verify Faculty workspace now steward Semester 2
    const wsS2 = await request('/api/faculty/workspace', sessions.faculty);
    assert.equal(wsS2.status, 200);
    assert.equal(wsS2.data.tutorClass.semester_no, 2, 'Faculty must now be assigned to Semester 2 cohort');
  });

  await t.test('12. Admin table reflects S2 upgradation with student count and tutor preserved', async () => {
    const listRes = await request('/api/admin/academic-years/batches', sessions.admin);
    assert.equal(listRes.status, 200);
    const bRow = listRes.data.items.find(b => b.id === batchId);
    assert.ok(bRow);
    assert.equal(bRow.current_semester, 2, 'Batch current semester must be 2');
    assert.equal(bRow.student_count, 1, 'Student count must remain 1');
    assert.equal(bRow.tutor_name, 'Prof. Dave Faculty', 'Tutor must remain Prof. Dave Faculty');
  });
});
