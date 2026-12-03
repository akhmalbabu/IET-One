const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-supporting-depts-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(33500 + Math.floor(Math.random() * 500));
let child, base;
const sessions = {};
let ecsDeptId;
let appointedFaculty;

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
      SESSION_SECRET: 'test-secret-long-enough-to-pass-supporting-depts-test'
    },
    stdio: 'ignore'
  });
  base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ready, 'Server failed to start');

  sessions.admin = await login('admin', 'IEToneAdmin!26');
  sessions.principal = await login('principal', 'IETonePrincipal!26');
  sessions.hod = await login('hod', 'IEToneHod!26');
  sessions.faculty = await login('faculty', 'IEToneFaculty!26');
});

after(() => {
  if (child && !child.killed) child.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('1. Admin Portal: Create & Update Department with Supporting Departments', async () => {
  // Find EC and CS departments
  const ws = await request('/api/workspace', sessions.admin);
  assert.equal(ws.status, 200);
  const csDept = ws.data.departments.find(d => d.code === 'CS');
  const ecDept = ws.data.departments.find(d => d.code === 'EC');
  const enDept = ws.data.departments.find(d => d.code === 'EN');
  assert.ok(csDept, 'CS department exists');
  assert.ok(ecDept, 'EC department exists');
  assert.ok(enDept, 'EN department exists');

  // Attempt to link General Department (EN) as supporting department -> blocked
  const resInvalid = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'TEST_INV',
    name: 'Invalid Test Branch',
    departmentType: 'GENERAL',
    supportingDepartmentIds: [csDept.id]
  });
  assert.equal(resInvalid.status, 400);

  // Create combined department ECS linking EC and CS
  const resEcs = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'ECS',
    name: 'Electronics and Computer Science',
    departmentType: 'ACADEMIC_BRANCH',
    supportingDepartmentIds: [ecDept.id, csDept.id]
  });
  assert.equal(resEcs.status, 201);
  ecsDeptId = resEcs.data.id;
  assert.ok(ecsDeptId);

  // Verify workspace returns supporting departments for ECS
  const ws2 = await request('/api/workspace', sessions.admin);
  const ecsDept = ws2.data.departments.find(d => d.id === ecsDeptId);
  assert.ok(ecsDept);
  assert.equal(ecsDept.supporting_departments.length, 2);
  const supportingCodes = ecsDept.supporting_departments.map(x => x.code).sort();
  assert.deepEqual(supportingCodes, ['CS', 'EC']);

  // Update ECS to support only EC
  const resUpdate = await request(`/api/admin/departments/${ecsDeptId}`, sessions.admin, 'PUT', {
    code: 'ECS',
    name: 'Electronics and Computer Science',
    departmentType: 'ACADEMIC_BRANCH',
    supportingDepartmentIds: [ecDept.id]
  });
  assert.equal(resUpdate.status, 200);

  const ws3 = await request('/api/workspace', sessions.admin);
  const ecsUpdated = ws3.data.departments.find(d => d.id === ecsDeptId);
  assert.equal(ecsUpdated.supporting_departments.length, 1);
  assert.equal(ecsUpdated.supporting_departments[0].code, 'EC');

  // Restore supporting EC + CS
  await request(`/api/admin/departments/${ecsDeptId}`, sessions.admin, 'PUT', {
    code: 'ECS',
    name: 'Electronics and Computer Science',
    departmentType: 'ACADEMIC_BRANCH',
    supportingDepartmentIds: [ecDept.id, csDept.id]
  });
});

test('2. Principal Portal: Eligible Faculty & Appointing HoD-in-Charge', async () => {
  const ws = await request('/api/workspace', sessions.admin);
  const ecDept = ws.data.departments.find(d => d.code === 'EC');
  assert.ok(ecDept);

  // Fetch eligible faculty for ECS -> should return faculty from ECS, EC, and CS
  const resEligible = await request(`/api/principal/departments/${ecsDeptId}/eligible-faculty`, sessions.principal);
  assert.equal(resEligible.status, 200);
  assert.ok(Array.isArray(resEligible.data.faculty));
  assert.ok(resEligible.data.faculty.length > 0);

  // Pick an eligible faculty member from supporting branch CS
  appointedFaculty = resEligible.data.faculty.find(f => f.home_department_code === 'CS' && !f.isClassTutor && !f.isCurrentHod && !f.isActiveHodElsewhere);
  assert.ok(appointedFaculty, 'Found eligible CS faculty member');

  // Appoint CS faculty member as HoD-in-Charge of ECS
  const resAssign = await request('/api/principal/hods/assign', sessions.principal, 'POST', {
    departmentId: ecsDeptId,
    staffId: appointedFaculty.id,
    notes: 'Appointed as HoD-in-Charge from CS'
  });
  assert.equal(resAssign.status, 200);

  // Verify HoDs list reflects HoD-in-Charge
  const resHods = await request('/api/principal/hods', sessions.principal);
  assert.equal(resHods.status, 200);
  const ecsHodRow = resHods.data.departments.find(d => d.id === ecsDeptId);
  assert.ok(ecsHodRow);
  assert.equal(ecsHodRow.is_in_charge, true);
  assert.equal(ecsHodRow.home_department_code, 'CS');
  assert.equal(ecsHodRow.staff_id, appointedFaculty.id);

  // Attempting to assign same faculty as HoD of another department -> blocked (Max 1 active HoD)
  const itDept = ws.data.departments.find(d => d.code === 'IT' || d.code === 'ME');
  if (itDept) {
    const resConflict = await request('/api/principal/hods/assign', sessions.principal, 'POST', {
      departmentId: itDept.id,
      staffId: appointedFaculty.id,
      notes: 'Second appointment test'
    });
    assert.equal(resConflict.status, 400);
  }

  // Relieve HoD-in-Charge -> verify they retain faculty in home department
  const resRelieve = await request(`/api/principal/departments/${ecsDeptId}/relieve-hod`, sessions.principal, 'POST', {
    demoteToFaculty: true
  });
  assert.equal(resRelieve.status, 200);

  // Re-appoint CS faculty as HoD-in-Charge of ECS for subsequent tests
  const resReassign = await request('/api/principal/hods/assign', sessions.principal, 'POST', {
    departmentId: ecsDeptId,
    staffId: appointedFaculty.id,
    notes: 'Re-appointed as HoD-in-Charge from CS'
  });
  assert.equal(resReassign.status, 200);
});

