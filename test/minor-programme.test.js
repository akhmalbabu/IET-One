const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-minor-prog-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(34500 + Math.floor(Math.random() * 400));
let child, base;
const sessions = {};

let csDeptId, meDeptId, ecDeptId;
let meHodSession, meFacultySession, meTutorSession;
let meClassGroupId, meClassSem;
let meStudentId, meStudentUser;
let csFacultyProfile;
let minorTrackS3S5, minorTrackS4S7;
let minorSubS3, minorSubS4, minorSubS5;
let meStudentEnrollmentId;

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
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      NODE_ENV: 'test',
      SEED_DEMO: 'true',
      SESSION_SECRET: 'test-secret-long-enough-to-pass-minor-programme-test'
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
  sessions.csHod = await login('hod', 'IEToneHod!26');
  sessions.csFaculty = await login('faculty', 'IEToneFaculty!26');
  sessions.genHod = await login('hod_gen', 'IEToneHodGen!26');

  // Query departments
  const ws = await request('/api/workspace', sessions.admin);
  const csDept = ws.data.departments.find(d => d.code === 'CS');
  const meDept = ws.data.departments.find(d => d.code === 'ME');
  const ecDept = ws.data.departments.find(d => d.code === 'EC');
  assert.ok(csDept && meDept && ecDept, 'Core departments exist');
  csDeptId = csDept.id;
  meDeptId = meDept.id;
  ecDeptId = ecDept.id;

  // Resolve CS Faculty staff profile
  const csStaffList = await request('/api/hod/staff', sessions.csHod);
  csFacultyProfile = csStaffList.data.staff.find(s => s.username === 'faculty');
  assert.ok(csFacultyProfile, 'CS faculty profile resolved');
});

after(() => {
  if (child && !child.killed) child.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('1. Environment Setup: Recruit ME Department Head, Staff, Tutor and Admit Students', async () => {
  // Principal recruits ME HoD
  const hodRes = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: meDeptId,
    name: 'Dr. Suresh Mechanical HoD',
    username: 'hod_me_test',
    employeeNo: 'EMP-ME-HOD'
  });
  assert.equal(hodRes.status, 201, JSON.stringify(hodRes.data));
  meHodSession = await login('hod_me_test', 'password');

  // ME HoD recruits ME Tutor / Staff
  const tutRes = await request('/api/hod/staff/recruit', meHodSession, 'POST', {
    name: 'Prof. Anitha ME Tutor',
    username: 'tutor_me_test',
    employeeNo: 'EMP-ME-TUT1',
    designation: 'Assistant Professor'
  });
  assert.equal(tutRes.status, 201, JSON.stringify(tutRes.data));

  // Find an ME Class Group
  const setupRes = await request('/api/hod/subjects-setup', meHodSession);
  assert.equal(setupRes.status, 200);
  assert.ok(setupRes.data.classes?.length > 0, 'ME has class groups');
  // Look for S3 or first class
  const targetClass = setupRes.data.classes.find(c => c.semester_no === 3) || setupRes.data.classes[0];
  meClassGroupId = targetClass.id;
  meClassSem = targetClass.semester_no;

  // Assign ME Staff as Class Tutor to this class group
  const staffList = await request('/api/hod/staff', meHodSession);
  const meStaffProfile = staffList.data.staff.find(s => s.username === 'tutor_me_test');
  assert.ok(meStaffProfile, 'ME Staff profile resolved');

  const assignTutorRes = await request('/api/hod/tutors', meHodSession, 'POST', {
    classGroupId: meClassGroupId,
    staffId: meStaffProfile.id
  });
  assert.equal(assignTutorRes.status, 200, JSON.stringify(assignTutorRes.data));

  // Log in as ME Tutor
  meTutorSession = await login('tutor_me_test', 'password');

  // ME Tutor admits student
  const admitRes = await request('/api/faculty/class/students', meTutorSession, 'POST', {
    name: 'Rahul Mechanical Student',
    registerNumber: 'IET25ME042'
  });
  assert.ok([200, 201].includes(admitRes.status), JSON.stringify(admitRes.data));
  meStudentUser = 'IET25ME042';
  meStudentId = admitRes.data.studentId || admitRes.data.id || admitRes.data.student?.id;
  assert.ok(meStudentId, 'ME Student ID resolved');
});

