const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-admin-test-'));
const dbPath = path.join(tmp, 'admin_test.sqlite');
const port = Number(31000 + Math.floor(Math.random() * 800));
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
      SESSION_SECRET: 'test-secret-long-enough-to-pass-admin-local-test'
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
  sessions.admin = await login('admin', 'IEToneAdmin!26');
  sessions.faculty = await login('faculty', 'IEToneFaculty!26');
  sessions.hod = await login('hod', 'IEToneHod!26');
  sessions.tutor = await login('tutor', 'IEToneTutor!26');
});

after(() => {
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

// -------------------------------------------------------------
// SECTION 1: ROUTING & WEBSITE PAGES
// -------------------------------------------------------------
test('Admin Portal 10 sections support direct clean URLs and responsive assets', async () => {
  const adminRoutes = [
    '/portal/admin/overview',
    '/portal/admin/principal-recruiter',
    '/portal/admin/scheme-creation',
    '/portal/admin/departments',
    '/portal/admin/academic-year',
    '/portal/admin/academic-setup',
    '/portal/admin/accounts',
    '/portal/admin/audit',
    '/portal/admin/print-templates',
    '/portal/admin/security'
  ];

  for (const route of adminRoutes) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200, `Route ${route} should return 200`);
    const html = await res.text();
    assert.ok(html.includes('type="module" src="/app.js"'));
    assert.ok(html.includes('/styles.css'));
  }
});

// -------------------------------------------------------------
// SECTION 2: OVERVIEW & READINESS
// -------------------------------------------------------------
test('Admin Overview returns accurate KPIs, Readiness Checklist, and Latest Audit', async () => {
  const res = await request('/api/admin/overview', sessions.admin);
  assert.equal(res.status, 200);

  const { kpis, readiness, latestAudit } = res.data;
  assert.ok(kpis.activeSchemes >= 1, 'Should have at least 1 active scheme');
  assert.ok(kpis.academicBranches >= 6, 'Should have at least 6 academic branches');
  assert.equal(kpis.generalDept.code, 'EN', 'General department code should be EN');
  assert.ok(kpis.totalStaff >= 1, 'Staff accounts should be counted');
  assert.ok(kpis.totalStudents >= 1, 'Students should be counted');

  assert.equal(readiness.activeScheme, true);
  assert.equal(readiness.departmentsReady, true);
  assert.equal(readiness.curriculumMapped, true);
  assert.equal(readiness.principalAppointed, true);
  assert.equal(readiness.allReady, true);

  assert.ok(Array.isArray(latestAudit));
  assert.ok(latestAudit.length <= 5);
});

// -------------------------------------------------------------
// SECTION 3: PRINCIPAL RECRUITER
// -------------------------------------------------------------
test('Principal Recruiter: active principal, history, recruit new, reset password, relieve', async () => {
  // 1. Get active Principal
  const activeRes = await request('/api/admin/principal/active', sessions.admin);
  assert.equal(activeRes.status, 200);
  assert.ok(activeRes.data.activePrincipal, 'Should have an active principal from seed');
  assert.equal(activeRes.data.activePrincipal.username, 'principal');

  // 2. Get history
  const histRes = await request('/api/admin/principal/history', sessions.admin);
  assert.equal(histRes.status, 200);
  assert.ok(histRes.data.history.length >= 1);

  // 3. Reset password of active Principal
  const resetRes = await request('/api/admin/principal/reset-password', sessions.admin, 'POST', {});
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.oneTime, true);
  assert.ok(resetRes.data.temporaryPassword.length >= 12);

  // Sign in with new temporary password
  const newPrinSession = await login('principal', resetRes.data.temporaryPassword);
  assert.ok(newPrinSession.user.roles.some(r => r.role_code === 'PRINCIPAL'));

  // 4. Recruit New Principal
  const newPrincRes = await request('/api/admin/principal/appoint', sessions.admin, 'POST', {
    recruitType: 'NEW',
    name: 'Dr. Elizabeth Thomas',
    username: 'elizabeth_prin',
    email: 'elizabeth@iet.calicut.ac.in',
    employeeNo: 'EMP-PRIN-99',
    notes: 'Recruited via University Search Committee 2026'
  });
  assert.equal(newPrincRes.status, 201, JSON.stringify(newPrincRes.data));
  assert.equal(newPrincRes.data.oneTime, true);
  assert.equal(newPrincRes.data.temporaryPassword, 'password');

  // Verify new Principal can sign in with default password
  const newPrinCheck = await login('elizabeth_prin', 'password');
  assert.equal(newPrinCheck.user.must_change_password, 1);

  // Verify new Principal is now active
  const checkActive = await request('/api/admin/principal/active', sessions.admin);
  assert.equal(checkActive.data.activePrincipal.username, 'elizabeth_prin');
  assert.equal(checkActive.data.activePrincipal.name, 'Dr. Elizabeth Thomas');

  // Verify prior Principal is now marked RELIEVED in history
  const checkHist = await request('/api/admin/principal/history', sessions.admin);
  const relieved = checkHist.data.history.find(h => h.username === 'principal');
  assert.equal(relieved.status, 'RELIEVED');

  // 5. Deactivate active Principal
  const deactRes = await request('/api/admin/principal/deactivate', sessions.admin, 'POST', {});
  assert.equal(deactRes.status, 200);

  const afterDeact = await request('/api/admin/principal/active', sessions.admin);
  assert.equal(afterDeact.data.activePrincipal, null);
});

