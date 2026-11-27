const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-cohort-lifecycle-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(35900 + Math.floor(Math.random() * 400));
let child, base;
const sessions = {};
const state = {};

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
  assert.equal(r.status, 200, `Login failed for ${username}: ${JSON.stringify(r.data)}`);
  const me = await request('/api/me', s);
  assert.equal(me.status, 200);
  s.csrf = me.data.csrfToken;
  s.user = me.data.user;
  return s;
}

before(async () => {
  base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    PORT: String(port),
    DB_PATH: dbPath,
    NODE_ENV: 'test',
    SEED_DEMO: 'true',
    SESSION_SECRET: 'test-cohort-secret-at-least-32-chars-long-abc'
  };

  child = spawn(process.execPath, [path.resolve(__dirname, '../server.js')], {
    cwd: path.resolve(__dirname, '..'),
    env,
    stdio: 'ignore'
  });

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
  sessions.tutor = await login('tutor', 'IEToneTutor!26');
  sessions.student26 = await login('IET26CSE001', 'IEToneStudent!26');
});

after(() => {
  if (child) child.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('1. Day-1 Multi-Year Onboarding with mixed schemes (2019 + 2024) & Pre-Lock S7 Student Setup', async () => {
  const initialBoard = await request('/api/admin/cohorts', sessions.admin);
  assert.equal(initialBoard.status, 200);
  assert.equal(initialBoard.data.onboardingState.initial_onboarding_completed, 0);

  // Create a distinct 2019 Master Scheme for senior cohort (2023-27)
  const schRes = await request('/api/admin/academic-schemes', sessions.admin, 'POST', {
    code: '2019-SCH',
    name: '2019 B.Tech Scheme',
    totalSemesters: 8,
    maxDurationYears: 6,
    totalCredits: 160,
    status: 'ACTIVE'
  });
  assert.equal(schRes.status, 201);
  state.scheme2019Id = schRes.data.id;
  state.scheme2024Id = initialBoard.data.schemes.find(s => s.code !== '2019-SCH').id;

  const csDept = initialBoard.data.departments.find(d => d.code === 'CS');
  const ecDept = initialBoard.data.departments.find(d => d.code === 'EC');
  assert.ok(csDept && ecDept);
  state.csDeptId = csDept.id;
  state.ecDeptId = ecDept.id;

  // Add a curriculum subject under 2019 Scheme for CS S7 and CS S8 so S7->S8 progression has offerings
  const sub7 = await request('/api/admin/curriculum/subject', sessions.admin, 'POST', {
    schemeId: state.scheme2019Id,
    departmentId: csDept.id,
    branchDepartmentId: csDept.id,
    semesterNo: 7,
    code: 'CS19-701',
    title: 'Compiler Design Legacy',
    category: 'PCC',
    credits: 4,
    lectureHours: 3,
    tutorialHours: 1,
    practicalHours: 0
  });
  assert.equal(sub7.status, 201);

  const sub8 = await request('/api/admin/curriculum/subject', sessions.admin, 'POST', {
    schemeId: state.scheme2019Id,
    departmentId: csDept.id,
    branchDepartmentId: csDept.id,
    semesterNo: 8,
    code: 'CS19-801',
    title: 'Distributed Systems Project',
    category: 'PCC',
    credits: 4,
    lectureHours: 3,
    tutorialHours: 0,
    practicalHours: 0
  });
  assert.equal(sub8.status, 201);

  // Onboard 2023-27 (at S7 under 2019 Scheme) & 2024-28 (at S5 under 2024 Scheme) alongside seeded 2025-29 (S3) & 2026-30 (S1)
  const onb = await request('/api/admin/onboarding/cohorts', sessions.admin, 'POST', {
    cohorts: [
      { admissionYear: 2023, currentSemester: 7, schemeId: state.scheme2019Id },
      { admissionYear: 2024, currentSemester: 5, schemeId: state.scheme2024Id }
    ],
    completeOnboardingAfter: false
  });
  assert.equal(onb.status, 201);
  assert.equal(onb.data.created.length, 2);

  const board = onb.data.board;
  state.cohort23 = board.cohorts.find(c => c.cohort_code === '2023-27');
  state.cohort24 = board.cohorts.find(c => c.cohort_code === '2024-28');
  state.cohort25 = board.cohorts.find(c => c.cohort_code === '2025-29');
  state.cohort26 = board.cohorts.find(c => c.cohort_code === '2026-30');
  state.ay26 = board.currentAcademicYear;

  assert.equal(state.cohort23.current_semester, 7);
  assert.equal(state.cohort23.scheme_id, state.scheme2019Id);
  assert.equal(state.cohort24.current_semester, 5);
  assert.equal(state.cohort25.current_semester, 3);
  assert.equal(state.cohort26.current_semester, 1);

  const cs23Branch = state.cohort23.branches.find(b => b.department_id === csDept.id);
  const cs25Branch = state.cohort25.branches.find(b => b.department_id === csDept.id);
  const cs26Branch = state.cohort26.branches.find(b => b.department_id === csDept.id);
  assert.ok(cs23Branch && cs25Branch && cs26Branch);
  state.cs23CgId = cs23Branch.current_class_group_id;
  state.cs25CgId = cs25Branch.current_class_group_id;
  state.cs26CgId = cs26Branch.current_class_group_id;

  // Recruit a dedicated Tutor for CS-2023 S7 so we can onboard S7 students BEFORE locking onboarding
  const s7TutorRec = await request('/api/hod/staff/recruit', sessions.hod, 'POST', {
    name: 'Prof Kavya Menon',
    username: 'kavya_s7_tutor',
    employeeNo: 'EMP-S7-01',
    designation: 'Associate Professor'
  });
  assert.equal(s7TutorRec.status, 201);
  const assignS7Tutor = await request('/api/hod/tutors', sessions.hod, 'POST', {
    classGroupId: state.cs23CgId,
    staffId: s7TutorRec.data.id
  });
  assert.equal(assignS7Tutor.status, 200);
  sessions.tutor23 = await login('kavya_s7_tutor', 'password');

  // While initial_onboarding_completed === 0, onboarding students directly into S7 MUST SUCCEED
  const admGrad = await request('/api/faculty/class/students', sessions.tutor23, 'POST', {
    legalName: 'Aravind S7 Senior',
    registerNumber: 'IET23CS001'
  });
  assert.equal(admGrad.status, 201);
  state.gradStudentId = admGrad.data.studentId;

  const admHold = await request('/api/faculty/class/students', sessions.tutor23, 'POST', {
    legalName: 'Binu S7 Holdback',
    registerNumber: 'IET23CS002'
  });
  assert.equal(admHold.status, 201);
  state.holdbackStudentId = admHold.data.studentId;

  // Also assign a Tutor to CS-2025 S3 (existing seeded cohort at S3)
  const s3TutorRec = await request('/api/hod/staff/recruit', sessions.hod, 'POST', {
    name: 'Prof Nithin Raj',
    username: 'nithin_s3_tutor',
    employeeNo: 'EMP-S3-01',
    designation: 'Assistant Professor'
  });
  assert.equal(s3TutorRec.status, 201);
  const assignS3Tutor = await request('/api/hod/tutors', sessions.hod, 'POST', {
    classGroupId: state.cs25CgId,
    staffId: s3TutorRec.data.id
  });
  assert.equal(assignS3Tutor.status, 200);
  sessions.tutor25 = await login('nithin_s3_tutor', 'password');

  // Assign Arjun Menon (sessions.faculty) to S7 CS19-701 so we can record S7 attendance before locking
  const hodSetup = await request('/api/hod/subjects-setup', sessions.hod, 'GET');
  assert.equal(hodSetup.status, 200);
  const offS7 = hodSetup.data.offerings.find(o => o.class_group_id === state.cs23CgId && o.subject_code === 'CS19-701');
  assert.ok(offS7, 'Expected CS19-701 offering on CS-2023 S7');
  const facList = await request('/api/hod/staff', sessions.hod);
  const arjun = facList.data.staff.find(f => f.employee_no === 'EMP1001' || f.username === 'faculty') || facList.data.staff.find(f => f.legal_name.includes('Arjun'));
  assert.ok(arjun);
  state.arjunStaffId = arjun.id;

  const assignF7 = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: state.cs23CgId,
    schemeSubjectId: offS7.scheme_subject_id,
    staffId: arjun.id
  });
  assert.equal(assignF7.status, 201);
  state.s7OfferingId = offS7.offering_id;

  // Lock Initial Onboarding now!
  const lockRes = await request('/api/admin/onboarding/complete', sessions.admin, 'POST', {});
  assert.equal(lockRes.status, 200);
  assert.equal(lockRes.data.onboardingState.initial_onboarding_completed, 1);
});

