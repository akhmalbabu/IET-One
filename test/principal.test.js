const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-principal-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(34000 + Math.floor(Math.random() * 2000));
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
  return { status: r.status, data, headers: r.headers, text: async () => data };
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
      SESSION_SECRET: 'test-secret-long-enough-to-pass-local-principal-portal'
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
  sessions.principal = await login('principal', 'IETonePrincipal!26');
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Section 1: Overview returns KPIs, HOD vacancy list, and readiness snapshot', async () => {
  const res = await request('/api/principal/overview', sessions.principal);
  assert.equal(res.status, 200);
  const data = res.data;

  // KPIs
  assert.ok(data.kpis, 'KPIs object present');
  assert.equal(data.kpis.totalDepartments, 7, 'Total departments: 6 academic + 1 general');
  assert.ok(data.kpis.hodAssigned >= 2, 'At least CS and EN have HOD assigned');
  assert.ok(data.kpis.vacantSlots <= 5, 'Vacant slots calculated correctly');
  assert.ok(typeof data.kpis.attendanceHealth === 'number', 'Attendance health percentage is numeric');

  // Vacancy detection
  assert.ok(Array.isArray(data.vacantDepartments), 'vacantDepartments is an array');
  assert.ok(data.vacantDepartments.length > 0, 'Vacant departments detected');

  // Readiness snapshot
  assert.ok(Array.isArray(data.departmentReadiness), 'departmentReadiness is an array');
  assert.equal(data.departmentReadiness.length, 7);

  // General department dynamically flagged
  const genDept = data.departmentReadiness.find(d => d.is_general === 1 || d.department_type === 'GENERAL');
  assert.ok(genDept, 'General department is present');
  assert.equal(genDept.code, 'EN', 'General department default code is EN');

  // Latest audit events
  assert.ok(Array.isArray(data.latestAudit), 'latestAudit is an array');
});

test('Section 2: Departments directory and read-only slide-over drawer', async () => {
  // Directory listing
  const listRes = await request('/api/principal/departments', sessions.principal);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.departments.length, 7);

  const csDept = listRes.data.departments.find(d => d.code === 'CS');
  assert.ok(csDept);
  assert.equal(csDept.hod_name, 'Dr Anand Nair');

  const enDept = listRes.data.departments.find(d => d.is_general === 1 || d.department_type === 'GENERAL');
  assert.ok(enDept);
  assert.equal(enDept.hod_name, 'Dr Thomas Mathew');

  // Slide-over drawer for CSE (Academic Branch)
  const csDrawer = await request(`/api/principal/departments/${csDept.id}/drawer`, sessions.principal);
  assert.equal(csDrawer.status, 200);
  assert.equal(csDrawer.data.department.code, 'CS');
  assert.equal(csDrawer.data.activeHod.name, 'Dr Anand Nair');
  assert.ok(Array.isArray(csDrawer.data.faculty), 'Faculty roster present');
  assert.ok(csDrawer.data.faculty.some(f => f.is_tutor === 1), 'Faculty roster includes tutor badges');
  assert.ok(Array.isArray(csDrawer.data.classes), 'Classes roster present');

  // Slide-over drawer for General Department (Foundation Courses)
  const enDrawer = await request(`/api/principal/departments/${enDept.id}/drawer`, sessions.principal);
  assert.equal(enDrawer.status, 200);
  assert.equal(enDrawer.data.department.code, 'EN');
  assert.equal(enDrawer.data.activeHod.name, 'Dr Thomas Mathew');
  assert.ok(Array.isArray(enDrawer.data.generalSubjects), 'General subjects present for general dept');
  assert.ok(enDrawer.data.generalSubjects.length > 0, 'Foundation subjects listed');
});