// -------------------------------------------------------------
// SECTION 4: SCHEME CREATION
// -------------------------------------------------------------
test('Scheme Creation: master scheme setup, validation, status toggle, no hard delete', async () => {
  // 1. Get schemes
  const schemesRes = await request('/api/admin/academic-schemes', sessions.admin);
  assert.equal(schemesRes.status, 200);
  assert.ok(schemesRes.data.schemes.some(s => s.code === '2024' || s.code === 'SCHEME-2024'));

  // 2. Create new scheme
  const createRes = await request('/api/admin/academic-schemes', sessions.admin, 'POST', {
    code: '2028',
    name: '2028 Scheme Regulations',
    totalSemesters: 8,
    maxDurationYears: 6,
    totalCredits: 170,
    activityPointsRegular: 100,
    activityPointsLateral: 75,
    activityCredits: 1,
    status: 'ACTIVE'
  });
  assert.equal(createRes.status, 201, JSON.stringify(createRes.data));
  const newSchemeId = createRes.data.id;

  // 3. Validation: duplicate code
  const dupRes = await request('/api/admin/academic-schemes', sessions.admin, 'POST', {
    code: '2028',
    name: 'Duplicate 2028',
    totalSemesters: 8,
    maxDurationYears: 6,
    totalCredits: 170
  });
  assert.equal(dupRes.status, 400);

  // 4. Update scheme
  const updateRes = await request(`/api/admin/academic-schemes/${newSchemeId}`, sessions.admin, 'PUT', {
    name: '2028 Updated Scheme Regulations',
    totalCredits: 172
  });
  assert.equal(updateRes.status, 200);

  // 5. Toggle Status (Active -> Inactive -> Active)
  const inactRes = await request(`/api/admin/academic-schemes/${newSchemeId}/status`, sessions.admin, 'POST', {
    status: 'INACTIVE'
  });
  assert.equal(inactRes.status, 200);
  assert.equal(inactRes.data.status, 'INACTIVE');

  const actRes = await request(`/api/admin/academic-schemes/${newSchemeId}/status`, sessions.admin, 'POST', {
    status: 'ACTIVE'
  });
  assert.equal(actRes.status, 200);
  assert.equal(actRes.data.status, 'ACTIVE');
});

// -------------------------------------------------------------
// SECTION 5: DEPARTMENT CREATION & SYSTEM PROTECTION
// -------------------------------------------------------------
test('Department Creation: Academic Branch vs General Dept, system protection of General Dept', async () => {
  // 1. Create Academic Branch
  const branchRes = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'IT',
    name: 'Information Technology',
    departmentType: 'ACADEMIC_BRANCH'
  });
  assert.equal(branchRes.status, 201);
  const itDeptId = branchRes.data.id;

  // 2. Attempt to create a SECOND General Department (must be blocked)
  const secondGenRes = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'GEN2',
    name: 'Second General Dept',
    departmentType: 'GENERAL'
  });
  assert.equal(secondGenRes.status, 400, 'Only one General Department allowed');

  // 3. General Department (code EN, is_general = 1) system protection:
  // Attempting to deactivate General Dept MUST be blocked with 403
  const genDept = (await request('/api/admin/overview', sessions.admin)).data.kpis.generalDept;
  assert.ok(genDept && genDept.id);

  const deactGenRes = await request(`/api/admin/departments/${genDept.id}/status`, sessions.admin, 'POST', {
    status: 'INACTIVE'
  });
  assert.equal(deactGenRes.status, 403, 'General Department must NEVER be deactivated');

  // 4. Deactivate and reactivate Academic Branch (IT)
  const deactBranchRes = await request(`/api/admin/departments/${itDeptId}/status`, sessions.admin, 'POST', {
    status: 'INACTIVE'
  });
  assert.equal(deactBranchRes.status, 200);

  const reactBranchRes = await request(`/api/admin/departments/${itDeptId}/status`, sessions.admin, 'POST', {
    status: 'ACTIVE'
  });
  assert.equal(reactBranchRes.status, 200);
});

