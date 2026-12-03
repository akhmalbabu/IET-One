const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-service-subjects-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(34000 + Math.floor(Math.random() * 800));
let child, base;
const sessions = {};

let csDeptId, meDeptId;
let meClassGroupId, meSchemeSubjectId, meOfferingId;
let staffRequestId;
let csFaculty1Profile, csFaculty2Profile;
let meStudentId, meEnrollmentId;

async function request(url, session, method = 'GET', body) {
  const h = {};
  if (session?.cookie) h.cookie = session.cookie;
  if (session?.csrf) h['x-csrf-token'] = session.csrf;
  if (body !== undefined) {
    h['content-type'] = 'application/json';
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
      SESSION_SECRET: 'test-secret-long-enough-to-pass-service-subjects-test'
    },
    stdio: 'ignore'
  });
  base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) { ready = true; break; }
    } catch { }
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ready, 'Server failed to start');

  sessions.admin = await login('admin', 'IEToneAdmin!26');
  sessions.principal = await login('principal', 'IETonePrincipal!26');
  sessions.csHod = await login('hod', 'IEToneHod!26');
  sessions.csFaculty1 = await login('faculty', 'IEToneFaculty!26');
  sessions.csFaculty2 = await login('faculty_cs2', 'IEToneFacultyCs2!26');
  sessions.csTutor = await login('tutor', 'IEToneTutor!26');
  sessions.genHod = await login('hod_gen', 'IEToneHodGen!26');

  const csStaffList = await request('/api/hod/staff', sessions.csHod);
  csFaculty1Profile = csStaffList.data.staff.find(s => s.username === 'faculty');
  csFaculty2Profile = csStaffList.data.staff.find(s => s.username === 'faculty_cs2');
  assert.ok(csFaculty1Profile, 'CS faculty 1 profile resolved');
  assert.ok(csFaculty2Profile, 'CS faculty 2 profile resolved');
});

after(() => {
  if (child && !child.killed) child.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
});

test('1. Environment Setup: Recruit ME HoD, Staff, Tutor and Admit Student', async () => {
  const ws = await request('/api/workspace', sessions.admin);
  assert.equal(ws.status, 200);
  const csDept = ws.data.departments.find(d => d.code === 'CS');
  const meDept = ws.data.departments.find(d => d.code === 'ME');
  assert.ok(csDept, 'CS department exists');
  assert.ok(meDept, 'ME department exists');
  csDeptId = csDept.id;
  meDeptId = meDept.id;

  // Principal recruits ME HoD
  const resHodMe = await request('/api/principal/hods/recruit', sessions.principal, 'POST', {
    departmentId: meDeptId,
    name: 'Dr Rajesh ME',
    username: 'hod_me',
    employeeNo: 'EMP-ME001'
  });
  assert.equal(resHodMe.status, 201, `ME HoD creation failed: ${JSON.stringify(resHodMe.data)}`);

  // Log in as ME HoD (default password 'password')
  sessions.meHod = await login('hod_me', 'password');
  assert.ok(sessions.meHod.user, 'ME HoD logged in successfully');

  // ME HoD recruits ME Tutor / Staff
  const resStaffMe = await request('/api/hod/staff/recruit', sessions.meHod, 'POST', {
    name: 'Prof Suresh ME',
    username: 'tutor_me',
    employeeNo: 'EMP-MET01',
    designation: 'Assistant Professor'
  });
  assert.equal(resStaffMe.status, 201, `ME Staff creation failed: ${JSON.stringify(resStaffMe.data)}`);

  // Find an ME Class Group and Subject from offerings
  const setupRes = await request('/api/hod/subjects-setup', sessions.meHod);
  assert.equal(setupRes.status, 200);
  assert.ok(Array.isArray(setupRes.data.classes), 'Classes array exists');
  assert.ok(setupRes.data.classes.length > 0, 'ME has at least one class');
  assert.ok(Array.isArray(setupRes.data.offerings), 'Offerings array exists');
  assert.ok(setupRes.data.offerings.length > 0, 'ME has configured offerings');
  assert.ok(Array.isArray(setupRes.data.academicDepartments), 'Academic departments returned');

  const targetOffering = setupRes.data.offerings[0];
  meClassGroupId = targetOffering.class_group_id;
  meSchemeSubjectId = targetOffering.scheme_subject_id;
  assert.ok(meClassGroupId && meSchemeSubjectId, 'Resolved class group and scheme subject IDs');

  // Assign ME Staff as Class Tutor to this class group
  const staffList = await request('/api/hod/staff', sessions.meHod);
  const meStaffProfile = staffList.data.staff.find(s => s.username === 'tutor_me');
  assert.ok(meStaffProfile, 'ME Staff profile found');

  const tutorAssign = await request('/api/hod/tutors', sessions.meHod, 'POST', {
    classGroupId: meClassGroupId,
    staffId: meStaffProfile.id
  });
  assert.equal(tutorAssign.status, 200, `Tutor assignment failed: ${JSON.stringify(tutorAssign.data)}`);

  // Log in as ME Tutor
  sessions.meTutor = await login('tutor_me', 'password');
  assert.ok(sessions.meTutor.user, 'ME Tutor logged in successfully');

  // ME Tutor admits a student to the ME class
  const admitRes = await request('/api/faculty/class/students', sessions.meTutor, 'POST', {
    name: 'Anil Kumar ME',
    registerNumber: 'IET26ME001'
  });
  assert.ok([200, 201].includes(admitRes.status), `Student admission failed: ${JSON.stringify(admitRes.data)}`);
  meStudentId = admitRes.data.studentId || admitRes.data.student?.id || admitRes.data.id;
  meEnrollmentId = admitRes.data.enrollmentId;
  assert.ok(meStudentId, 'Admitted student ID resolved');
  assert.ok(meEnrollmentId, 'Admitted enrollment ID resolved');
});