test('2. Post-Onboarding Strict Annual Admission Gates & One-S1-Per-AY Enforcement', async () => {
  // Duplicate S1 entry cohort in same AY 2026-27 MUST fail with 409 Conflict
  const dupCohort = await request('/api/admin/cohorts', sessions.admin, 'POST', {
    academicYearId: state.ay26.id,
    schemeId: state.scheme2024Id,
    admissionYear: 2026,
    initialSemester: 1
  });
  assert.equal(dupCohort.status, 409);

  // Direct admission into S7 AFTER onboarding completion MUST FAIL with 403 Forbidden
  const blockS7 = await request('/api/faculty/class/students', sessions.tutor23, 'POST', {
    legalName: 'Blocked S7 Admit',
    registerNumber: 'IET23CS099'
  });
  assert.equal(blockS7.status, 403);

  // S1 Fresh admission into open CS-2026 MUST SUCCEED
  const okS1 = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Fresh S1 Student',
    registerNumber: 'IET26CS801'
  });
  assert.equal(okS1.status, 201);

  // S3 Lateral Entry admission into open CS-2025 MUST SUCCEED and tag category LATERAL
  const okS3 = await request('/api/faculty/class/students', sessions.tutor25, 'POST', {
    legalName: 'Lateral S3 Student',
    registerNumber: 'IET25CSL01',
    entryType: 'lateral'
  });
  assert.equal(okS3.status, 201);
});