// -------------------------------------------------------------
// SECTION 5: ACADEMIC YEAR (Department-Based First-Year Generation & Batches)
// -------------------------------------------------------------
test('Academic Year: Department-Based First-Year Generation, General Dept restriction, Tutor-driven progression, Admin Table live reflection', async () => {
  // 1. Fetch Academic Batches
  const batchesRes = await request('/api/admin/academic-years/batches', sessions.admin);
  assert.equal(batchesRes.status, 200);
  const { kpis, items, departments, schemes, academicYears } = batchesRes.data;
  assert.ok(Array.isArray(items));
  assert.ok(kpis.totalBatches >= 1);
  assert.ok(kpis.s1Batches >= 1);
  assert.ok(departments.length >= 6);

  // Strict Academic Branch Filter: General Dept (EN) must NEVER be in eligible departments list
  const hasGeneralDept = departments.some(d => d.code === 'EN' || d.is_general === 1 || d.department_type === 'GENERAL');
  assert.equal(hasGeneralDept, false, 'General Department (EN) must NOT be in eligible departments list for batch generation');

  const activeScheme = schemes[0];
  assert.ok(activeScheme, 'Must have active scheme');

  const ws = (await request('/api/workspace', sessions.admin)).data;
  const genDept = ws.generalDept || ws.departments.find(d => d.code === 'EN');
  const meDept = departments.find(d => d.code === 'ME') || departments[0];

  // 2. Strict Governance Boundary: Reject General Dept batch generation with 400 Bad Request
  const genBatchAttempt = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    departmentId: genDept.id,
    admissionAcademicYear: '2027–2028',
    section: 'A',
    startingSemester: 1
  });
  assert.equal(genBatchAttempt.status, 400, 'Batch generation for General Dept (EN) must be rejected with 400');
  assert.ok(genBatchAttempt.data.error.includes('General Department (EN) does not admit first-year cohorts'));

  // 3. Strict Governance Boundary: Reject manual higher semester batch creation (S2–S8)
  const manualS2Attempt = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    departmentId: meDept.id,
    admissionAcademicYear: '2027–2028',
    section: 'A',
    startingSemester: 2
  });
  assert.equal(manualS2Attempt.status, 400, 'Manual S2 batch creation must be rejected with 400');

  // 4. Strict Validation: Reject invalid academic year format
  const invalidAyAttempt = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    departmentId: meDept.id,
    admissionAcademicYear: 'invalid-year-format',
    section: 'A',
    startingSemester: 1
  });
  assert.equal(invalidAyAttempt.status, 400, 'Invalid academic year format must return 400');

  // 5. Generate First-Year (S1) Batch for Academic Branch (ME)
  const createBatchRes = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    departmentId: meDept.id,
    admissionAcademicYear: '2027–2028',
    section: 'A',
    startingSemester: 1,
    batchCode: 'ME-2027-TEST',
    batchName: 'ME 2027 Test Batch'
  });
  assert.equal(createBatchRes.status, 201);
  assert.ok(createBatchRes.data.batchId);
  const meBatchId = createBatchRes.data.batchId;

  // 6. Duplicate Guard: Attempt to create identical batch must return 409 Conflict
  const dupAttempt = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    departmentId: meDept.id,
    admissionAcademicYear: '2027–2028',
    section: 'A',
    startingSemester: 1
  });
  assert.equal(dupAttempt.status, 409, 'Duplicate batch creation must return 409 Conflict');

  // 7. Bulk Generation: Generate for All Academic Branches
  const bulkRes = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: activeScheme.id,
    admissionAcademicYear: '2028–2029',
    section: 'A',
    startingSemester: 1,
    forAllBranches: true
  });
  assert.equal(bulkRes.status, 201);
  assert.equal(bulkRes.data.bulk, true);
  assert.ok(bulkRes.data.count >= 1);

  // 8. PUT /api/admin/academic-years/batches/:id Governance: Reject Admin manual semester jump
  const adminSemJumpAttempt = await request(`/api/admin/academic-years/batches/${meBatchId}`, sessions.admin, 'PUT', {
    currentSemester: 2
  });
  assert.equal(adminSemJumpAttempt.status, 400, 'Admin manual semester jump must return 400');
  assert.ok(adminSemJumpAttempt.data.error.includes('Admin cannot manually advance semesters'));

  // 9. Update Batch Metadata (Valid Name & Status)
  const updateRes = await request(`/api/admin/academic-years/batches/${meBatchId}`, sessions.admin, 'PUT', {
    batchName: 'ME 2027 Autonomous Batch',
    status: 'ACTIVE'
  });
  assert.equal(updateRes.status, 200);

  // 10. End-to-End Tutor Semester Upgradation & Admin Live Reflection
  // Get Class 1 (CS Semester 1) progression state
  const csBatchBefore = (await request('/api/admin/academic-years/batches', sessions.admin)).data.items.find(b => b.batch_code === 'CS-2026');
  assert.ok(csBatchBefore);
  assert.equal(csBatchBefore.current_semester, 1);

  // Non-tutor faculty attempting cohort upgradation MUST return 403 Forbidden
  const nonTutorAttempt = await request('/api/faculty/class/progression/upgrade-batch', sessions.faculty, 'POST', {
    reason: 'Non-tutor attempt'
  });
  assert.equal(nonTutorAttempt.status, 403, 'Non-tutor faculty cannot execute cohort upgradation');

  // When progression locked by HoD, Class Tutor upgradation MUST return 403 Forbidden
  await request('/api/hod/classes/1/progression-permission', sessions.hod, 'POST', { allowed: false });
  const lockedAttempt = await request('/api/faculty/class/progression/upgrade-batch', sessions.tutor, 'POST', {
    reason: 'Trying while locked'
  });
  assert.equal(lockedAttempt.status, 403, 'Tutor cannot upgrade batch when locked by HoD');

  // HoD unlocks progression for Class Group 1
  const unlockRes = await request('/api/hod/classes/1/progression-permission', sessions.hod, 'POST', { allowed: true });
  assert.equal(unlockRes.status, 200);

  // Assigned Class Tutor executes cohort upgradation (S1 -> S2)
  const upgradeRes = await request('/api/faculty/class/progression/upgrade-batch', sessions.tutor, 'POST', {
    reason: 'Completed S1 term requirements and internal assessments'
  });
  assert.equal(upgradeRes.status, 200);
  assert.equal(upgradeRes.data.upgradedSemester, 2);
  assert.ok(upgradeRes.data.promotedCount >= 1);

  // Verify Admin's Academic Year table reflects S2 LIVE!
  const csBatchAfter = (await request('/api/admin/academic-years/batches', sessions.admin)).data.items.find(b => b.batch_code === 'CS-2026');
  assert.ok(csBatchAfter);
  assert.equal(csBatchAfter.current_semester, 2, 'Admin table must reflect upgraded current_semester live');

  // Verify Audit log records batch generation and upgradation events
  const auditRes = await request('/api/admin/audit?limit=20', sessions.admin);
  const actions = auditRes.data.items.map(a => a.action);
  assert.ok(actions.includes('ACADEMIC_BATCH_GENERATED'));
  assert.ok(actions.includes('SEMESTER_UPGRADATION_EXECUTED'));
});