test('2. Direct Assignment Restriction: Cannot directly assign external academic faculty', async () => {
  // ME HoD attempts to directly assign CS faculty to ME subject offering -> 400
  const directAssignRes = await request('/api/hod/offerings', sessions.meHod, 'POST', {
    classGroupId: meClassGroupId,
    schemeSubjectId: meSchemeSubjectId,
    staffId: csFaculty1Profile.id,
    servicingDepartmentId: csDeptId
  });
  assert.equal(directAssignRes.status, 400, 'Direct assignment of external faculty was not blocked');
  assert.ok(directAssignRes.data.error.includes('academic departments') || directAssignRes.data.error.includes('cannot be assigned'));
});

test('3. Requesting HoD: Create Service Subject Staff Request to CS Department', async () => {
  // ME HoD submits staff allotment request targeting CS department
  const reqRes = await request('/api/hod/staff-requests', sessions.meHod, 'POST', {
    classGroupId: meClassGroupId,
    schemeSubjectId: meSchemeSubjectId,
    servicingDepartmentId: csDeptId,
    requestNote: 'Require senior CS faculty for technical computing course'
  });
  assert.equal(reqRes.status, 201, `Create staff request failed: ${JSON.stringify(reqRes.data)}`);
  assert.ok(reqRes.data.requestId, 'Request ID returned');
  assert.ok(reqRes.data.offeringId, 'Offering ID returned');

  staffRequestId = reqRes.data.requestId;
  meOfferingId = reqRes.data.offeringId;

  // Attempting duplicate active pending request on the same offering -> 409 Conflict
  const dupRes = await request('/api/hod/staff-requests', sessions.meHod, 'POST', {
    offeringId: meOfferingId,
    servicingDepartmentId: csDeptId,
    requestNote: 'Duplicate request attempt'
  });
  assert.equal(dupRes.status, 409, 'Duplicate request was not blocked');
});