test('3. Staggered Cohort Progression (S7->S8 Even), Locked S7 403 Immutability & Simultaneous Odd+Even Teaching', async () => {
  // Transition ONLY 2023-27 from S7 (Odd) -> S8 (Even) within AY 2026-27
  const readyRes = await request(`/api/admin/cohorts/${state.cohort23.id}/readiness`, sessions.admin);
  assert.equal(readyRes.status, 200);
  assert.equal(readyRes.data.nextSemester, 8);
  assert.equal(readyRes.data.needsNewAyForTransition, false);

  const trans23 = await request(`/api/admin/cohorts/${state.cohort23.id}/transition`, sessions.admin, 'POST', {
    reason: 'Senior batch advances to S8 project term'
  });
  assert.equal(trans23.status, 200);
  assert.equal(trans23.data.fromSemester, 7);
  assert.equal(trans23.data.toSemester, 8);

  // Junior cohorts stay completely untouched in Odd semesters!
  const boardAfter = await request('/api/admin/cohorts', sessions.admin);
  assert.equal(boardAfter.data.cohorts.find(c => c.id === state.cohort23.id).current_semester, 8);
  assert.equal(boardAfter.data.cohorts.find(c => c.id === state.cohort26.id).current_semester, 1);
  assert.equal(boardAfter.data.cohorts.find(c => c.id === state.cohort25.id).current_semester, 3);
  assert.equal(boardAfter.data.cohorts.find(c => c.id === state.cohort24.id).current_semester, 5);

  // Archived S7 must reject ALL writes with 403: "This semester has been closed and archived."
  const writeArchivedAtt = await request(`/api/faculty/teaching/${state.s7OfferingId}/attendance`, sessions.faculty, 'POST', {
    sessionDate: new Date().toISOString().slice(0, 10),
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Late Edit Attempt',
    entries: [{ enrollmentId: 1, attendedHours: 1 }]
  });
  assert.equal(writeArchivedAtt.status, 403);
  assert.match(writeArchivedAtt.data.error, /closed and archived/i);

  const writeArchivedMarks = await request(`/api/faculty/teaching/${state.s7OfferingId}/assignments`, sessions.faculty, 'POST', {
    entries: [{ enrollmentId: 1, assignment1: 12 }]
  });
  assert.equal(writeArchivedMarks.status, 403);

  const writeArchivedUnlock = await request('/api/attendance-unlock-requests', sessions.faculty, 'POST', {
    scope: 'regular',
    offeringId: state.s7OfferingId,
    requestType: 'backdated_entry',
    targetDate: '2026-08-05',
    reason: 'Attempt unlock on closed archived S7 semester'
  });
  assert.equal(writeArchivedUnlock.status, 403);

  // Assign Arjun Menon to CS-2023 S8 offering (`CS19-801`) so Arjun simultaneously teaches S1 (Odd) AND S8 (Even) on the same day!
  const hodSetup = await request('/api/hod/subjects-setup', sessions.hod, 'GET');
  const cs23S8CgId = boardAfter.data.cohorts.find(c => c.id === state.cohort23.id).branches.find(b => b.department_id === state.csDeptId).current_class_group_id;
  const offS8 = hodSetup.data.offerings.find(o => o.class_group_id === cs23S8CgId && o.subject_code === 'CS19-801');
  assert.ok(offS8, 'Expected CS19-801 offering on CS-2023 S8');

  const assignS8 = await request('/api/hod/offerings', sessions.hod, 'POST', {
    classGroupId: cs23S8CgId,
    schemeSubjectId: offS8.scheme_subject_id,
    staffId: state.arjunStaffId
  });
  assert.equal(assignS8.status, 201);
  state.s8OfferingId = offS8.offering_id;

  const teachingList = await request('/api/faculty/teaching/subjects', sessions.faculty);
  assert.equal(teachingList.status, 200);
  const items = teachingList.data.items || teachingList.data.subjects || [];
  const activeS1 = items.find(s => s.cohort_code === '2026-30' && s.semester_no === 1 && s.term_type === 'ODD');
  const activeS8 = items.find(s => s.cohort_code === '2023-27' && s.semester_no === 8 && s.term_type === 'EVEN');
  assert.ok(activeS1, 'Faculty must see active S1 ODD cohort offering');
  assert.ok(activeS8, 'Faculty must see simultaneous active S8 EVEN cohort offering');
  state.s1OfferingId = activeS1.offering_id;

  // Fetch rosters & record attendance on BOTH Odd S1 & Even S8 on today's date simultaneously!
  const today = new Date().toISOString().slice(0, 10);
  const roster1 = await request(`/api/classes/${activeS1.class_group_id}/roster`, sessions.faculty);
  const roster8 = await request(`/api/classes/${activeS8.class_group_id}/roster`, sessions.faculty);
  assert.ok(roster1.data.items.length > 0 && roster8.data.items.length > 0);

  const rec1 = await request(`/api/faculty/teaching/${state.s1OfferingId}/attendance`, sessions.faculty, 'POST', {
    sessionDate: today,
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Simultaneous Odd S1 Lecture',
    entries: roster1.data.items.map(r => ({ enrollmentId: r.enrollment_id, attendedHours: 1 }))
  });
  assert.equal(rec1.status, 201);

  const rec8 = await request(`/api/faculty/teaching/${state.s8OfferingId}/attendance`, sessions.faculty, 'POST', {
    sessionDate: today,
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'Simultaneous Even S8 Review',
    entries: roster8.data.items.map(r => ({ enrollmentId: r.enrollment_id, attendedHours: 1 }))
  });
  assert.equal(rec8.status, 201);
});