// -------------------------------------------------------------
// SECTION 6: ACADEMIC SETUP & CURRICULUM WORKSPACE
// -------------------------------------------------------------
test('Academic Setup: Zero Duplication, dynamic EN prefix, Elective single-counted totals, Minor Baskets', async () => {
  const schemes = (await request('/api/admin/academic-schemes', sessions.admin)).data.schemes;
  const scheme2024 = schemes.find(s => s.code === '2024' || s.code === 'SCHEME-2024');
  assert.ok(scheme2024);

  const ws = (await request('/api/workspace', sessions.admin)).data;
  const csDept = ws.departments.find(d => d.code === 'CS');
  const genDept = ws.generalDept || ws.departments.find(d => d.code === 'EN');
  assert.ok(csDept);
  assert.ok(genDept);

  // 1. Fetch Curriculum for CS S1
  const curRes = await request(`/api/admin/curriculum?schemeId=${scheme2024.id}&departmentId=${csDept.id}&semesterNo=1`, sessions.admin);
  assert.equal(curRes.status, 200);
  assert.ok(curRes.data.subjects.length >= 6, 'Pre-seeded S1 subjects');
  assert.equal(curRes.data.totals.totalCredits, 18);

  // 2. Linking restriction: Departmental core courses cannot be linked to General Department
  const csCoreSub = (await request('/api/admin/subjects/search?q=CS24+302', sessions.admin)).data.subjects[0];
  assert.ok(csCoreSub, 'Found CS core subject');
  const badLink = await request('/api/admin/curriculum/link', sessions.admin, 'POST', {
    schemeId: scheme2024.id,
    departmentId: genDept.id,
    semesterNo: 1,
    subjectId: csCoreSub.id
  });
  assert.equal(badLink.status, 400);

  // 3. Duplicate Prevention: Linking same subject twice to same (scheme, dept, sem) MUST return 409
  const dupLink = await request('/api/admin/curriculum/link', sessions.admin, 'POST', {
    schemeId: scheme2024.id,
    departmentId: csDept.id,
    semesterNo: 1,
    subjectId: curRes.data.subjects[0].subject_id
  });
  assert.equal(dupLink.status, 409, 'Duplicate linking must be blocked');

  // 4. Create New Subject with dynamic EN prefix auto-detection to General Dept
  const newSubRes = await request('/api/admin/curriculum/subject', sessions.admin, 'POST', {
    code: 'EN24 201',
    title: 'Advanced Engineering Mathematics',
    departmentId: genDept.id,
    category: 'BSC',
    lectureHours: 3,
    tutorialHours: 1,
    practicalHours: 0,
    credits: 4,
    internalMaxMarks: 50,
    endSemMaxMarks: 100,
    syllabusKind: 'THEORY',
    syllabus: {
      kind: 'THEORY',
      modules: [
        { moduleNo: 1, title: 'Fourier Series', content: 'Periodic functions and Euler formulas' },
        { moduleNo: 2, title: 'Partial Differential Equations', content: 'Wave and heat equations' },
        { moduleNo: 3, title: 'Complex Analysis', content: 'Cauchy-Riemann equations' },
        { moduleNo: 4, title: 'Probability Distributions', content: 'Binomial, Poisson, Normal' },
        { moduleNo: 5, title: 'Numerical Methods', content: 'Newton-Raphson and Runge-Kutta' }
      ]
    },
    schemeId: scheme2024.id,
    branchDepartmentId: csDept.id,
    semesterNo: 2
  });
  assert.equal(newSubRes.status, 201, JSON.stringify(newSubRes.data));

  // Verify it appears in CS S2
  const s2Cur = await request(`/api/admin/curriculum?schemeId=${scheme2024.id}&departmentId=${csDept.id}&semesterNo=2`, sessions.admin);
  assert.ok(s2Cur.data.subjects.some(s => s.subject_code === 'EN24 201'));

  // 5. Unlink subject from S2 (subject remains in catalog)
  const mappedItem = s2Cur.data.subjects.find(s => s.subject_code === 'EN24 201');
  const unlinkRes = await request('/api/admin/curriculum/unlink', sessions.admin, 'POST', {
    mappingId: mappedItem.mapping_id
  });
  assert.equal(unlinkRes.status, 200);

  // Subject is still searchable in catalog
  const searchRes = await request('/api/admin/subjects/search?q=EN24+201', sessions.admin);
  assert.ok(searchRes.data.subjects.some(s => s.code === 'EN24 201'));

  // 6. Elective Slots (S6, S7, S8 only)
  // Attempt on S3 -> Blocked
  const badSlot = await request('/api/admin/curriculum/elective-slots', sessions.admin, 'POST', {
    schemeId: scheme2024.id,
    departmentId: csDept.id,
    semesterNo: 3,
    slotCode: 'PEC_BAD',
    title: 'Invalid Slot in S3'
  });
  assert.equal(badSlot.status, 400);

  // Create Elective Slot on S6 (3 credits)
  const slotRes = await request('/api/admin/curriculum/elective-slots', sessions.admin, 'POST', {
    schemeId: scheme2024.id,
    departmentId: csDept.id,
    semesterNo: 6,
    slotCode: 'OEC I',
    title: 'Open Elective I',
    category: 'OEC',
    credits: 3,
    lectureHours: 3,
    tutorialHours: 0,
    practicalHours: 0
  });
  assert.equal(slotRes.status, 201);
  const slotId = slotRes.data.id;

  // Link Option A and Option B to the slot
  const optSub1 = (await request('/api/admin/subjects/search?q=CS24+301', sessions.admin)).data.subjects[0];
  const optSub2 = (await request('/api/admin/subjects/search?q=CS24+302', sessions.admin)).data.subjects[0];

  assert.equal((await request(`/api/admin/curriculum/elective-slots/${slotId}/options`, sessions.admin, 'POST', {
    optionLetter: 'A',
    subjectId: optSub1.id
  })).status, 201);

  assert.equal((await request(`/api/admin/curriculum/elective-slots/${slotId}/options`, sessions.admin, 'POST', {
    optionLetter: 'B',
    subjectId: optSub2.id
  })).status, 201);

  // Verify Curriculum Totals count the Elective Slot ONCE (3 credits), NOT 3 x 2 = 6!
  const s6Cur = await request(`/api/admin/curriculum?schemeId=${scheme2024.id}&departmentId=${csDept.id}&semesterNo=6`, sessions.admin);
  const slot = s6Cur.data.electiveSlots.find(es => es.id === slotId);
  assert.equal(slot.options.length, 2);
  // Preseeded PEC I (3 credits) + our new OEC I (3 credits) = 6 elective credits counted exactly once each!
  assert.equal(s6Cur.data.totals.totalCredits, 6);

  // 7. Minor Baskets
  const basketRes = await request('/api/admin/curriculum/minor-baskets', sessions.admin, 'POST', {
    schemeId: scheme2024.id,
    departmentId: csDept.id,
    basketCode: 'BASKET_B',
    name: 'Data Engineering & Cloud Minor'
  });
  assert.equal(basketRes.status, 201);
  const basketId = basketRes.data.id;

  // Map minor basket subjects
  assert.equal((await request(`/api/admin/curriculum/minor-baskets/${basketId}/subjects`, sessions.admin, 'POST', {
    slotKind: 'S4_THEORY',
    subjectId: optSub1.id
  })).status, 201);

  assert.equal((await request(`/api/admin/curriculum/minor-baskets/${basketId}/subjects`, sessions.admin, 'POST', {
    slotKind: 'S5_THEORY',
    subjectId: optSub2.id
  })).status, 201);

  // Check minor basket credits
  const curWithBaskets = await request(`/api/admin/curriculum?schemeId=${scheme2024.id}&departmentId=${csDept.id}&semesterNo=1`, sessions.admin);
  const foundBasket = curWithBaskets.data.minorBaskets.find(b => b.id === basketId);
  assert.ok(foundBasket);
  assert.equal(foundBasket.subjects.length, 2);
  assert.equal(foundBasket.totalCredits, 8); // 4 + 4 credits
});