test('4. Security & Role Governance: Block unauthorized users from managing requests', async () => {
  // Non-HoD (CS Faculty) cannot access staff requests
  const facAccess = await request('/api/hod/staff-requests', sessions.csFaculty1);
  assert.equal(facAccess.status, 403);

  // Unauthorized HoD (General Dept EN HoD) cannot allocate CS incoming request
  const unauthAlloc = await request(`/api/hod/staff-requests/${staffRequestId}/allocate`, sessions.genHod, 'POST', {
    facultyId: csFaculty1Profile.id,
    responseNote: 'Unauthorized allocation attempt'
  });
  assert.equal(unauthAlloc.status, 403);

  // Requesting HoD (ME HoD) cannot allocate their own request
  const selfAlloc = await request(`/api/hod/staff-requests/${staffRequestId}/allocate`, sessions.meHod, 'POST', {
    facultyId: csFaculty1Profile.id,
    responseNote: 'Self allocation attempt'
  });
  assert.equal(selfAlloc.status, 403);
});

test('5. Servicing HoD (CS): Workload Review & Decline Flow', async () => {
  // CS HoD checks incoming requests
  const csRequests = await request('/api/hod/staff-requests', sessions.csHod);
  assert.equal(csRequests.status, 200);
  assert.ok(Array.isArray(csRequests.data.incoming), 'Incoming array present');
  assert.ok(Array.isArray(csRequests.data.staffWorkload), 'Staff workload present');
  assert.ok(csRequests.data.pending_incoming_count >= 1, 'Pending incoming count is at least 1');

  const incomingReq = csRequests.data.incoming.find(r => r.id === staffRequestId);
  assert.ok(incomingReq, 'Found our incoming request in CS HoD portal');
  assert.equal(incomingReq.status, 'pending');
  assert.equal(incomingReq.requesting_dept_code, 'ME');

  // CS HoD declines the request with a note
  const declineRes = await request(`/api/hod/staff-requests/${staffRequestId}/decline`, sessions.csHod, 'POST', {
    responseNote: 'All CS faculty fully allocated this term'
  });
  assert.equal(declineRes.status, 200, `Decline failed: ${JSON.stringify(declineRes.data)}`);

  // ME HoD sees request marked as declined in Outgoing Requests
  const meRequests = await request('/api/hod/staff-requests', sessions.meHod);
  assert.equal(meRequests.status, 200);
  const outReq = meRequests.data.outgoing.find(r => r.id === staffRequestId);
  assert.ok(outReq, 'Outgoing request found');
  assert.equal(outReq.status, 'declined');
  assert.equal(outReq.response_note, 'All CS faculty fully allocated this term');
});

test('6. Servicing HoD (CS): Re-request and Faculty Allocation', async () => {
  // ME HoD submits a new request now that previous is declined
  const newReqRes = await request('/api/hod/staff-requests', sessions.meHod, 'POST', {
    offeringId: meOfferingId,
    servicingDepartmentId: csDeptId,
    requestNote: 'Re-requesting following departmental coordination'
  });
  assert.equal(newReqRes.status, 201);
  staffRequestId = newReqRes.data.requestId;

  // CS HoD allocates csFaculty1 (Arjun Menon) using staff profile ID
  const allocRes = await request(`/api/hod/staff-requests/${staffRequestId}/allocate`, sessions.csHod, 'POST', {
    facultyId: csFaculty1Profile.id,
    responseNote: 'Allocated Prof Arjun Menon for technical computing'
  });
  assert.equal(allocRes.status, 200, `Allocation failed: ${JSON.stringify(allocRes.data)}`);

  // Verify offering now has csFaculty1 assigned
  const setupCheck = await request('/api/hod/subjects-setup', sessions.meHod);
  const meSubj = setupCheck.data.offerings.find(s => s.scheme_subject_id === meSchemeSubjectId && s.class_group_id === meClassGroupId);
  assert.ok(meSubj.assigned_faculty_name, 'Faculty assigned to subject');
  assert.ok(meSubj.assigned_faculty_name.includes('Arjun') || meSubj.assigned_faculty_name.includes('Menon'), 'Correct faculty allocated');
  assert.equal(meSubj.staff_request_status, 'allocated');
});