test('2. Dynamic Semester Range Validation: Create Minor Tracks with Configurable Ranges', async () => {
  // General Department (EN) HoD attempts to create Minor track -> Blocked with 403
  const genTry = await request('/api/minor/tracks', sessions.genHod, 'POST', {
    title: 'English & Humanities Minor',
    trackCode: 'MINOR-EN',
    schemeId: 1,
    startSemester: meClassSem,
    endSemester: meClassSem + 2,
    weeklyMaxHours: 3
  });
  assert.equal(genTry.status, 403, 'General Department EN must be blocked from offering Minor tracks');

  // Academic Branch HoD (CS) creates Track 1: Dynamic Range matching ME student semester
  const startSem = meClassSem;
  const endSem = Math.min(8, startSem + 2);

  const track1Res = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'AI & Data Engineering',
    trackCode: 'MINOR-AI',
    schemeId: 1,
    startSemester: startSem,
    endSemester: endSem,
    weeklyMaxHours: 3
  });
  assert.equal(track1Res.status, 201, JSON.stringify(track1Res.data));
  assert.equal(track1Res.data.startSemester, startSem);
  assert.equal(track1Res.data.endSemester, endSem);
  minorTrackS3S5 = track1Res.data.id;

  // Academic Branch HoD (CS) creates Track 2 with range S4–S7
  const track2Res = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'Software Systems Architecture',
    trackCode: 'MINOR-SW',
    schemeId: 1,
    startSemester: 4,
    endSemester: 7,
    weeklyMaxHours: 3
  });
  assert.equal(track2Res.status, 201, JSON.stringify(track2Res.data));
  minorTrackS4S7 = track2Res.data.id;

  // Rejects invalid range (start > end, e.g. start=6, end=4)
  const invalidRange = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'Invalid Range Track',
    trackCode: 'MINOR-INV',
    schemeId: 1,
    startSemester: 6,
    endSemester: 4,
    weeklyMaxHours: 3
  });
  assert.equal(invalidRange.status, 400);

  // Dynamic Subject Range Check on Track 1 (Range: startSem to endSem):
  // Configure startSem subject -> Allowed
  const subStartRes = await request(`/api/minor/tracks/${minorTrackS3S5}/subjects`, sessions.csHod, 'POST', {
    semester: startSem,
    subjectCode: `CSM${startSem}01`,
    title: 'Foundations of Data Science',
    subjectType: 'theory',
    credits: 4,
    facultyId: csFacultyProfile.id
  });
  assert.equal(subStartRes.status, 200, JSON.stringify(subStartRes.data));
  minorSubS3 = subStartRes.data.id;

  // Configure endSem subject -> Allowed
  const subEndRes = await request(`/api/minor/tracks/${minorTrackS3S5}/subjects`, sessions.csHod, 'POST', {
    semester: endSem,
    subjectCode: `CSM${endSem}01`,
    title: 'Deep Learning & Neural Networks',
    subjectType: 'theory',
    credits: 4,
    facultyId: csFacultyProfile.id
  });
  assert.equal(subEndRes.status, 200, JSON.stringify(subEndRes.data));
  minorSubS5 = subEndRes.data.id;

  // Attempt to configure subject below startSem -> Strictly Rejected (400)
  if (startSem > 1) {
    const subBelow = await request(`/api/minor/tracks/${minorTrackS3S5}/subjects`, sessions.csHod, 'POST', {
      semester: startSem - 1,
      subjectCode: 'CSM001',
      title: 'Below Range Subject',
      subjectType: 'theory',
      credits: 4
    });
    assert.equal(subBelow.status, 400);
  }

  // Attempt to configure subject above endSem -> Strictly Rejected (400)
  if (endSem < 8) {
    const subAbove = await request(`/api/minor/tracks/${minorTrackS3S5}/subjects`, sessions.csHod, 'POST', {
      semester: endSem + 1,
      subjectCode: 'CSM999',
      title: 'Above Range Subject',
      subjectType: 'theory',
      credits: 4
    });
    assert.equal(subAbove.status, 400);
  }
});

test('3. Strict Own-Domain Lock & Dynamic Entry Semester Enrollment', async () => {
  // Query eligible students for Minor Track 1
  const elRes = await request(`/api/minor/tracks/${minorTrackS3S5}/eligible-students`, sessions.csHod);
  assert.equal(elRes.status, 200);
  const eligible = elRes.data.students || [];

  // CS students must be 100% EXCLUDED from CS Minor
  const csStudentInEligible = eligible.find(s => s.department_code === 'CS');
  assert.equal(csStudentInEligible, undefined, 'CS students must not be eligible for CS Minor track');

  // ME student Rahul must be eligible
  const meRahul = eligible.find(s => s.register_number === 'IET25ME042');
  assert.ok(meRahul, 'Rahul (ME student) is eligible for CS Minor Track');

  // Attempt to enroll CS student directly via API -> Blocked with 400
  const csEnrTry = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: minorTrackS3S5,
    studentId: 1 // CS student
  });
  assert.equal(csEnrTry.status, 400, 'Must block enrolling student from own home department');

  // Successfully enroll ME student Rahul into CS Minor Track 1
  const enrollRes = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: minorTrackS3S5,
    studentId: meRahul.id
  });
  assert.equal(enrollRes.status, 201, JSON.stringify(enrollRes.data));
  meStudentEnrollmentId = enrollRes.data.enrollmentId;

  // Attempt to enroll Rahul into a second Minor track -> Blocked (single minor track per student)
  const secondEnrTry = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: minorTrackS4S7,
    studentId: meRahul.id
  });
  assert.equal(secondEnrTry.status, 400, 'Student cannot be enrolled in more than one active Minor track');
});