test('4. Auto-Closing Admission Gates & Strict 1 Odd + 1 Even Cap per Academic Year', async () => {
  // Move 2026-30 from S1 -> S2 (Odd -> Even in 2026-27): S1 Fresh gate must auto-close!
  const trans26 = await request(`/api/admin/cohorts/${state.cohort26.id}/transition`, sessions.admin, 'POST', {
    reason: 'Batch 2026-30 enters S2 Even semester'
  });
  assert.equal(trans26.status, 200);
  assert.equal(trans26.data.toSemester, 2);

  // Tutor cannot admit new students now that cohort is in S2
  const lateS1 = await request('/api/faculty/class/students', sessions.tutor, 'POST', {
    legalName: 'Too Late S1 Admit',
    registerNumber: 'IET26CS999'
  });
  assert.equal(lateS1.status, 403);

  // Admin cannot reopen S1 admission gate once cohort moved to S2
  const reopenS1 = await request(`/api/admin/cohorts/${state.cohort26.id}/admission-gate`, sessions.admin, 'POST', {
    gate: 's1',
    open: true
  });
  assert.equal(reopenS1.status, 400);

  // Attempting S2 -> S3 inside the SAME Academic Year 2026-27 MUST BE BLOCKED (400) by 1 Odd + 1 Even cap!
  const blockedSameAy = await request(`/api/admin/cohorts/${state.cohort26.id}/transition`, sessions.admin, 'POST', {
    targetAcademicYearId: state.ay26.id,
    reason: 'Invalid jump within same AY'
  });
  assert.equal(blockedSameAy.status, 400);
  assert.match(blockedSameAy.data.error, /1 Odd \+ 1 Even|next Academic Year/i);

  // Transition 2025-29 from S3 -> S4: S3 Lateral Entry gate must auto-close!
  const trans25 = await request(`/api/admin/cohorts/${state.cohort25.id}/transition`, sessions.admin, 'POST', {
    reason: 'Batch 2025-29 enters S4 Even'
  });
  assert.equal(trans25.status, 200);
  const lateS3 = await request('/api/faculty/class/students', sessions.tutor25, 'POST', {
    legalName: 'Too Late Lateral',
    registerNumber: 'IET25CSL99',
    entryType: 'lateral'
  });
  assert.equal(lateS3.status, 403);
});