test('7. Servicing Faculty: View Service Class & Log Attendance', async () => {
  // csFaculty1 views teaching subjects
  const mySubjects = await request('/api/faculty/teaching/subjects', sessions.csFaculty1);
  assert.equal(mySubjects.status, 200);
  assert.ok(Array.isArray(mySubjects.data.items), 'Teaching subjects items array returned');

  const serviceSubj = mySubjects.data.items.find(s => s.offering_id === meOfferingId);
  assert.ok(serviceSubj, 'Assigned ME service subject is in faculty teaching list');
  assert.equal(serviceSubj.is_service_class, 1, 'Marked as cross-department service class');
  assert.equal(serviceSubj.department_code, 'ME', 'Belongs to ME department');

  // Faculty logs attendance session for ME class on date 2026-11-12 periods 1-2
  const attRes = await request(`/api/faculty/teaching/${meOfferingId}/attendance`, sessions.csFaculty1, 'POST', {
    sessionDate: '2026-11-12',
    startPeriod: 1,
    endPeriod: 2,
    topicCovered: 'Introduction to Algorithms in ME',
    entries: [{ enrollmentId: meEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(attRes.status, 201, `Failed to log attendance session: ${JSON.stringify(attRes.data)}`);
});

test('8. Faculty Double-Booking Lock across Batches and Departments', async () => {
  // Get a CS offering taught by csFaculty1
  const ws = await request('/api/workspace', sessions.csFaculty1);
  const csOffering = ws.data.offerings.find(o => o.offering_id !== meOfferingId);

  if (csOffering) {
    const csAttInfo = await request(`/api/faculty/teaching/${csOffering.offering_id}/attendance`, sessions.csFaculty1);
    const csEnrollmentId = csAttInfo.data.students?.[0]?.enrollment_id || 1;

    // Attempt to log overlapping attendance on the same date (2026-11-12) during Period 2
    const overlapRes = await request(`/api/faculty/teaching/${csOffering.offering_id}/attendance`, sessions.csFaculty1, 'POST', {
      sessionDate: '2026-11-12',
      startPeriod: 2,
      endPeriod: 2,
      topicCovered: 'Overlapping Session',
      entries: [{ enrollmentId: csEnrollmentId, status: 'PRESENT' }]
    });
    assert.equal(overlapRes.status, 409, 'Double-booking overlap was not blocked');
    assert.ok(overlapRes.data.error.includes('logged') || overlapRes.data.error.includes('double-booking'));
  }
});

test('9. Batch-Centric Governance: Submissions route strictly to Batch Tutor/HoD', async () => {
  // csFaculty1 submits the ME attendance batch for review
  const submitRes = await request(`/api/faculty/teaching/${meOfferingId}/submit`, sessions.csFaculty1, 'POST', {
    submissionNotes: 'Submitted for ME class tutor verification'
  });
  assert.equal(submitRes.status, 200, `Submit failed: ${JSON.stringify(submitRes.data)}`);

  // Verify ME Tutor sees the batch in submissions
  const tutorSubmissions = await request('/api/faculty/class/submissions', sessions.meTutor);
  assert.equal(tutorSubmissions.status, 200);
  const foundSubject = (tutorSubmissions.data.items || []).find(s => s.offering_id === meOfferingId);
  assert.ok(foundSubject, 'Subject present in ME Tutor submissions');
  assert.equal(foundSubject.attendance_status, 'SUBMITTED_TO_TUTOR', 'Attendance status is SUBMITTED_TO_TUTOR');

  // Verify CS HoD does NOT see this ME class package in CS approvals
  const csHodApprovals = await request('/api/hod/approvals', sessions.csHod);
  assert.equal(csHodApprovals.status, 200);
  const foundInCsHod = (csHodApprovals.data.packages || []).find(p => p.class_group_id === meClassGroupId);
  assert.equal(foundInCsHod, undefined, 'ME Batch/Package must NOT route to servicing CS HoD approvals');
});

test('10. Mid-Semester Reassignment: Servicing HoD reassigns faculty with ZERO data loss', async () => {
  // ME HoD requests replacement faculty
  const replReq = await request(`/api/hod/staff-requests/${staffRequestId}/request-replacement`, sessions.meHod, 'POST', {
    requestNote: 'Requesting faculty replacement for upcoming term modules'
  });
  assert.equal(replReq.status, 200, `Request replacement failed: ${JSON.stringify(replReq.data)}`);

  // CS HoD reassigns to csFaculty2 (Priya Sharma) using staff profile ID
  const reassignRes = await request(`/api/hod/staff-requests/${staffRequestId}/reassign`, sessions.csHod, 'POST', {
    facultyId: csFaculty2Profile.id,
    responseNote: 'Reassigned to Prof Priya Sharma'
  });
  assert.equal(reassignRes.status, 200, `Reassignment failed: ${JSON.stringify(reassignRes.data)}`);

  // Verify offering faculty is now csFaculty2
  const setupCheck = await request('/api/hod/subjects-setup', sessions.meHod);
  const meSubj = setupCheck.data.offerings.find(s => s.scheme_subject_id === meSchemeSubjectId && s.class_group_id === meClassGroupId);
  assert.ok(meSubj.assigned_faculty_name.includes('Priya') || meSubj.assigned_faculty_name.includes('Sharma'), 'New faculty assigned');

  // Verify attendance sessions logged by previous faculty are 100% preserved
  const sessionsCheck = await request(`/api/faculty/teaching/${meOfferingId}/attendance`, sessions.csFaculty2);
  assert.equal(sessionsCheck.status, 200);
  assert.ok(sessionsCheck.data.sessions.length >= 1, 'Previous attendance sessions preserved');
  const pastSession = sessionsCheck.data.sessions.find(s => s.session_date === '2026-11-12');
  assert.ok(pastSession, 'Original session on 2026-11-12 is intact');

  // csFaculty2 can log a subsequent session
  const newAtt = await request(`/api/faculty/teaching/${meOfferingId}/attendance`, sessions.csFaculty2, 'POST', {
    sessionDate: '2026-11-13',
    startPeriod: 3,
    endPeriod: 4,
    topicCovered: 'Data Structures Continues with New Faculty',
    entries: [{ enrollmentId: meEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(newAtt.status, 201, 'New faculty can log attendance');

  // Previous faculty csFaculty1 loses write access
  const oldFacAtt = await request(`/api/faculty/teaching/${meOfferingId}/attendance`, sessions.csFaculty1, 'POST', {
    sessionDate: '2026-11-14',
    startPeriod: 1,
    endPeriod: 2,
    topicCovered: 'Unauthorized Old Faculty Session',
    entries: [{ enrollmentId: meEnrollmentId, status: 'PRESENT' }]
  });
  assert.equal(oldFacAtt.status, 404, 'Old faculty write access was not revoked');
});

test('11. Class Tutor Scope Boundary: Cannot assign external servicing faculty as Class Tutor', async () => {
  // ME HoD attempts to appoint CS faculty as ME Class Tutor -> 403
  const invalidTutorRes = await request('/api/hod/tutors', sessions.meHod, 'POST', {
    classGroupId: meClassGroupId,
    staffId: csFaculty1Profile.id
  });
  assert.equal(invalidTutorRes.status, 403, 'External servicing faculty tutor appointment was not blocked');
  assert.ok(invalidTutorRes.data.error.includes('outside your department scope') || invalidTutorRes.data.error.includes('External servicing faculty'));
});

test('12. Servicing HoD Workload Visibility in Staff and Reports', async () => {
  // CS HoD checks staff list
  const staffRes = await request('/api/hod/staff', sessions.csHod);
  assert.equal(staffRes.status, 200);
  assert.ok(Array.isArray(staffRes.data.outgoingServiceAssignments), 'Outgoing service assignments list returned');
  const serviceAssign = staffRes.data.outgoingServiceAssignments.find(a => a.target_dept_code === 'ME');
  assert.ok(serviceAssign, 'Outgoing service assignment found in CS HoD Staff view');

  // CS HoD checks reports
  const reportsRes = await request('/api/hod/reports', sessions.csHod);
  assert.equal(reportsRes.status, 200);
  assert.ok(Array.isArray(reportsRes.data.outgoingServiceClasses), 'Outgoing service classes array returned');
  const serviceClass = reportsRes.data.outgoingServiceClasses.find(c => c.target_dept_code === 'ME');
  assert.ok(serviceClass, 'Outgoing service class found in CS HoD Reports');
});
