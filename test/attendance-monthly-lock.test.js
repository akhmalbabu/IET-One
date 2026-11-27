const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-att-lock-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(34900 + Math.floor(Math.random() * 400));
let child, base;
const sessions = {};

let csOfferingId, csClassGroupId, csEnrollmentId;
let hodOfferingId, hodClassGroupId, hodEnrollmentId;
let minorTrackId, minorSubjectId, minorEnrollmentId;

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

async function setClock(isoStr) {
  const res = await request('/api/test/clock', sessions.admin, 'POST', { clock: isoStr });
  assert.equal(res.status, 200, `Set clock failed: ${JSON.stringify(res.data)}`);
  return res.data;
}

async function resetClock() {
  const res = await request('/api/test/clock', sessions.admin, 'POST', { reset: true });
  assert.equal(res.status, 200, `Reset clock failed: ${JSON.stringify(res.data)}`);
  return res.data;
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
      SESSION_SECRET: 'test-secret-long-enough-for-attendance-monthly-lock-test'
    },
    stdio: 'inherit'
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
  sessions.csTutor = await login('tutor', 'IEToneTutor!26');

  // Setup regular CS offering for faculty
  const facWs = await request('/api/faculty/workspace', sessions.csFaculty);
  assert.equal(facWs.status, 200);
  assert.ok(facWs.data.offerings.length > 0, 'Faculty must have assigned offerings');
  const targetOffering = facWs.data.offerings[0];
  csOfferingId = targetOffering.offering_id;
  csClassGroupId = targetOffering.class_group_id;

  const attWs = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty);
  assert.equal(attWs.status, 200);
  assert.ok(attWs.data.students.length > 0, 'Class group must have enrolled students');
  csEnrollmentId = attWs.data.students[0].enrollment_id;

  // Setup HoD self-teaching subject in CS department
  const hodWs = await request('/api/workspace', sessions.csHod);
  assert.equal(hodWs.status, 200);
  const hodOfferings = hodWs.data.offerings || [];
  if (hodOfferings.length > 0) {
    hodOfferingId = hodOfferings[0].offering_id;
    hodClassGroupId = hodOfferings[0].class_group_id;
    const hAtt = await request(`/api/faculty/teaching/${hodOfferingId}/attendance`, sessions.csHod);
    if (hAtt.data?.students?.length > 0) {
      hodEnrollmentId = hAtt.data.students[0].enrollment_id;
    }
  }

  // Setup Minor Track & Subject via CS HoD
  const ws = await request('/api/workspace', sessions.admin);
  const meDept = ws.data.departments.find(d => d.code === 'ME');
  assert.ok(meDept, 'ME department exists');

  // Principal recruits ME HoD
  const hodRes = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: meDept.id,
    name: 'Dr Suresh ME Head',
    username: 'hod_me_att_test',
    employeeNo: 'EMP-ME-ATT-HOD'
  });
  assert.equal(hodRes.status, 201);
  const meHodSession = await login('hod_me_att_test', 'password');

  // ME HoD recruits ME Tutor
  const tutRes = await request('/api/hod/staff/recruit', meHodSession, 'POST', {
    name: 'Prof Anitha ME Tutor',
    username: 'tutor_me_att_test',
    employeeNo: 'EMP-ME-ATT-TUT',
    designation: 'Assistant Professor'
  });
  assert.equal(tutRes.status, 201);

  // Find an ME Class Group
  const setupRes = await request('/api/hod/subjects-setup', meHodSession);
  const targetClass = setupRes.data.classes.find(c => c.semester_no === 3) || setupRes.data.classes[0];
  const staffList = await request('/api/hod/staff', meHodSession);
  const meStaffProfile = staffList.data.staff.find(s => s.username === 'tutor_me_att_test');

  await request('/api/hod/tutors', meHodSession, 'POST', {
    classGroupId: targetClass.id,
    staffId: meStaffProfile.id
  });

  const meTutorSession = await login('tutor_me_att_test', 'password');

  // ME Tutor admits student Rahul
  const admitRes = await request('/api/faculty/class/students', meTutorSession, 'POST', {
    legalName: 'Rahul ME Student',
    registerNumber: 'IET26ME099',
    admissionType: 'REGULAR'
  });
  assert.equal(admitRes.status, 201);
  const admittedStudentId = admitRes.data.studentId;

  // Resolve CS Faculty staff profile for minor assignment
  const csStaffList = await request('/api/hod/staff', sessions.csHod);
  const csFacultyProfile = csStaffList.data.staff.find(s => s.username === 'faculty');
  assert.ok(csFacultyProfile, 'CS Faculty profile resolved');

  // CS HoD creates CS Minor Track
  const minorTrackRes = await request('/api/minor/tracks', sessions.csHod, 'POST', {
    title: 'AI & Robotics Lock Track',
    trackCode: 'AIRLK',
    schemeId: 1,
    startSemester: 1,
    endSemester: 4,
    weeklyMaxHours: 3
  });
  assert.equal(minorTrackRes.status, 201, `Minor track failed: ${JSON.stringify(minorTrackRes.data)}`);
  minorTrackId = minorTrackRes.data.id;

  // Create Minor Subject
  const minorSubRes = await request(`/api/minor/tracks/${minorTrackId}/subjects`, sessions.csHod, 'POST', {
    semester: 1,
    subjectCode: 'CSM101L',
    title: 'Foundations of Deep Learning',
    subjectType: 'theory',
    credits: 4,
    facultyId: csFacultyProfile.id
  });
  assert.equal(minorSubRes.status, 200, `Minor subject failed: ${JSON.stringify(minorSubRes.data)}`);
  minorSubjectId = minorSubRes.data.id;

  // Enroll Rahul into Minor track
  const enrollRes = await request('/api/minor/enrollments', sessions.csHod, 'POST', {
    trackId: minorTrackId,
    studentId: admittedStudentId
  });
  assert.equal(enrollRes.status, 201, `Enroll failed: ${JSON.stringify(enrollRes.data)}`);
  minorEnrollmentId = enrollRes.data.enrollmentId;
});