// -------------------------------------------------------------
// SECTION 7: ACCOUNTS DIRECTORY & ROLES
// -------------------------------------------------------------
test('Accounts Directory: filtering, staff account creation, password reset, admin protection', async () => {
  // 1. Get accounts with filters
  const allAcc = await request('/api/admin/accounts?role=All&status=All', sessions.admin);
  assert.equal(allAcc.status, 200);
  assert.ok(allAcc.data.accounts.length >= 6);

  const facultyOnly = await request('/api/admin/accounts?role=Faculty', sessions.admin);
  assert.ok(facultyOnly.data.accounts.every(a => (a.roles || '').includes('FACULTY')));

  // 2. Create staff account
  const newStaffRes = await request('/api/admin/users', sessions.admin, 'POST', {
    name: 'Prof. Ramesh Nair',
    username: 'ramesh_ee',
    employeeNo: 'EMP-EE-04',
    email: 'ramesh@iet.calicut.ac.in',
    departmentId: 1,
    role: 'FACULTY'
  });
  assert.equal(newStaffRes.status, 201);
  assert.equal(newStaffRes.data.oneTime, true);
  const rameshId = newStaffRes.data.id;

  // 3. Reset password for staff account
  const resetRes = await request(`/api/admin/users/${rameshId}/reset-password`, sessions.admin, 'POST', {});
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.oneTime, true);
  assert.ok(resetRes.data.temporaryPassword.length >= 12);

  // 4. Disable and reactivate staff account
  assert.equal((await request(`/api/admin/users/${rameshId}/status`, sessions.admin, 'POST', { status: 'DISABLED' })).status, 200);
  assert.equal((await request(`/api/admin/users/${rameshId}/status`, sessions.admin, 'POST', { status: 'ACTIVE' })).status, 200);

  // 5. Protection: Admin cannot disable own active session
  const disableSelf = await request(`/api/admin/users/${sessions.admin.user.id}/status`, sessions.admin, 'POST', { status: 'DISABLED' });
  assert.equal(disableSelf.status, 409, 'Cannot disable own active session');
});

// -------------------------------------------------------------
// SECTION 8: AUDIT LOGGING
// -------------------------------------------------------------
test('Audit Trail: logs all structural events with before/after diff context', async () => {
  const auditRes = await request('/api/admin/audit?limit=100', sessions.admin);
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.items.length >= 5);

  const actions = auditRes.data.items.map(a => a.action);
  assert.ok(actions.includes('PRINCIPAL_APPOINTED'));
  assert.ok(actions.includes('SCHEME_CREATED'));
  assert.ok(actions.includes('DEPARTMENT_CREATED'));
  assert.ok(actions.includes('SUBJECT_LINKED_TO_CURRICULUM'));
});