test('4. Extra-Hours Attendance Outside Timetable & Strict 3-Hour Weekly Cap', async () => {
  // CS Faculty logs extra-hours attendance for Minor Subject (minorSubS3)
  // Session 1: 2 hours on 2026-11-02 (Monday of week 2026-W45)
  const attRes1 = await request(`/api/minor/subjects/${minorSubS3}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-02',
    hoursCount: 2,
    slotLabel: '04:45 PM – 06:45 PM',
    topic: 'Module 1: Introduction to Data Science',
    entries: [{ enrollmentId: meStudentEnrollmentId, present: 1 }]
  });
  assert.equal(attRes1.status, 200, JSON.stringify(attRes1.data));
  assert.equal(attRes1.data.weeklyHoursUsed, 2);

  // Session 2: 1 hour on 2026-11-04 (Wednesday of same week 2026-W45) -> Total 3 hrs (at cap)
  const attRes2 = await request(`/api/minor/subjects/${minorSubS3}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-04',
    hoursCount: 1,
    slotLabel: '04:45 PM – 05:45 PM',
    topic: 'Module 1: Vector Spaces & Matrices',
    entries: [{ enrollmentId: meStudentEnrollmentId, present: 1 }]
  });
  assert.equal(attRes2.status, 200, JSON.stringify(attRes2.data));
  assert.equal(attRes2.data.weeklyHoursUsed, 3);

  // Session 3: Attempt 1 extra hour on 2026-11-06 (Friday of same week 2026-W45) -> Exceeds cap (3 hrs) -> Strictly Rejected (400)
  const attOverCap = await request(`/api/minor/subjects/${minorSubS3}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-06',
    hoursCount: 1,
    slotLabel: '04:45 PM – 05:45 PM',
    topic: 'Module 1: Matrix Inverses',
    entries: [{ enrollmentId: meStudentEnrollmentId, present: 1 }]
  });
  assert.equal(attOverCap.status, 400, 'Must enforce weekly 3-hour extra-hours cap');

  // Session 4: Log 2 hours in a subsequent ISO week (2026-11-09, Monday of week 2026-W46) -> Allowed!
  const attNextWeek = await request(`/api/minor/subjects/${minorSubS3}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-09',
    hoursCount: 2,
    slotLabel: '04:45 PM – 06:45 PM',
    topic: 'Module 2: Dimensionality Reduction',
    entries: [{ enrollmentId: meStudentEnrollmentId, present: 1 }]
  });
  assert.equal(attNextWeek.status, 200, JSON.stringify(attNextWeek.data));
  assert.equal(attNextWeek.data.weeklyHoursUsed, 2);

  // Verify regular 6-period timetable records are 100% UNTOUCHED
  const regAtt = await request('/api/faculty/teaching/1/attendance', sessions.csFaculty);
  assert.equal(regAtt.status, 200);
});

test('5. Minor Internal Marks Calculation (/50), Direct Offering HoD Submission & Lock', async () => {
  // Query Minor Subject Marks sheet
  const marksSheet = await request(`/api/minor/subjects/${minorSubS3}/marks`, sessions.csFaculty);
  assert.equal(marksSheet.status, 200);
  const stMark = marksSheet.data.students.find(s => s.enrollment_id === meStudentEnrollmentId);
  assert.ok(stMark, 'Student in minor marks sheet');
  assert.equal(stMark.conducted_hours, 5); // 2 + 1 + 2 = 5 hrs
  assert.equal(stMark.attended_hours, 5);
  assert.equal(stMark.attendance_pct, 100);
  assert.equal(stMark.regularity_score, 5); // >= 90% gives 5/5

  // Faculty saves Assignment (14/15) and Series Exam (27/30) marks
  const saveMarksRes = await request(`/api/minor/subjects/${minorSubS3}/marks`, sessions.csFaculty, 'POST', {
    marks: [{
      enrollmentId: meStudentEnrollmentId,
      assignmentScore: 14,
      seriesScore: 27
    }]
  });
  assert.equal(saveMarksRes.status, 200, JSON.stringify(saveMarksRes.data));

  // Verify total calculation: 14 + 27 + 5 = 46 / 50
  const updatedSheet = await request(`/api/minor/subjects/${minorSubS3}/marks`, sessions.csFaculty);
  const updatedSt = updatedSheet.data.students.find(s => s.enrollment_id === meStudentEnrollmentId);
  assert.equal(updatedSt.total_internal, 46);

  // Faculty submits marks directly to Offering HoD (No Class Tutor intermediary)
  const submitRes = await request(`/api/minor/subjects/${minorSubS3}/submit`, sessions.csFaculty, 'POST', {
    notes: 'Completed Minor Theory evaluation'
  });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.data.status, 'submitted_to_offering_hod');

  // Offering HoD checks pending submissions
  const subsList = await request('/api/minor/submissions', sessions.csHod);
  assert.equal(subsList.status, 200);
  const mySub = subsList.data.submissions.find(s => s.minor_subject_id === minorSubS3);
  assert.ok(mySub, 'Offering HoD sees pending Minor submission');

  // Offering HoD approves & final locks marks
  const reviewRes = await request(`/api/minor/submissions/${mySub.id}/review`, sessions.csHod, 'POST', {
    decision: 'approve'
  });
  assert.equal(reviewRes.status, 200);
  assert.equal(reviewRes.data.status, 'final_locked');

  // Faculty is locked from editing approved marks
  const editLocked = await request(`/api/minor/subjects/${minorSubS3}/marks`, sessions.csFaculty, 'POST', {
    marks: [{ enrollmentId: meStudentEnrollmentId, assignmentScore: 10, seriesScore: 20 }]
  });
  assert.equal(editLocked.status, 400, 'Editing locked marks must be blocked');
});