test('3. HoD Portal: Supporting Faculty in Subjects Setup & Tutor Assignment', async () => {
  // Login as the HoD-in-Charge of ECS
  const resHods = await request('/api/principal/hods', sessions.principal);
  const ecsHodRow = resHods.data.departments.find(d => d.id === ecsDeptId);
  assert.ok(ecsHodRow);
  assert.ok(ecsHodRow.username);

  // In demo seed, Arjun Menon's password is IEToneFaculty!26, or Priya Sharma's is IEToneFacultyCs2!26
  const pass = ecsHodRow.username === 'faculty_cs2' ? 'IEToneFacultyCs2!26' : 'IEToneFaculty!26';
  const ecsHodSession = await login(ecsHodRow.username, pass);

  // Bug 1: Verify authority priority ordering places DEPARTMENT_HEAD as roles[0]
  assert.equal(ecsHodSession.user.roles[0].role_code, 'DEPARTMENT_HEAD', 'DEPARTMENT_HEAD must be primary role for HoD-in-Charge');
  assert.ok(ecsHodSession.user.roles.some(r => r.role_code === 'FACULTY'), 'Faculty role still present in roles list');

  // Verify HoD overview identifies as in-charge
  const resOverview = await request('/api/hod/overview', ecsHodSession);
  assert.equal(resOverview.status, 200);
  assert.equal(resOverview.data.department.code, 'ECS');
  assert.equal(resOverview.data.department.is_in_charge, true);
  assert.equal(resOverview.data.department.home_department_code, 'CS');

  // Bug 1: Verify /api/workspace populates is_in_charge and home_department_code
  const wsRes = await request('/api/workspace', ecsHodSession);
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.data.department.code, 'ECS');
  assert.equal(wsRes.data.department.is_in_charge, 1);
  assert.equal(wsRes.data.department.home_department_code, 'CS');

  // Check Staff Directory: returns sharedSupportingStaff
  const resStaff = await request('/api/hod/staff', ecsHodSession);
  assert.equal(resStaff.status, 200);
  assert.ok(Array.isArray(resStaff.data.sharedSupportingStaff));
  assert.ok(resStaff.data.sharedSupportingStaff.length > 0);

  // Attempting to revoke supporting staff -> blocked (403)
  const supStaff = resStaff.data.sharedSupportingStaff[0];
  const resBlockEdit = await request(`/api/hod/staff/${supStaff.id}/revoke`, ecsHodSession, 'POST', {});
  assert.equal(resBlockEdit.status, 403);

  // Check Subjects Setup: includes supportingFaculty
  const resSubSetup = await request('/api/hod/subjects-setup', ecsHodSession);
  assert.equal(resSubSetup.status, 200);
  assert.ok(Array.isArray(resSubSetup.data.supportingFaculty));

  // Check Tutor Assignment: includes eligible supporting faculty
  const resTutors = await request('/api/hod/tutor-assignment', ecsHodSession);
  assert.equal(resTutors.status, 200);
  assert.ok(Array.isArray(resTutors.data.eligibleFaculty));
  const hasSupportingTutorOption = resTutors.data.eligibleFaculty.some(f => f.is_supporting_staff === 1);
  assert.ok(hasSupportingTutorOption, 'Supporting faculty present in tutor options');
});

test('4. Faculty Portal: Faculty Double-Booking Prevention', async () => {
  // Re-authenticate faculty session in case previous role changes revoked existing sessions
  sessions.faculty = await login('faculty', 'IEToneFaculty!26');
  const ws = await request('/api/workspace', sessions.faculty);
  assert.equal(ws.status, 200);
  const offerings = ws.data.offerings;
  if (offerings.length >= 1) {
    const off1 = offerings[0];
    const today = '2026-11-25';

    // Log attendance for Period 2 on today
    const resAtt1 = await request(`/api/faculty/teaching/${off1.offering_id}/attendance`, sessions.faculty, 'POST', {
      sessionDate: today,
      startPeriod: 2,
      endPeriod: 2,
      topicCovered: 'Session 1 Topic',
      entries: []
    });

    if (resAtt1.status === 201) {
      // Attempting to record overlapping session in Period 2 for another (or same) class on same date -> 409 conflict
      const resAtt2 = await request(`/api/faculty/teaching/${off1.offering_id}/attendance`, sessions.faculty, 'POST', {
        sessionDate: today,
        startPeriod: 2,
        endPeriod: 2,
        topicCovered: 'Overlapping Session 2 Topic',
        entries: []
      });
      assert.equal(resAtt2.status, 409);
      assert.ok(resAtt2.data.error.includes('logged') || resAtt2.data.error.includes('double-booking'));
    }
  }
});