// -------------------------------------------------------------
// SECTION 9: SECURITY, SESSIONS & STRICT GOVERNANCE BOUNDARY
// -------------------------------------------------------------
test('Security & Governance: session revoking, policies, RBAC matrix, Admin zero marks/attendance write', async () => {
  // 1. Sessions
  const sessRes = await request('/api/admin/security/sessions', sessions.admin);
  assert.equal(sessRes.status, 200);
  assert.ok(sessRes.data.sessions.some(s => s.isCurrent === true));

  // 2. Security status & RBAC Matrix
  const secStatusRes = await request('/api/admin/security/status', sessions.admin);
  assert.equal(secStatusRes.status, 200);
  const { authPolicies, rbacMatrix } = secStatusRes.data;
  assert.ok(authPolicies.passwordPolicy);
  assert.ok(authPolicies.csrfProtection);

  const adminRole = rbacMatrix.find(r => r.role === 'Institutional Admin');
  assert.ok(adminRole);
  assert.ok(adminRole.marksWrite.includes('PROHIBITED'));
  assert.ok(adminRole.attendanceWrite.includes('PROHIBITED'));

  // 3. Strict Boundary Enforcement: Admin must NEVER be able to write marks or attendance
  const adminMarksAttempt = await request('/api/faculty/batches', sessions.admin, 'POST', {
    offeringId: 1,
    kind: 'MARKS',
    entries: [{ enrollmentId: 1, score: 50 }]
  });
  assert.equal(adminMarksAttempt.status, 403, 'Admin must have ZERO marks write access');

  const adminAttendanceAttempt = await request('/api/faculty/batches', sessions.admin, 'POST', {
    offeringId: 1,
    kind: 'ATTENDANCE',
    entries: [{ enrollmentId: 1, status: 'PRESENT' }]
  });
  assert.equal(adminAttendanceAttempt.status, 403, 'Admin must have ZERO attendance write access');

  const adminHodApproveAttempt = await request('/api/hod/items/1/decision', sessions.admin, 'POST', {
    decision: 'APPROVE'
  });
  assert.equal(adminHodApproveAttempt.status, 403, 'Admin must not approve academic packages');

  // 4. Revoke all other sessions
  const revokeAllRes = await request('/api/admin/security/sessions/revoke-all', sessions.admin, 'POST', {});
  assert.equal(revokeAllRes.status, 200);
});