after(async () => {
  await resetClock().catch(() => {});
  child?.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ============================================================================
// TEST 1: LEAP YEAR FEB 29 ROLLOVER (2028-02-29 vs 2028-03-01)
// ============================================================================
test('1. Leap Year Feb 29 Rollover: Current Month Open -> Rollover Auto-Lock on March 1', async () => {
  // Set server clock to 2028-02-29 23:55:00 IST (Feb 29 is valid leap day in 2028)
  const clockInfo = await setClock('2028-02-29T23:55:00+05:30');
  assert.equal(clockInfo.ist.yearMonth, '2028-02');
  assert.equal(clockInfo.ist.daysInMonth, 29, '2028 February must have 29 days');

  // Verify monthly window info
  const attWs = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty);
  assert.equal(attWs.status, 200);
  assert.equal(attWs.data.monthlyWindow.currentYearMonth, '2028-02');
  assert.equal(attWs.data.monthlyWindow.daysInMonth, 29);

  // Faculty logs attendance session on 2028-02-29
  const createRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-29',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Leap Year Special Module 1',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(createRes.status, 201, `Failed to log session: ${JSON.stringify(createRes.data)}`);
  const leapSessionId = createRes.data.sessionId;

  // Direct edit on same day (2028-02-29) in open month succeeds
  const editRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${leapSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-02-29',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Leap Year Special Module 1 (Edited in Open Window)',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(editRes.status, 200, `Open month edit failed: ${JSON.stringify(editRes.data)}`);

  // ADVANCE SERVER CLOCK TO 2028-03-01 00:01:00 IST (March 1, month rollover)
  const marchClock = await setClock('2028-03-01T00:01:00+05:30');
  assert.equal(marchClock.ist.yearMonth, '2028-03');

  // 1. Direct edit (PUT) on 2028-02-29 session MUST be locked with 403
  const lockedEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${leapSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-02-29',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Unauthorized Closed Month Edit',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(lockedEdit.status, 403, 'Closed month edit must be forbidden with 403');
  assert.ok(lockedEdit.data.error.includes('closed') || lockedEdit.data.error.includes('locked'), 'Error mentions closed month');

  // 2. Direct delete (DELETE) on 2028-02-29 session MUST be blocked with 403
  const lockedDelete = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${leapSessionId}`, sessions.csFaculty, 'DELETE');
  assert.equal(lockedDelete.status, 403, 'Closed month session delete must be blocked with 403');

  // 3. Backdated create (POST) on 2028-02-29 without unlock request MUST be blocked with 403
  const backdatedBlocked = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-29',
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'Unauthorized Backdated Session',
    entries: [{ enrollmentId: csEnrollmentId, periods: [2] }]
  });
  assert.equal(backdatedBlocked.status, 403, 'Backdated create on closed month must be blocked with 403');
});

// ============================================================================
// TEST 2: 30-DAY AND 31-DAY MONTH ROLLOVERS
// ============================================================================
test('2. 30-Day and 31-Day Month Rollovers: Dynamic Month End Bounds & Auto-Lock', async () => {
  // A. 30-Day Month (April 2028)
  await setClock('2028-04-30T23:59:00+05:30');
  const aprInfo = (await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty)).data.monthlyWindow;
  assert.equal(aprInfo.daysInMonth, 30, 'April must have 30 days');

  const aprRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-04-30',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'End of April Session',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(aprRes.status, 201);
  const aprSessionId = aprRes.data.sessionId;

  // Advance to May 1 00:01:00 IST
  await setClock('2028-05-01T00:01:00+05:30');
  const aprEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${aprSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-04-30',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Unauthorized May Edit of April',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(aprEdit.status, 403, 'April session must be locked in May');

  // B. 31-Day Month (October 2028)
  await setClock('2028-10-31T23:59:00+05:30');
  const octInfo = (await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty)).data.monthlyWindow;
  assert.equal(octInfo.daysInMonth, 31, 'October must have 31 days');

  const octRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-10-31',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'End of October Session',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(octRes.status, 201);
  const octSessionId = octRes.data.sessionId;

  // Advance to November 1 00:01:00 IST
  await setClock('2028-11-01T00:01:00+05:30');
  const octEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${octSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-10-31',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Unauthorized November Edit of October',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(octEdit.status, 403, 'October session must be locked in November');
});

// ============================================================================
// TEST 3: FACULTY UNLOCK REQUEST -> HOD APPROVAL -> SINGLE-USE AUTO-RELOCK
// ============================================================================
test('3. Faculty Unlock Request -> HoD Approval -> Single-Use Auto-Relock & Audit Diff', async () => {
  // Current time: 2028-05-01T10:00:00+05:30 (April is closed)
  await setClock('2028-05-01T10:00:00+05:30');

  // First fetch the April session
  const attWs = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty);
  const aprSession = attWs.data.sessions.find(s => s.session_date === '2028-04-30');
  assert.ok(aprSession, 'April 30 session exists in list');
  assert.equal(aprSession.lock_state, 'locked_month_closed');
  assert.equal(aprSession.can_edit, false);
  assert.equal(aprSession.can_request_unlock, true);

  // 1. Faculty submits unlock request
  const unlockReq = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'regular',
    requestType: 'edit_session',
    sessionId: aprSession.id,
    reason: 'Correcting student attendance record due to verified medical certificate'
  });
  assert.equal(unlockReq.status, 201, `Unlock request failed: ${JSON.stringify(unlockReq.data)}`);
  const requestId = unlockReq.data.id;
  assert.equal(unlockReq.data.status, 'pending');
  assert.equal(unlockReq.data.approverRole, 'hod');

  // Submitting duplicate request while pending MUST fail with 409
  const dupReq = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'regular',
    requestType: 'edit_session',
    sessionId: aprSession.id,
    reason: 'Duplicate attempt to request unlock'
  });
  assert.equal(dupReq.status, 409, 'Duplicate unlock request must return 409 Conflict');

  // 2. HoD views unlock requests queue
  const hodQueue = await request('/api/hod/attendance-unlock-requests', sessions.csHod);
  assert.equal(hodQueue.status, 200);
  assert.ok(Array.isArray(hodQueue.data.items));
  const foundInQueue = hodQueue.data.items.find(r => r.id === requestId);
  assert.ok(foundInQueue, 'Request must appear in HoD unlock queue');
  assert.equal(foundInQueue.status, 'pending');

  // 3. HoD approves the request (grants 24-hour single-use window)
  const approveRes = await request(`/api/hod/attendance-unlock-requests/${requestId}/approve`, sessions.csHod, 'POST', {});
  assert.equal(approveRes.status, 200, `Approve failed: ${JSON.stringify(approveRes.data)}`);
  assert.equal(approveRes.data.status, 'approved');
  assert.ok(approveRes.data.expires_at, 'Must return expires_at timestamp');

  // Verify faculty view now shows session as unlocked
  const attWsUnlocked = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty);
  const updatedAprSession = attWsUnlocked.data.sessions.find(s => s.id === aprSession.id);
  assert.equal(updatedAprSession.can_edit, true, 'Session must now be editable (can_edit=true)');
  assert.equal(updatedAprSession.lock_state, 'unlocked_by_approver');

  // 4. Faculty performs the single edit
  const singleEditRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${aprSession.id}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-04-30',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'End of April Session (Authorized Unlocked Edit)',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(singleEditRes.status, 200, `Unlocked edit failed: ${JSON.stringify(singleEditRes.data)}`);

  // 5. ATOMIC AUTO-RELOCK: Second edit attempt MUST fail with 403 (request is consumed)
  const secondEditRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${aprSession.id}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-04-30',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Second Edit Attempt (Should Fail)',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(secondEditRes.status, 403, 'Second edit must be blocked with 403 as unlock is single-use');

  // Check request status in database is now 'consumed'
  const postHodQueue = await request('/api/hod/attendance-unlock-requests', sessions.csHod);
  const consumedReq = postHodQueue.data.items.find(r => r.id === requestId);
  assert.equal(consumedReq.status, 'consumed', 'Request status must be consumed');
  assert.ok(consumedReq.consumed_at, 'consumed_at timestamp must be recorded');
});

// ============================================================================
// TEST 4: 24-HOUR EXPIRATION OF APPROVED UNLOCK REQUEST
// ============================================================================
test('4. 24-Hour Expiration: Unused Approved Request Auto-Expires After 24 Hours', async () => {
  // Server clock at 2028-11-01 10:00:00 IST (October is closed)
  await setClock('2028-11-01T10:00:00+05:30');

  const attWs = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty);
  const octSession = attWs.data.sessions.find(s => s.session_date === '2028-10-31');
  assert.ok(octSession, 'October 31 session found');

  // Faculty requests unlock
  const reqRes = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'regular',
    requestType: 'edit_session',
    sessionId: octSession.id,
    reason: 'Correction needed for university reporting compliance'
  });
  assert.equal(reqRes.status, 201);
  const reqId = reqRes.data.id;

  // HoD approves
  const appRes = await request(`/api/hod/attendance-unlock-requests/${reqId}/approve`, sessions.csHod, 'POST', {});
  assert.equal(appRes.status, 200);

  // ADVANCE SERVER CLOCK BY 24 HOURS AND 5 MINUTES (2028-11-02 10:05:00 IST)
  await setClock('2028-11-02T10:05:00+05:30');

  // Faculty attempts edit -> MUST FAIL with 403 because window expired
  const expiredEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${octSession.id}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-10-31',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Edit Attempt After 24h Window',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(expiredEdit.status, 403, 'Edit after 24-hour expiration must return 403');

  // Verify status in queue transitioned to 'expired'
  const hodCheck = await request('/api/hod/attendance-unlock-requests', sessions.csHod);
  const expiredReq = hodCheck.data.items.find(r => r.id === reqId);
  assert.equal(expiredReq.status, 'expired', 'Request must be marked expired');
});

// ============================================================================
// TEST 5: BACKDATED ENTRY REQUEST FLOW
// ============================================================================
test('5. Backdated Entry Flow: Closed Month Backdated Entry Requires HoD Approval', async () => {
  // Current month: 2028-03-05 11:00:00 IST (February is closed)
  await setClock('2028-03-05T11:00:00+05:30');

  // 1. Direct backdated entry on 2028-02-28 fails with 403
  const directFail = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-28',
    startPeriod: 3,
    endPeriod: 3,
    topicCovered: 'Backdated Special Lecture',
    entries: [{ enrollmentId: csEnrollmentId, periods: [3] }]
  });
  assert.equal(directFail.status, 403, 'Direct backdated creation in closed month must fail with 403');

  // 2. Faculty requests backdated unlock approval
  const backdatedReq = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'regular',
    requestType: 'backdated_entry',
    offeringId: csOfferingId,
    targetDate: '2028-02-28',
    targetStartHour: 3,
    targetEndHour: 3,
    reason: 'Conducting makeup class held on Feb 28 that was missed in attendance portal'
  });
  assert.equal(backdatedReq.status, 201, `Backdated request failed: ${JSON.stringify(backdatedReq.data)}`);
  const reqId = backdatedReq.data.id;

  // 3. HoD approves backdated entry
  const appRes = await request(`/api/hod/attendance-unlock-requests/${reqId}/approve`, sessions.csHod, 'POST', {});
  assert.equal(appRes.status, 200);

  // 4. Faculty creates backdated session on target date 2028-02-28 period 3
  const createRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-28',
    startPeriod: 3,
    endPeriod: 3,
    topicCovered: 'Backdated Special Lecture (Authorized)',
    entries: [{ enrollmentId: csEnrollmentId, periods: [3] }]
  });
  assert.equal(createRes.status, 201, `Authorized backdated create failed: ${JSON.stringify(createRes.data)}`);

  // 5. Single-use: Second backdated session without new request MUST fail with 403
  const secondCreate = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-28',
    startPeriod: 4,
    endPeriod: 4,
    topicCovered: 'Second Unauthorized Backdated Session',
    entries: [{ enrollmentId: csEnrollmentId, periods: [4] }]
  });
  assert.equal(secondCreate.status, 403, 'Second backdated session must fail with 403');
});

// ============================================================================
// TEST 6: ZERO SELF-APPROVAL ESCALATION (HOD SELF-TEACHING -> PRINCIPAL)
// ============================================================================
test('6. Zero Self-Approval Escalation: HoD Self-Teaching Unlock Escalates to Principal', async () => {
  // HoD assigns themselves (staffId: 2, Dr Anand Nair) to teach CS Offering 1
  const assignSelfRes = await request('/api/hod/offerings', sessions.csHod, 'POST', {
    classGroupId: 1,
    schemeSubjectId: 1,
    staffId: 2
  });
  assert.ok([200, 201].includes(assignSelfRes.status), `HoD self-assign failed: ${JSON.stringify(assignSelfRes.data)}`);

  // Set clock to 2028-04-15 10:00:00 IST (April is open, log session on 2028-04-15)
  await setClock('2028-04-15T10:00:00+05:30');
  const sessRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csHod, 'POST', {
    sessionDate: '2028-04-15',
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'HoD Advanced Seminar',
    entries: [{ enrollmentId: csEnrollmentId, periods: [2] }]
  });
  assert.equal(sessRes.status, 201, `HoD log attendance failed: ${JSON.stringify(sessRes.data)}`);
  const hodSessionId = sessRes.data.sessionId;

  // Advance clock to May 1 (April is now closed)
  await setClock('2028-05-01T10:00:00+05:30');

  // HoD attempts direct edit on April 15 session -> blocked with 403
  const directEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${hodSessionId}`, sessions.csHod, 'PUT', {
    sessionDate: '2028-04-15',
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'Unauthorized HoD Edit',
    entries: [{ enrollmentId: csEnrollmentId, periods: [2] }]
  });
  assert.equal(directEdit.status, 403);

  // HoD submits unlock request for this session
  const reqRes = await request('/api/attendance-unlock-requests', sessions.csHod, 'POST', {
    scope: 'regular',
    requestType: 'edit_session',
    sessionId: hodSessionId,
    reason: 'HoD correcting seminar attendance for student record'
  });
  assert.equal(reqRes.status, 201, `HoD request unlock failed: ${JSON.stringify(reqRes.data)}`);
  const hodReqId = reqRes.data.id;

  // STRICT ZERO SELF-APPROVAL: approver_role must be 'principal', approver_department_id must be null
  assert.equal(reqRes.data.approverRole, 'principal', 'HoD self-teaching request MUST route to principal');

  // HoD queue MUST NOT include this request
  const hodQueue = await request('/api/hod/attendance-unlock-requests', sessions.csHod);
  const foundInHod = (hodQueue.data.items || hodQueue.data.requests || []).find(r => r.id === hodReqId);
  assert.equal(foundInHod, undefined, 'HoD queue must not contain self-escalated request');

  // HoD self-approval attempt MUST return 403
  const selfApprove = await request(`/api/hod/attendance-unlock-requests/${hodReqId}/approve`, sessions.csHod, 'POST', {});
  assert.equal(selfApprove.status, 403, 'HoD self-approval must be forbidden with 403');

  // Principal queue MUST include this escalated request
  const princQueue = await request('/api/principal/attendance-unlock-requests', sessions.principal);
  assert.equal(princQueue.status, 200);
  const foundInPrinc = (princQueue.data.items || princQueue.data.requests || []).find(r => r.id === hodReqId);
  assert.ok(foundInPrinc, 'Principal queue must include escalated HoD request');

  // Principal approves the request
  const princApprove = await request(`/api/principal/attendance-unlock-requests/${hodReqId}/approve`, sessions.principal, 'POST', {});
  assert.equal(princApprove.status, 200, `Principal approve failed: ${JSON.stringify(princApprove.data)}`);

  // HoD now edits the session successfully
  const hodSuccessEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${hodSessionId}`, sessions.csHod, 'PUT', {
    sessionDate: '2028-04-15',
    startPeriod: 2,
    endPeriod: 2,
    topicCovered: 'HoD Advanced Seminar (Approved by Principal)',
    entries: [{ enrollmentId: csEnrollmentId, periods: [2] }]
  });
  assert.equal(hodSuccessEdit.status, 200, 'HoD authorized edit must succeed');

  // Re-assign csFaculty back to Offering 1 for subsequent tests
  const csStaffList = await request('/api/hod/staff', sessions.csHod);
  const facStaff = csStaffList.data.staff.find(s => s.username === 'faculty');
  assert.ok(facStaff, 'csFaculty staff profile found');
  await request('/api/hod/offerings', sessions.csHod, 'POST', {
    classGroupId: 1,
    schemeSubjectId: 1,
    staffId: facStaff.id
  });
});

// ============================================================================
// TEST 7: MINOR EXTRA-HOURS ATTENDANCE LOCK & UNLOCK
// ============================================================================
test('7. Minor Extra-Hours Attendance Lock & Unlock: Evening Sessions Monthly Lock', async () => {
  // Set clock to 2028-02-28 18:30:00 IST (February open, log Minor evening session)
  await setClock('2028-02-28T18:30:00+05:30');

  const minorCreate = await request(`/api/minor/subjects/${minorSubjectId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-02-28',
    hoursCount: 2,
    timeSlot: '05:00 PM – 07:00 PM',
    topicCovered: 'Neural Networks & Backpropagation',
    entries: [{ enrollmentId: minorEnrollmentId, status: 'PRESENT' }]
  });
  assert.ok([200, 201].includes(minorCreate.status), `Minor attendance log failed: ${JSON.stringify(minorCreate.data)}`);
  const minorSessionId = minorCreate.data.sessionId;

  // Advance clock to March 1 (February is closed)
  await setClock('2028-03-01T10:00:00+05:30');

  // Direct edit on Minor session MUST be blocked with 403
  const minorLockedEdit = await request(`/api/minor/subjects/${minorSubjectId}/attendance/${minorSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-02-28',
    hoursCount: 2,
    topicCovered: 'Unauthorized Minor Edit in Closed Month',
    entries: [{ enrollmentId: minorEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(minorLockedEdit.status, 403, 'Closed month Minor edit must return 403');

  // Faculty requests unlock for Minor session
  const minorReq = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'minor',
    requestType: 'edit_session',
    sessionId: minorSessionId,
    reason: 'Updating student attendance status after lab log verification'
  });
  assert.equal(minorReq.status, 201);
  const minorReqId = minorReq.data.id;

  // Offering Department HoD approves Minor unlock request
  const hodApproveMinor = await request(`/api/hod/attendance-unlock-requests/${minorReqId}/approve`, sessions.csHod, 'POST', {});
  assert.equal(hodApproveMinor.status, 200);

  // Faculty edits Minor session -> succeeds
  const minorEditOk = await request(`/api/minor/subjects/${minorSubjectId}/attendance/${minorSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-02-28',
    hoursCount: 2,
    topicCovered: 'Neural Networks & Backpropagation (Authorized Unlocked Edit)',
    entries: [{ enrollmentId: minorEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(minorEditOk.status, 200, 'Minor authorized edit must succeed');

  // Single-use: Second edit MUST fail with 403
  const minorSecondEdit = await request(`/api/minor/subjects/${minorSubjectId}/attendance/${minorSessionId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-02-28',
    hoursCount: 2,
    topicCovered: 'Second Minor Edit (Should Fail)',
    entries: [{ enrollmentId: minorEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(minorSecondEdit.status, 403, 'Second Minor edit must fail with 403');
});

// ============================================================================
// TEST 8: FINAL & LOCKED PRECEDENCE
// ============================================================================
test('8. Final & Locked Precedence: Submitting to Tutor/HoD Overrides Open Window', async () => {
  // Set clock to 2028-06-10 10:00:00 IST (June is current open month)
  await setClock('2028-06-10T10:00:00+05:30');

  // Log session in current month
  const sessRes = await request(`/api/faculty/teaching/${csOfferingId}/attendance`, sessions.csFaculty, 'POST', {
    sessionDate: '2028-06-10',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'June Final Lecture',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(sessRes.status, 201);
  const sessId = sessRes.data.sessionId;

  // Submit batch to Tutor
  const subRes = await request(`/api/faculty/teaching/${csOfferingId}/submit`, sessions.csFaculty, 'POST', {});
  assert.equal(subRes.status, 200);

  // Attempt edit on submitted batch even in current open month MUST fail with 403
  const blockedEdit = await request(`/api/faculty/teaching/${csOfferingId}/attendance/${sessId}`, sessions.csFaculty, 'PUT', {
    sessionDate: '2028-06-10',
    startPeriod: 1,
    endPeriod: 1,
    topicCovered: 'Edit on Submitted Batch',
    entries: [{ enrollmentId: csEnrollmentId, periods: [1] }]
  });
  assert.equal(blockedEdit.status, 403, 'Editing a submitted batch must be forbidden');

  // Attempting to request unlock for current month session MUST return 400
  const reqFail = await request('/api/attendance-unlock-requests', sessions.csFaculty, 'POST', {
    scope: 'regular',
    requestType: 'edit_session',
    sessionId: sessId,
    reason: 'Trying to unlock current month submitted session'
  });
  assert.equal(reqFail.status, 400, 'Requesting unlock for submitted/open month must fail with 400');

  // Reset test clock
  await resetClock();
});