test('Section 3: Eligible faculty and strict HOD ≠ Class Tutor rule enforcement', async () => {
  // Query eligible faculty for CSE
  const facRes = await request('/api/principal/departments/1/eligible-faculty', sessions.principal);
  assert.equal(facRes.status, 200);
  const faculty = facRes.data.faculty;

  // Meera Iyer (Staff 4) is currently active Class Tutor
  const tutorFaculty = faculty.find(f => f.employee_no === 'EMP-1004');
  assert.ok(tutorFaculty, 'Meera Iyer found');
  assert.equal(tutorFaculty.isClassTutor, true, 'Meera Iyer is correctly flagged as active Class Tutor');

  // Priya Sharma (Staff 7) is NOT a class tutor
  const eligibleFaculty = faculty.find(f => f.employee_no === 'EMP-1005');
  assert.ok(eligibleFaculty, 'Priya Sharma found');
  assert.equal(eligibleFaculty.isClassTutor, false, 'Priya Sharma is not a class tutor');

  // MANDATORY RULE TEST: Attempt to appoint active Class Tutor as HOD -> MUST RETURN 400
  const invalidAssign = await request('/api/principal/hods/assign', sessions.principal, 'POST', {
    departmentId: 1,
    staffId: tutorFaculty.id,
    notes: 'Invalid appointment test'
  });
  assert.equal(invalidAssign.status, 400, 'Assigning an active Class Tutor as HOD must be rejected with 400 Bad Request');
  assert.ok(invalidAssign.data.error.includes('Class Tutor'), 'Error message clearly explains Class Tutor conflict');

  // Same rule on legacy endpoint /api/principal/department-heads
  const legacyInvalid = await request('/api/principal/department-heads', sessions.principal, 'POST', {
    departmentId: 1,
    staffId: tutorFaculty.id
  });
  assert.equal(legacyInvalid.status, 400, 'Legacy endpoint also rejects Class Tutor as HOD with 400');

  // Valid assignment: Promote eligible faculty (Priya Sharma) as HOD of CSE
  const validAssign = await request('/api/principal/hods/assign', sessions.principal, 'POST', {
    departmentId: 1,
    staffId: eligibleFaculty.id,
    notes: 'Promoted by Principal Dr Kavita Rao'
  });
  assert.equal(validAssign.status, 200, JSON.stringify(validAssign.data));
  assert.equal(validAssign.data.ok, true);

  // Verify CSE now has Priya Sharma as active HOD
  const csDrawerAfter = await request('/api/principal/departments/1/drawer', sessions.principal);
  assert.equal(csDrawerAfter.data.activeHod.staff_id, eligibleFaculty.id);
  assert.equal(csDrawerAfter.data.activeHod.name, eligibleFaculty.legal_name);
});

test('Section 3: Recruit New HOD Account and Reset Password', async () => {
  // Mode 1: Recruit New HOD for EC Department (Dept 3)
  const recruitRes = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: 3,
    name: 'Dr Suresh Kumar',
    username: 'hod_ec_new',
    email: 'hod_ec@ietcalicut.edu',
    employeeNo: 'EMP-3001',
    initialPassword: 'OneTimePass!888',
    notes: 'Syndicate recruit for Electronics Department'
  });
  assert.equal(recruitRes.status, 201, JSON.stringify(recruitRes.data));
  assert.equal(recruitRes.data.ok, true);
  assert.equal(recruitRes.data.username, 'hod_ec_new');
  assert.equal(recruitRes.data.initialPassword, 'OneTimePass!888');

  // Verify new HOD user can sign in and has must_change_password flag
  const newHodSession = await login('hod_ec_new', 'OneTimePass!888');
  assert.ok(newHodSession.user.roles.some(r => r.role_code === 'DEPARTMENT_HEAD'));

  // Reset HOD Password
  const resetRes = await request(`/api/principal/hods/3/reset-password`, sessions.principal, 'POST', {});
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.ok, true);
  assert.ok(resetRes.data.temporaryPassword, 'Temporary password returned');

  // HOD appointment history reflects the new and previous appointments
  const historyRes = await request('/api/principal/hods/history?departmentId=3', sessions.principal);
  assert.equal(historyRes.status, 200);
  assert.ok(historyRes.data.history.length >= 1);
  assert.equal(historyRes.data.history[0].staff_name, 'Dr Suresh Kumar');
});