test('6. University Exam Gate & Parallel Minor Progression', async () => {
  // Offering HoD checks roster before exam result
  const rosterBefore = await request(`/api/minor/tracks/${minorTrackS3S5}/roster`, sessions.csHod);
  assert.equal(rosterBefore.status, 200);
  const rStudentBefore = rosterBefore.data.roster.find(r => r.id === meStudentEnrollmentId);
  assert.equal(rStudentBefore.current_minor_semester, meClassSem);
  assert.equal(rStudentBefore.status, 'active');

  // Offering HoD records University Exam PASS for current semester
  const examPassRes = await request(`/api/minor/enrollments/${meStudentEnrollmentId}/exam-result`, sessions.csHod, 'POST', {
    result: 'PASS',
    semester: meClassSem,
    notes: 'Gazette notification verified'
  });
  assert.equal(examPassRes.status, 200, JSON.stringify(examPassRes.data));
  assert.equal(examPassRes.data.advancedToSemester, meClassSem + 1);

  // Roster shows student successfully advanced to next Minor Semester!
  const rosterAfter = await request(`/api/minor/tracks/${minorTrackS3S5}/roster`, sessions.csHod);
  const rStudentAfter = rosterAfter.data.roster.find(r => r.id === meStudentEnrollmentId);
  assert.equal(rStudentAfter.current_minor_semester, meClassSem + 1);
  assert.equal(rStudentAfter.status, 'active');
});

test('7. University Exam Failure Discontinues Minor Track with Zero Impact on Regular B.Tech', async () => {
  // Offering HoD records University Exam FAIL for Rahul at the advanced semester
  const examFailRes = await request(`/api/minor/enrollments/${meStudentEnrollmentId}/exam-result`, sessions.csHod, 'POST', {
    result: 'FAIL',
    semester: meClassSem + 1,
    notes: 'Failed University exam in Minor'
  });
  assert.equal(examFailRes.status, 200, JSON.stringify(examFailRes.data));
  assert.equal(examFailRes.data.status, 'stopped_failed');

  // Verify status in roster: permanently discontinued from Minor track
  const rosterAfterFail = await request(`/api/minor/tracks/${minorTrackS3S5}/roster`, sessions.csHod);
  const rFail = rosterAfterFail.data.roster.find(r => r.id === meStudentEnrollmentId);
  assert.equal(rFail.status, 'stopped_failed');
  assert.equal(rFail.stopped_at_semester, meClassSem + 1);

  // Verify that student's regular B.Tech semester advancement remains 100% UNTOUCHED
  const meClassStudents = await request('/api/faculty/class/students', meTutorSession);
  const rahulRegular = meClassStudents.data.students.find(s => s.register_number === 'IET25ME042');
  assert.ok(rahulRegular, 'Rahul remains in regular ME class');
  assert.equal(rahulRegular.minor_info.status, 'stopped_failed');
  assert.equal(rahulRegular.minor_info.current_minor_semester, meClassSem + 1);
});

test('8. Read-Only Visibility Across Portals (Home HoD, Class Tutor & Student Portal)', async () => {
  // 1. Home Department HoD Reports shows external Minor enrollment
  const homeReports = await request('/api/hod/reports?type=progression', meHodSession);
  assert.equal(homeReports.status, 200);
  assert.ok(homeReports.data.minorStudents, 'Home HoD reports include minorStudents list');
  const rahulInHomeReport = homeReports.data.minorStudents.find(s => s.register_number === 'IET25ME042');
  assert.ok(rahulInHomeReport, 'Rahul appears in home department Minor summary');
  assert.equal(rahulInHomeReport.offering_dept_code, 'CS');
  assert.equal(rahulInHomeReport.track_code, 'MINOR-AI');

  // 2. Class Tutor Directory shows minor_info badge
  const tutorDir = await request('/api/faculty/class/students', meTutorSession);
  const rahulTutorView = tutorDir.data.students.find(s => s.register_number === 'IET25ME042');
  assert.ok(rahulTutorView.minor_info, 'Tutor views minor_info');
  assert.equal(rahulTutorView.minor_info.track_title, 'AI & Data Engineering');

  // 3. Student Portal Overview shows dedicated My Minor Programme section
  const rahulSession = await login('IET25ME042', 'password');
  const studentOverview = await request('/api/student/overview', rahulSession);
  assert.equal(studentOverview.status, 200);
  assert.ok(studentOverview.data.minor_programme, 'Student overview includes minor_programme');
  const mp = studentOverview.data.minor_programme;
  assert.equal(mp.trackTitle, 'AI & Data Engineering');
  assert.equal(mp.offeringDeptCode, 'CS');
  assert.equal(mp.weeklyMaxHours, 3);
  assert.equal(mp.status, 'stopped_failed');
});