test('5. Staggered S8 Graduation with Year-Back Holdback, Alumni Archive Scoping & Admin Re-Admission', async () => {
  // Attempt transition on S8 cohort MUST fail 400 (must use /graduate)
  const wrongTrans8 = await request(`/api/admin/cohorts/${state.cohort23.id}/transition`, sessions.admin, 'POST', {});
  assert.equal(wrongTrans8.status, 400);

  // Graduate 2023-27 with Binu held back as year_back
  const gradRes = await request(`/api/admin/cohorts/${state.cohort23.id}/graduate`, sessions.admin, 'POST', {
    holdbackStudentIds: [state.holdbackStudentId],
    reason: 'Final B.Tech 2023-27 Graduation'
  });
  assert.equal(gradRes.status, 200);
  assert.equal(gradRes.data.graduatedCount, 1);
  assert.equal(gradRes.data.heldBackCount, 1);

  // Junior cohorts remain untouched & active!
  const board = await request('/api/admin/cohorts', sessions.admin);
  assert.ok(!board.data.cohorts.some(c => c.id === state.cohort23.id));
  assert.equal(board.data.graduatedCohorts.some(c => c.id === state.cohort23.id), true);
  assert.equal(board.data.yearBackStudents.some(y => y.student_id === state.holdbackStudentId), true);

  // Alumni Archive accessible to Admin, Principal, and CS HoD (branch-scoped!)
  const archAdmin = await request('/api/archive/alumni', sessions.admin);
  assert.equal(archAdmin.status, 200);
  assert.ok(archAdmin.data.students.some(s => s.register_number === 'IET23CS001'));

  const archPrin = await request('/api/archive/alumni', sessions.principal);
  assert.equal(archPrin.status, 200);
  assert.ok(archPrin.data.students.some(s => s.register_number === 'IET23CS001'));

  const archHod = await request('/api/archive/alumni', sessions.hod);
  assert.equal(archHod.status, 200);
  assert.ok(archHod.data.students.some(s => s.register_number === 'IET23CS001'));

  // EC HoD should not see CS Alumni or access CS transcript
  const ecHodRec = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: state.ecDeptId,
    name: 'Dr EC HoD Archive Test',
    username: 'ec_hod_arch',
    employeeNo: 'EMP-EC-ARC'
  });
  assert.equal(ecHodRec.status, 201);
  sessions.ecHod = await login('ec_hod_arch', 'password');

  const ecArch = await request('/api/archive/alumni', sessions.ecHod);
  assert.equal(ecArch.status, 200);
  assert.ok(!ecArch.data.students.some(s => s.register_number === 'IET23CS001'));
  const ecForbidden = await request(`/api/archive/alumni/${state.gradStudentId}/transcript`, sessions.ecHod);
  assert.equal(ecForbidden.status, 403);

  // Graduated Alumni student can sign in read-only and view historical S7 & S8 transcripts
  const alumniLogin = await login('IET23CS001', 'password');
  const alumniProf = await request('/api/student/profile', alumniLogin);
  assert.equal(alumniProf.status, 200);
  assert.equal(alumniProf.data.profile.academic_status, 'graduated');

  // Re-Admit held-back Year-Back student Binu into active 2026-30 cohort with mandatory reason
  const failReadmitNoReason = await request('/api/admin/students/re-admission', sessions.admin, 'POST', {
    studentId: state.holdbackStudentId,
    targetCohortId: state.cohort26.id,
    reason: 'No'
  });
  assert.equal(failReadmitNoReason.status, 400);

  const okReadmit = await request('/api/admin/students/re-admission', sessions.admin, 'POST', {
    studentId: state.holdbackStudentId,
    targetCohortId: state.cohort26.id,
    reason: 'University Syndicate Year-Back Re-Entry Order #2027-YB-14'
  });
  assert.equal(okReadmit.status, 200);
  assert.equal(okReadmit.data.targetCohortCode, '2026-30');
});

