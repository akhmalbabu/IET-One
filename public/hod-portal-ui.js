// IET One — Classic Apple / iOS Frosted Glass HoD Portal UI & Client Controller
// 9 Exact Sections: Overview, Staff Recruitment, Subjects Setup, Class Tutor Assignment,
// Approvals, Progression, My Teaching, Reports, Security.

export function createHodPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;

  const hodState = {
    // 1. Overview
    overviewData: null,
    overviewLoading: false,

    // 2. Staff Recruitment
    staffData: null,
    staffLoading: false,
    staffSearch: '',
    staffFilter: 'ALL', // 'ALL' | 'ACTIVE' | 'DISABLED' | 'TUTORS' | 'TEACHING'
    recruitModalOpen: false,
    passwordResetModalData: null,
    oneTimeCredentialsModal: null,

    // 3. Subjects Setup
    subjectsData: null,
    subjectsLoading: false,
    subjectSearch: '',
    subjectSemesterFilter: 'ALL', // 'ALL' | '1' .. '8'
    syllabusDrawerSubject: null,
    syllabusLoading: false,
    assignFacultyModal: null, // { classGroupId, schemeSubjectId, subjectCode, subjectTitle, semesterNo, className }

    // 4. Class Tutor Assignment
    tutorsData: null,
    tutorsLoading: false,
    assignTutorModal: null, // { classGroupId, className, semesterNo, currentTutorName }

    // 5. Approvals Inbox
    approvalsData: null,
    approvalsLoading: false,
    packageDrawerId: null,
    packageData: null,
    packageLoading: false,
    returnModalItem: null, // { packageId, itemId, title }

    // 6. Progression
    progressionData: null,
    progressionLoading: false,
    progressionApproveModal: null, // { requestId, studentName, registerNumber, targetSemesterNo, targetClasses }

    // 7. My Teaching
    teachingData: null,
    teachingLoading: false,
    attendanceModalOffering: null, // offering object
    attendanceEntries: [],
    marksModalOffering: null, // offering object
    marksComponents: [],
    marksEntries: [],

    // 8. Reports
    reportsData: null,
    reportsLoading: false,
    activeReportTab: 'workload', // 'workload' | 'attendance' | 'marks' | 'progression'

    // 9. Security
    securityData: null,
    securityLoading: false
  };

  // -------------------------------------------------------------
  // DATA FETCHING HELPERS
  // -------------------------------------------------------------
  async function fetchOverview() {
    if (hodState.overviewLoading) return;
    hodState.overviewLoading = true;
    try {
      hodState.overviewData = await api('/api/hod/overview');
      render();
    } catch (e) {
      console.error('Fetch HoD overview failed:', e);
    } finally {
      hodState.overviewLoading = false;
    }
  }

  async function fetchStaff() {
    if (hodState.staffLoading) return;
    hodState.staffLoading = true;
    try {
      hodState.staffData = await api('/api/hod/staff');
      render();
    } catch (e) {
      console.error('Fetch HoD staff failed:', e);
    } finally {
      hodState.staffLoading = false;
    }
  }

  async function fetchSubjectsSetup() {
    if (hodState.subjectsLoading) return;
    hodState.subjectsLoading = true;
    try {
      hodState.subjectsData = await api('/api/hod/subjects-setup');
      render();
    } catch (e) {
      console.error('Fetch HoD subjects setup failed:', e);
    } finally {
      hodState.subjectsLoading = false;
    }
  }

  async function fetchTutors() {
    if (hodState.tutorsLoading) return;
    hodState.tutorsLoading = true;
    try {
      hodState.tutorsData = await api('/api/hod/tutor-assignment');
      render();
    } catch (e) {
      console.error('Fetch HoD tutors failed:', e);
    } finally {
      hodState.tutorsLoading = false;
    }
  }

  async function fetchApprovals() {
    if (hodState.approvalsLoading) return;
    hodState.approvalsLoading = true;
    try {
      hodState.approvalsData = await api('/api/hod/approvals');
      render();
    } catch (e) {
      console.error('Fetch HoD approvals failed:', e);
    } finally {
      hodState.approvalsLoading = false;
    }
  }

  async function fetchPackageDetails(packageId) {
    hodState.packageLoading = true;
    render();
    try {
      hodState.packageData = await api(`/api/hod/packages/${packageId}`);
    } catch (e) {
      toast(e.message, true);
      hodState.packageDrawerId = null;
    } finally {
      hodState.packageLoading = false;
      render();
    }
  }

  async function fetchProgression() {
    if (hodState.progressionLoading) return;
    hodState.progressionLoading = true;
    try {
      hodState.progressionData = await api('/api/hod/progression');
      render();
    } catch (e) {
      console.error('Fetch HoD progression failed:', e);
    } finally {
      hodState.progressionLoading = false;
    }
  }

  async function fetchMyTeaching() {
    if (hodState.teachingLoading) return;
    hodState.teachingLoading = true;
    try {
      hodState.teachingData = await api('/api/hod/my-teaching');
      render();
    } catch (e) {
      console.error('Fetch HoD my teaching failed:', e);
    } finally {
      hodState.teachingLoading = false;
    }
  }

  async function fetchReports() {
    if (hodState.reportsLoading) return;
    hodState.reportsLoading = true;
    try {
      hodState.reportsData = await api('/api/hod/reports');
      render();
    } catch (e) {
      console.error('Fetch HoD reports failed:', e);
    } finally {
      hodState.reportsLoading = false;
    }
  }

  async function fetchSecurity() {
    if (hodState.securityLoading) return;
    hodState.securityLoading = true;
    try {
      hodState.securityData = await api('/api/hod/security');
      render();
    } catch (e) {
      console.error('Fetch HoD security failed:', e);
    } finally {
      hodState.securityLoading = false;
    }
  }

  // -------------------------------------------------------------
  // 1. SECTION: OVERVIEW
  // -------------------------------------------------------------
  function renderOverview() {
    if (!hodState.overviewData && !hodState.overviewLoading) {
      fetchOverview();
    }

    const d = hodState.overviewData;
    if (!d) {
      return header('Department Overview', 'Loading departmental performance indicators…') +
        `<div class="grid"><div class="card span-12">${empty('Loading department overview…')}</div></div>`;
    }

    const isGen = d.isGeneral;
    const dept = d.department;
    const k = d.kpis;

    let kpiCards = '';
    if (isGen) {
      kpiCards = `
        <div class="kpi-grid span-12">
          ${metric('General Faculty', k.activeFaculty)}
          ${metric('Handled S1–S5 Courses', k.handledCoursesCount)}
          ${metric('Branch Class Offerings', k.activeOfferingsCount)}
          ${metric('Assigned Faculty Slots', k.assignedFacultyCount)}
        </div>
      `;
    } else {
      kpiCards = `
        <div class="kpi-grid span-12">
          ${metric('Department Faculty', k.activeFaculty)}
          ${metric('Enrolled Students', k.enrolledStudents)}
          ${metric('Class Batches', k.totalClasses)}
          ${metric('Tutor Coverage', `${k.assignedTutorsCount} / ${k.totalClasses}`)}
          ${metric('Pending Packages', k.pendingPackagesCount)}
          ${metric('Attendance Health', `${k.attendanceHealth}%`)}
        </div>
      `;
    }

    // Alerts banner
    let alertBanner = '';
    if (d.alerts && d.alerts.length > 0) {
      alertBanner = `<div class="card span-12" style="background:rgba(255,149,0,0.08);border:1px solid rgba(255,149,0,0.28)">
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-size:20px">⚠️</span>
          <div>
            <strong>${esc(d.alerts[0].title)}</strong>
            <p class="sub" style="margin:2px 0 0">${esc(d.alerts[0].message)}</p>
          </div>
        </div>
      </div>`;
    }

    // Quick Action Bar
    const quickActions = `<div class="card span-12" style="padding:14px 18px">
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
        <div>
          <span class="badge ${isGen ? 'warn' : 'ok'}">${esc(dept.code)} · ${esc(dept.name)}</span>
          <span class="badge">${isGen ? 'Supporting General Dept' : 'Academic Branch'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn small" type="button" data-hod-goto="Staff Recruitment">👥 Recruit Faculty</button>
          <button class="btn secondary small" type="button" data-hod-goto="Subjects Setup">📚 Setup Subjects</button>
          ${!isGen ? `<button class="btn secondary small" type="button" data-hod-goto="Class Tutor Assignment">🎓 Class Tutors</button>` : ''}
          ${!isGen ? `<button class="btn secondary small" type="button" data-hod-goto="Approvals">✓ Review Packages (${k.pendingPackagesCount || 0})</button>` : ''}
          <button class="btn secondary small" type="button" data-hod-goto="Reports">▤ Open Reports</button>
        </div>
      </div>
    </div>`;

    // Snapshot Table
    let snapshotCard = '';
    if (isGen) {
      const snap = d.offeringsSnapshot || [];
      snapshotCard = card('Handled General Courses across Academic Branches', `
        <p class="sub" style="margin-bottom:12px">General Department (${esc(dept.code)}) provides foundational math, science, and engineering instruction across B.Tech branches.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Branch</th>
                <th>Class</th>
                <th>Subject</th>
                <th>Credits</th>
                <th>Assigned Faculty</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${snap.map(o => `<tr>
                <td><strong>${esc(o.branch_code)}</strong></td>
                <td>${esc(o.class_name)}</td>
                <td><strong>${esc(o.subject_code)}</strong> · ${esc(o.subject_title)}</td>
                <td style="font-variant-numeric:tabular-nums">${o.credits} cr</td>
                <td>${o.faculty_name ? `<span class="badge ok">${esc(o.faculty_name)}</span> <small class="sub">(${esc(o.faculty_emp_no)})</small>` : `<span class="badge warn">Unassigned</span>`}</td>
                <td><button class="btn secondary small" data-hod-goto="Subjects Setup">Manage</button></td>
              </tr>`).join('') || `<tr><td colspan="6">${empty('No course offerings mapped.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    } else {
      const cls = d.classes || [];
      snapshotCard = card('Departmental Class Batches & Operational Readiness', `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Semester</th>
                <th>Class Group</th>
                <th>Enrolled</th>
                <th>Class Tutor</th>
                <th>Progression Allowed</th>
                <th>Package Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${cls.map(c => `<tr>
                <td><strong>S${c.semester_no}</strong></td>
                <td><strong>${esc(c.display_name)}</strong></td>
                <td style="font-variant-numeric:tabular-nums">${c.student_count}</td>
                <td>${c.tutor_name ? `<span class="badge ok">${esc(c.tutor_name)}</span> <small class="sub">(${esc(c.tutor_emp_no)})</small>` : `<span class="badge bad">No Tutor Assigned</span>`}</td>
                <td>${c.tutor_progression_allowed ? `<span class="badge ok">Allowed</span>` : `<span class="badge warn">Locked</span>`}</td>
                <td>${badge(c.latest_package_status || 'NOT_SUBMITTED')}</td>
                <td><button class="btn secondary small" data-hod-goto="Class Tutor Assignment">Assign Tutor</button></td>
              </tr>`).join('') || `<tr><td colspan="7">${empty('No class batches configured.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    return header(`Head of Department — ${esc(dept.name)}`, `Academic governance and curriculum administration for ${esc(dept.code)}.`) +
      `<div class="grid">${alertBanner}${quickActions}${kpiCards}${snapshotCard}</div>`;
  }

  // -------------------------------------------------------------
  // 2. SECTION: STAFF RECRUITMENT (OWN DEPARTMENT)
  // -------------------------------------------------------------
  function renderStaffRecruitment() {
    if (!hodState.staffData && !hodState.staffLoading) {
      fetchStaff();
    }

    const d = hodState.staffData;
    if (!d) {
      return header('Staff Recruitment & Faculty Directory', 'Loading staff directory…') +
        `<div class="grid"><div class="card span-12">${empty('Loading staff directory…')}</div></div>`;
    }

    const dept = d.department;
    let list = d.staff || [];

    // Filter
    if (hodState.staffFilter === 'ACTIVE') list = list.filter(s => s.status === 'ACTIVE' && s.user_status === 'ACTIVE');
    else if (hodState.staffFilter === 'DISABLED') list = list.filter(s => s.status === 'DISABLED' || s.user_status === 'DISABLED');
    else if (hodState.staffFilter === 'TUTORS') list = list.filter(s => s.is_tutor === 1);
    else if (hodState.staffFilter === 'TEACHING') list = list.filter(s => s.active_offerings_count > 0);

    // Search
    if (hodState.staffSearch) {
      const q = hodState.staffSearch.toLowerCase();
      list = list.filter(s =>
        s.legal_name.toLowerCase().includes(q) ||
        s.employee_no.toLowerCase().includes(q) ||
        (s.username && s.username.toLowerCase().includes(q)) ||
        (s.designation && s.designation.toLowerCase().includes(q))
      );
    }

    // Top action bar with search & filter pills
    const toolbar = `<div class="card span-12" style="padding:14px 18px">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input type="search" id="staffSearchInput" placeholder="Search by name, employee no, username…" value="${esc(hodState.staffSearch)}" style="max-width:280px" />
          <div class="segmented-control" role="tablist">
            <button class="seg-btn ${hodState.staffFilter === 'ALL' ? 'active' : ''}" data-staff-filter="ALL">All (${d.staff.length})</button>
            <button class="seg-btn ${hodState.staffFilter === 'ACTIVE' ? 'active' : ''}" data-staff-filter="ACTIVE">Active</button>
            <button class="seg-btn ${hodState.staffFilter === 'TUTORS' ? 'active' : ''}" data-staff-filter="TUTORS">Class Tutors</button>
            <button class="seg-btn ${hodState.staffFilter === 'TEACHING' ? 'active' : ''}" data-staff-filter="TEACHING">Teaching</button>
            <button class="seg-btn ${hodState.staffFilter === 'DISABLED' ? 'active' : ''}" data-staff-filter="DISABLED">Inactive</button>
          </div>
        </div>
        <button class="btn" id="openRecruitModalBtn" type="button">＋ Recruit Faculty Member</button>
      </div>
    </div>`;

    // Staff grid
    const staffGrid = `<div class="card span-12"><div class="grid" style="gap:12px">
      ${list.map(s => `
        <section class="card span-6" style="border:1px solid rgba(0,0,0,0.06);background:rgba(255,255,255,0.65)">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
            <div>
              <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px">
                <strong>${esc(s.legal_name)}</strong>
                ${s.is_hod ? `<span class="badge ok">Head of Department</span>` : ''}
                ${s.is_tutor ? `<span class="badge">Tutor: ${esc(s.tutor_class_name || 'Assigned')}</span>` : ''}
              </div>
              <p class="sub" style="margin:0">${esc(s.designation)} · <code style="font-variant-numeric:tabular-nums">${esc(s.employee_no)}</code></p>
              <p class="sub" style="margin:2px 0 0;font-size:12px">Username: <strong>${esc(s.username || '—')}</strong> ${s.email ? `· ${esc(s.email)}` : ''}</p>
            </div>
            <div>
              ${badge(s.status)}
            </div>
          </div>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(0,0,0,0.06);display:flex;justify-content:space-between;align-items:center">
            <span class="sub" style="font-size:12px">${s.active_offerings_count} active teaching slot(s)</span>
            <div style="display:flex;gap:6px">
              <button class="btn secondary small" data-reset-staff-pwd="${s.id}" data-staff-name="${esc(s.legal_name)}" type="button">Reset Password</button>
              ${!s.is_hod ? `<button class="btn secondary small" data-toggle-staff-status="${s.id}" data-next-status="${s.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'}" type="button">${s.status === 'ACTIVE' ? 'Disable' : 'Activate'}</button>` : ''}
            </div>
          </div>
        </section>
      `).join('') || `<div class="span-12">${empty('No staff profiles match this filter.')}</div>`}
    </div></div>`;

    // Recruitment Modal Sheet
    let recruitModal = '';
    if (hodState.recruitModalOpen) {
      recruitModal = `<dialog class="modal-sheet" id="hodRecruitDialog" open aria-labelledby="recruitTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="recruitTitle">Recruit Department Faculty Member</h2>
              <p>Add a new faculty account bound to <strong>${esc(dept.name)} (${esc(dept.code)})</strong>.</p>
            </div>
            <button class="btn secondary" id="closeRecruitModalBtn" type="button">Close</button>
          </div>
          <form class="form" id="hodRecruitForm">
            <div class="field">
              <label for="rfName">Full Legal Name</label>
              <input id="rfName" name="name" required minlength="3" maxlength="160" placeholder="Dr Ananya Sen" />
            </div>
            <div class="form two">
              <div class="field">
                <label for="rfLogin">Username (login ID)</label>
                <input id="rfLogin" name="username" required minlength="3" maxlength="48" placeholder="ananya.sen" />
              </div>
              <div class="field">
                <label for="rfEmp">Employee Number</label>
                <input id="rfEmp" name="employeeNo" required minlength="3" maxlength="30" placeholder="EMP-3042" />
              </div>
            </div>
            <div class="form two">
              <div class="field">
                <label for="rfDesig">Designation</label>
                <select id="rfDesig" name="designation" required>
                  <option value="Assistant Professor" selected>Assistant Professor</option>
                  <option value="Associate Professor">Associate Professor</option>
                  <option value="Professor">Professor</option>
                  <option value="Adjunct Faculty">Adjunct Faculty</option>
                  <option value="Senior Professor">Senior Professor</option>
                </select>
              </div>
              <div class="field">
                <label for="rfEmail">Official Email</label>
                <input id="rfEmail" name="email" type="email" placeholder="faculty@ietcalicut.edu" />
              </div>
            </div>
            <p class="helper">A secure one-time temporary password will be generated and shown once upon submission. The faculty member must change it on first login.</p>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
              <button class="btn secondary" type="button" id="cancelRecruitBtn">Cancel</button>
              <button class="btn" type="submit">Create Faculty Account</button>
            </div>
          </form>
        </div>
      </dialog>`;
    }

    // One-Time Credentials Modal
    let credsModal = '';
    if (hodState.oneTimeCredentialsModal) {
      const c = hodState.oneTimeCredentialsModal;
      credsModal = `<dialog class="modal-sheet" id="oneTimeCredsDialog" open aria-labelledby="credsTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="credsTitle">Credentials Created Successfully</h2>
              <p>Deliver these one-time access details to the faculty member via secure channel.</p>
            </div>
            <button class="btn secondary" id="closeCredsBtn" type="button">Done</button>
          </div>
          <div class="card span-12" style="background:rgba(52,199,89,0.06);border:1px solid rgba(52,199,89,0.25)">
            <p style="margin:0 0 6px"><strong>Username:</strong> <code style="font-size:15px">${esc(c.username)}</code></p>
            <p style="margin:0 0 6px"><strong>Temporary Password:</strong> <code style="font-size:16px;color:#007AFF">${esc(c.temporaryPassword)}</code></p>
            <p class="sub" style="margin:6px 0 0;font-size:12px">This password is shown only once and cannot be viewed again. User is prompted to set a new password on sign in.</p>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button class="btn secondary" id="copyCredsBtn" type="button" data-creds="${esc(c.username)} | ${esc(c.temporaryPassword)}">Copy to Clipboard</button>
            <button class="btn" id="finishCredsBtn" type="button">Dismiss</button>
          </div>
        </div>
      </dialog>`;
    }

    return header('Staff Recruitment & Faculty Directory', `Manage faculty members of ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${toolbar}${staffGrid}</div>${recruitModal}${credsModal}`;
  }

  // -------------------------------------------------------------
  // 3. SECTION: SUBJECTS SETUP & CURRICULUM OFFERINGS
  // -------------------------------------------------------------
  function renderSubjectsSetup() {
    if (!hodState.subjectsData && !hodState.subjectsLoading) {
      fetchSubjectsSetup();
    }

    const d = hodState.subjectsData;
    if (!d) {
      return header('Subjects Setup & Faculty Assignment', 'Loading curriculum offerings…') +
        `<div class="grid"><div class="card span-12">${empty('Loading curriculum subjects…')}</div></div>`;
    }

    const isGen = d.isGeneral;
    const dept = d.department;

    if (isGen) {
      // GENERAL DEPARTMENT: Subjects & Branch Offerings
      const subjects = d.subjects || [];
      const branchOfferings = d.branchOfferings || [];

      return header(`Curriculum Offerings — ${esc(dept.name)}`, 'Manage General Department foundational courses and assign faculty across B.Tech classes.') +
        `<div class="grid">
          ${card('General Department Master Catalog', `
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Credits</th>
                    <th>Hours (L-T-P)</th>
                    <th>Internal / End Sem</th>
                    <th>Syllabus</th>
                  </tr>
                </thead>
                <tbody>
                  ${subjects.map(s => `<tr>
                    <td><strong>${esc(s.code)}</strong></td>
                    <td>${esc(s.title)}</td>
                    <td><span class="badge">${esc(s.category)}</span></td>
                    <td style="font-variant-numeric:tabular-nums">${s.credits} cr</td>
                    <td style="font-variant-numeric:tabular-nums">${s.lecture_hours}-${s.tutorial_hours}-${s.practical_hours}</td>
                    <td style="font-variant-numeric:tabular-nums">${s.internal_max_marks} / ${s.end_sem_max_marks}</td>
                    <td>${s.has_syllabus ? `<button class="btn secondary small" data-view-syllabus="${s.id}">View Syllabus</button>` : `<span class="sub">Not linked</span>`}</td>
                  </tr>`).join('') || `<tr><td colspan="7">${empty('No subjects configured.')}</td></tr>`}
                </tbody>
              </table>
            </div>
          `, 'span-12')}

          ${card('Cross-Branch Faculty Assignment for General Subjects', `
            <p class="sub" style="margin-bottom:12px">Assign General Department faculty to teach foundational courses across CSE, ECE, ME, and other engineering branches.</p>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>Class</th>
                    <th>Subject</th>
                    <th>Current Faculty</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${branchOfferings.map(o => `<tr>
                    <td><strong>${esc(o.branch_code)}</strong></td>
                    <td>${esc(o.class_name)} (S${o.semester_no})</td>
                    <td><strong>${esc(o.subject_code)}</strong> · ${esc(o.subject_title)}</td>
                    <td>${o.assigned_faculty_name ? `<span class="badge ok">${esc(o.assigned_faculty_name)}</span> <small class="sub">(${esc(o.assigned_faculty_emp_no)})</small>` : `<span class="badge warn">Unassigned</span>`}</td>
                    <td><button class="btn small" data-open-assign-faculty="${o.class_group_id}" data-scheme-sub="${o.subject_id}" data-sub-code="${esc(o.subject_code)}" data-sub-title="${esc(o.subject_title)}" data-sem="${o.semester_no}" data-class-name="${esc(o.class_name)}">Assign Faculty</button></td>
                  </tr>`).join('') || `<tr><td colspan="5">${empty('No offerings configured.')}</td></tr>`}
                </tbody>
              </table>
            </div>
          `, 'span-12')}
        </div>${renderSyllabusDrawer()}${renderAssignFacultyModal(d)}`;
    }

    // ACADEMIC BRANCH: Offerings & Semester Filter
    let list = d.offerings || [];
    if (hodState.subjectSemesterFilter !== 'ALL') {
      list = list.filter(o => String(o.semester_no) === String(hodState.subjectSemesterFilter));
    }
    if (hodState.subjectSearch) {
      const q = hodState.subjectSearch.toLowerCase();
      list = list.filter(o =>
        o.subject_code.toLowerCase().includes(q) ||
        o.subject_title.toLowerCase().includes(q) ||
        o.class_name.toLowerCase().includes(q)
      );
    }

    const semPills = ['ALL', '1', '2', '3', '4', '5', '6', '7', '8'].map(s =>
      `<button class="seg-btn ${hodState.subjectSemesterFilter === s ? 'active' : ''}" data-sem-filter="${s}">${s === 'ALL' ? 'All Semesters' : `S${s}`}</button>`
    ).join('');

    const toolbar = `<div class="card span-12" style="padding:14px 18px">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
        <div class="segmented-control" role="tablist">
          ${semPills}
        </div>
        <input type="search" id="subjectSearchInput" placeholder="Filter by subject code or title…" value="${esc(hodState.subjectSearch)}" style="max-width:280px" />
      </div>
    </div>`;

    const offeringsTable = card('Curriculum Subject Offerings & Faculty Allocations', `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Semester</th>
              <th>Class Group</th>
              <th>Subject</th>
              <th>Category</th>
              <th>Credits & Hours</th>
              <th>Marks (Int / End)</th>
              <th>Assigned Faculty</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(o => `<tr>
              <td><strong>S${o.semester_no}</strong></td>
              <td>${esc(o.class_name)}</td>
              <td>
                <strong>${esc(o.subject_code)}</strong><br />
                <span style="font-size:13px">${esc(o.subject_title)}</span>
                ${o.is_general_owned ? `<span class="badge" style="font-size:10px;margin-left:4px">Handled by ${esc(d.generalDeptCode || 'EN')}</span>` : ''}
              </td>
              <td><span class="badge">${esc(o.category)}</span></td>
              <td style="font-variant-numeric:tabular-nums">${o.credits} cr · ${o.lecture_hours}-${o.tutorial_hours}-${o.practical_hours}h</td>
              <td style="font-variant-numeric:tabular-nums">${o.internal_max_marks} / ${o.end_sem_max_marks}</td>
              <td>
                ${o.assigned_faculty_name ? `
                  <span class="badge ok">${esc(o.assigned_faculty_name)}</span><br />
                  <small class="sub">${esc(o.assigned_faculty_emp_no)} · ${esc(o.assigned_faculty_dept_code || dept.code)}</small>
                ` : `<span class="badge warn">Unassigned</span>`}
              </td>
              <td style="white-space:nowrap">
                <button class="btn small" data-open-assign-faculty="${o.class_group_id}" data-scheme-sub="${o.scheme_subject_id}" data-sub-code="${esc(o.subject_code)}" data-sub-title="${esc(o.subject_title)}" data-sem="${o.semester_no}" data-class-name="${esc(o.class_name)}">Assign</button>
                ${o.has_syllabus ? `<button class="btn secondary small" data-view-syllabus="${o.subject_id}">Syllabus</button>` : ''}
              </td>
            </tr>`).join('') || `<tr><td colspan="8">${empty('No curriculum subjects configured for this selection.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    return header('Subjects Setup & Faculty Assignment', `Configure subject offerings and assign eligible faculty for ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${toolbar}${offeringsTable}</div>${renderSyllabusDrawer()}${renderAssignFacultyModal(d)}`;
  }

  function renderSyllabusDrawer() {
    if (!hodState.syllabusDrawerSubject) return '';
    const sub = hodState.syllabusDrawerSubject;
    const modules = hodState.syllabusModules || [];

    return `<div class="drawer-scrim" id="closeSyllabusScrim"></div>
      <aside class="slide-drawer" id="syllabusDrawer" role="dialog" aria-modal="true" aria-labelledby="sylTitle">
        <div class="drawer-header">
          <div>
            <h2 id="sylTitle">${esc(sub.code)} · ${esc(sub.title)}</h2>
            <p class="sub">${esc(sub.category)} · ${sub.credits} Credits · ${esc(sub.syllabus_kind)}</p>
          </div>
          <button class="icon-button" id="closeSyllabusBtn" type="button" aria-label="Close">✕</button>
        </div>
        <div class="drawer-body">
          ${modules.length > 0 ? modules.map((m, idx) => `
            <div class="card span-12" style="margin-bottom:12px;background:rgba(255,255,255,0.7)">
              <h3 style="font-size:15px;margin:0 0 6px">Module ${idx + 1}: ${esc(m.title || `Unit ${idx + 1}`)}</h3>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#444">${esc(m.content || '')}</p>
            </div>
          `).join('') : empty('No structured syllabus content found for this subject.')}
        </div>
      </aside>`;
  }

  function renderAssignFacultyModal(d) {
    if (!hodState.assignFacultyModal) return '';
    const m = hodState.assignFacultyModal;
    const isS6S8 = Number(m.semesterNo) >= 6;

    // Faculty choices: Own dept faculty + (if S1–S5) General dept faculty
    const ownFac = d.ownFaculty || [];
    const genFac = d.generalFaculty || [];

    return `<dialog class="modal-sheet" id="assignFacultyDialog" open aria-labelledby="afTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="afTitle">Assign Faculty — ${esc(m.subjectCode)}</h2>
            <p>${esc(m.subjectTitle)} · <strong>${esc(m.className)} (Semester ${m.semesterNo})</strong></p>
          </div>
          <button class="btn secondary" id="closeAssignModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="assignFacultyForm">
          <input type="hidden" name="classGroupId" value="${m.classGroupId}" />
          <input type="hidden" name="schemeSubjectId" value="${m.schemeSubjectId}" />

          <div class="field">
            <label for="afStaff">Select Teaching Faculty</label>
            <select id="afStaff" name="staffId" required>
              <optgroup label="Department Faculty (${esc(d.department.code)})">
                ${ownFac.map(f => `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.designation)}</option>`).join('')}
              </optgroup>
              ${!isS6S8 && genFac.length > 0 ? `
                <optgroup label="General Department (${esc(d.generalDeptCode || 'EN')}) — Permitted S1–S5">
                  ${genFac.map(f => `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)}) · General Dept</option>`).join('')}
                </optgroup>
              ` : ''}
            </select>
          </div>

          ${isS6S8 ? `
            <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);margin-top:6px">
              <small class="sub"><strong>S6–S8 Academic Rule:</strong> Core departmental courses in Semesters 6 through 8 must be taught exclusively by faculty from this academic department.</small>
            </div>
          ` : `
            <div class="card span-12" style="background:rgba(52,199,89,0.06);border:1px solid rgba(52,199,89,0.2);margin-top:6px">
              <small class="sub"><strong>S1–S5 Academic Rule:</strong> Foundational courses may be assigned to faculty from either this branch or the General Department (${esc(d.generalDeptCode || 'EN')}).</small>
            </div>
          `}

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelAssignModalBtn">Cancel</button>
            <button class="btn" type="submit">Save Faculty Assignment</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 4. SECTION: CLASS TUTOR ASSIGNMENT
  // -------------------------------------------------------------
  function renderClassTutors() {
    if (!hodState.tutorsData && !hodState.tutorsLoading) {
      fetchTutors();
    }

    const d = hodState.tutorsData;
    if (!d) {
      return header('Class Tutor Assignment', 'Loading class tutor assignments…') +
        `<div class="grid"><div class="card span-12">${empty('Loading tutor assignments…')}</div></div>`;
    }

    if (d.isGeneral) {
      return header('Class Tutor Assignment', 'General Department has no student batches.') +
        `<div class="grid">
          <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);padding:24px">
            <h2 style="font-size:18px;margin:0 0 8px">ℹ️ General Department Supporting Role</h2>
            <p style="margin:0 0 12px;line-height:1.5">The General Department (<strong>${esc(d.department.code)}</strong>) is an institutional supporting unit that delivers foundational coursework across B.Tech branches. Because General Department does not admit or maintain its own direct student cohorts, Class Tutor assignments do not apply here.</p>
            <button class="btn small" data-hod-goto="Subjects Setup">Go to Subjects Setup</button>
          </div>
        </div>`;
    }

    const classes = d.classes || [];

    const table = card('Class Tutor Allocations by Semester Batch', `
      <p class="sub" style="margin-bottom:12px">Every class batch requires a designated Class Tutor who reviews subject submissions and coordinates student progression.</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Semester</th>
              <th>Class Group</th>
              <th>Active Students</th>
              <th>Current Class Tutor</th>
              <th>Assigned Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${classes.map(c => `<tr>
              <td><strong>S${c.semester_no}</strong></td>
              <td><strong>${esc(c.display_name)}</strong></td>
              <td style="font-variant-numeric:tabular-nums">${c.student_count}</td>
              <td>
                ${c.tutor_name ? `
                  <span class="badge ok">${esc(c.tutor_name)}</span><br />
                  <small class="sub">${esc(c.tutor_emp_no)} · ${esc(c.tutor_designation)}</small>
                ` : `<span class="badge bad">Vacant — Needs Tutor</span>`}
              </td>
              <td>${c.tutor_assigned_date ? `<small>${esc(c.tutor_assigned_date)}</small>` : '—'}</td>
              <td><button class="btn small" data-open-assign-tutor="${c.class_group_id}" data-class-name="${esc(c.display_name)}" data-sem="${c.semester_no}" data-tutor-name="${esc(c.tutor_name || '')}">${c.tutor_name ? 'Change Tutor' : 'Assign Tutor'}</button></td>
            </tr>`).join('') || `<tr><td colspan="6">${empty('No class batches configured.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    return header('Class Tutor Assignment', `Assign and manage Class Tutors for ${esc(d.department.name)} (${esc(d.department.code)}).`) +
      `<div class="grid">${table}</div>${renderAssignTutorModal(d)}`;
  }

  function renderAssignTutorModal(d) {
    if (!hodState.assignTutorModal) return '';
    const m = hodState.assignTutorModal;
    const eligible = d.eligibleFaculty || [];

    return `<dialog class="modal-sheet" id="assignTutorDialog" open aria-labelledby="atTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="atTitle">Assign Class Tutor — ${esc(m.className)}</h2>
            <p>Semester ${m.semesterNo} · Current: <strong>${esc(m.currentTutorName || 'Vacant')}</strong></p>
          </div>
          <button class="btn secondary" id="closeTutorModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="assignTutorForm">
          <input type="hidden" name="classGroupId" value="${m.classGroupId}" />

          <div class="field">
            <label for="atStaff">Select Department Faculty</label>
            <select id="atStaff" name="staffId" required>
              ${eligible.map(f => {
                const isHod = f.is_active_hod === 1;
                const isTutorElsewhere = !!f.current_tutor_class && f.current_tutor_class !== m.className;
                let extra = '';
                if (isHod) extra = ' — [Ineligible: Active HoD]';
                else if (isTutorElsewhere) extra = ` — [Already Tutor for ${f.current_tutor_class}]`;

                return `<option value="${f.id}" ${isHod ? 'disabled' : ''}>
                  ${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.designation)}${extra}
                </option>`;
              }).join('')}
            </select>
          </div>

          <div class="card span-12" style="background:rgba(255,149,0,0.06);border:1px solid rgba(255,149,0,0.22);margin-top:6px">
            <small class="sub"><strong>Strict Governance Rule:</strong> Department Heads (HoD) cannot be assigned as Class Tutors. Class Tutors must be faculty members who directly oversee student attendance and marks submissions.</small>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelTutorModalBtn">Cancel</button>
            <button class="btn" type="submit">Confirm Tutor Assignment</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 5. SECTION: APPROVALS INBOX (CLASS PACKAGE APPROVAL & FINAL LOCKING)
  // -------------------------------------------------------------
  function renderApprovals() {
    if (!hodState.approvalsData && !hodState.approvalsLoading) {
      fetchApprovals();
    }

    const d = hodState.approvalsData;
    if (!d) {
      return header('Class Package Approvals Inbox', 'Loading submitted packages…') +
        `<div class="grid"><div class="card span-12">${empty('Loading packages…')}</div></div>`;
    }

    if (d.isGeneral) {
      return header('Class Package Approvals Inbox', 'General Department has no student batches.') +
        `<div class="grid">
          <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);padding:24px">
            <h2 style="font-size:18px;margin:0 0 8px">ℹ️ General Department Supporting Role</h2>
            <p style="margin:0 0 12px;line-height:1.5">Class Packages are compiled by Academic Branch Class Tutors. General Department faculty submit their teaching records to the respective branch Class Tutors via <strong>My Teaching</strong>.</p>
            <button class="btn small" data-hod-goto="My Teaching">Open My Teaching</button>
          </div>
        </div>`;
    }

    const packages = d.packages || [];

    const table = card('Submitted Class Packages for Final Approval', `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Package ID</th>
              <th>Class Group</th>
              <th>Revision</th>
              <th>Submitted By</th>
              <th>Items</th>
              <th>Status</th>
              <th>Submitted At</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${packages.map(p => `<tr>
              <td><strong style="font-variant-numeric:tabular-nums">#${p.package_id}</strong></td>
              <td><strong>${esc(p.class_name)}</strong> (S${p.semester_no})</td>
              <td style="font-variant-numeric:tabular-nums">Rev ${p.revision_no}</td>
              <td>${esc(p.tutor_name)} <small class="sub">(${esc(p.tutor_emp_no)})</small></td>
              <td style="font-variant-numeric:tabular-nums">${p.total_items} items (${p.pending_items} pending)</td>
              <td>${badge(p.package_status)}</td>
              <td><small>${esc(p.submitted_at || p.created_at)}</small></td>
              <td style="white-space:nowrap">
                <button class="btn small" data-inspect-package="${p.package_id}">Inspect Package</button>
                ${['SUBMITTED_TO_HOD', 'PARTIALLY_APPROVED'].includes(p.package_status) ? `
                  <button class="btn secondary small" data-quick-approve-pkg="${p.package_id}">Approve Final</button>
                ` : ''}
              </td>
            </tr>`).join('') || `<tr><td colspan="8">${empty('No packages awaiting review.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    return header('Class Package Approvals Inbox', `Review, approve, and final-lock submitted packages for ${esc(d.department.name)}.`) +
      `<div class="grid">${table}</div>${renderPackageDrawer()}${renderReturnModal()}`;
  }

  function renderPackageDrawer() {
    if (!hodState.packageDrawerId) return '';
    const pkg = hodState.packageData?.package;
    const items = hodState.packageData?.items || [];

    return `<div class="drawer-scrim" id="closePackageScrim"></div>
      <aside class="slide-drawer" id="packageDrawer" role="dialog" aria-modal="true" aria-labelledby="pkgTitle">
        <div class="drawer-header">
          <div>
            <h2 id="pkgTitle">Package #${hodState.packageDrawerId}: ${esc(pkg?.class_name || 'Class Group')}</h2>
            <p class="sub">Semester ${pkg?.semester_no} · Revision ${pkg?.revision_no} · Tutor: <strong>${esc(pkg?.tutor_name || '')}</strong></p>
          </div>
          <button class="icon-button" id="closePackageBtn" type="button" aria-label="Close">✕</button>
        </div>
        <div class="drawer-body">
          ${pkg && ['SUBMITTED_TO_HOD', 'PARTIALLY_APPROVED'].includes(pkg.status) ? `
            <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.22);margin-bottom:14px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center">
              <div>
                <strong>Batch Actions:</strong>
                <p class="sub" style="margin:0;font-size:12px">Approve all items to final lock university records.</p>
              </div>
              <div style="display:flex;gap:6px">
                <button class="btn small" data-approve-pkg="${pkg.id}">Approve All & Final Lock</button>
                <button class="btn secondary small" data-open-return-pkg="${pkg.id}">Return Package</button>
              </div>
            </div>
          ` : ''}

          ${items.map(i => `
            <div class="card span-12" style="margin-bottom:12px;background:rgba(255,255,255,0.72)">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
                <div>
                  <strong>${esc(i.subject_code)} · ${esc(i.subject_title)}</strong>
                  <p class="sub" style="margin:2px 0 0">${esc(i.record_kind)} · Revision ${i.batch_revision_no} · By ${esc(i.faculty_name)}</p>
                </div>
                <div>
                  ${badge(i.hod_status)}
                </div>
              </div>

              ${i.record_kind === 'ATTENDANCE' && i.sessions ? `
                <div style="background:rgba(0,0,0,0.02);padding:8px;border-radius:8px;margin:8px 0;font-size:12px">
                  ${i.sessions.map(s => `
                    <div style="display:flex;justify-content:space-between;padding:3px 0">
                      <span>Date: <strong>${s.session_date}</strong> (Period ${s.period_no}, ${s.duration_minutes}m)</span>
                      <span>${s.attended_count} / ${s.total_count} Attended</span>
                    </div>
                  `).join('') || 'No recorded sessions.'}
                </div>
              ` : ''}

              ${i.record_kind === 'MARKS' && i.marks ? `
                <div style="background:rgba(0,0,0,0.02);padding:8px;border-radius:8px;margin:8px 0;font-size:12px">
                  <table style="width:100%;font-size:11px">
                    <thead><tr><th>Student</th><th>Component</th><th>Score</th></tr></thead>
                    <tbody>
                      ${i.marks.slice(0, 10).map(m => `<tr>
                        <td>${esc(m.legal_name)} (${esc(m.register_number)})</td>
                        <td>${esc(m.component_name)}</td>
                        <td style="font-variant-numeric:tabular-nums">${m.score} / ${m.max_score}</td>
                      </tr>`).join('')}
                    </tbody>
                  </table>
                  ${i.marks.length > 10 ? `<small class="sub">+ ${i.marks.length - 10} more student records</small>` : ''}
                </div>
              ` : ''}

              ${i.hod_status === 'PENDING' ? `
                <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">
                  <button class="btn small" data-item-decision="approve" data-item-id="${i.item_id}">Approve Item</button>
                  <button class="btn secondary small" data-open-return-item="${i.item_id}" data-item-title="${esc(i.subject_code)} ${esc(i.record_kind)}">Return with Reason</button>
                </div>
              ` : ''}
            </div>
          `).join('') || empty('No package items found.')}
        </div>
      </aside>`;
  }

  function renderReturnModal() {
    if (!hodState.returnModalItem) return '';
    const m = hodState.returnModalItem;

    return `<dialog class="modal-sheet" id="returnModalDialog" open aria-labelledby="retTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="retTitle">Return for Faculty Revision</h2>
            <p>${esc(m.title)}</p>
          </div>
          <button class="btn secondary" id="closeReturnModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="returnReasonForm">
          <div class="field">
            <label for="returnReason">Specific Reason for Return (required)</label>
            <textarea id="returnReason" name="reason" required minlength="4" placeholder="Explain the discrepancies or corrections needed (e.g., mismatch in series exam scores for student 3)..." rows="4"></textarea>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
            <button class="btn secondary" type="button" id="cancelReturnModalBtn">Cancel</button>
            <button class="btn danger" type="submit">Submit Return</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 6. SECTION: PROGRESSION (SEMESTER PROMOTION CONTROL)
  // -------------------------------------------------------------
  function renderProgression() {
    if (!hodState.progressionData && !hodState.progressionLoading) {
      fetchProgression();
    }

    const d = hodState.progressionData;
    if (!d) {
      return header('Semester Progression Control', 'Loading progression status…') +
        `<div class="grid"><div class="card span-12">${empty('Loading progression control…')}</div></div>`;
    }

    if (d.isGeneral) {
      return header('Semester Progression Control', 'General Department has no student batches.') +
        `<div class="grid">
          <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);padding:24px">
            <h2 style="font-size:18px;margin:0 0 8px">ℹ️ General Department Supporting Role</h2>
            <p style="margin:0 0 12px;line-height:1.5">Semester progression is managed by Academic Branch HoDs for their enrolled student cohorts. General Department has no student batches.</p>
            <button class="btn small" data-hod-goto="Overview">Back to Overview</button>
          </div>
        </div>`;
    }

    const classes = d.classes || [];
    const requests = d.requests || [];

    // Part 1: Progression Permission Toggles per Class
    const permissionTable = card('Tutor Progression Submission Permission (By Class)', `
      <p class="sub" style="margin-bottom:12px">Control whether Class Tutors can submit student semester progression requests for their assigned batches.</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Semester</th>
              <th>Class Group</th>
              <th>Class Tutor</th>
              <th>Active Students</th>
              <th>Completed Prior Sem</th>
              <th>Progression Submission</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${classes.map(c => `<tr>
              <td><strong>S${c.semester_no}</strong></td>
              <td><strong>${esc(c.display_name)}</strong></td>
              <td>${c.tutor_name ? `<span class="badge ok">${esc(c.tutor_name)}</span>` : `<span class="badge bad">No Tutor</span>`}</td>
              <td style="font-variant-numeric:tabular-nums">${c.active_students}</td>
              <td style="font-variant-numeric:tabular-nums">${c.completed_students}</td>
              <td>${c.tutor_progression_allowed ? `<span class="badge ok">Allowed</span>` : `<span class="badge warn">Locked</span>`}</td>
              <td>
                <button class="btn ${c.tutor_progression_allowed ? 'secondary' : ''} small" data-toggle-prog-perm="${c.class_group_id}" data-current="${c.tutor_progression_allowed}">
                  ${c.tutor_progression_allowed ? 'Lock Submissions' : 'Allow Submissions'}
                </button>
              </td>
            </tr>`).join('') || `<tr><td colspan="7">${empty('No class batches configured.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    // Part 2: Pending Progression Requests Decision Table
    const requestsTable = card(`Pending Student Promotion Requests (${requests.length})`, `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Student</th>
              <th>Current Class</th>
              <th>Target Semester</th>
              <th>Tutor Reason</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${requests.map(r => `<tr>
              <td>
                <strong>${esc(r.student_name)}</strong><br />
                <code style="font-variant-numeric:tabular-nums">${esc(r.register_number)}</code>
              </td>
              <td>${esc(r.from_class_name)} (S${r.from_semester_no})</td>
              <td><strong>Semester ${r.target_semester_no}</strong></td>
              <td><small>${esc(r.reason)}</small><br /><small class="sub">Submitted by ${esc(r.requested_by_tutor_name)}</small></td>
              <td>${badge(r.status)}</td>
              <td style="white-space:nowrap">
                ${r.status === 'PENDING' ? `
                  <button class="btn small" data-open-approve-prog="${r.id}" data-name="${esc(r.student_name)}" data-reg="${esc(r.register_number)}" data-target-sem="${r.target_semester_no}">Approve</button>
                  <button class="btn secondary small" data-decision-prog="RETURN" data-prog-id="${r.id}">Return / Deny</button>
                ` : '—'}
              </td>
            </tr>`).join('') || `<tr><td colspan="6">${empty('No pending progression requests.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    return header('Semester Progression Control', `Manage tutor progression permissions and approve student promotions for ${esc(d.department.name)}.`) +
      `<div class="grid">${permissionTable}${requestsTable}</div>${renderProgressionApproveModal(d)}`;
  }

  function renderProgressionApproveModal(d) {
    if (!hodState.progressionApproveModal) return '';
    const m = hodState.progressionApproveModal;
    const targetClasses = (d.targetClasses || []).filter(c => String(c.semester_no) === String(m.targetSemesterNo));

    return `<dialog class="modal-sheet" id="progApproveDialog" open aria-labelledby="paTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="paTitle">Approve Student Progression</h2>
            <p>Promote <strong>${esc(m.studentName)} (${esc(m.registerNumber)})</strong> to <strong>Semester ${m.targetSemesterNo}</strong>.</p>
          </div>
          <button class="btn secondary" id="closeProgModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="progApproveForm">
          <input type="hidden" name="requestId" value="${m.requestId}" />

          <div class="field">
            <label for="targetClassGroupId">Select Next-Semester Class Group</label>
            <select id="targetClassGroupId" name="targetClassGroupId" required>
              ${targetClasses.map(c => `<option value="${c.id}">${esc(c.display_name)} (Semester ${c.semester_no})</option>`).join('')}
            </select>
          </div>

          <p class="helper">Approving will mark the student's current semester enrollment as COMPLETED and automatically enroll them in the selected target class group.</p>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelProgModalBtn">Cancel</button>
            <button class="btn" type="submit">Confirm & Promote Student</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 7. SECTION: MY TEACHING (HOD'S OWN ASSIGNED SUBJECTS)
  // -------------------------------------------------------------
  function renderMyTeaching() {
    if (!hodState.teachingData && !hodState.teachingLoading) {
      fetchMyTeaching();
    }

    const d = hodState.teachingData;
    if (!d) {
      return header('My Teaching Assignments', 'Loading teaching allocations…') +
        `<div class="grid"><div class="card span-12">${empty('Loading your teaching assignments…')}</div></div>`;
    }

    const offerings = d.offerings || [];
    const batches = d.batches || [];

    const offeringsList = card('My Active Subject Assignments', `
      <p class="sub" style="margin-bottom:12px">Separate from your department-wide administrative role, you can record daily attendance and enter internal marks for your assigned classes.</p>
      <div class="grid" style="gap:12px">
        ${offerings.map(o => `
          <div class="card span-6" style="border:1px solid rgba(0,0,0,0.06);background:rgba(255,255,255,0.72)">
            <div style="display:flex;justify-content:space-between;align-items:flex-start">
              <div>
                <strong>${esc(o.subject_code)} · ${esc(o.subject_title)}</strong>
                <p class="sub" style="margin:2px 0 0">${esc(o.class_name)} · Semester ${o.semester_no} · ${o.student_count} Students</p>
                <p class="sub" style="margin:2px 0 0;font-size:12px">${o.credits} cr · Internal Max: ${o.internal_max_marks} marks</p>
              </div>
              <span class="badge ok">Teaching Lead</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:14px;padding-top:10px;border-top:1px solid rgba(0,0,0,0.06)">
              <button class="btn small" data-open-record-att="${o.offering_id}">＋ Record Attendance</button>
              <button class="btn secondary small" data-open-enter-marks="${o.offering_id}">＋ Enter Marks</button>
            </div>
          </div>
        `).join('') || `<div class="span-12">${empty('You currently have no active teaching allocations.')}</div>`}
      </div>
    `, 'span-12');

    const batchesTable = card('My Recent Record Batches', `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Batch ID</th>
              <th>Subject</th>
              <th>Class Group</th>
              <th>Type</th>
              <th>Revision</th>
              <th>Status</th>
              <th>Created At</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${batches.map(b => `<tr>
              <td style="font-variant-numeric:tabular-nums"><strong>#${b.id}</strong></td>
              <td>${esc(b.subject_code)}</td>
              <td>${esc(b.class_name)}</td>
              <td><span class="badge">${esc(b.record_kind)}</span></td>
              <td style="font-variant-numeric:tabular-nums">Rev ${b.revision_no}</td>
              <td>${badge(b.status)}</td>
              <td><small>${esc(b.created_at)}</small></td>
              <td>
                ${['DRAFT', 'RETURNED_TO_FACULTY'].includes(b.status) ? `
                  <button class="btn small" data-submit-teaching-batch="${b.id}">Submit to Tutor</button>
                ` : '—'}
              </td>
            </tr>`).join('') || `<tr><td colspan="8">${empty('No teaching batches created yet.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-12');

    return header('My Teaching Assignments', 'Record day-by-day attendance and enter internal marks for your own classes.') +
      `<div class="grid">${offeringsList}${batchesTable}</div>${renderAttendanceModal()}${renderMarksModal()}`;
  }

  function renderAttendanceModal() {
    if (!hodState.attendanceModalOffering) return '';
    const o = hodState.attendanceModalOffering;
    const roster = hodState.attendanceRoster || [];

    return `<dialog class="modal-sheet" id="hodAttDialog" open aria-labelledby="attTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="attTitle">Record Class Attendance</h2>
            <p>${esc(o.subject_code)} · ${esc(o.class_name)} (Semester ${o.semester_no})</p>
          </div>
          <button class="btn secondary" id="closeAttModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="hodAttForm">
          <input type="hidden" name="offeringId" value="${o.offering_id}" />

          <div class="form two">
            <div class="field">
              <label for="attDate">Session Date</label>
              <input id="attDate" name="sessionDate" type="date" required value="${new Date().toISOString().slice(0, 10)}" />
            </div>
            <div class="form two">
              <div class="field">
                <label for="attPeriod">Period (1–12)</label>
                <input id="attPeriod" name="periodNo" type="number" min="1" max="12" value="1" required />
              </div>
              <div class="field">
                <label for="attDuration">Duration (min)</label>
                <input id="attDuration" name="durationMinutes" type="number" min="1" max="360" value="60" required />
              </div>
            </div>
          </div>

          <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);margin-bottom:10px">
            <small class="sub"><strong>Daily Instruction Limit:</strong> University attendance policy enforces a maximum ceiling of 360 minutes (6 hours) of total instruction per class per day.</small>
          </div>

          <div class="entry-list" style="max-height:300px;overflow-y:auto;border:1px solid rgba(0,0,0,0.08);border-radius:10px;padding:8px">
            ${roster.map(s => `
              <div class="row" style="padding:6px 8px;display:flex;justify-content:space-between;align-items:center">
                <div>
                  <strong>${esc(s.legal_name)}</strong><br />
                  <small class="sub">${esc(s.register_number)}</small>
                </div>
                <select data-att-student="${s.enrollment_id}" aria-label="Status for ${esc(s.legal_name)}">
                  <option value="PRESENT" selected>PRESENT</option>
                  <option value="ABSENT">ABSENT</option>
                  <option value="LATE">LATE</option>
                  <option value="EXCUSED">EXCUSED</option>
                </select>
              </div>
            `).join('') || empty('No students enrolled in this class.')}
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
            <button class="btn secondary" type="button" id="cancelAttModalBtn">Cancel</button>
            <button class="btn" type="submit">Save Attendance Batch</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderMarksModal() {
    if (!hodState.marksModalOffering) return '';
    const o = hodState.marksModalOffering;
    const comps = hodState.marksComponents || [];
    const roster = hodState.marksRoster || [];

    return `<dialog class="modal-sheet" id="hodMarksDialog" open aria-labelledby="marksTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="marksTitle">Enter Internal Marks</h2>
            <p>${esc(o.subject_code)} · ${esc(o.class_name)} (Semester ${o.semester_no})</p>
          </div>
          <button class="btn secondary" id="closeMarksModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="hodMarksForm">
          <input type="hidden" name="offeringId" value="${o.offering_id}" />

          <div class="field">
            <label for="marksComp">Assessment Component</label>
            <select id="marksComp" name="componentId" required>
              ${comps.map(c => `
                <option value="${c.id}" data-max="${c.max_score}">
                  ${esc(c.name)} · Max ${c.max_score} marks (Weight ${Math.round(c.weight * 100)}%)
                </option>
              `).join('')}
            </select>
          </div>

          <div class="entry-list" style="max-height:300px;overflow-y:auto;border:1px solid rgba(0,0,0,0.08);border-radius:10px;padding:8px">
            ${roster.map(s => `
              <div class="row" style="padding:6px 8px;display:flex;justify-content:space-between;align-items:center">
                <div>
                  <strong>${esc(s.legal_name)}</strong><br />
                  <small class="sub">${esc(s.register_number)}</small>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <input type="number" data-marks-student="${s.enrollment_id}" min="0" step="0.5" value="0" style="width:80px;text-align:right" required />
                  <span class="sub" style="font-size:12px">/ max</span>
                </div>
              </div>
            `).join('') || empty('No students enrolled in this class.')}
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
            <button class="btn secondary" type="button" id="cancelMarksModalBtn">Cancel</button>
            <button class="btn" type="submit">Save Marks Batch</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 8. SECTION: REPORTS & ANALYTICS
  // -------------------------------------------------------------
  function renderReports() {
    if (!hodState.reportsData && !hodState.reportsLoading) {
      fetchReports();
    }

    const d = hodState.reportsData;
    if (!d) {
      return header('Department Reports & Analytics', 'Loading analytics summaries…') +
        `<div class="grid"><div class="card span-12">${empty('Loading department reports…')}</div></div>`;
    }

    const isGen = d.isGeneral;
    const dept = d.department;
    const tab = hodState.activeReportTab;

    // Report Switcher Toolbar
    const reportTabs = `<div class="card span-12" style="padding:14px 18px">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
        <div class="segmented-control" role="tablist">
          <button class="seg-btn ${tab === 'workload' ? 'active' : ''}" data-report-tab="workload">Faculty Workload</button>
          ${!isGen ? `<button class="seg-btn ${tab === 'attendance' ? 'active' : ''}" data-report-tab="attendance">Attendance Health</button>` : ''}
          <button class="seg-btn ${tab === 'marks' ? 'active' : ''}" data-report-tab="marks">Marks & Performance</button>
          ${!isGen ? `<button class="seg-btn ${tab === 'progression' ? 'active' : ''}" data-report-tab="progression">Progression Standing</button>` : ''}
        </div>
        <div style="display:flex;gap:8px">
          <a class="btn secondary small" href="/api/hod/reports?type=${tab}&format=csv" download>⬇ Export CSV</a>
          <button class="btn secondary small" type="button" onclick="window.print()">🖨 Print Summary</button>
        </div>
      </div>
    </div>`;

    let reportBody = '';

    // 1. Workload Report
    if (tab === 'workload') {
      const wk = d.workload || [];
      reportBody = card('Faculty Teaching Workload & Allocation Summary', `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Faculty Member</th>
                <th>Employee No</th>
                <th>Designation</th>
                <th>Assigned Subjects</th>
                <th>Weekly Teaching Hours (L+T+P)</th>
                <th>Workload Status</th>
              </tr>
            </thead>
            <tbody>
              ${wk.map(w => `<tr>
                <td><strong>${esc(w.legal_name)}</strong></td>
                <td><code style="font-variant-numeric:tabular-nums">${esc(w.employee_no)}</code></td>
                <td>${esc(w.designation)}</td>
                <td style="font-variant-numeric:tabular-nums">${w.assigned_subjects}</td>
                <td style="font-variant-numeric:tabular-nums"><strong>${w.weekly_teaching_hours} hrs/wk</strong></td>
                <td>
                  ${w.weekly_teaching_hours >= 12 ? `<span class="badge ok">Full Load</span>` : w.weekly_teaching_hours > 0 ? `<span class="badge warn">Partial Load</span>` : `<span class="badge">Available</span>`}
                </td>
              </tr>`).join('') || `<tr><td colspan="6">${empty('No workload records found.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    // 2. Attendance Health Report
    else if (tab === 'attendance') {
      const att = d.attendanceTrends || [];
      reportBody = card('Observed Student Attendance Trends by Month', `
        <p class="sub" style="margin-bottom:12px">Aggregated across all class groups in ${esc(dept.name)}. Includes present and late entries as attended; excused entries excluded from denominator.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Recorded Sessions</th>
                <th>Attended Entries</th>
                <th>Absent Entries</th>
                <th>Excused</th>
                <th>Observed Rate</th>
              </tr>
            </thead>
            <tbody>
              ${att.map(a => `<tr>
                <td><strong>${esc(a.month)}</strong></td>
                <td style="font-variant-numeric:tabular-nums">${a.recorded}</td>
                <td style="font-variant-numeric:tabular-nums;color:#34C759">${a.attended}</td>
                <td style="font-variant-numeric:tabular-nums;color:#FF3B30">${a.absent}</td>
                <td style="font-variant-numeric:tabular-nums">${a.excused}</td>
                <td style="font-variant-numeric:tabular-nums"><span class="badge ${Number(a.observed_rate) >= 75 ? 'ok' : 'warn'}">${a.observed_rate ?? '—'}%</span></td>
              </tr>`).join('') || `<tr><td colspan="6">${empty('No finalized attendance records.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    // 3. Marks & Assessment Report
    else if (tab === 'marks') {
      const mk = d.marksReport || [];
      reportBody = card('Internal Assessment Averages by Subject', `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Semester</th>
                <th>Scored Components</th>
                <th>Average Score (%)</th>
                <th>Performance Status</th>
              </tr>
            </thead>
            <tbody>
              ${mk.map(m => `<tr>
                <td><strong>${esc(m.subject_code)}</strong> · ${esc(m.subject_title)}</td>
                <td>Semester ${m.semester_no}</td>
                <td style="font-variant-numeric:tabular-nums">${m.scored_count}</td>
                <td style="font-variant-numeric:tabular-nums"><strong>${m.component_average ?? '—'}%</strong></td>
                <td>
                  ${Number(m.component_average) >= 60 ? `<span class="badge ok">Satisfactory</span>` : Number(m.component_average) > 0 ? `<span class="badge warn">Needs Support</span>` : `<span class="badge">In Progress</span>`}
                </td>
              </tr>`).join('') || `<tr><td colspan="5">${empty('No recorded assessment marks yet.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    // 4. Progression Standing Report
    else if (tab === 'progression') {
      const pg = d.progressionTracker || [];
      reportBody = card('Class Progression & Semester Standings', `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Semester</th>
                <th>Class Group</th>
                <th>Currently Active</th>
                <th>Completed Prior Sem</th>
                <th>Promoted Next Sem</th>
                <th>Standing</th>
              </tr>
            </thead>
            <tbody>
              ${pg.map(p => `<tr>
                <td><strong>S${p.semester_no}</strong></td>
                <td><strong>${esc(p.class_name)}</strong></td>
                <td style="font-variant-numeric:tabular-nums">${p.active_count}</td>
                <td style="font-variant-numeric:tabular-nums">${p.completed_count}</td>
                <td style="font-variant-numeric:tabular-nums">${p.promoted_count}</td>
                <td><span class="badge ok">Regular Progress</span></td>
              </tr>`).join('') || `<tr><td colspan="6">${empty('No progression data.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    return header('Department Reports & Analytics', `Department-scoped operational summaries for ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${reportTabs}${reportBody}</div>`;
  }

  // -------------------------------------------------------------
  // 9. SECTION: SECURITY & GOVERNANCE
  // -------------------------------------------------------------
  function renderSecurity() {
    if (!hodState.securityData && !hodState.securityLoading) {
      fetchSecurity();
    }

    const d = hodState.securityData;
    if (!d) {
      return header('Security & Governance', 'Loading security profile…') +
        `<div class="grid"><div class="card span-12">${empty('Loading security oversight…')}</div></div>`;
    }

    const prof = d.profile;
    const sessions = d.sessions || [];
    const deptStaff = d.deptStaffSecurity || [];
    const audits = d.audits || [];

    // Profile Glass Card
    const profileCard = card('Head of Department Identity & Scope', `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
        <div class="avatar" style="width:48px;height:48px;font-size:18px">${esc(prof.name.slice(0, 2).toUpperCase())}</div>
        <div>
          <h3 style="margin:0;font-size:16px">${esc(prof.name)}</h3>
          <p class="sub" style="margin:2px 0 0">${esc(prof.designation)} · <code style="font-variant-numeric:tabular-nums">${esc(prof.employeeNo || 'EMP')}</code></p>
          <span class="badge ok" style="margin-top:4px">${esc(prof.departmentCode)} · ${esc(prof.departmentName)}</span>
        </div>
      </div>
      <p class="sub" style="font-size:12px;margin:0">Department-scoped authority allows staff recruitment, subject assignment, tutor appointments, package approvals, and progression decisions strictly within this department.</p>
    `, 'span-6');

    // Password change card
    const passwordCard = card('Update Password', `
      <form class="form" data-action="password">
        <div class="field">
          <label for="curPwd">Current Password</label>
          <input id="curPwd" name="currentPassword" type="password" autocomplete="current-password" required />
        </div>
        <div class="field">
          <label for="newPwd">New Password (12+ characters)</label>
          <input id="newPwd" name="newPassword" type="password" autocomplete="new-password" minlength="12" required />
        </div>
        <div class="field">
          <label for="confPwd">Confirm New Password</label>
          <input id="confPwd" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required />
        </div>
        <button class="btn" type="submit">Update Password</button>
      </form>
    `, 'span-6');

    // RBAC Governance Matrix
    const governanceCard = card('Role-Based Access Control (RBAC) Governance Boundaries', `
      <div style="display:flex;flex-direction:column;gap:8px;font-size:13px">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold">✔ Permitted:</span>
          <span>Recruit faculty and reset passwords within own department</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold">✔ Permitted:</span>
          <span>Assign department faculty to S1–S8 curriculum offerings</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold">✔ Permitted:</span>
          <span>Assign and replace Class Tutors for department classes</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold">✔ Permitted:</span>
          <span>Review, approve, and final-lock submitted class packages</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold">✔ Permitted:</span>
          <span>Control tutor progression permissions and approve student promotions</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
          <span style="color:#FF3B30;font-weight:bold">✕ Prohibited:</span>
          <span>Cannot be appointed as a Class Tutor (strict HoD ≠ Tutor rule)</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#FF3B30;font-weight:bold">✕ Prohibited:</span>
          <span>Cannot enter attendance or marks for classes not assigned to teach</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#FF3B30;font-weight:bold">✕ Prohibited:</span>
          <span>Cannot create new departments, schemes, or university curricula</span>
        </div>
      </div>
    `, 'span-12');

    // Active Sessions & Revocation
    const sessionsCard = card('Active Sign-In Sessions', `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <p class="sub" style="margin:0">Active devices and browser sessions authenticated under your account.</p>
        <button class="btn secondary small" id="revokeOtherSessionsBtn" type="button">Revoke Other Sessions</button>
      </div>
      <div class="list">
        ${sessions.map((s, idx) => `
          <div class="row" style="display:flex;justify-content:space-between;align-items:center">
            <div>
              <strong>${esc(s.ip || '127.0.0.1')}</strong> · <small>${esc(s.user_agent ? s.user_agent.slice(0, 40) + '…' : 'Browser')}</small>
              <br /><small class="sub">Started ${esc(s.created_at)}</small>
            </div>
            ${idx === 0 ? `<span class="badge ok">Current Session</span>` : `<span class="badge">Active</span>`}
          </div>
        `).join('') || empty('No other active sessions.')}
      </div>
    `, 'span-6');

    // Department Staff Security Oversight
    const staffSecCard = card('Department Staff Security Oversight', `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Staff Member</th>
              <th>Username</th>
              <th>Status</th>
              <th>Must Reset Password</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${deptStaff.map(s => `<tr>
              <td><strong>${esc(s.legal_name)}</strong> <small class="sub">(${esc(s.employee_no)})</small></td>
              <td><code>${esc(s.username || '—')}</code></td>
              <td>${badge(s.user_status)}</td>
              <td>${s.must_change_password ? `<span class="badge warn">Yes</span>` : `<span class="badge ok">No</span>`}</td>
              <td><button class="btn secondary small" data-reset-staff-pwd="${s.staff_id}" data-staff-name="${esc(s.legal_name)}">Reset</button></td>
            </tr>`).join('') || `<tr><td colspan="5">${empty('No staff members.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    `, 'span-6');

    // Recent Audit Log
    const auditCard = card('Recent Department Audit Events', `
      <div class="list">
        ${audits.map(a => `
          <div class="row" style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
              <strong>${esc(a.action)}</strong> · <small>${esc(a.entity_type)} #${esc(a.entity_id)}</small>
              <p class="sub" style="margin:2px 0 0">${esc(a.reason || 'No description recorded')}</p>
            </div>
            <small style="font-variant-numeric:tabular-nums;color:#888">${esc(a.created_at)}</small>
          </div>
        `).join('') || empty('No recent audit events.')}
      </div>
    `, 'span-12');

    return header('Security, Governance & Audit Oversight', `Account protection and institutional boundaries for ${esc(prof.departmentName)}.`) +
      `<div class="grid">${profileCard}${passwordCard}${governanceCard}${sessionsCard}${staffSecCard}${auditCard}</div>`;
  }

  // -------------------------------------------------------------
  // EVENT WIRING & USER INTERACTIONS
  // -------------------------------------------------------------
  function wireEvents() {
    // Navigation jumps
    document.querySelectorAll('[data-hod-goto]').forEach(b => {
      b.onclick = () => {
        goTo(b.dataset.hodGoto);
      };
    });

    // 2. Staff Recruitment Events
    const searchInput = document.getElementById('staffSearchInput');
    if (searchInput) {
      searchInput.oninput = (e) => {
        hodState.staffSearch = e.target.value;
        render();
      };
    }

    document.querySelectorAll('[data-staff-filter]').forEach(b => {
      b.onclick = () => {
        hodState.staffFilter = b.dataset.staffFilter;
        render();
      };
    });

    const openRecruit = document.getElementById('openRecruitModalBtn');
    if (openRecruit) {
      openRecruit.onclick = () => {
        hodState.recruitModalOpen = true;
        render();
      };
    }

    const closeRecruit = document.getElementById('closeRecruitModalBtn');
    const cancelRecruit = document.getElementById('cancelRecruitBtn');
    if (closeRecruit) closeRecruit.onclick = () => { hodState.recruitModalOpen = false; render(); };
    if (cancelRecruit) cancelRecruit.onclick = () => { hodState.recruitModalOpen = false; render(); };

    const recruitForm = document.getElementById('hodRecruitForm');
    if (recruitForm) {
      recruitForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Recruiting…';
        try {
          const res = await api('/api/hod/staff/recruit', {
            method: 'POST',
            body: JSON.stringify({
              name: f.name.value,
              username: f.username.value,
              employeeNo: f.employeeNo.value,
              designation: f.designation.value,
              email: f.email.value
            })
          });
          hodState.recruitModalOpen = false;
          hodState.oneTimeCredentialsModal = res;
          toast('Faculty member recruited successfully.');
          await fetchStaff();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Create Faculty Account';
        }
      };
    }

    const closeCreds = document.getElementById('closeCredsBtn');
    const finishCreds = document.getElementById('finishCredsBtn');
    if (closeCreds) closeCreds.onclick = () => { hodState.oneTimeCredentialsModal = null; render(); };
    if (finishCreds) finishCreds.onclick = () => { hodState.oneTimeCredentialsModal = null; render(); };

    const copyCreds = document.getElementById('copyCredsBtn');
    if (copyCreds) {
      copyCreds.onclick = () => {
        navigator.clipboard?.writeText(copyCreds.dataset.creds).then(() => {
          toast('Credentials copied to clipboard.');
        }).catch(() => {
          toast('Unable to copy automatically.', true);
        });
      };
    }

    document.querySelectorAll('[data-reset-staff-pwd]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.resetStaffPwd;
        const name = b.dataset.staffName;
        if (!confirm(`Reset one-time temporary credentials for ${name}? Prior sessions will be signed out.`)) return;
        b.disabled = true;
        try {
          const res = await api(`/api/hod/staff/${id}/reset-password`, { method: 'POST', body: '{}' });
          hodState.oneTimeCredentialsModal = res;
          toast(`Password reset for ${name}.`);
          render();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    document.querySelectorAll('[data-toggle-staff-status]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.toggleStaffStatus;
        const next = b.dataset.nextStatus;
        b.disabled = true;
        try {
          await api(`/api/hod/staff/${id}/status`, {
            method: 'POST',
            body: JSON.stringify({ status: next })
          });
          toast(`Staff member ${next === 'ACTIVE' ? 'activated' : 'disabled'}.`);
          await fetchStaff();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // 3. Subjects Setup Events
    document.querySelectorAll('[data-sem-filter]').forEach(b => {
      b.onclick = () => {
        hodState.subjectSemesterFilter = b.dataset.semFilter;
        render();
      };
    });

    const subSearchInput = document.getElementById('subjectSearchInput');
    if (subSearchInput) {
      subSearchInput.oninput = (e) => {
        hodState.subjectSearch = e.target.value;
        render();
      };
    }

    document.querySelectorAll('[data-view-syllabus]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.viewSyllabus;
        b.disabled = true;
        try {
          const res = await api(`/api/hod/subjects/${id}/syllabus`);
          hodState.syllabusDrawerSubject = res.subject;
          hodState.syllabusModules = res.modules;
          render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          b.disabled = false;
        }
      };
    });

    const closeSyl = document.getElementById('closeSyllabusBtn');
    const closeSylScrim = document.getElementById('closeSyllabusScrim');
    if (closeSyl) closeSyl.onclick = () => { hodState.syllabusDrawerSubject = null; render(); };
    if (closeSylScrim) closeSylScrim.onclick = () => { hodState.syllabusDrawerSubject = null; render(); };

    document.querySelectorAll('[data-open-assign-faculty]').forEach(b => {
      b.onclick = () => {
        hodState.assignFacultyModal = {
          classGroupId: Number(b.dataset.openAssignFaculty),
          schemeSubjectId: Number(b.dataset.schemeSub),
          subjectCode: b.dataset.subCode,
          subjectTitle: b.dataset.subTitle,
          semesterNo: b.dataset.sem,
          className: b.dataset.className
        };
        render();
      };
    });

    const closeAssign = document.getElementById('closeAssignModalBtn');
    const cancelAssign = document.getElementById('cancelAssignModalBtn');
    if (closeAssign) closeAssign.onclick = () => { hodState.assignFacultyModal = null; render(); };
    if (cancelAssign) cancelAssign.onclick = () => { hodState.assignFacultyModal = null; render(); };

    const assignForm = document.getElementById('assignFacultyForm');
    if (assignForm) {
      assignForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          await api('/api/hod/offerings', {
            method: 'POST',
            body: JSON.stringify({
              classGroupId: Number(f.classGroupId.value),
              schemeSubjectId: Number(f.schemeSubjectId.value),
              staffId: Number(f.staffId.value)
            })
          });
          hodState.assignFacultyModal = null;
          toast('Faculty member assigned to offering.');
          await fetchSubjectsSetup();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save Faculty Assignment';
        }
      };
    }

    // 4. Tutor Assignment Events
    document.querySelectorAll('[data-open-assign-tutor]').forEach(b => {
      b.onclick = () => {
        hodState.assignTutorModal = {
          classGroupId: Number(b.dataset.openAssignTutor),
          className: b.dataset.className,
          semesterNo: b.dataset.sem,
          currentTutorName: b.dataset.tutorName
        };
        render();
      };
    });

    const closeTutor = document.getElementById('closeTutorModalBtn');
    const cancelTutor = document.getElementById('cancelTutorModalBtn');
    if (closeTutor) closeTutor.onclick = () => { hodState.assignTutorModal = null; render(); };
    if (cancelTutor) cancelTutor.onclick = () => { hodState.assignTutorModal = null; render(); };

    const tutorForm = document.getElementById('assignTutorForm');
    if (tutorForm) {
      tutorForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Assigning…';
        try {
          await api('/api/hod/tutors', {
            method: 'POST',
            body: JSON.stringify({
              classGroupId: Number(f.classGroupId.value),
              staffId: Number(f.staffId.value)
            })
          });
          hodState.assignTutorModal = null;
          toast('Class Tutor appointed successfully.');
          await fetchTutors();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Confirm Tutor Assignment';
        }
      };
    }

    // 5. Approvals Inbox Events
    document.querySelectorAll('[data-inspect-package]').forEach(b => {
      b.onclick = () => {
        const id = Number(b.dataset.inspectPackage);
        hodState.packageDrawerId = id;
        fetchPackageDetails(id);
      };
    });

    const closePkg = document.getElementById('closePackageBtn');
    const closePkgScrim = document.getElementById('closePackageScrim');
    if (closePkg) closePkg.onclick = () => { hodState.packageDrawerId = null; render(); };
    if (closePkgScrim) closePkgScrim.onclick = () => { hodState.packageDrawerId = null; render(); };

    document.querySelectorAll('[data-quick-approve-pkg], [data-approve-pkg]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.quickApprovePkg || b.dataset.approvePkg;
        if (!confirm('Approve and final-lock all items in this class package? Once approved, university marks and attendance records become permanent.')) return;
        b.disabled = true;
        try {
          await api(`/api/hod/packages/${id}/approve`, { method: 'POST', body: '{}' });
          toast('Class package approved and final-locked.');
          hodState.packageDrawerId = null;
          await fetchApprovals();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    document.querySelectorAll('[data-open-return-pkg]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.openReturnPkg;
        hodState.returnModalItem = {
          packageId: id,
          title: `Return Entire Class Package #${id}`
        };
        render();
      };
    });

    document.querySelectorAll('[data-open-return-item]').forEach(b => {
      b.onclick = () => {
        hodState.returnModalItem = {
          itemId: b.dataset.openReturnItem,
          title: `Return Item: ${b.dataset.itemTitle}`
        };
        render();
      };
    });

    const closeRet = document.getElementById('closeReturnModalBtn');
    const cancelRet = document.getElementById('cancelReturnModalBtn');
    if (closeRet) closeRet.onclick = () => { hodState.returnModalItem = null; render(); };
    if (cancelRet) cancelRet.onclick = () => { hodState.returnModalItem = null; render(); };

    const returnForm = document.getElementById('returnReasonForm');
    if (returnForm) {
      returnForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const reason = f.reason.value.trim();
        const m = hodState.returnModalItem;
        if (!m || reason.length < 4) return toast('Enter a meaningful return reason.', true);

        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        try {
          if (m.packageId) {
            await api(`/api/hod/packages/${m.packageId}/return`, {
              method: 'POST',
              body: JSON.stringify({ reason })
            });
            toast('Package returned to Class Tutor.');
          } else if (m.itemId) {
            await api(`/api/hod/items/${m.itemId}/decision`, {
              method: 'POST',
              body: JSON.stringify({ decision: 'RETURN', reason })
            });
            toast('Item returned for faculty revision.');
          }
          hodState.returnModalItem = null;
          if (hodState.packageDrawerId) {
            await fetchPackageDetails(hodState.packageDrawerId);
          }
          await fetchApprovals();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      };
    }

    document.querySelectorAll('[data-item-decision="approve"]').forEach(b => {
      b.onclick = async () => {
        const itemId = b.dataset.itemId;
        b.disabled = true;
        try {
          await api(`/api/hod/items/${itemId}/decision`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'APPROVE' })
          });
          toast('Item approved.');
          if (hodState.packageDrawerId) {
            await fetchPackageDetails(hodState.packageDrawerId);
          }
          await fetchApprovals();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // 6. Progression Control Events
    document.querySelectorAll('[data-toggle-prog-perm]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.toggleProgPerm;
        const cur = Number(b.dataset.current);
        const next = cur === 1 ? 0 : 1;
        b.disabled = true;
        try {
          await api(`/api/hod/classes/${id}/progression-permission`, {
            method: 'POST',
            body: JSON.stringify({ allowed: next })
          });
          toast(`Tutor progression submissions ${next === 1 ? 'allowed' : 'locked'}.`);
          await fetchProgression();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    document.querySelectorAll('[data-open-approve-prog]').forEach(b => {
      b.onclick = () => {
        hodState.progressionApproveModal = {
          requestId: b.dataset.openApproveProg,
          studentName: b.dataset.name,
          registerNumber: b.dataset.reg,
          targetSemesterNo: b.dataset.targetSem
        };
        render();
      };
    });

    const closeProg = document.getElementById('closeProgModalBtn');
    const cancelProg = document.getElementById('cancelProgModalBtn');
    if (closeProg) closeProg.onclick = () => { hodState.progressionApproveModal = null; render(); };
    if (cancelProg) cancelProg.onclick = () => { hodState.progressionApproveModal = null; render(); };

    const progForm = document.getElementById('progApproveForm');
    if (progForm) {
      progForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        try {
          await api(`/api/hod/progression/${f.requestId.value}/decision`, {
            method: 'POST',
            body: JSON.stringify({
              decision: 'APPROVE',
              targetClassGroupId: Number(f.targetClassGroupId.value)
            })
          });
          hodState.progressionApproveModal = null;
          toast('Student semester progression approved.');
          await fetchProgression();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      };
    }

    document.querySelectorAll('[data-decision-prog="RETURN"]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.progId;
        const reason = prompt('Reason for returning/denying progression (required):');
        if (!reason || reason.trim().length < 4) return toast('A valid reason is required.', true);
        b.disabled = true;
        try {
          await api(`/api/hod/progression/${id}/decision`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'RETURN', reason: reason.trim() })
          });
          toast('Progression request returned.');
          await fetchProgression();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // 7. My Teaching Events
    document.querySelectorAll('[data-open-record-att]').forEach(b => {
      b.onclick = async () => {
        const offId = Number(b.dataset.openRecordAtt);
        const off = hodState.teachingData?.offerings?.find(o => o.offering_id === offId);
        if (!off) return;
        b.disabled = true;
        try {
          const roster = await api(`/api/classes/${off.class_group_id}/roster`);
          hodState.attendanceModalOffering = off;
          hodState.attendanceRoster = roster.items || [];
          render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          b.disabled = false;
        }
      };
    });

    const closeAtt = document.getElementById('closeAttModalBtn');
    const cancelAtt = document.getElementById('cancelAttModalBtn');
    if (closeAtt) closeAtt.onclick = () => { hodState.attendanceModalOffering = null; render(); };
    if (cancelAtt) cancelAtt.onclick = () => { hodState.attendanceModalOffering = null; render(); };

    const attForm = document.getElementById('hodAttForm');
    if (attForm) {
      attForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const entries = [...f.querySelectorAll('[data-att-student]')].map(s => ({
          enrollmentId: Number(s.dataset.attStudent),
          status: s.value
        }));

        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          await api('/api/hod/my-teaching/attendance', {
            method: 'POST',
            body: JSON.stringify({
              offeringId: Number(f.offeringId.value),
              sessionDate: f.sessionDate.value,
              periodNo: Number(f.periodNo.value),
              durationMinutes: Number(f.durationMinutes.value),
              entries
            })
          });
          hodState.attendanceModalOffering = null;
          toast('Attendance batch recorded.');
          await fetchMyTeaching();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save Attendance Batch';
        }
      };
    }

    document.querySelectorAll('[data-open-enter-marks]').forEach(b => {
      b.onclick = async () => {
        const offId = Number(b.dataset.openEnterMarks);
        const off = hodState.teachingData?.offerings?.find(o => o.offering_id === offId);
        if (!off) return;
        b.disabled = true;
        try {
          const comps = await api(`/api/offerings/${offId}/components`);
          const roster = await api(`/api/classes/${off.class_group_id}/roster`);
          hodState.marksModalOffering = off;
          hodState.marksComponents = comps.items || [];
          hodState.marksRoster = roster.items || [];
          render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          b.disabled = false;
        }
      };
    });

    const closeMarks = document.getElementById('closeMarksModalBtn');
    const cancelMarks = document.getElementById('cancelMarksModalBtn');
    if (closeMarks) closeMarks.onclick = () => { hodState.marksModalOffering = null; render(); };
    if (cancelMarks) cancelMarks.onclick = () => { hodState.marksModalOffering = null; render(); };

    const marksForm = document.getElementById('hodMarksForm');
    if (marksForm) {
      marksForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const compId = Number(f.componentId.value);
        const entries = [...f.querySelectorAll('[data-marks-student]')].map(s => ({
          enrollmentId: Number(s.dataset.marksStudent),
          componentId: compId,
          score: Number(s.value)
        }));

        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          await api('/api/hod/my-teaching/marks', {
            method: 'POST',
            body: JSON.stringify({
              offeringId: Number(f.offeringId.value),
              entries
            })
          });
          hodState.marksModalOffering = null;
          toast('Marks batch recorded.');
          await fetchMyTeaching();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save Marks Batch';
        }
      };
    }

    document.querySelectorAll('[data-submit-teaching-batch]').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.dataset.submitTeachingBatch);
        b.disabled = true;
        try {
          await api('/api/hod/my-teaching/submit', {
            method: 'POST',
            body: JSON.stringify({ batchId: id })
          });
          toast('Record batch submitted to Class Tutor.');
          await fetchMyTeaching();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // 8. Reports Events
    document.querySelectorAll('[data-report-tab]').forEach(b => {
      b.onclick = () => {
        hodState.activeReportTab = b.dataset.reportTab;
        render();
      };
    });

    // 9. Security Events
    const revokeBtn = document.getElementById('revokeOtherSessionsBtn');
    if (revokeBtn) {
      revokeBtn.onclick = async () => {
        if (!confirm('Revoke all other active web sessions? You will stay signed in on this browser.')) return;
        revokeBtn.disabled = true;
        try {
          await api('/api/hod/security/revoke-others', { method: 'POST', body: '{}' });
          toast('Other active sessions revoked.');
          await fetchSecurity();
        } catch (e) {
          toast(e.message, true);
          revokeBtn.disabled = false;
        }
      };
    }
  }

  return {
    renderOverview,
    renderStaffRecruitment,
    renderSubjectsSetup,
    renderClassTutors,
    renderApprovals,
    renderProgression,
    renderMyTeaching,
    renderReports,
    renderSecurity,
    wireEvents
  };
}