// -------------------------------------------------------------
// SECTION 10: EDIT & REVOKE CONTROLS, CUSTOM PASSWORDS & GOVERNANCE
// -------------------------------------------------------------
test('Edit & Revoke Controls: Schemes, Departments, Batches, Subjects, Electives, Baskets, Accounts & Passwords', async () => {
  // 1. SCHEME EDIT & REVOKE
  // Create test scheme
  const scCreate = await request('/api/admin/academic-schemes', sessions.admin, 'POST', {
    code: 'SCH-EDIT-2025',
    name: 'Scheme for Edit Testing 2025',
    totalSemesters: 8,
    maxDurationYears: 6,
    totalCredits: 175,
    activityPointsRegular: 100,
    activityPointsLateral: 75,
    activityCredits: 1,
    status: 'ACTIVE'
  });
  assert.equal(scCreate.status, 201);
  const schemeId = scCreate.data.id;

  // Edit scheme details
  const scEdit = await request(`/api/admin/academic-schemes/${schemeId}`, sessions.admin, 'PUT', {
    code: 'SCH-EDIT-2025-V2',
    name: 'Scheme for Edit Testing 2025 (Updated)',
    totalSemesters: 8,
    maxDurationYears: 5,
    totalCredits: 170,
    activityPointsRegular: 110,
    activityPointsLateral: 80,
    activityCredits: 2,
    status: 'ACTIVE'
  });
  assert.equal(scEdit.status, 200);
  assert.equal(scEdit.data.scheme.code, 'SCH-EDIT-2025-V2');

  // Revoke scheme (set to INACTIVE)
  const scRevoke = await request(`/api/admin/academic-schemes/${schemeId}/revoke`, sessions.admin, 'POST', {});
  assert.equal(scRevoke.status, 200);
  assert.equal(scRevoke.data.status, 'INACTIVE');

  // Reactivate scheme
  const scReactivate = await request(`/api/admin/academic-schemes/${schemeId}/status`, sessions.admin, 'POST', { status: 'ACTIVE' });
  assert.equal(scReactivate.status, 200);
  assert.equal(scReactivate.data.status, 'ACTIVE');

  // 2. DEPARTMENT EDIT & REVOKE + SYSTEM PROTECTED GENERAL DEPT
  // Create a new academic branch
  const deptCreate = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'ROBO',
    name: 'Robotics and Automation',
    departmentType: 'ACADEMIC_BRANCH'
  });
  assert.equal(deptCreate.status, 201);
  const deptId = deptCreate.data.id;

  // Edit department
  const deptEdit = await request(`/api/admin/departments/${deptId}`, sessions.admin, 'PUT', {
    code: 'ROBOT',
    name: 'Robotics and Mechatronics',
    departmentType: 'ACADEMIC_BRANCH'
  });
  assert.equal(deptEdit.status, 200);

  // Revoke department
  const deptRevoke = await request(`/api/admin/departments/${deptId}/revoke`, sessions.admin, 'POST', {});
  assert.equal(deptRevoke.status, 200);
  assert.equal(deptRevoke.data.status, 'INACTIVE');

  // Reactivate department
  const deptReactivate = await request(`/api/admin/departments/${deptId}/status`, sessions.admin, 'POST', { status: 'ACTIVE' });
  assert.equal(deptReactivate.status, 200);
  assert.equal(deptReactivate.data.status, 'ACTIVE');

  // General Department EN Protection
  const deptsList = await request('/api/admin/overview', sessions.admin);
  assert.equal(deptsList.status, 200);
  const generalDept = deptsList.data.kpis?.generalDept || (await request('/api/workspace', sessions.admin)).data.departments.find(d => d.code === 'EN');
  assert.ok(generalDept, 'General department EN must exist');

  // Attempting to revoke General Department must return 403
  const genRevokeAttempt = await request(`/api/admin/departments/${generalDept.id}/revoke`, sessions.admin, 'POST', {});
  assert.equal(genRevokeAttempt.status, 403, 'General Department EN cannot be revoked');

  const genStatusAttempt = await request(`/api/admin/departments/${generalDept.id}/status`, sessions.admin, 'POST', { status: 'INACTIVE' });
  assert.equal(genStatusAttempt.status, 403, 'General Department EN cannot be deactivated');

  // 3. ACADEMIC YEAR BATCHES EDIT & REVOKE + SEMESTER UPGRADATION PROTECTION
  // Generate S1 batch
  const batchCreate = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId,
    departmentId: deptId,
    admissionAcademicYear: '2025-26',
    section: 'A',
    batchCode: '2025-29-ROBOT-A',
    batchName: 'B.Tech Robotics 2025-2029 (Sec A)',
    startDate: '2025-07-01',
    startingSemester: 1
  });
  assert.equal(batchCreate.status, 201);
  const batchId = batchCreate.data.batchId;

  // Edit batch metadata
  const batchEdit = await request(`/api/admin/academic-years/batches/${batchId}`, sessions.admin, 'PUT', {
    admissionAcademicYear: '2025-26',
    batchCode: '2025-29-ROBOT-A-REV',
    batchName: 'B.Tech Robotics & Mechatronics 2025-2029 (Sec A)',
    section: 'A',
    startDate: '2025-08-01',
    status: 'ACTIVE'
  });
  assert.equal(batchEdit.status, 200);

  // Strict Governance: Admin CANNOT manually jump semesters
  const manualSemAttempt = await request(`/api/admin/academic-years/batches/${batchId}`, sessions.admin, 'PUT', {
    currentSemester: 2
  });
  assert.equal(manualSemAttempt.status, 400, 'Admin cannot manually advance semesters');
  assert.ok(manualSemAttempt.data.error.includes('Progression review'));

  // Revoke batch (marked INACTIVE non-destructively)
  const batchRevoke = await request(`/api/admin/academic-years/batches/${batchId}/revoke`, sessions.admin, 'POST', {});
  assert.equal(batchRevoke.status, 200);
  assert.equal(batchRevoke.data.status, 'INACTIVE');

  // Reactivate batch
  const batchReactivate = await request(`/api/admin/academic-years/batches/${batchId}/status`, sessions.admin, 'POST', { status: 'ACTIVE' });
  assert.equal(batchReactivate.status, 200);
  assert.equal(batchReactivate.data.status, 'ACTIVE');

  // 4. ACADEMIC SETUP: SUBJECT, ELECTIVES & MINOR BASKETS
  // Create a subject
  const subCreate = await request('/api/admin/curriculum/subject', sessions.admin, 'POST', {
    code: 'ROB25 101',
    title: 'Introduction to Robotics & Actuators',
    category: 'PCC',
    departmentId: deptId,
    lectureHours: 3,
    tutorialHours: 1,
    practicalHours: 0,
    credits: 4,
    internalMaxMarks: 50,
    endSemMaxMarks: 100,
    syllabusKind: 'THEORY',
    schemeId,
    branchDepartmentId: deptId,
    semesterNo: 1
  });
  assert.equal(subCreate.status, 201);
  const testSubId = subCreate.data.subjectId;

  // Edit subject details
  const subEdit = await request(`/api/admin/subjects/${testSubId}`, sessions.admin, 'PUT', {
    code: 'ROB25 101',
    title: 'Advanced Robotics and Sensor Actuation',
    category: 'PCC',
    departmentId: deptId,
    lectureHours: 3,
    tutorialHours: 0,
    practicalHours: 2,
    credits: 4,
    internalMaxMarks: 50,
    endSemMaxMarks: 100
  });
  assert.equal(subEdit.status, 200);

  // Unlink subject from curriculum
  const unlinkRes = await request('/api/admin/curriculum/unlink', sessions.admin, 'POST', {
    schemeId,
    departmentId: deptId,
    semesterNo: 1,
    subjectId: testSubId
  });
  assert.equal(unlinkRes.status, 200);

  // Create & Edit Elective Slot
  const slotCreate = await request('/api/admin/curriculum/elective-slots', sessions.admin, 'POST', {
    schemeId,
    departmentId: deptId,
    semesterNo: 6,
    slotCode: 'PEC I',
    title: 'Professional Elective I (Robotics)',
    category: 'PEC',
    credits: 3,
    lectureHours: 3,
    tutorialHours: 0,
    practicalHours: 0
  });
  assert.equal(slotCreate.status, 201);
  const slotId = slotCreate.data.id;

  const slotEdit = await request(`/api/admin/curriculum/elective-slots/${slotId}`, sessions.admin, 'PUT', {
    slotCode: 'PEC I',
    title: 'Professional Elective I (Advanced Robotics & Vision)',
    category: 'PEC',
    credits: 4,
    lectureHours: 3,
    tutorialHours: 1,
    practicalHours: 0
  });
  assert.equal(slotEdit.status, 200);

  // Create & Edit Minor Basket
  const basketCreate = await request('/api/admin/curriculum/minor-baskets', sessions.admin, 'POST', {
    schemeId,
    departmentId: deptId,
    basketCode: 'BASKET_ROBO',
    name: 'Minor in Robotics Engineering'
  });
  assert.equal(basketCreate.status, 201);
  const basketId = basketCreate.data.id;

  const basketEdit = await request(`/api/admin/curriculum/minor-baskets/${basketId}`, sessions.admin, 'PUT', {
    basketCode: 'BASKET_ROBO_V2',
    name: 'Minor in Intelligent Robotics and Mechatronics'
  });
  assert.equal(basketEdit.status, 200);

  // 5. ACCOUNTS EDIT, ADMIN SELF-PROTECTION & CUSTOM PASSWORD SETTING
  // Create staff user
  const userCreate = await request('/api/admin/users', sessions.admin, 'POST', {
    name: 'Dr. Vivek Sharma',
    username: 'vivek_robo',
    employeeNo: 'EMP-ROBO-01',
    email: 'vivek.sharma@iet.calicut.ac.in',
    departmentId: deptId,
    role: 'FACULTY'
  });
  assert.equal(userCreate.status, 201);
  const vivekUserId = userCreate.data.id;

  // Edit user account (name, username, encrypted email, role, department)
  const userEdit = await request(`/api/admin/users/${vivekUserId}`, sessions.admin, 'PUT', {
    displayName: 'Prof. Dr. Vivek Sharma (HoD)',
    username: 'vivek_sharma_hod',
    email: 'v.sharma@iet.calicut.ac.in',
    role: 'DEPARTMENT_HEAD',
    departmentId: deptId,
    status: 'ACTIVE'
  });
  assert.equal(userEdit.status, 200);
  assert.equal(userEdit.data.user.displayName, 'Prof. Dr. Vivek Sharma (HoD)');
  assert.equal(userEdit.data.user.username, 'vivek_sharma_hod');

  // Verify accounts directory list shows decrypted email
  const accList = await request('/api/admin/accounts?search=vivek', sessions.admin);
  assert.equal(accList.status, 200);
  const vivekAccount = accList.data.accounts.find(a => a.id === vivekUserId);
  assert.ok(vivekAccount);
  assert.equal(vivekAccount.email, 'v.sharma@iet.calicut.ac.in');
  assert.equal(vivekAccount.username, 'vivek_sharma_hod');

  // Admin Self-Protection: Admin cannot demote self or disable own account
  const selfDemoteAttempt = await request(`/api/admin/users/${sessions.admin.user.id}`, sessions.admin, 'PUT', {
    role: 'FACULTY'
  });
  assert.equal(selfDemoteAttempt.status, 400, 'Admin cannot remove own administrator role');

  const selfDisableAttempt = await request(`/api/admin/users/${sessions.admin.user.id}`, sessions.admin, 'PUT', {
    status: 'DISABLED'
  });
  assert.equal(selfDisableAttempt.status, 400, 'Admin cannot disable own account session');

  // Custom Manual Password Setting for Staff User
  const customPassword = 'VivekSecretRobo!2026';
  const setPassRes = await request(`/api/admin/users/${vivekUserId}/reset-password`, sessions.admin, 'POST', {
    password: customPassword,
    mustChangePassword: true
  });
  assert.equal(setPassRes.status, 200);
  assert.equal(setPassRes.data.oneTime, false);
  assert.equal(setPassRes.data.temporaryPassword, customPassword);
  assert.equal(setPassRes.data.mustChangePassword, true);

  // Verify login with new custom password succeeds
  const vivekLogin = await login('vivek_sharma_hod', customPassword);
  assert.ok(vivekLogin.csrf);
  assert.equal(vivekLogin.user.id, vivekUserId);
  assert.equal(vivekLogin.user.name, 'Prof. Dr. Vivek Sharma (HoD)');

  // Verify login with old/wrong password fails
  const wrongLogin = await request('/api/auth/login', {}, 'POST', {
    username: 'vivek_sharma_hod',
    password: 'WrongPassword!123'
  });
  assert.equal(wrongLogin.status, 401);

  // Custom Manual Password Setting for College Principal
  // First ensure an active Principal is appointed (since Section 2 relieved the previous appointment)
  await request('/api/admin/principal/appoint', sessions.admin, 'POST', {
    name: 'Dr. K. S. Radhakrishnan',
    username: 'ks_principal',
    employeeNo: 'EMP-PRIN-02',
    email: 'principal2@iet.calicut.ac.in',
    notes: 'Appointed for custom password testing'
  });

  const principalPass = 'PrincipalExecutive!2026';
  const princPassRes = await request('/api/admin/principal/reset-password', sessions.admin, 'POST', {
    password: principalPass,
    mustChangePassword: true
  });
  assert.equal(princPassRes.status, 200);
  assert.equal(princPassRes.data.temporaryPassword, principalPass);

  // Clean up test entities
  await request(`/api/admin/curriculum/elective-slots/${slotId}`, sessions.admin, 'DELETE');
  await request(`/api/admin/curriculum/minor-baskets/${basketId}`, sessions.admin, 'DELETE');
});

test('Optional Email: Admin account update clears email safely with null encrypted and blind hash', async () => {
  const usersRes = await request('/api/admin/accounts', sessions.admin);
  const staff = (usersRes.data.accounts || []).find(u => u.username === 'ks_principal' || u.username === 'ramesh_ec');
  assert.ok(staff, 'Staff account must exist');

  const clearEmailRes = await request(`/api/admin/users/${staff.id}`, sessions.admin, 'PUT', {
    name: staff.display_name,
    username: staff.username,
    email: '',
    role: staff.assigned_roles?.[0] || 'PRINCIPAL'
  });
  assert.equal(clearEmailRes.status, 200, JSON.stringify(clearEmailRes.data));

  // Verify in SQLite that email is null in users and absent in user_identifiers
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(dbPath);
  const userRow = d.prepare("SELECT email_encrypted, email_hash FROM users WHERE id=?").get(staff.id);
  assert.equal(userRow.email_encrypted, null);
  assert.equal(userRow.email_hash, null);
  const emailIdent = d.prepare("SELECT id FROM user_identifiers WHERE user_id=? AND kind='EMAIL'").get(staff.id);
  assert.equal(emailIdent, undefined);
  d.close();
});