test('6. New Academic Year Rollover (2027-28) & Student Portal Immutable Archived S1 Inspection', async () => {
  // Open 2027-28 Academic Year
  const newAy = await request('/api/admin/academic-years', sessions.admin, 'POST', {
    code: '2027-28',
    startsOn: '2027-07-01',
    endsOn: '2028-06-30',
    setAsCurrent: true
  });
  assert.equal(newAy.status, 201);
  state.ay27Id = newAy.data.id;

  // Create fresh 2027-31 S1 cohort in 2027-28
  const coh27 = await request('/api/admin/cohorts', sessions.admin, 'POST', {
    academicYearId: state.ay27Id,
    schemeId: state.scheme2024Id,
    initialSemester: 1
  });
  assert.equal(coh27.status, 201);
  assert.equal(coh27.data.cohort.cohort_code, '2027-31');

  // Now 2026-30 CAN transition S2 (Even) -> S3 (Odd) targeting 2027-28!
  const transToS3 = await request(`/api/admin/cohorts/${state.cohort26.id}/transition`, sessions.admin, 'POST', {
    targetAcademicYearId: state.ay27Id,
    reason: 'Advance 2026-30 cohort to S3 in AY 2027-28'
  });
  assert.equal(transToS3.status, 200);
  assert.equal(transToS3.data.toSemester, 3);
  assert.equal(transToS3.data.targetAcademicYearCode, '2027-28');

  // Student IET26CSE001 (now in S3) inspects historical archived S1 records & S1 attendance via ?semester=1 & ?semesterNo=1!
  const stuRecS1 = await request('/api/student/records?semester=1', sessions.student26);
  assert.equal(stuRecS1.status, 200);
  assert.equal(stuRecS1.data.selectedSemester.semester_no, 1);
  assert.equal(stuRecS1.data.selectedSemester.csr_status, 'locked_archived');
  assert.ok(stuRecS1.data.availableSemesters.some(s => s.semester_no === 1 && s.csr_status === 'locked_archived'));

  const stuAttS1 = await request('/api/student/attendance?semesterNo=1', sessions.student26);
  assert.equal(stuAttS1.status, 200);
  assert.equal(stuAttS1.data.selectedSemester.semester_no, 1);
  assert.ok(stuAttS1.data.summary.regularConductedHours >= 1, 'Archived S1 attendance hours must remain preserved');
});