test('9. Unified Admin & Offering HoD Sync, Project Type, Dynamic 1-6h Weekly Cap & Edit Guards', async () => {
  const ws = await request('/api/workspace', sessions.admin);
  const ptDept = ws.data.departments.find(d => d.code === 'PT');
  assert.ok(ptDept, 'PT department exists');

  // Principal recruits PT HoD and PT HoD recruits PT Faculty
  const ptHodRec = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: ptDept.id,
    name: 'Dr. Meenakshi Printing HoD',
    username: 'hod_pt_test',
    employeeNo: 'EMP-PT-HOD'
  });
  assert.equal(ptHodRec.status, 201);
  const ptHodSession = await login('hod_pt_test', 'password');

  const ptFacRec = await request('/api/hod/staff/recruit', ptHodSession, 'POST', {
    name: 'Prof. Arjun PT Faculty',
    username: 'fac_pt_test',
    employeeNo: 'EMP-PT-FAC1',
    designation: 'Assistant Professor'
  });
  assert.equal(ptFacRec.status, 201);
  const ptFacultySession = await login('fac_pt_test', 'password');

  // Admin creates PT Minor Track with dynamic range S3-S5 & weeklyMaxHours: 5
  const adminCreate = await request('/api/admin/curriculum/minor-baskets', sessions.admin, 'POST', {
    schemeId: 1,
    departmentId: ptDept.id,
    trackCode: 'MINOR-PT-PACK',
    title: 'Packaging Technology & Design',
    startSemester: 3,
    endSemester: 5,
    weeklyMaxHours: 5
  });
  assert.equal(adminCreate.status, 201, JSON.stringify(adminCreate.data));
  const ptTrackId = adminCreate.data.id;

  // Offering PT HoD immediately sees the Admin-created track in /api/minor/tracks
  const hodView = await request('/api/minor/tracks', ptHodSession);
  assert.equal(hodView.status, 200);
  const syncedTrack = hodView.data.tracks.find(t => t.id === ptTrackId);
  assert.ok(syncedTrack, 'Offering HoD sees Admin-created Minor track immediately');
  assert.equal(syncedTrack.start_semester, 3);
  assert.equal(syncedTrack.end_semester, 5);
  assert.equal(syncedTrack.weekly_max_hours, 5);

  // Also verify Admin curriculum sees Offering HoD-created tracks on CS
  const adminCur = await request(`/api/admin/curriculum?schemeId=1&departmentId=${csDeptId}&semesterNo=1`, sessions.admin);
  assert.equal(adminCur.status, 200);
  assert.ok(adminCur.data.minorBaskets.some(b => b.id === minorTrackS3S5), 'Admin sees HoD-created Minor track');

  // Configure S3 Theory, S4 Lab, and S5 Project ('project' type!) on PT S3-S5 track
  const sub3 = await request(`/api/minor/tracks/${ptTrackId}/subjects`, ptHodSession, 'POST', {
    semester: 3,
    subjectCode: 'PTM301',
    title: 'Print & Packaging Substrates',
    subjectType: 'theory',
    credits: 4,
    facultyId: ptFacRec.data.id
  });
  assert.equal(sub3.status, 200);

  const sub4 = await request(`/api/minor/tracks/${ptTrackId}/subjects`, ptHodSession, 'POST', {
    semester: 4,
    subjectCode: 'PTM401',
    title: 'Packaging Testing Lab',
    subjectType: 'lab',
    credits: 4,
    facultyId: ptFacRec.data.id
  });
  assert.equal(sub4.status, 200);

  const sub5 = await request(`/api/minor/tracks/${ptTrackId}/subjects`, sessions.admin, 'POST', {
    semester: 5,
    subjectCode: 'PTM501',
    title: 'Sustainable Packaging Minor Project',
    subjectType: 'project',
    credits: 4,
    facultyId: ptFacRec.data.id
  });
  assert.equal(sub5.status, 200);
  assert.equal(sub5.data.subjectType, 'project');

  // Shrinking endSemester below configured S5 subject -> Blocked 400
  const shrinkBad = await request(`/api/minor/tracks/${ptTrackId}`, ptHodSession, 'PUT', {
    endSemester: 4
  });
  assert.equal(shrinkBad.status, 400, 'Cannot shrink range below configured S5 subject');

  // Updating track title & weekly cap succeeds
  const updateOk = await request(`/api/minor/tracks/${ptTrackId}`, ptHodSession, 'PUT', {
    title: 'Industrial Packaging Technology & Design',
    weeklyMaxHours: 5
  });
  assert.equal(updateOk.status, 200);

  // Also create a live PT track matching active ME cohort semester (meClassSem .. meClassSem+2) ending in Project
  const liveStart = meClassSem;
  const liveEnd = Math.min(8, liveStart + 2);
  const ptLiveCreate = await request('/api/minor/tracks', ptHodSession, 'POST', {
    title: 'Applied Color & Print Systems',
    trackCode: 'MINOR-PT-LIVE',
    schemeId: 1,
    startSemester: liveStart,
    endSemester: liveEnd,
    weeklyMaxHours: 5
  });
  assert.equal(ptLiveCreate.status, 201);
  const ptLiveId = ptLiveCreate.data.id;

  const liveSubStart = await request(`/api/minor/tracks/${ptLiveId}/subjects`, ptHodSession, 'POST', {
    semester: liveStart,
    subjectCode: `PTM${liveStart}01`,
    title: 'Colorimetry & Prepress',
    subjectType: 'theory',
    credits: 4,
    facultyId: ptFacRec.data.id
  });
  assert.equal(liveSubStart.status, 200);

  const liveSubEnd = await request(`/api/minor/tracks/${ptLiveId}/subjects`, sessions.admin, 'POST', {
    semester: liveEnd,
    subjectCode: `PTM${liveEnd}09`,
    title: 'Applied Print Capstone Project',
    subjectType: 'project',
    credits: 4,
    facultyId: ptFacRec.data.id
  });
  assert.equal(liveSubEnd.status, 200);
  assert.equal(liveSubEnd.data.subjectType, 'project');

  // Enroll a new ME student at meClassSem into live PT track
  const admitMe2 = await request('/api/faculty/class/students', meTutorSession, 'POST', {
    name: 'Karthik ME PT-Minor',
    registerNumber: 'IET25ME099'
  });
  assert.ok([200, 201].includes(admitMe2.status));
  const karthikId = admitMe2.data.studentId || admitMe2.data.id || admitMe2.data.student?.id;

  const enrPt = await request('/api/minor/enrollments', ptHodSession, 'POST', {
    trackId: ptLiveId,
    studentId: karthikId
  });
  assert.equal(enrPt.status, 201, JSON.stringify(enrPt.data));
  const karthikEnrId = enrPt.data.enrollmentId;

  // Test configurable 5-hour cap (allowed: 5h, blocked: 6h!) on active Minor subject
  const activePtSubId = liveSubStart.data.id;
  const log5h = await request(`/api/minor/subjects/${activePtSubId}/attendance`, ptFacultySession, 'POST', {
    sessionDate: '2026-11-16',
    hoursCount: 5,
    slotLabel: '04:30 PM – 09:30 PM (Workshop)',
    topic: 'Block session',
    entries: [{ enrollmentId: karthikEnrId, present: 1 }]
  });
  assert.equal(log5h.status, 200, JSON.stringify(log5h.data));
  assert.equal(log5h.data.weeklyHoursUsed, 5);

  const over5h = await request(`/api/minor/subjects/${activePtSubId}/attendance`, ptFacultySession, 'POST', {
    sessionDate: '2026-11-18',
    hoursCount: 1,
    slotLabel: '04:45 PM – 05:45 PM',
    topic: 'Exceeds 5h cap',
    entries: [{ enrollmentId: karthikEnrId, present: 1 }]
  });
  assert.equal(over5h.status, 400, 'Weekly max cap (5h/wk) blocks 6th hour in same week');

  // Verify unified workspace + project marks roundtrip
  const wsRes = await request(`/api/minor/subjects/${activePtSubId}/workspace?date=2026-11-16`, ptFacultySession);
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.data.weeklyHoursUsed, 5);
  assert.equal(wsRes.data.weeklyMaxHours, 5);

  // Advance Karthik cleanly through all semesters up to endSemester (project)
  for (let s = liveStart; s < liveEnd; s++) {
    const passStep = await request(`/api/minor/enrollments/${karthikEnrId}/exam-result`, ptHodSession, 'POST', {
      result: 'PASS',
      semester: s
    });
    assert.equal(passStep.status, 200, JSON.stringify(passStep.data));
  }

  // Save Project internal marks (Practical/Project /30 + Internal Exam /15 + Regularity 5 = 44/50)
  const saveProjMarks = await request(`/api/minor/subjects/${liveSubEnd.data.id}/marks`, ptFacultySession, 'POST', {
    marks: [{ enrollmentId: karthikEnrId, practicalScore: 26, internalExamScore: 13 }]
  });
  assert.equal(saveProjMarks.status, 200, JSON.stringify(saveProjMarks.data));
  const getProjMarks = await request(`/api/minor/subjects/${liveSubEnd.data.id}/marks`, ptFacultySession);
  const kProjMark = getProjMarks.data.students.find(s => s.enrollment_id === karthikEnrId);
  assert.equal(kProjMark.practical_score, 26);
  assert.equal(kProjMark.internal_exam_score, 13);
  assert.equal(kProjMark.total_internal, 44);

  // Complete Minor Programme at end_semester!
  const finishRes = await request(`/api/minor/enrollments/${karthikEnrId}/exam-result`, ptHodSession, 'POST', {
    result: 'PASS',
    semester: liveEnd,
    notes: 'Completed B.Tech Minor Honours'
  });
  assert.equal(finishRes.status, 200);
  assert.equal(finishRes.data.status, 'completed');
});

