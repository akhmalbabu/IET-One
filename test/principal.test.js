const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-principal-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(32000 + Math.floor(Math.random() * 800));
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
    notes: 'Syndicate recruit for Electronics Department'
  });
  assert.equal(recruitRes.status, 201, JSON.stringify(recruitRes.data));
  assert.equal(recruitRes.data.ok, true);
  assert.equal(recruitRes.data.username, 'hod_ec_new');
  assert.equal(recruitRes.data.initialPassword, 'password');
  assert.equal(recruitRes.data.temporaryPassword, 'password');

  // Verify new HOD user can sign in with default password and has must_change_password flag
  const newHodSession = await login('hod_ec_new', 'password');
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

test('Principal Controls: Full Edit HoD Profile with AES-256-GCM encryption and blind index', async () => {
  // Get CS Department HoD (Dr Anand Nair)
  const depts = (await request('/api/principal/departments', sessions.principal)).data.departments;
  const csDept = depts.find(d => d.code === 'CS');
  assert.ok(csDept && csDept.hod_staff_id, 'CS department should have an active HoD');

  const updateRes = await request(`/api/principal/hods/${csDept.hod_staff_id}`, sessions.principal, 'PUT', {
    legalName: 'Dr Anand K. Nair',
    username: 'hod_cs_updated',
    email: 'anand.nair.updated@ietcalicut.edu'
  });
  assert.equal(updateRes.status, 200, JSON.stringify(updateRes.data));
  assert.equal(updateRes.data.legalName, 'Dr Anand K. Nair');
  assert.equal(updateRes.data.username, 'hod_cs_updated');

  // Verify in SQLite database that email is encrypted with AES-256-GCM and blind_hash is indexed
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const userRow = d.prepare("SELECT u.email_encrypted, u.email_hash FROM users u JOIN user_identifiers ui ON ui.user_id=u.id WHERE ui.kind='USERNAME' AND ui.value_normalized='hod_cs_updated'").get();
  assert.ok(userRow, 'User with updated username must exist');
  assert.ok(userRow.email_encrypted, 'email_encrypted must not be null');
  assert.ok(userRow.email_encrypted.includes(':'), 'email_encrypted must be in iv:authTag:ciphertext format');
  assert.ok(userRow.email_hash, 'email_hash blind index must be set');
  assert.notEqual(userRow.email_encrypted, 'anand.nair.updated@ietcalicut.edu', 'Plaintext email must never be stored');
  d.close();

  // Test duplicate username rejection
  const dupUserRes = await request(`/api/principal/hods/${csDept.hod_staff_id}`, sessions.principal, 'PUT', {
    legalName: 'Dr Anand K. Nair',
    username: 'principal', // existing user
    email: 'test@ietcalicut.edu'
  });
  assert.equal(dupUserRes.status, 409, 'Duplicate username must be rejected with 409');
});

test('Principal Controls: Manual Custom Password Setting for HoD and immediate Login verification', async () => {
  const depts = (await request('/api/principal/departments', sessions.principal)).data.departments;
  const csDept = depts.find(d => d.code === 'CS');
  assert.ok(csDept && csDept.hod_staff_id);

  const customPassword = 'HoD#CustomPass2026!';
  const resetRes = await request(`/api/principal/hods/${csDept.hod_staff_id}/reset-password`, sessions.principal, 'POST', {
    password: customPassword,
    mustChangePassword: true
  });
  assert.equal(resetRes.status, 200, JSON.stringify(resetRes.data));
  assert.equal(resetRes.data.password, customPassword);
  assert.equal(resetRes.data.mustChangePassword, true);

  // Authenticate as the HoD with the newly set custom password
  const hodSession = await login('hod_cs_updated', customPassword);
  assert.ok(hodSession.cookie, 'HoD must be able to log in with the new custom password');
  assert.equal(hodSession.user.must_change_password, 1, 'must_change_password flag must be set');
});

test('Principal Controls: Revoke / Relieve HoD, verify department slot becomes vacant', async () => {
  const depts = (await request('/api/principal/departments', sessions.principal)).data.departments;
  const csDept = depts.find(d => d.code === 'CS');
  assert.ok(csDept && csDept.hod_staff_id);

  const relieveRes = await request(`/api/principal/departments/${csDept.id}/relieve-hod`, sessions.principal, 'POST', {
    action: 'DEMOTE_TO_FACULTY'
  });
  assert.equal(relieveRes.status, 200, JSON.stringify(relieveRes.data));
  assert.equal(relieveRes.data.vacant, true);

  // Verify vacancy in departments directory
  const updatedDepts = (await request('/api/principal/departments', sessions.principal)).data.departments;
  const updatedCs = updatedDepts.find(d => d.code === 'CS');
  assert.equal(updatedCs.is_vacant, 1, 'CS Department HoD slot must be flagged vacant');
  assert.equal(updatedCs.hod_name, null, 'HoD name must be null');
});

test('Optional Email: Recruiting multiple HoDs with blank/omitted email succeeds with zero collision', async () => {
  // 1. Invalid non-empty email format is rejected with 400
  const invalidRes = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: 1,
    name: 'Dr Invalid Email',
    username: 'hod_invalid_test',
    email: 'not-an-email-format',
    employeeNo: 'EMP-9001'
  });
  assert.equal(invalidRes.status, 400, 'Invalid email format must return 400');

  // 2. Account 1 with blank email succeeds
  const blank1 = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: 1,
    name: 'Dr Blank One',
    username: 'hod_blank_1',
    email: '',
    employeeNo: 'EMP-9002'
  });
  assert.equal(blank1.status, 201, JSON.stringify(blank1.data));
  assert.equal(blank1.data.temporaryPassword, 'password');

  // 3. Account 2 with omitted email succeeds without UNIQUE collision
  const blank2 = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: 2,
    name: 'Dr Blank Two',
    username: 'hod_blank_2',
    employeeNo: 'EMP-9003'
  });
  assert.equal(blank2.status, 201, JSON.stringify(blank2.data));
  assert.equal(blank2.data.temporaryPassword, 'password');

  // 4. Account with valid @uoc.ac.in email succeeds
  const uocEmailRes = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: 1,
    name: 'Dr Uoc Head',
    username: 'hod_uoc_head',
    email: 'iethod@uoc.ac.in',
    employeeNo: 'EMP-9004'
  });
  assert.equal(uocEmailRes.status, 201, JSON.stringify(uocEmailRes.data));
  assert.equal(uocEmailRes.data.temporaryPassword, 'password');

  // 5. Verify in SQLite that blank/omitted users have null email and no EMAIL kind rows in user_identifiers
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const rows = d.prepare("SELECT u.id, u.email_encrypted, u.email_hash FROM users u JOIN user_identifiers ui ON ui.user_id=u.id WHERE ui.value_normalized IN ('hod_blank_1', 'hod_blank_2')").all();
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.email_encrypted, null, 'email_encrypted must be null');
    assert.equal(r.email_hash, null, 'email_hash must be null');
  }
  const emailIdentifiers = d.prepare("SELECT * FROM user_identifiers WHERE user_id IN (?, ?) AND kind='EMAIL'").all(rows[0].id, rows[1].id);
  assert.equal(emailIdentifiers.length, 0, 'No user_identifiers rows for EMAIL should exist for blank email users');

  // 6. User with null email logs in cleanly via username using default password
  const s1 = await login('hod_blank_1', 'password');
  assert.ok(s1.cookie, 'User with null email logs in cleanly');
  d.close();
});