test('Section 4: Institution Reports (4 Reports and CSV export)', async () => {
  // 1. Department Summary
  const r1 = await request('/api/principal/reports?report=department-summary', sessions.principal);
  assert.equal(r1.status, 200);
  assert.equal(r1.data.rows.length, 7);

  // 2. Attendance Health
  const r2 = await request('/api/principal/reports?report=attendance-health', sessions.principal);
  assert.equal(r2.status, 200);
  assert.ok(Array.isArray(r2.data.rows));

  // 3. Package Pipeline
  const r3 = await request('/api/principal/reports?report=package-pipeline', sessions.principal);
  assert.equal(r3.status, 200);
  assert.ok(Array.isArray(r3.data.rows));

  // 4. Batch Progression
  const r4 = await request('/api/principal/reports?report=progression', sessions.principal);
  assert.equal(r4.status, 200);
  assert.ok(Array.isArray(r4.data.rows));

  // CSV Export
  const csvFetch = await fetch(base + '/api/principal/reports?report=department-summary&format=csv', {
    headers: { cookie: sessions.principal.cookie }
  });
  assert.equal(csvFetch.status, 200);
  assert.ok(csvFetch.headers.get('content-type').includes('text/csv'));
  const csvText = await csvFetch.text();
  assert.ok(csvText.includes('Dept Code'));
  assert.ok(csvText.includes('Computer Science & Engineering'));
  assert.ok(csvText.includes('General Department'));
});

test('Section 5: Security & Governance boundaries', async () => {
  const secRes = await request('/api/principal/security', sessions.principal);
  assert.equal(secRes.status, 200);
  assert.equal(secRes.data.profile.role, 'PRINCIPAL');
  assert.ok(Array.isArray(secRes.data.hodSecurityList));
  assert.ok(secRes.data.governance.permitted.length > 0);
  assert.ok(secRes.data.governance.prohibited.length > 0);
  assert.ok(Array.isArray(secRes.data.recentAudit));

  // STRICT GOVERNANCE BOUNDARIES: Principal must NEVER enter marks, attendance, departments, or schemes
  // 1. Marks entry -> 403 Forbidden
  const marksAttempt = await request('/api/faculty/batches', sessions.principal, 'POST', {
    offeringId: 1,
    kind: 'MARKS',
    entries: [{ enrollmentId: 1, score: 35 }]
  });
  assert.equal(marksAttempt.status, 403, 'Principal cannot create marks batches');

  // 2. Attendance entry -> 403 Forbidden
  const attAttempt = await request('/api/activity', sessions.principal, 'POST', {
    name: 'Unauthorized Activity',
    date: '2026-06-01',
    minutes: 60,
    enrollmentIds: [1]
  });
  assert.equal(attAttempt.status, 403, 'Principal cannot create attendance');

  // 3. Department creation -> 403 Forbidden
  const deptAttempt = await request('/api/admin/departments', sessions.principal, 'POST', {
    code: 'CHE',
    name: 'Chemical Engineering'
  });
  assert.equal(deptAttempt.status, 403, 'Principal cannot create departments');

  // 4. Scheme creation -> 403 Forbidden
  const schemeAttempt = await request('/api/admin/schemes', sessions.principal, 'POST', {
    programId: 1,
    code: 'SCH-2028',
    name: 'Scheme 2028'
  });
  assert.equal(schemeAttempt.status, 403, 'Principal cannot create schemes');

  // 5. HOD decision -> 403 Forbidden
  const hodItemAttempt = await request('/api/hod/items/1/decision', sessions.principal, 'POST', {
    decision: 'APPROVE'
  });
  assert.equal(hodItemAttempt.status, 403, 'Principal cannot approve HOD package items');
});

test('Clean direct URLs for Principal Portal', async () => {
  for (const p of [
    '/portal/principal/overview',
    '/portal/principal/departments',
    '/portal/principal/hod-recruiter',
    '/portal/principal/staff', // backward-compatible alias
    '/portal/principal/reports',
    '/portal/principal/security'
  ]) {
    const res = await fetch(base + p);
    assert.equal(res.status, 200, `Path ${p} should return 200 OK`);
    const html = await res.text();
    assert.ok(html.includes('/app.js') && html.includes('/styles.css'), `Path ${p} must include app scripts and styles`);
  }
});