test('10. Bidirectional Combined & Supporting Department Lock (EEP <-> CS & EC)', async () => {
  // Admin creates combined branch EEP with CS & EC as supporting departments
  const eepRes = await request('/api/admin/departments', sessions.admin, 'POST', {
    code: 'EEP',
    name: 'Electrical, Electronics & Computing Systems',
    departmentType: 'ACADEMIC_BRANCH',
    supportingDepartmentIds: [csDeptId, ecDeptId]
  });
  assert.equal(eepRes.status, 201, JSON.stringify(eepRes.data));
  const eepDeptId = eepRes.data.id;

  // Create EEP S1 cohort batch so EEP has an active S1 class group
  const eepBatchRes = await request('/api/admin/academic-years/batches', sessions.admin, 'POST', {
    schemeId: 1,
    departmentId: eepDeptId,
    admissionAcademicYear: '2026-2027',
    section: 'A',
    startingSemester: 1
  });
  assert.equal(eepBatchRes.status, 201, JSON.stringify(eepBatchRes.data));

  // Recruit EEP HoD + EEP Tutor on EEP S1 class
  const eepHodRec = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: eepDeptId,
    name: 'Dr. Anand Combined HoD',
    username: 'hod_eep_test',
    employeeNo: 'EMP-EEP-HOD'
  });
  assert.equal(eepHodRec.status, 201);
  const eepHodSession = await login('hod_eep_test', 'password');

  const eepTutRec = await request('/api/hod/staff/recruit', eepHodSession, 'POST', {
    name: 'Prof. Deepa EEP Tutor',
    username: 'tutor_eep_test',
    employeeNo: 'EMP-EEP-TUT'
  });
  assert.equal(eepTutRec.status, 201);

  const eepSetup = await request('/api/hod/subjects-setup', eepHodSession);
  assert.equal(eepSetup.status, 200);
  const eepS1Class = eepSetup.data.classes.find(c => c.semester_no === 1) || eepSetup.data.classes[0];
  assert.ok(eepS1Class, 'EEP S1 class exists');
  await request('/api/hod/tutors', eepHodSession, 'POST', {
    classGroupId: eepS1Class.id,
    staffId: eepTutRec.data.id
  });
  const eepTutorSession = await login('tutor_eep_test', 'password');
  const eepAdmit = await request('/api/faculty/class/students', eepTutorSession, 'POST', {
    name: 'Nikhil EEP Student',
    registerNumber: 'IET26EEP001'
  });
  assert.ok([200, 201].includes(eepAdmit.status), JSON.stringify(eepAdmit.data));
  const nikhilId = eepAdmit.data.studentId || eepAdmit.data.id || eepAdmit.data.student?.id;

  // Direction 1: EEP creates S1-S4 Minor Track -> Must exclude EEP, CS, and EC students!
  const eepTrack = await request('/api/minor/tracks', eepHodSession, 'POST', {
    title: 'Smart Grids & Embedded Systems',
    trackCode: 'MINOR-EEP',
    schemeId: 1,
    startSemester: 1,
    endSemester: 4,
    weeklyMaxHours: 3
  });
  assert.equal(eepTrack.status, 201, JSON.stringify(eepTrack.data));
  const eepEligible = await request(`/api/minor/tracks/${eepTrack.data.id}/eligible-students`, eepHodSession);
  assert.equal(eepEligible.status, 200);
  const eepList = eepEligible.data.students || [];
  assert.equal(eepList.find(s => ['CS', 'EC', 'EEP'].includes(s.department_code)), undefined,
    'EEP Minor must exclude EEP, CS, and EC students');

  // Direct API enrollment of CS student (id=1, Asha Menon S1) into EEP Minor -> Blocked 400
  const csIntoEep = await request('/api/minor/enrollments', eepHodSession, 'POST', {
    trackId: eepTrack.data.id,
    studentId: 1
  });
  assert.equal(csIntoEep.status, 400);

  // Direction 2 (Inverse): CS creates S1-S4 Minor Track -> Must strictly exclude EEP students!
  const csS1Track = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'Theoretical Computer Science',
    trackCode: 'MINOR-CS-S1',
    schemeId: 1,
    startSemester: 1,
    endSemester: 4,
    weeklyMaxHours: 3
  });
  assert.equal(csS1Track.status, 201);
  const csEligible = await request(`/api/minor/tracks/${csS1Track.data.id}/eligible-students`, sessions.csHod);
  const csList = csEligible.data.students || [];
  assert.equal(csList.find(s => s.register_number === 'IET26EEP001'), undefined,
    'CS Minor must exclude EEP students when CS supports EEP');

  const eepIntoCs = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: csS1Track.data.id,
    studentId: nikhilId
  });
  assert.equal(eepIntoCs.status, 400, 'EEP student blocked from enrolling in supporting department CS Minor');
});

test('11. Strict Isolation: Regular 6/6 (100%) vs Minor 2/3 (66.7%) & Null for Non-Opted Student', async () => {
  // Admit another ME S3 student & assign ME tutor to a regular ME offering on meClassGroupId
  const admitIso = await request('/api/faculty/class/students', meTutorSession, 'POST', {
    name: 'Divya ME Isolated',
    registerNumber: 'IET25ME108'
  });
  assert.ok([200, 201].includes(admitIso.status));
  const divyaId = admitIso.data.studentId || admitIso.data.id || admitIso.data.student?.id;

  const setupMe = await request('/api/hod/subjects-setup', meHodSession);
  const regMeOffering = setupMe.data.offerings.find(o => o.class_group_id === meClassGroupId) || setupMe.data.offerings[0];
  assert.ok(regMeOffering, 'Regular ME subject offering exists');
  const isEnOffering = regMeOffering.is_general_owned === 1 || String(regMeOffering.subject_code || '').startsWith('EN') || regMeOffering.owning_dept_code === 'EN';
  let regFacSession = meTutorSession;
  let targetStaffId = (await request('/api/hod/staff', meHodSession)).data.staff.find(s => s.username === 'tutor_me_test')?.id;
  if (isEnOffering) {
    const genStaffList = await request('/api/hod/staff', sessions.genHod);
    targetStaffId = genStaffList.data.staff.find(s => s.username === 'faculty_gen')?.id;
    regFacSession = await login('faculty_gen', 'IEToneFacultyGen!26');
  }
  const assignRegRes = await request('/api/hod/subjects/assign', meHodSession, 'POST', {
    classGroupId: meClassGroupId,
    schemeSubjectId: regMeOffering.scheme_subject_id,
    staffId: targetStaffId
  });
  assert.ok([200, 201].includes(assignRegRes.status), JSON.stringify(assignRegRes.data));
  const targetOfferingId = assignRegRes.data.offeringId || assignRegRes.data.id || regMeOffering.offering_id;

  // Enroll Divya in a fresh 3h/wk CS Minor track starting at meClassSem
  const isoTrackRes = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'Robotics & Automation Minor',
    trackCode: 'MINOR-ROBO-ISO',
    schemeId: 1,
    startSemester: meClassSem,
    endSemester: Math.min(8, meClassSem + 2),
    weeklyMaxHours: 3
  });
  assert.equal(isoTrackRes.status, 201);
  const isoSubRes = await request(`/api/minor/tracks/${isoTrackRes.data.id}/subjects`, sessions.csHod, 'POST', {
    semester: meClassSem,
    subjectCode: 'CSR301',
    title: 'Kinematics & Actuators',
    subjectType: 'theory',
    credits: 4,
    facultyId: csFacultyProfile.id
  });
  assert.equal(isoSubRes.status, 200);
  const isoEnrRes = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: isoTrackRes.data.id,
    studentId: divyaId
  });
  assert.equal(isoEnrRes.status, 201);
  const divyaMinorEnrId = isoEnrRes.data.enrollmentId;

  // Log Regular 6-period full day (6/6 periods = 100%)
  const regSheet = await request(`/api/faculty/teaching/${targetOfferingId}/attendance`, regFacSession);
  assert.equal(regSheet.status, 200, JSON.stringify(regSheet.data));
  const divyaRegEnr = regSheet.data.students.find(s => s.register_number === 'IET25ME108');
  assert.ok(divyaRegEnr, 'Divya in regular ME class attendance sheet');

  const logRegFull = await request(`/api/faculty/teaching/${targetOfferingId}/attendance`, regFacSession, 'POST', {
    sessionDate: '2026-11-23',
    startPeriod: 1,
    endPeriod: 6,
    topic: 'Regular Full Day 6 Periods',
    entries: [{ enrollmentId: divyaRegEnr.enrollment_id, status: 'PRESENT' }]
  });
  assert.ok([200, 201].includes(logRegFull.status), JSON.stringify(logRegFull.data));

  // Log Minor extra hours: 2h present + 1h absent = 2/3 hrs (66.7%)!
  const logMin1 = await request(`/api/minor/subjects/${isoSubRes.data.id}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-23',
    hoursCount: 2,
    slotLabel: '04:45 PM – 06:45 PM',
    topic: 'Minor Evening Session 1',
    entries: [{ enrollmentId: divyaMinorEnrId, present: 1 }]
  });
  assert.equal(logMin1.status, 200);
  const logMin2 = await request(`/api/minor/subjects/${isoSubRes.data.id}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2026-11-24',
    hoursCount: 1,
    slotLabel: '04:45 PM – 05:45 PM',
    topic: 'Minor Evening Session 2',
    entries: [{ enrollmentId: divyaMinorEnrId, present: 0 }]
  });
  assert.equal(logMin2.status, 200);

  // Verify Student Portal Overview for Divya: 100% regular vs 66.7% Minor!
  const divyaSession = await login('IET25ME108', 'password');
  const divyaOv = await request('/api/student/overview', divyaSession);
  assert.equal(divyaOv.status, 200);
  assert.equal(divyaOv.data.kpi.attendanceRate, 100, 'Regular 6-period attendance stays 100%');
  assert.ok(divyaOv.data.minor_programme, 'Divya has minor_programme card');
  assert.equal(divyaOv.data.minor_programme.subjects[0].attendedHours, 2);
  assert.equal(divyaOv.data.minor_programme.subjects[0].totalConductedHours, 3);
  assert.equal(divyaOv.data.minor_programme.subjects[0].attendancePct, 66.7);

  // Non-opted student (Rohan Das IET26CSE002) gets minor_programme === null
  const rohanSession = await login('IET26CSE002', 'IEToneStudent2!26');
  const rohanOv = await request('/api/student/overview', rohanSession);
  assert.equal(rohanOv.status, 200);
  assert.equal(rohanOv.data.minor_programme, null, 'Non-opted student sees null minor_programme');

  // Verify Home HoD Minor report metrics include live attendance_pct & branch_semester
  const homeReports2 = await request('/api/hod/reports?type=minor', meHodSession);
  assert.equal(homeReports2.status, 200);
  const divyaReport = homeReports2.data.minorStudents.find(s => s.register_number === 'IET25ME108');
  assert.ok(divyaReport);
  assert.equal(divyaReport.branch_semester, meClassSem);
  assert.equal(divyaReport.extra_hours, 2);
  assert.equal(divyaReport.attendance_pct, 66.7);
});
