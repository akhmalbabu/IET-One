// IET One — Classic Apple / iOS Frosted Glass HoD Portal UI & Client Controller
// 9 Exact Sections: Overview, Staff Recruitment, Subjects Setup, Class Tutor Assignment,
// Approvals, Progression, My Teaching, Reports, Security.

import { createFacultyPortal } from './faculty-portal-ui.js';
import { createCohortControl } from './cohort-control-ui.js';

export function createHodPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || ((n, cls) => '');
  const teachingCtrl = createFacultyPortal(ctx);
  const cohortCtrl = createCohortControl(ctx);

  const errorCard = ctx.errorCard || ((msg, retry) => `
    <div class="card span-12 error-card">
      <div class="error-card-inner">
        <div class="error-card-icon" aria-hidden="true">${ietIcon('alert-triangle', 'iet-icon-lg')}</div>
        <div class="error-card-body">
          <h3 class="error-card-title">Unable to load data</h3>
          <p class="error-card-text">${esc(msg || 'An unexpected network error occurred.')}</p>
        </div>
        ${retry ? `<button class="btn small error-retry-btn" type="button" onclick="${esc(retry)}">Retry</button>` : ''}
      </div>
    </div>
  `);
  const loadingCard = ctx.loadingCard || ((msg = 'Loading…') => `
    <div class="card span-12 loading-card">
      <div class="loader-spinner" aria-hidden="true"></div>
      <p class="loading-label">${esc(msg)}</p>
    </div>
  `);

  function formatTimeRemaining(isoStr) {
    if (!isoStr) return '';
    const diff = new Date(isoStr).getTime() - Date.now();
    if (diff <= 0) return 'Expired';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    if (hrs > 0) return `in ${hrs}h ${mins}m`;
    return `in ${mins}m`;
  }

  const hodState = {
    // 1. Overview
    overviewData: null,
    overviewLoading: false,
    overviewError: null,

    // 2. Staff Recruitment
    staffData: null,
    staffLoading: false,
    staffError: null,
    staffSearch: '',
    staffFilter: 'ALL', // 'ALL' | 'ACTIVE' | 'DISABLED' | 'TUTORS' | 'TEACHING'
    recruitModalOpen: false,
    editStaffModalData: null,
    passwordResetModalData: null,
    oneTimeCredentialsModal: null,

    // 3. Subjects Setup
    subjectsData: null,
    subjectsLoading: false,
    subjectsError: null,
    subjectSearch: '',
    subjectSemesterFilter: 'ALL', // 'ALL' | '1' .. '8'
    subjectSubNav: 'branch', // 'branch' | 'incoming' | 'outgoing'
    staffRequestsData: null,
    staffRequestsLoading: false,
    staffRequestsError: null,
    syllabusDrawerSubject: null,
    syllabusLoading: false,
    assignFacultyModal: null, // { classGroupId, schemeSubjectId, subjectCode, subjectTitle, semesterNo, className }
    reassignModalData: null, // { requestId, offeringId, subjectCode, subjectTitle, className, currentFacultyName }
    declineModalData: null, // { requestId, subjectCode, className }
    replacementModalData: null, // { requestId, subjectCode, facultyName }

    // Minor Programme
    minorTracksData: null,
    minorTracksLoading: false,
    minorTracksError: null,
    activeMinorTrackId: null,
    minorRosterData: null,
    minorRosterLoading: false,
    minorEligibleData: null,
    minorEligibleLoading: false,
    minorSubmissionsData: null,
    minorSubmissionsLoading: false,
    minorCreateTrackModal: false,
    minorEditTrackModal: null, // track object
    minorAddSubjectModal: null, // { trackId, trackTitle, startSemester, endSemester, subject: null }
    minorExamResultModal: null, // { enrollmentId, studentName, registerNumber, currentMinorSemester, trackTitle, defaultResult }
    minorReviewModal: null, // { submissionId, title, action: 'approve' | 'return' }

    // 4. Class Tutor Assignment
    tutorsData: null,
    tutorsLoading: false,
    tutorsError: null,
    assignTutorModal: null, // { classGroupId, className, semesterNo, currentTutorName }

    // 5. Approvals Inbox
    approvalsData: null,
    approvalsLoading: false,
    approvalsError: null,
    approvalsSubTab: 'packages', // 'packages' | 'unlock_requests'
    unlockRequestsData: null,
    unlockRequestsLoading: false,
    rejectUnlockModalData: null, // { id }
    packageDrawerId: null,
    packageData: null,
    packageLoading: false,
    returnModalItem: null, // { packageId, itemId, title }

    // 6. Progression
    progressionData: null,
    progressionLoading: false,
    progressionError: null,
    progressionApproveModal: null, // { requestId, studentName, registerNumber, targetSemesterNo, targetClasses }

    // 7. My Teaching
    teachingData: null,
    teachingLoading: false,
    teachingError: null,
    attendanceModalOffering: null, // offering object
    attendanceEntries: [],
    marksModalOffering: null, // offering object
    marksComponents: [],
    marksEntries: [],

    // 8. Reports
    reportsData: null,
    reportsLoading: false,
    reportsError: null,
    activeReportTab: 'workload', // 'workload' | 'attendance' | 'marks' | 'progression'

    // 9. Security
    securityData: null,
    securityLoading: false,
    securityError: null
  };

  // Global window retry helper for HoD portal
  window.__retryHod = function(tab) {
    if (tab === 'overview') {
      hodState.overviewError = null;
      fetchOverview();
    } else if (tab === 'staff') {
      hodState.staffError = null;
      fetchStaff();
    } else if (tab === 'subjects') {
      hodState.subjectsError = null;
      fetchSubjectsSetup();
    } else if (tab === 'tutors') {
      hodState.tutorsError = null;
      fetchTutors();
    } else if (tab === 'approvals') {
      hodState.approvalsError = null;
      fetchApprovals();
    } else if (tab === 'progression') {
      hodState.progressionError = null;
      fetchProgression();
    } else if (tab === 'teaching') {
      hodState.teachingError = null;
      fetchMyTeaching();
    } else if (tab === 'reports') {
      hodState.reportsError = null;
      fetchReports();
    } else if (tab === 'security') {
      hodState.securityError = null;
      fetchSecurity();
    }
    render();
  };

  // -------------------------------------------------------------
  // DATA FETCHING HELPERS
  // -------------------------------------------------------------
  async function fetchOverview() {
    if (hodState.overviewLoading) return;
    hodState.overviewLoading = true;
    hodState.overviewError = null;
    try {
      hodState.overviewData = await api('/api/hod/overview');
      hodState.overviewError = null;
    } catch (e) {
      console.error('Fetch HoD overview failed:', e);
      hodState.overviewError = e.message || 'Failed to load department overview.';
    } finally {
      hodState.overviewLoading = false;
      render();
    }
  }

  async function fetchStaff() {
    if (hodState.staffLoading) return;
    hodState.staffLoading = true;
    hodState.staffError = null;
    try {
      hodState.staffData = await api('/api/hod/staff');
      hodState.staffError = null;
    } catch (e) {
      console.error('Fetch HoD staff failed:', e);
      hodState.staffError = e.message || 'Failed to load staff directory.';
    } finally {
      hodState.staffLoading = false;
      render();
    }
  }

  async function fetchSubjectsSetup() {
    if (hodState.subjectsLoading) return;
    hodState.subjectsLoading = true;
    hodState.subjectsError = null;
    try {
      hodState.subjectsData = await api('/api/hod/subjects-setup');
      hodState.subjectsError = null;
    } catch (e) {
      console.error('Fetch HoD subjects setup failed:', e);
      hodState.subjectsError = e.message || 'Failed to load subjects setup.';
    } finally {
      hodState.subjectsLoading = false;
      render();
    }
  }

  async function fetchStaffRequests() {
    if (hodState.staffRequestsLoading) return;
    hodState.staffRequestsLoading = true;
    hodState.staffRequestsError = null;
    try {
      hodState.staffRequestsData = await api('/api/hod/staff-requests');
      hodState.staffRequestsError = null;
    } catch (e) {
      console.error('Fetch HoD staff requests failed:', e);
      hodState.staffRequestsError = e.message || 'Failed to load staff requests.';
    } finally {
      hodState.staffRequestsLoading = false;
      render();
    }
  }

  async function fetchMinorTracks() {
    if (hodState.minorTracksLoading) return;
    hodState.minorTracksLoading = true;
    hodState.minorTracksError = null;
    try {
      const data = await api('/api/minor/tracks');
      hodState.minorTracksData = data;
      if (!hodState.activeMinorTrackId && data.tracks && data.tracks.length > 0) {
        hodState.activeMinorTrackId = data.tracks[0].id;
      }
      hodState.minorTracksError = null;
    } catch (e) {
      console.error('Fetch minor tracks failed:', e);
      hodState.minorTracksError = e.message || 'Failed to load Minor tracks.';
    } finally {
      hodState.minorTracksLoading = false;
      render();
    }
  }

  async function fetchMinorEligible(trackId) {
    if (!trackId) return;
    hodState.minorEligibleLoading = true;
    try {
      const data = await api(`/api/minor/tracks/${trackId}/eligible-students`);
      hodState.minorEligibleData = { trackId, students: data.students || [] };
    } catch (e) {
      toast(e.message || 'Failed to load eligible students.', true);
    } finally {
      hodState.minorEligibleLoading = false;
      render();
    }
  }

  async function fetchMinorRoster(trackId) {
    if (!trackId) return;
    hodState.minorRosterLoading = true;
    try {
      const data = await api(`/api/minor/tracks/${trackId}/roster`);
      hodState.minorRosterData = { trackId, roster: data.roster || [] };
    } catch (e) {
      toast(e.message || 'Failed to load minor roster.', true);
    } finally {
      hodState.minorRosterLoading = false;
      render();
    }
  }

  async function fetchMinorSubmissions() {
    if (hodState.minorSubmissionsLoading) return;
    hodState.minorSubmissionsLoading = true;
    try {
      const data = await api('/api/minor/submissions');
      hodState.minorSubmissionsData = data;
    } catch (e) {
      console.error('Fetch minor submissions failed:', e);
    } finally {
      hodState.minorSubmissionsLoading = false;
      render();
    }
  }

  async function fetchTutors() {
    if (hodState.tutorsLoading) return;
    hodState.tutorsLoading = true;
    hodState.tutorsError = null;
    try {
      hodState.tutorsData = await api('/api/hod/tutor-assignment');
      hodState.tutorsError = null;
    } catch (e) {
      console.error('Fetch HoD tutors failed:', e);
      hodState.tutorsError = e.message || 'Failed to load class tutor assignments.';
    } finally {
      hodState.tutorsLoading = false;
      render();
    }
  }

  async function fetchApprovals() {
    if (hodState.approvalsLoading) return;
    hodState.approvalsLoading = true;
    hodState.approvalsError = null;
    try {
      const [appr, unl] = await Promise.all([
        api('/api/hod/approvals'),
        api('/api/hod/attendance-unlock-requests').catch(() => ({ requests: [] }))
      ]);
      hodState.approvalsData = appr;
      hodState.unlockRequestsData = unl?.requests || [];
      hodState.approvalsError = null;
    } catch (e) {
      console.error('Fetch HoD approvals failed:', e);
      hodState.approvalsError = e.message || 'Failed to load approvals inbox.';
    } finally {
      hodState.approvalsLoading = false;
      render();
    }
  }

  async function fetchAttendanceUnlockRequests() {
    try {
      const unl = await api('/api/hod/attendance-unlock-requests');
      hodState.unlockRequestsData = unl?.requests || [];
      render();
    } catch (e) {
      console.error('Fetch unlock requests failed:', e);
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
    hodState.progressionError = null;
    try {
      hodState.progressionData = await api('/api/hod/progression');
      hodState.progressionError = null;
    } catch (e) {
      console.error('Fetch HoD progression failed:', e);
      hodState.progressionError = e.message || 'Failed to load progression review.';
    } finally {
      hodState.progressionLoading = false;
      render();
    }
  }

  async function fetchMyTeaching() {
    if (hodState.teachingLoading) return;
    hodState.teachingLoading = true;
    hodState.teachingError = null;
    try {
      hodState.teachingData = await api('/api/hod/my-teaching');
      hodState.teachingError = null;
    } catch (e) {
      console.error('Fetch HoD my teaching failed:', e);
      hodState.teachingError = e.message || 'Failed to load teaching assignments.';
    } finally {
      hodState.teachingLoading = false;
      render();
    }
  }

  async function fetchReports() {
    if (hodState.reportsLoading) return;
    hodState.reportsLoading = true;
    hodState.reportsError = null;
    try {
      hodState.reportsData = await api('/api/hod/reports');
      hodState.reportsError = null;
    } catch (e) {
      console.error('Fetch HoD reports failed:', e);
      hodState.reportsError = e.message || 'Failed to load department reports.';
    } finally {
      hodState.reportsLoading = false;
      render();
    }
  }

  async function fetchSecurity() {
    if (hodState.securityLoading) return;
    hodState.securityLoading = true;
    hodState.securityError = null;
    try {
      hodState.securityData = await api('/api/hod/security');
      hodState.securityError = null;
    } catch (e) {
      console.error('Fetch HoD security failed:', e);
      hodState.securityError = e.message || 'Failed to load security profile.';
    } finally {
      hodState.securityLoading = false;
      render();
    }
  }

  // -------------------------------------------------------------
  // 1. SECTION: OVERVIEW
  // -------------------------------------------------------------
  function renderOverview() {
    if (!hodState.overviewData && !hodState.overviewLoading && !hodState.overviewError) {
      fetchOverview();
    }

    if (hodState.overviewError) {
      return header('Department Overview', 'Departmental performance indicators') +
        `<div class="grid">${errorCard(hodState.overviewError, "window.__retryHod('overview')")}</div>`;
    }

    const d = hodState.overviewData;
    if (!d || hodState.overviewLoading) {
      return header('Department Overview', 'Loading departmental performance indicators…') +
        `<div class="grid">${loadingCard('Loading department overview…')}</div>`;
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
          ${ietIcon('alert-triangle', 'iet-icon-lg')}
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
          <button class="btn small" type="button" data-hod-goto="Staff Recruitment">${ietIcon('user-plus')} Recruit Faculty</button>
          ${!isGen ? `<button class="btn secondary small" type="button" data-hod-goto="Subjects Setup">${ietIcon('book-open')} Setup Subjects</button>` : ''}
          ${!isGen ? `<button class="btn secondary small" type="button" data-hod-goto="Class Tutor Assignment">${ietIcon('graduation-cap')} Class Tutors</button>` : ''}
          ${!isGen ? `<button class="btn secondary small" type="button" data-hod-goto="Approvals">${ietIcon('clipboard-check')} Review Packages (${k.pendingPackagesCount || 0})</button>` : ''}
          ${isGen ? `<button class="btn secondary small" type="button" data-hod-goto="My Teaching">${ietIcon('book-open')} My Teaching</button>` : ''}
          <button class="btn secondary small" type="button" data-hod-goto="Reports">${ietIcon('file-text')} Open Reports</button>
        </div>
      </div>
    </div>`;

    // Snapshot Table
    let snapshotCard = '';
    if (isGen) {
      const snap = d.offeringsSnapshot || [];
      snapshotCard = card('Handled General Courses across Academic Branches', `
        <p class="sub" style="margin-bottom:12px">General Department (${esc(dept.code)}) provides foundational math, science, and engineering instruction across B.Tech branches. Subject offerings and scheduling are configured by each academic branch.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Branch</th>
                <th>Class</th>
                <th>Subject</th>
                <th>Credits</th>
                <th>Assigned Faculty</th>
                <th>Allocation Status</th>
              </tr>
            </thead>
            <tbody>
              ${snap.map(o => `<tr>
                <td><strong>${esc(o.branch_code)}</strong></td>
                <td>${esc(o.class_name)}</td>
                <td><strong>${esc(o.subject_code)}</strong> · ${esc(o.subject_title)}</td>
                <td style="font-variant-numeric:tabular-nums">${o.credits} cr</td>
                <td>${o.faculty_name ? `<span class="badge ok">${esc(o.faculty_name)}</span> <small class="sub">(${esc(o.faculty_emp_no)})</small>` : `<span class="badge warn">Unassigned</span>`}</td>
                <td><span class="badge ${o.faculty_name ? 'ok' : 'warn'}">${o.faculty_name ? 'Assigned' : 'Branch Assign Pending'}</span></td>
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

    const inChargeSubtitle = dept.is_in_charge ? ` [HoD-in-Charge · Home: ${esc(dept.home_department_code)}]` : '';
    return header(`Head of Department — ${esc(dept.name)}`, `Academic governance and curriculum administration for ${esc(dept.code)}.${inChargeSubtitle}`) +
      `<div class="grid">${alertBanner}${quickActions}${kpiCards}${snapshotCard}</div>`;
  }

  // -------------------------------------------------------------
  // 2. SECTION: STAFF RECRUITMENT (OWN DEPARTMENT)
  // -------------------------------------------------------------
  function renderStaffRecruitment() {
    if (!hodState.staffData && !hodState.staffLoading && !hodState.staffError) {
      fetchStaff();
    }

    if (hodState.staffError) {
      return header('Staff Recruitment & Faculty Directory', 'Faculty and department staffing overview') +
        `<div class="grid">${errorCard(hodState.staffError, "window.__retryHod('staff')")}</div>`;
    }

    const d = hodState.staffData;
    if (!d || hodState.staffLoading) {
      return header('Staff Recruitment & Faculty Directory', 'Loading staff directory…') +
        `<div class="grid">${loadingCard('Loading staff directory…')}</div>`;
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
        <section class="card span-6" style="border:1px solid var(--border-subtle);background:var(--surface-subtle)">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
            <div>
              <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px">
                <strong>${esc(s.legal_name)}</strong>
                ${s.is_hod ? `<span class="badge ok">Head of Department</span>` : ''}
                ${s.is_tutor ? `<span class="badge">Tutor: ${esc(s.tutor_class_name || 'Assigned')}</span>` : ''}
              </div>
              <p class="sub" style="margin:0">${esc(s.designation)} · <code style="font-variant-numeric:tabular-nums">${esc(s.employee_no)}</code></p>
              <p class="sub" style="margin:2px 0 0;font-size:12px">Username: <strong>${esc(s.username || '—')}</strong> ${s.email ? `· ${esc(s.email)}` : '· <span style="color:var(--muted)">—</span>'}</p>
            </div>
            <div>
              ${badge(s.status)}
            </div>
          </div>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(0,0,0,0.06);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <span class="sub" style="font-size:12px">${s.active_offerings_count} active teaching slot(s)</span>
            <div class="action-group" style="margin:0">
              <button class="btn secondary small" data-edit-staff="${s.id}" type="button">Edit</button>
              <button class="btn secondary small" data-reset-staff-pwd="${s.id}" data-staff-name="${esc(s.legal_name)}" data-username="${esc(s.username || '')}" type="button">Set Password</button>
              ${!s.is_hod ? `<button class="btn ${s.status === 'ACTIVE' ? 'danger' : 'secondary'} small" data-toggle-staff-status="${s.id}" data-staff-name="${esc(s.legal_name)}" data-next-status="${s.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'}" type="button">${s.status === 'ACTIVE' ? 'Revoke' : 'Activate'}</button>` : ''}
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
                <label for="rfEmail">Email (Optional)</label>
                <input id="rfEmail" name="email" type="email" placeholder="ietfaculty@uoc.ac.in" />
              </div>
            </div>
            <p class="helper" style="margin-top:10px">Default password is automatically set to: <code>password</code></p>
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
            <p style="margin:0 0 6px"><strong>Default Password:</strong> <code style="font-size:16px;color:#007AFF">${esc(c.temporaryPassword)}</code></p>
            <p class="sub" style="margin:6px 0 0;font-size:12px">User is prompted to set a new password on sign in.</p>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
            <button class="btn secondary" id="copyCredsBtn" type="button" data-creds="${esc(c.username)} | ${esc(c.temporaryPassword)}">Copy to Clipboard</button>
            <button class="btn" id="finishCredsBtn" type="button">Dismiss</button>
          </div>
        </div>
      </dialog>`;
    }

    // Supporting Department Faculty Grid (Read-only)
    const sharedStaffGrid = d.sharedSupportingStaff && d.sharedSupportingStaff.length > 0 ? `
      <div class="card span-12" style="margin-top:16px">
        <div style="margin-bottom:12px">
          <h3 style="margin:0 0 4px;font-size:16px;font-weight:700">Shared Supporting Faculty (${d.sharedSupportingStaff.length})</h3>
          <p class="sub" style="margin:0">Faculty from linked supporting departments eligible to teach and tutor in this combined branch. Account management is governed by their home departments.</p>
        </div>
        <div class="grid" style="gap:12px">
          ${d.sharedSupportingStaff.map(s => `
            <section class="card span-6" style="border:1px solid var(--border-subtle);background:var(--surface-subtle)">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                <div>
                  <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px;flex-wrap:wrap">
                    <strong>${esc(s.legal_name)}</strong>
                    <span class="badge" style="background:rgba(124,58,237,0.1);color:#7c3aed;font-weight:600">Home: ${esc(s.home_department_code)}</span>
                    ${s.is_tutor ? `<span class="badge">Tutor: ${esc(s.tutor_class_name || 'Assigned')}</span>` : ''}
                  </div>
                  <p class="sub" style="margin:0">${esc(s.designation)} · <code style="font-variant-numeric:tabular-nums">${esc(s.employee_no)}</code></p>
                  <p class="sub" style="margin:2px 0 0;font-size:12px">Username: <strong>${esc(s.username || '—')}</strong> ${s.email ? `· ${esc(s.email)}` : ''}</p>
                </div>
                <div>
                  <span class="badge ok">Supporting</span>
                </div>
              </div>
              <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(0,0,0,0.06);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                <span class="sub" style="font-size:12px">${s.active_offerings_count} active teaching slot(s)</span>
                <span class="badge" style="opacity:0.7">Managed by ${esc(s.home_department_code)} HoD</span>
              </div>
            </section>
          `).join('')}
        </div>
      </div>
    ` : '';

    return header('Staff Recruitment & Faculty Directory', `Manage faculty members of ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${toolbar}${staffGrid}${sharedStaffGrid}</div>${recruitModal}${credsModal}${renderEditStaffModal()}${renderSetPasswordModal()}`;
  }

  // Edit Faculty Details Modal
  function renderEditStaffModal() {
    const data = hodState.editStaffModalData;
    if (!data) return '';

    return `
      <dialog class="modal-sheet" id="hodEditStaffDialog" open aria-labelledby="editStaffTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="editStaffTitle">Edit Faculty Details</h2>
              <p>Update profile and credentials for staff member</p>
            </div>
            <button class="icon-button drawer-close" id="closeEditStaffModalBtn" type="button" aria-label="Close">×</button>
          </div>
          <form class="form" id="hodEditStaffForm">
            <div class="field">
              <label for="esName">Full Legal Name *</label>
              <input id="esName" name="name" value="${esc(data.legalName || '')}" required minlength="3" maxlength="160">
            </div>
            <div class="form two">
              <div class="field">
                <label for="esLogin">Username (login ID) *</label>
                <input id="esLogin" name="username" value="${esc(data.username || '')}" required minlength="3" maxlength="48" pattern="^[a-zA-Z0-9_.-]+$">
              </div>
              <div class="field">
                <label for="esEmail">Email (Optional)</label>
                <input id="esEmail" name="email" type="email" value="${esc(data.email || '')}" placeholder="ietfaculty@uoc.ac.in">
              </div>
            </div>
            <div class="form two">
              <div class="field">
                <label for="esDesig">Designation *</label>
                <select id="esDesig" name="designation">
                  ${['Assistant Professor', 'Associate Professor', 'Professor', 'Adjunct Faculty', 'Lecturer', 'Senior Professor'].map(des => `
                    <option value="${des}" ${des === data.designation ? 'selected' : ''}>${des}</option>
                  `).join('')}
                </select>
              </div>
              <div class="field">
                <label for="esStatus">Status *</label>
                <select id="esStatus" name="status">
                  <option value="ACTIVE" ${data.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
                  <option value="DISABLED" ${data.status === 'DISABLED' ? 'selected' : ''}>Inactive / Disabled</option>
                </select>
              </div>
            </div>
            <div class="actions" style="margin-top:20px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelEditStaffBtn">Cancel</button>
              <button class="btn" type="submit">Save Changes</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Shared Apple-Standard Set Password Modal for Staff
  function renderSetPasswordModal() {
    const data = hodState.passwordResetModalData;
    if (!data) return '';

    return `
      <dialog class="modal-sheet" id="hodSetPasswordDialog" open aria-labelledby="hodSetPassTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="hodSetPassTitle">Set / Reset Password</h2>
              <p>Set a secure custom password for this faculty member</p>
            </div>
            <button class="icon-button drawer-close" id="closeHodSetPassBtn" type="button" aria-label="Close">×</button>
          </div>
          <form class="form" id="hodSetPasswordForm" style="display:flex;flex-direction:column;gap:16px">
            <div class="card" style="background:var(--surface-subtle);padding:14px;margin:0">
              <div style="font-size:13px;color:var(--muted);font-weight:600">Target User</div>
              <div style="font-size:17px;font-weight:750;color:var(--text);margin-top:2px">${esc(data.name || '')}</div>
              <div style="font-size:13px;color:var(--muted)">Username: <code>${esc(data.username || '')}</code> · Role: <strong>${esc(data.role || 'Faculty Member')}</strong></div>
            </div>

            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <label for="inputHodNewPassword" style="margin:0">New Password *</label>
                <button class="btn secondary small" type="button" id="btnHodGenStrongPass" style="font-size:11px;padding:3px 8px">
                  ${ietIcon('zap')} Generate Strong Password
                </button>
              </div>
              <div style="position:relative">
                <input id="inputHodNewPassword" name="password" type="password" required minlength="8" placeholder="Enter custom password (min 8 characters)" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleHodShowPass" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
            </div>

            <div class="field">
              <label for="inputHodConfirmPassword">Confirm Password *</label>
              <div style="position:relative">
                <input id="inputHodConfirmPassword" name="confirmPassword" type="password" required minlength="8" placeholder="Re-enter password to confirm" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleHodShowConfirm" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
              <small class="helper" id="hodPassMatchHelper">Password must be at least 8 characters.</small>
            </div>

            <div class="field" style="display:flex;align-items:center;gap:10px;margin-top:4px">
              <input type="checkbox" id="checkHodMustChangePass" name="mustChangePassword" checked style="width:18px;height:18px;margin:0">
              <label for="checkHodMustChangePass" style="margin:0;font-weight:500;font-size:13px;cursor:pointer">
                Require user to change password on next sign-in
              </label>
            </div>

            <small class="helper" style="color:var(--muted)">
              Setting a new password immediately invalidates all active web sessions for this account.
            </small>

            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelHodSetPassBtn">Cancel</button>
              <button class="btn" type="submit">Save Password</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // -------------------------------------------------------------
  // 3. SECTION: SUBJECTS SETUP & CURRICULUM OFFERINGS
  // -------------------------------------------------------------
  function renderSubjectsSetup() {
    if (!hodState.subjectsData && !hodState.subjectsLoading && !hodState.subjectsError) {
      fetchSubjectsSetup();
    }

    if (hodState.subjectsError) {
      return header('Subjects Setup & Faculty Assignment', 'Curriculum offerings and faculty allocations') +
        `<div class="grid">${errorCard(hodState.subjectsError, "window.__retryHod('subjects')")}</div>`;
    }

    const d = hodState.subjectsData;
    if (!d || hodState.subjectsLoading) {
      return header('Subjects Setup & Faculty Assignment', 'Loading curriculum offerings…') +
        `<div class="grid">${loadingCard('Loading curriculum subjects…')}</div>`;
    }

    const isGen = d.isGeneral || getState()?.isGeneral || getState()?.department?.is_general === 1 || getState()?.department?.code === 'EN';
    if (isGen) {
      goTo('Overview');
      return '';
    }
    const dept = d.department;
    const activeSub = hodState.subjectSubNav || 'branch';
    const pendingCount = (d.pendingIncomingCount || 0) || (hodState.staffRequestsData?.pending_incoming_count || 0);

    // Sub-Navigation Pill Bar (Branch Subjects / Incoming Staff Requests / Outgoing Requests)
    const subNavPillBar = `<div class="card span-12 highlight-glass-card" style="padding:10px 16px;margin-bottom:8px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div class="segmented-control" role="tablist">
          <button class="seg-btn ${activeSub === 'branch' ? 'active' : ''}" data-subject-sub="branch">
            ${ietIcon('book-open')} Branch Subjects
          </button>
          <button class="seg-btn ${activeSub === 'incoming' ? 'active' : ''}" data-subject-sub="incoming" style="position:relative">
            ${ietIcon('inbox')} Incoming Staff Requests
            ${pendingCount > 0 ? `<span class="badge warn" style="margin-left:6px;font-size:11px;padding:2px 6px;border-radius:10px">${pendingCount}</span>` : ''}
          </button>
          <button class="seg-btn ${activeSub === 'outgoing' ? 'active' : ''}" data-subject-sub="outgoing">
            ${ietIcon('send')} Outgoing Requests
          </button>
          <button class="seg-btn ${activeSub === 'minor' ? 'active' : ''}" data-subject-sub="minor">
            ${ietIcon('award')} Minor Programme
          </button>
        </div>
        <span style="font-size:12px;color:var(--muted)">Department: <strong style="color:var(--ink)">${esc(dept.name)} (${esc(dept.code)})</strong></span>
      </div>
    </div>`;

    let subViewContent = '';

    // VIEW 1: BRANCH SUBJECTS
    if (activeSub === 'branch') {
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
                <th>Credits &amp; Hours</th>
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
                  ${o.is_general_owned ? `<span class="badge ok" style="font-size:10px;margin-left:4px" title="Universal curriculum course shared across all Academic Branches">EN · Common All Branches</span>` : ''}
                  ${o.servicing_dept_code && o.servicing_dept_code !== dept.code ? `<span class="badge" style="font-size:10px;margin-left:4px;background:rgba(88,86,214,.12);color:#5856d6">Serviced by ${esc(o.servicing_dept_code)}</span>` : ''}
                </td>
                <td><span class="badge">${esc(o.category)}</span></td>
                <td style="font-variant-numeric:tabular-nums">${o.credits} cr · ${o.lecture_hours}-${o.tutorial_hours}-${o.practical_hours}h</td>
                <td style="font-variant-numeric:tabular-nums">${o.internal_max_marks} / ${o.end_sem_max_marks}</td>
                <td>
                  ${o.staff_request_status === 'pending' ? `
                    <span class="badge warn" style="font-size:11px">Pending ${esc(o.request_servicing_dept_code || o.servicing_dept_code || 'External')} HoD Allocation</span>
                  ` : o.staff_request_status === 'replacement_requested' ? `
                    <span class="badge warn" style="font-size:11px">Replacement Requested (${esc(o.request_servicing_dept_code || o.servicing_dept_code)})</span>
                  ` : o.staff_request_status === 'allocated' ? `
                    <span class="badge ok" style="font-size:11px">Allocated: ${esc(o.assigned_faculty_name)} (${esc(o.assigned_faculty_dept_code || o.request_servicing_dept_code)})</span>
                  ` : o.staff_request_status === 'declined' ? `
                    <span class="badge bad" style="font-size:11px" title="Declined: ${esc(o.staff_response_note || '')}">Declined by ${esc(o.request_servicing_dept_code || o.servicing_dept_code)} HoD</span>
                  ` : o.assigned_faculty_name ? `
                    <span class="badge ok">${esc(o.assigned_faculty_name)}</span><br />
                    <small class="sub">${esc(o.assigned_faculty_emp_no)} · ${esc(o.assigned_faculty_dept_code || dept.code)}</small>
                  ` : `<span class="badge warn">Unassigned</span>`}
                </td>
                <td style="white-space:nowrap">
                  <div class="action-group" style="margin:0">
                    ${o.staff_request_status === 'pending' || o.staff_request_status === 'replacement_requested' ? `
                      <button class="btn secondary small" data-cancel-staff-request="${o.staff_request_id}">Cancel Request</button>
                    ` : o.staff_request_status === 'allocated' ? `
                      <button class="btn secondary small" data-request-replacement="${o.staff_request_id}" data-sub-code="${esc(o.subject_code)}" data-faculty-name="${esc(o.assigned_faculty_name)}">Request Replacement</button>
                      ${o.assigned_faculty_name && o.offering_id ? `<button class="btn danger small" data-revoke-offering="${o.offering_id}">Revoke</button>` : ''}
                    ` : o.staff_request_status === 'declined' ? `
                      <button class="btn small" data-open-assign-faculty="${o.class_group_id}" data-scheme-sub="${o.scheme_subject_id}" data-sub-code="${esc(o.subject_code)}" data-sub-title="${esc(o.subject_title)}" data-sem="${o.semester_no}" data-class-name="${esc(o.class_name)}" data-is-general-owned="${o.is_general_owned ? '1' : '0'}" data-owning-dept="${esc(o.owning_dept_code || '')}" data-servicing-dept="${esc(o.request_servicing_dept_code || '')}">Resend Request</button>
                    ` : `
                      <button class="btn small" data-open-assign-faculty="${o.class_group_id}" data-scheme-sub="${o.scheme_subject_id}" data-sub-code="${esc(o.subject_code)}" data-sub-title="${esc(o.subject_title)}" data-sem="${o.semester_no}" data-class-name="${esc(o.class_name)}" data-is-general-owned="${o.is_general_owned ? '1' : '0'}" data-owning-dept="${esc(o.owning_dept_code || '')}">${o.assigned_faculty_name ? 'Change' : 'Assign'}</button>
                      ${o.assigned_faculty_name && o.offering_id ? `<button class="btn danger small" data-revoke-offering="${o.offering_id}">Revoke</button>` : ''}
                    `}
                    ${o.has_syllabus ? `<button class="btn secondary small" data-view-syllabus="${o.subject_id}">Syllabus</button>` : ''}
                  </div>
                </td>
              </tr>`).join('') || `<tr><td colspan="8">${empty('No curriculum subjects configured for this selection.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');

      subViewContent = `${toolbar}${offeringsTable}`;
    }

    // VIEW 2: INCOMING STAFF REQUESTS
    else if (activeSub === 'incoming') {
      if (!hodState.staffRequestsData && !hodState.staffRequestsLoading && !hodState.staffRequestsError) {
        fetchStaffRequests();
      }

      if (hodState.staffRequestsLoading) {
        subViewContent = `<div class="card span-12">${loadingCard('Loading incoming staff allotment requests…')}</div>`;
      } else if (hodState.staffRequestsError) {
        subViewContent = `<div class="card span-12">${errorCard(hodState.staffRequestsError, 'fetchStaffRequests()')}</div>`;
      } else {
        const inc = hodState.staffRequestsData?.incoming || [];
        const staffList = hodState.staffRequestsData?.staffList || [];

        if (inc.length === 0) {
          subViewContent = card('Incoming Cross-Department Staff Requests', `
            <div style="padding:24px 16px;text-align:center">
              ${empty('No incoming staff allotment requests from other academic branches.')}
              <p class="sub" style="margin-top:8px">When other departments request faculty from ${esc(dept.code)} to teach service subjects, requests will appear here for your review and allocation.</p>
            </div>
          `, 'span-12');
        } else {
          const cardsHtml = inc.map(r => {
            const isPending = r.status === 'pending' || r.status === 'replacement_requested';
            const isAllocated = r.status === 'allocated';
            const isDeclined = r.status === 'declined';
            const statusBadge = isPending ? `<span class="badge warn">${r.status === 'replacement_requested' ? 'Replacement Requested' : 'Pending Allocation'}</span>`
              : isAllocated ? `<span class="badge ok">Allocated: ${esc(r.allocated_faculty_name)}</span>`
              : `<span class="badge bad">Declined</span>`;

            return `
              <div class="card span-6" style="padding:16px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;border:1px solid rgba(0,0,0,0.06);border-radius:18px">
                <div>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
                    <span style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px">From ${esc(r.requesting_dept_name)} (${esc(r.requesting_dept_code)})</span>
                    ${statusBadge}
                  </div>
                  <h3 style="margin:0 0 4px;font-size:16px;color:var(--ink)">[${esc(r.subject_code)}] ${esc(r.subject_title)}</h3>
                  <p class="sub" style="margin:0 0 10px;font-size:13px">${esc(r.class_name)} · Semester ${r.semester_no} (Section ${esc(r.section_code)}) · ${esc(r.category)} · ${r.credits} Credits · Max Internal: ${r.internal_max_marks}</p>
                  ${r.request_note ? `
                    <div style="padding:8px 12px;background:rgba(0,122,255,0.06);border-left:3px solid var(--accent);border-radius:6px;font-size:12px;margin-bottom:12px">
                      <strong>Request Note:</strong> ${esc(r.request_note)}
                    </div>
                  ` : ''}
                  ${isAllocated ? `
                    <div style="padding:8px 12px;background:rgba(52,199,89,0.08);border-radius:8px;font-size:13px;color:var(--ink);margin-bottom:12px">
                      Currently Teaching: <strong>${esc(r.allocated_faculty_name)}</strong> (${esc(r.allocated_faculty_emp_no)})
                      ${r.response_note ? `<div style="font-size:12px;color:var(--muted);margin-top:2px">Note: ${esc(r.response_note)}</div>` : ''}
                    </div>
                  ` : ''}
                  ${isDeclined ? `
                    <div style="padding:8px 12px;background:rgba(255,59,48,0.08);border-radius:8px;font-size:12px;color:#c5241a;margin-bottom:12px">
                      <strong>Reason on Decline:</strong> ${esc(r.response_note || 'None provided')}
                    </div>
                  ` : ''}
                </div>

                <div>
                  ${isPending ? `
                    <div style="display:flex;flex-direction:column;gap:8px">
                      <label for="allocStaff_${r.id}" style="font-size:12px;font-weight:600;color:var(--muted)">Select Department Faculty to Assign:</label>
                      <select id="allocStaff_${r.id}" style="min-height:38px;padding:6px 12px;border-radius:10px;font-size:13px">
                        <option value="">-- Choose Faculty (with live workload) --</option>
                        ${staffList.map(s => `<option value="${s.id}">${esc(s.legal_name)} (${esc(s.employee_no)}) — ${s.active_class_count} active ${s.active_class_count === 1 ? 'class' : 'classes'}, ${s.weekly_teaching_hours}h/wk</option>`).join('')}
                      </select>
                      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
                        <button class="btn danger small" data-open-decline-modal="${r.id}" data-sub-code="${esc(r.subject_code)}" data-class-name="${esc(r.class_name)}">${ietIcon('x')} Decline</button>
                        <button class="btn small" data-allocate-request="${r.id}">${ietIcon('check')} Assign &amp; Approve</button>
                      </div>
                    </div>
                  ` : isAllocated ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
                      <small class="sub" style="font-size:11px;color:var(--muted)">All existing attendance and marks are preserved.</small>
                      <button class="btn secondary small" data-open-reassign-modal="${r.id}" data-offering-id="${r.offering_id}" data-sub-code="${esc(r.subject_code)}" data-sub-title="${esc(r.subject_title)}" data-class-name="${esc(r.class_name)}" data-faculty-name="${esc(r.allocated_faculty_name)}">Change / Reassign Staff</button>
                    </div>
                  ` : `
                    <span style="font-size:12px;color:var(--muted)">Responded on ${esc(r.responded_at ? r.responded_at.slice(0, 10) : '')}</span>
                  `}
                </div>
              </div>
            `;
          }).join('');

          subViewContent = `<div class="card span-12" style="background:transparent;box-shadow:none;border:none;padding:0"><div class="grid">${cardsHtml}</div></div>`;
        }
      }
    }

    // VIEW 3: OUTGOING REQUESTS
    else if (activeSub === 'outgoing') {
      if (!hodState.staffRequestsData && !hodState.staffRequestsLoading && !hodState.staffRequestsError) {
        fetchStaffRequests();
      }

      if (hodState.staffRequestsLoading) {
        subViewContent = `<div class="card span-12">${loadingCard('Loading outgoing staff allotment requests…')}</div>`;
      } else if (hodState.staffRequestsError) {
        subViewContent = `<div class="card span-12">${errorCard(hodState.staffRequestsError, 'fetchStaffRequests()')}</div>`;
      } else {
        const out = hodState.staffRequestsData?.outgoing || [];

        if (out.length === 0) {
          subViewContent = card('Outgoing Staff Requests Sent to Other Departments', `
            <div style="padding:24px 16px;text-align:center">
              ${empty('No outgoing staff allotment requests sent to other departments.')}
              <p class="sub" style="margin-top:8px">When you configure a subject in Branch Subjects and choose another department to service it, the request tracking will appear here.</p>
            </div>
          `, 'span-12');
        } else {
          subViewContent = card('Outgoing Staff Requests Sent to Other Departments', `
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Subject &amp; Class</th>
                    <th>Servicing Department</th>
                    <th>Status</th>
                    <th>Allocated Faculty</th>
                    <th>Request / Response Notes</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${out.map(r => `<tr>
                    <td>
                      <strong>[${esc(r.subject_code)}] ${esc(r.subject_title)}</strong><br />
                      <span style="font-size:13px">${esc(r.class_name)} · S${r.semester_no}</span>
                    </td>
                    <td><strong>${esc(r.servicing_dept_name)} (${esc(r.servicing_dept_code)})</strong></td>
                    <td>
                      ${r.status === 'pending' ? `<span class="badge warn">Pending Allocation</span>`
                        : r.status === 'replacement_requested' ? `<span class="badge warn">Replacement Requested</span>`
                        : r.status === 'allocated' ? `<span class="badge ok">Allocated</span>`
                        : r.status === 'declined' ? `<span class="badge bad">Declined</span>`
                        : `<span class="badge">${esc(r.status)}</span>`}
                    </td>
                    <td>
                      ${r.allocated_faculty_name ? `
                        <strong>${esc(r.allocated_faculty_name)}</strong><br />
                        <small class="sub">${esc(r.allocated_faculty_emp_no)} · ${esc(r.servicing_dept_code)}</small>
                      ` : `<span style="color:var(--muted)">Awaiting Allocation</span>`}
                    </td>
                    <td>
                      ${r.request_note ? `<div style="font-size:12px"><strong>Sent:</strong> ${esc(r.request_note)}</div>` : ''}
                      ${r.response_note ? `<div style="font-size:12px;color:${r.status === 'declined' ? '#c5241a' : 'var(--ink)'}"><strong>Response:</strong> ${esc(r.response_note)}</div>` : ''}
                    </td>
                    <td style="white-space:nowrap">
                      <div class="action-group" style="margin:0">
                        ${r.status === 'pending' || r.status === 'replacement_requested' ? `
                          <button class="btn secondary small" data-cancel-staff-request="${r.id}">Cancel</button>
                        ` : r.status === 'allocated' ? `
                          <button class="btn secondary small" data-request-replacement="${r.id}" data-sub-code="${esc(r.subject_code)}" data-faculty-name="${esc(r.allocated_faculty_name)}">Request Replacement</button>
                        ` : r.status === 'declined' ? `
                          <button class="btn small" data-open-assign-faculty="${r.class_group_id}" data-scheme-sub="${r.scheme_subject_id || ''}" data-sub-code="${esc(r.subject_code)}" data-sub-title="${esc(r.subject_title)}" data-sem="${r.semester_no}" data-class-name="${esc(r.class_name)}">Resend</button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          `, 'span-12');
        }
      }
    }

    // VIEW 4: MINOR PROGRAMME (Optional Extra-Hours Dynamic Tracks)
    else if (activeSub === 'minor') {
      subViewContent = renderMinorProgramme(d);
    }

    return header('Subjects Setup & Faculty Assignment', `Configure subject offerings and assign eligible faculty for ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${subNavPillBar}${subViewContent}</div>${renderSyllabusDrawer()}${renderAssignFacultyModal(d)}${renderReassignModal(d)}${renderDeclineModal()}${renderReplacementModal()}${renderMinorCreateTrackModal()}${renderMinorEditTrackModal()}${renderMinorAddSubjectModal()}${renderMinorExamResultModal()}${renderMinorReviewModal()}`;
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
          <button class="icon-button" id="closeSyllabusBtn" type="button" aria-label="Close">${ietIcon('x')}</button>
        </div>
        <div class="drawer-body">
          ${modules.length > 0 ? modules.map((m, idx) => `
            <div class="card span-12" style="margin-bottom:12px;background:var(--surface-subtle)">
              <h3 style="font-size:15px;margin:0 0 6px">Module ${idx + 1}: ${esc(m.title || `Unit ${idx + 1}`)}</h3>
              <p style="margin:0;font-size:13px;line-height:1.5;color:var(--text-secondary)">${esc(m.content || '')}</p>
            </div>
          `).join('') : empty('No structured syllabus content found for this subject.')}
        </div>
      </aside>`;
  }

  function renderAssignFacultyModal(d) {
    if (!hodState.assignFacultyModal) return '';
    const m = hodState.assignFacultyModal;
    const isS6S8 = Number(m.semesterNo) >= 6;
    const isGeneralSubject = m.isGeneralOwned || m.subjectCode?.startsWith('EN') || m.subjectCode?.startsWith('MAT') || m.subjectCode?.startsWith('PHY') || m.subjectCode?.startsWith('CHE') || m.subjectCode?.startsWith('EST') || m.owningDept === 'EN' || m.owningDept === d.generalDeptCode;
    const canAssignGeneral = !isS6S8 || isGeneralSubject;

    const ownFac = d.ownFaculty || [];
    const supFac = d.supportingFaculty || [];
    const genFac = d.generalFaculty || [];
    const academicDepts = d.academicDepartments || [];

    return `<dialog class="modal-sheet" id="assignFacultyDialog" open aria-labelledby="afTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="afTitle">Assign Faculty / Request Service — ${esc(m.subjectCode)}</h2>
            <p>${esc(m.subjectTitle)} · <strong>${esc(m.className)} (Semester ${m.semesterNo})</strong></p>
          </div>
          <button class="btn secondary" id="closeAssignModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="assignFacultyForm">
          <input type="hidden" name="classGroupId" value="${m.classGroupId}" />
          <input type="hidden" name="schemeSubjectId" value="${m.schemeSubjectId}" />

          <div class="field">
            <label for="afTeachingDept">Teaching / Servicing Department</label>
            <select id="afTeachingDept" name="servicingDepartmentId">
              <option value="${d.department.id}" selected>Own Branch (${esc(d.department.code)} - ${esc(d.department.name)})</option>
              ${supFac.length > 0 ? `
                <optgroup label="Combined Supporting Departments">
                  ${Array.from(new Set(supFac.map(f => f.dept_code))).map(code => {
                    const f = supFac.find(x => x.dept_code === code);
                    return `<option value="${d.department.id}" data-is-supporting="1">[Supporting] ${esc(code)} - ${esc(f.dept_name)}</option>`;
                  }).join('')}
                </optgroup>
              ` : ''}
              ${canAssignGeneral && genFac.length > 0 ? `
                <option value="${d.generalDeptCode || 'EN'}" data-is-general="1">General Department (${esc(d.generalDeptCode || 'EN')})</option>
              ` : ''}
              ${academicDepts.filter(ad => ad.id !== d.department.id).length > 0 ? `
                <optgroup label="Cross-Department Service (Request External HoD)">
                  ${academicDepts.filter(ad => ad.id !== d.department.id).map(ad => `<option value="${ad.id}" data-code="${esc(ad.code)}" data-is-external="1">${esc(ad.code)} — ${esc(ad.name)}</option>`).join('')}
                </optgroup>
              ` : ''}
            </select>
          </div>

          <div class="field" id="afStaffGroup">
            <label for="afStaff">Select Teaching Faculty</label>
            <select id="afStaff" name="staffId">
              <optgroup label="Department Faculty (${esc(d.department.code)})">
                ${ownFac.map(f => `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.designation)}</option>`).join('')}
              </optgroup>
              ${supFac.length > 0 ? `
                <optgroup label="Supporting Department Faculty">
                  ${supFac.map(f => `<option value="${f.id}">[${esc(f.dept_code)}] ${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.designation)}</option>`).join('')}
                </optgroup>
              ` : ''}
              ${canAssignGeneral && genFac.length > 0 ? `
                <optgroup label="General Department (${esc(d.generalDeptCode || 'EN')}) — Staff & HoD">
                  ${genFac.map(f => `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)}) · General Dept</option>`).join('')}
                </optgroup>
              ` : ''}
            </select>
          </div>

          <div class="field" id="afRequestGroup" style="display:none">
            <label for="afRequestNote">Request Note (Optional)</label>
            <textarea id="afRequestNote" name="requestNote" rows="2" placeholder="e.g. Requesting faculty to teach S1 C Programming for ${esc(m.className)}" style="min-height:72px"></textarea>
            <small class="sub">A formal staff allotment request will be routed directly to the Department Head.</small>
          </div>

          ${isGeneralSubject ? `
            <div class="card span-12" style="background:rgba(52,199,89,0.06);border:1px solid rgba(52,199,89,0.2);margin-top:6px">
              <small class="sub"><strong>General Subject Governance:</strong> Active General Department (${esc(d.generalDeptCode || 'EN')}) faculty and HoD can be assigned across semesters S1–S8 to teach general subjects.</small>
            </div>
          ` : isS6S8 ? `
            <div class="card span-12" style="background:rgba(0,122,255,0.06);border:1px solid rgba(0,122,255,0.2);margin-top:6px">
              <small class="sub"><strong>S6–S8 Academic Rule:</strong> Core departmental courses in Semesters 6 through 8 must be taught exclusively by faculty from this academic department (or allocated via formal HoD staff request).</small>
            </div>
          ` : `
            <div class="card span-12" style="background:rgba(52,199,89,0.06);border:1px solid rgba(52,199,89,0.2);margin-top:6px">
              <small class="sub"><strong>S1–S5 Academic Rule:</strong> Foundational courses may be assigned to faculty from either this branch or the General Department (${esc(d.generalDeptCode || 'EN')}).</small>
            </div>
          `}

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelAssignModalBtn">Cancel</button>
            <button class="btn" type="submit" id="afSubmitBtn">Save Faculty Assignment</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderReassignModal(d) {
    if (!hodState.reassignModalData) return '';
    const m = hodState.reassignModalData;
    const staffList = hodState.staffRequestsData?.staffList || d.ownFaculty || [];

    return `<dialog class="modal-sheet" id="reassignDialog" open aria-labelledby="reasTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="reasTitle">Change / Reassign Faculty</h2>
            <p>[${esc(m.subjectCode)}] ${esc(m.subjectTitle)} · <strong>${esc(m.className)}</strong></p>
          </div>
          <button class="btn secondary" id="closeReassignModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="reassignForm">
          <input type="hidden" name="requestId" value="${m.requestId}" />

          <div style="padding:10px 14px;background:rgba(0,122,255,0.06);border-radius:10px;font-size:13px;margin-bottom:14px">
            Currently Allocated: <strong>${esc(m.currentFacultyName)}</strong><br />
            <small class="sub" style="display:block;margin-top:4px;color:var(--ink)">
              <strong>Mid-Semester Continuity Guarantee:</strong> All previously recorded attendance sessions, assignment marks, series exams, and calculation records will be preserved 100% intact. The new teacher will seamlessly continue from where the previous teacher left off.
            </small>
          </div>

          <div class="field">
            <label for="reassignStaffSelect">Select New Teaching Faculty</label>
            <select id="reassignStaffSelect" name="facultyId" required>
              <option value="">-- Choose Replacement Faculty --</option>
              ${staffList.map(s => `<option value="${s.id}">${esc(s.legal_name)} (${esc(s.employee_no)}) — ${s.active_class_count !== undefined ? `${s.active_class_count} classes` : esc(s.designation)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label for="reassignNote">Handoff Note (Optional)</label>
            <input type="text" id="reassignNote" name="responseNote" placeholder="e.g. Assigned as mid-semester replacement due to leave" />
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelReassignModalBtn">Cancel</button>
            <button class="btn" type="submit">Confirm Reassignment</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderDeclineModal() {
    if (!hodState.declineModalData) return '';
    const m = hodState.declineModalData;

    return `<dialog class="modal-sheet" id="declineDialog" open aria-labelledby="decTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="decTitle">Decline Staff Allotment Request</h2>
            <p>[${esc(m.subjectCode)}] · <strong>${esc(m.className)}</strong></p>
          </div>
          <button class="btn secondary" id="closeDeclineModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="declineForm">
          <input type="hidden" name="requestId" value="${m.requestId}" />

          <div class="field">
            <label for="declineReason">Reason for Declining (Required)</label>
            <textarea id="declineReason" name="reason" rows="3" required placeholder="e.g. All faculty currently at maximum teaching capacity (18+ hrs/wk). Please request next semester." style="min-height:84px"></textarea>
            <small class="sub">This reason will be displayed directly to the requesting Department Head so they can make alternative arrangements.</small>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelDeclineModalBtn">Cancel</button>
            <button class="btn danger" type="submit">Decline Request</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderReplacementModal() {
    if (!hodState.replacementModalData) return '';
    const m = hodState.replacementModalData;

    return `<dialog class="modal-sheet" id="replacementDialog" open aria-labelledby="repTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="repTitle">Request Faculty Replacement</h2>
            <p>[${esc(m.subjectCode)}] · Currently: <strong>${esc(m.facultyName)}</strong></p>
          </div>
          <button class="btn secondary" id="closeReplacementModalBtn" type="button">Close</button>
        </div>
        <form class="form" id="replacementForm">
          <input type="hidden" name="requestId" value="${m.requestId}" />

          <div class="field">
            <label for="replacementReason">Reason / Replacement Note (Optional)</label>
            <textarea id="replacementReason" name="requestNote" rows="3" placeholder="e.g. Faculty on extended medical leave. Requesting substitute faculty for remainder of semester." style="min-height:84px"></textarea>
            <small class="sub">The servicing Department Head will receive this request and can allocate a substitute faculty member without any data loss.</small>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelReplacementModalBtn">Cancel</button>
            <button class="btn" type="submit">Send Replacement Request</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // MINOR PROGRAMME (Dynamic Extra-Hours Tracks & Exam Gate)
  // -------------------------------------------------------------
  function renderMinorProgramme(d) {
    if (!hodState.minorTracksData && !hodState.minorTracksLoading && !hodState.minorTracksError) {
      fetchMinorTracks();
      fetchMinorSubmissions();
    }
    if (hodState.minorTracksLoading && !hodState.minorTracksData) {
      return `<div class="card span-12">${loadingCard('Loading Minor Programme tracks and submissions…')}</div>`;
    }
    if (hodState.minorTracksError) {
      return `<div class="card span-12">${errorCard(hodState.minorTracksError, 'fetchMinorTracks()')}</div>`;
    }

    const tracksData = hodState.minorTracksData || { tracks: [], eligibleFaculty: [], schemes: [] };
    const tracks = tracksData.tracks || [];
    const submissions = hodState.minorSubmissionsData?.submissions || [];
    const activeTrack = tracks.find(t => t.id === hodState.activeMinorTrackId) || tracks[0] || null;

    // Header banner & Create Track CTA
    const topBar = `
      <div class="card span-12 highlight-glass-card" style="padding:16px 20px;margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0;font-size:17px;font-weight:700">Optional B.Tech Minor Programme Tracks</h2>
            <p class="sub" style="margin:2px 0 0;font-size:13px">
              Isolated extra-hours tracks configured with dynamic semester range outside regular 6-period timetable. Zero touch on regular progression.
            </p>
          </div>
          <div>
            <button class="btn small" type="button" id="openCreateMinorTrackBtn">${ietIcon('plus')} Create Minor Track</button>
          </div>
        </div>
      </div>
    `;

    // Track Selector Tabs if tracks exist
    let trackSelector = '';
    if (tracks.length > 0) {
      trackSelector = `
        <div class="card span-12" style="padding:12px 16px;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="font-size:12px;font-weight:600;color:var(--muted);margin-right:4px">Tracks:</span>
            ${tracks.map(t => `
              <button class="seg-btn ${activeTrack && activeTrack.id === t.id ? 'active' : ''}" data-select-minor-track="${t.id}" style="padding:6px 14px;border-radius:20px;font-size:13px">
                ${ietIcon('award', 'iet-icon-xs')} <strong>${esc(t.track_code)}</strong> · ${esc(t.title)} (S${t.start_semester}–S${t.end_semester})
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (!activeTrack) {
      return topBar + `
        <div class="card span-12" style="padding:32px 16px;text-align:center">
          ${empty('No Minor Programme tracks offered yet by this department.')}
          <p class="sub" style="margin-top:8px">Create your department's first dynamic Minor track (e.g. S4–S7 or S3–S5) with dedicated extra-hours subjects.</p>
          <div style="margin-top:16px">
            <button class="btn" type="button" id="openCreateMinorTrackBtnEmpty">${ietIcon('plus')} Create First Minor Track</button>
          </div>
        </div>
      `;
    }

    // Active Track Detail Card
    const trackDetailCard = `
      <div class="card span-12 highlight-glass-card" style="padding:18px 20px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="margin:0;font-size:18px;font-weight:750">${esc(activeTrack.title)}</h3>
              <span class="badge" style="font-weight:700">Code: ${esc(activeTrack.track_code)}</span>
              <span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3);font-weight:700">
                Dynamic Range: S${activeTrack.start_semester}–S${activeTrack.end_semester}
              </span>
              <span class="badge ok">Weekly Cap: ${activeTrack.weekly_max_hours || 3} hrs/wk</span>
              ${activeTrack.is_active === 0 ? '<span class="badge warn">Inactive</span>' : ''}
            </div>
            <p class="sub" style="margin:4px 0 0;font-size:13px">
              Scheme: <strong>${esc(activeTrack.scheme_code || activeTrack.scheme_name)}</strong> · Offering Department: <strong>${esc(activeTrack.offering_department_name)} (${esc(activeTrack.offering_department_code)})</strong>
              ${(activeTrack.excludedDepartments && activeTrack.excludedDepartments.length)
                ? ` · Excluded Home Domains: <strong>${esc(activeTrack.excludedDepartments.map(ed => ed.code).join(', '))}</strong>`
                : ''}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn secondary small" type="button" data-open-edit-minor-track="${activeTrack.id}">
              ${ietIcon('edit')} Edit Track
            </button>
            <button class="btn secondary small" type="button" data-load-minor-eligible="${activeTrack.id}">
              ${ietIcon('user-plus')} Admit Eligible Students (S${activeTrack.start_semester})
            </button>
            <button class="btn secondary small" type="button" data-load-minor-roster="${activeTrack.id}">
              ${ietIcon('users')} View Roster &amp; Exam Gate
            </button>
            <button class="btn secondary small" type="button" id="printOfferingMinorReportBtn">
              ${ietIcon('printer')} Print Minor Report
            </button>
            <button class="btn small" type="button" data-open-add-minor-subject="${activeTrack.id}">
              ${ietIcon('plus')} Add Track Subject
            </button>
          </div>
        </div>

        <div style="display:flex;gap:16px;margin-top:14px;padding-top:12px;border-top:1px solid rgba(0,0,0,0.06);font-size:13px;flex-wrap:wrap">
          <div><strong>${activeTrack.active_students_count || 0}</strong> <span style="color:var(--muted)">Active Students</span></div>
          <div><strong>${activeTrack.completed_students_count || 0}</strong> <span style="color:var(--muted)">Completed</span></div>
          <div><strong>${activeTrack.stopped_students_count || 0}</strong> <span style="color:var(--muted)">Stopped / Discontinued</span></div>
          <div><strong>${(activeTrack.subjects || []).length} / ${activeTrack.end_semester - activeTrack.start_semester + 1}</strong> <span style="color:var(--muted)">Subjects Configured</span></div>
        </div>
      </div>
    `;

    // Track Subjects Table Card
    const subjects = activeTrack.subjects || [];
    const subjectsCard = `
      <div class="card span-12" style="padding:18px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:750">Track Curriculum Subjects (S${activeTrack.start_semester} to S${activeTrack.end_semester})</h3>
            <p class="sub" style="margin:2px 0 0;font-size:12.5px">One subject per semester in dynamic track range. Extra hours outside regular 6-period timetable.</p>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Semester</th>
                <th>Subject Code &amp; Title</th>
                <th>Type &amp; Credits</th>
                <th>Assigned Offering Faculty</th>
                <th>Status</th>
                <th style="text-align:right">Action</th>
              </tr>
            </thead>
            <tbody>
              ${subjects.length > 0 ? subjects.map(s => `
                <tr>
                  <td><span class="badge" style="font-weight:700">S${s.semester}</span></td>
                  <td>
                    <strong>${esc(s.subject_code)}</strong> — ${esc(s.title)}
                    ${s.syllabus ? `<br><small style="color:var(--muted)">${esc(s.syllabus)}</small>` : ''}
                  </td>
                  <td>
                    <span style="text-transform:capitalize">${esc(s.subject_type || 'theory')}</span> · ${s.credits} Credits
                  </td>
                  <td>
                    ${s.faculty_name ? `
                      <strong>${esc(s.faculty_name)}</strong>
                      <br><small style="color:var(--muted)">${esc(s.faculty_dept_code || activeTrack.offering_department_code)} ${s.faculty_employee_no ? `· ${esc(s.faculty_employee_no)}` : ''}</small>
                    ` : `<span style="color:var(--muted)">Unassigned</span>`}
                  </td>
                  <td>
                    ${s.submission_status === 'final_locked' ? `<span class="badge ok">Final Locked</span>`
                      : s.submission_status === 'submitted_to_offering_hod' ? `<span class="badge warn">Submitted for Review</span>`
                      : s.submission_status === 'returned' ? `<span class="badge bad">Returned</span>`
                      : `<span class="badge">In Progress</span>`}
                  </td>
                  <td style="text-align:right">
                    <button class="btn secondary small" type="button" data-edit-minor-subject="${s.id}" data-sem="${s.semester}" data-code="${esc(s.subject_code)}" data-title="${esc(s.title)}" data-type="${esc(s.subject_type || 'theory')}" data-credits="${s.credits}" data-fac="${s.faculty_id || ''}" data-syl="${esc(s.syllabus || '')}">
                      Edit / Assign Faculty
                    </button>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="6">${empty(`No subjects configured yet for range S${activeTrack.start_semester}–S${activeTrack.end_semester}. Click '+ Add Track Subject' above.`)}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Student Enrollment Section (Admit students)
    let eligibleSection = '';
    if (hodState.minorEligibleData && hodState.minorEligibleData.trackId === activeTrack.id) {
      const elStudents = hodState.minorEligibleData.students || [];
      eligibleSection = `
        <div class="card span-12 highlight-glass-card" style="padding:18px 20px" id="minorEligibleSection">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
            <div>
              <h3 style="margin:0;font-size:15px;font-weight:750">Eligible Students for ${esc(activeTrack.title)} (Entry Semester: S${activeTrack.start_semester})</h3>
              <p class="sub" style="margin:2px 0 0;font-size:12.5px">
                Showing students currently at regular S${activeTrack.start_semester}. Students from ${esc(activeTrack.offering_department_code)} and its supporting departments are strictly excluded.
              </p>
            </div>
            <button class="btn secondary small" type="button" id="closeMinorEligibleBtn">${ietIcon('x')} Close Panel</button>
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  <th>Home Department</th>
                  <th>Current Semester</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${elStudents.length > 0 ? elStudents.map(st => `
                  <tr>
                    <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                    <td>${esc(st.legal_name)}</td>
                    <td><span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">${esc(st.department_name)} (${esc(st.department_code)})</span></td>
                    <td><span class="badge" style="font-weight:700">S${st.current_semester}</span></td>
                    <td>
                      <button class="btn small" type="button" data-enroll-minor-student="${st.id}" data-name="${esc(st.legal_name)}" data-reg="${esc(st.register_number)}">
                        ${ietIcon('plus')} Admit into Minor
                      </button>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="5">${empty(`No eligible students found at regular Semester S${activeTrack.start_semester} outside ${esc(activeTrack.offering_department_code)}.`)}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // Student Roster & University Exam Gate Section
    let rosterSection = '';
    if (hodState.minorRosterData && hodState.minorRosterData.trackId === activeTrack.id) {
      const roster = hodState.minorRosterData.roster || [];
      rosterSection = `
        <div class="card span-12" style="padding:18px 20px" id="minorRosterSection">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
            <div>
              <h3 style="margin:0;font-size:15px;font-weight:750">Enrolled Student Roster &amp; University Exam Progression Gate</h3>
              <p class="sub" style="margin:2px 0 0;font-size:12.5px">
                Pass advances student to next Minor semester (or completes Minor). Fail discontinues the Minor track with ZERO effect on regular B.Tech semester advancement.
              </p>
            </div>
            <button class="btn secondary small" type="button" id="closeMinorRosterBtn">${ietIcon('x')} Close Roster</button>
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  <th>Home Department</th>
                  <th>Current Minor Sem</th>
                  <th>Extra Hrs &amp; Att %</th>
                  <th>Internal (/50)</th>
                  <th>Track Status</th>
                  <th>University Exam Gate</th>
                </tr>
              </thead>
              <tbody>
                ${roster.length > 0 ? roster.map(r => `
                  <tr>
                    <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(r.register_number)}</td>
                    <td>${esc(r.legal_name)}</td>
                    <td><span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">${esc(r.home_department_code || r.department_code || '—')}</span></td>
                    <td><span class="badge" style="font-weight:700">S${r.current_minor_semester}</span></td>
                    <td style="font-variant-numeric:tabular-nums">${r.conducted_hours ? `${r.extra_hours || 0}/${r.conducted_hours}h (${r.attendance_pct ?? 100}%)` : '—'}</td>
                    <td style="font-weight:700;font-variant-numeric:tabular-nums">${r.total_internal !== null && r.total_internal !== undefined ? `${r.total_internal} / 50` : '—'}</td>
                    <td>
                      ${r.status === 'active' ? `<span class="badge ok">Active · S${r.current_minor_semester}</span>`
                        : r.status === 'completed' ? `<span class="badge ok">Completed</span>`
                        : `<span class="badge bad">Stopped at S${r.stopped_at_semester || r.current_minor_semester}</span>`}
                    </td>
                    <td>
                      ${r.status === 'active' ? `
                        <div class="action-group" style="margin:0">
                          <button class="btn small" type="button" data-exam-pass="${r.id}" data-name="${esc(r.legal_name)}" data-sem="${r.current_minor_semester}" data-track="${esc(activeTrack.title)}">
                            ${ietIcon('check')} Record Univ Pass
                          </button>
                          <button class="btn danger small" type="button" data-exam-fail="${r.id}" data-name="${esc(r.legal_name)}" data-sem="${r.current_minor_semester}" data-track="${esc(activeTrack.title)}">
                            ${ietIcon('x')} Record Univ Fail (Stop)
                          </button>
                        </div>
                      ` : `<span style="font-size:12px;color:var(--muted)">${r.status === 'completed' ? 'Minor track finished.' : 'Discontinued (Locked)'}</span>`}
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="8">${empty('No students enrolled in this Minor track yet.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // Pending Submissions Review Section
    const pendingSubmissions = (hodState.minorSubmissionsData?.submissions || []).filter(sub => sub.status === 'submitted_to_offering_hod');
    const submissionsCard = `
      <div class="card span-12 highlight-glass-card" style="padding:18px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:750">Pending Faculty Minor Mark Submissions</h3>
            <p class="sub" style="margin:2px 0 0;font-size:12.5px">Verify attendance regularity (/5) and internal marks (/50) submitted directly by offering faculty.</p>
          </div>
          ${pendingSubmissions.length > 0 ? `<span class="badge warn" style="font-weight:700">${pendingSubmissions.length} Pending Review</span>` : ''}
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Minor Track</th>
                <th>Subject</th>
                <th>Semester</th>
                <th>Faculty</th>
                <th>Submitted Date</th>
                <th style="text-align:right">HoD Actions</th>
              </tr>
            </thead>
            <tbody>
              ${pendingSubmissions.length > 0 ? pendingSubmissions.map(sub => `
                <tr>
                  <td><strong>${esc(sub.track_title)}</strong> (<code>${esc(sub.track_code)}</code>)</td>
                  <td><strong>${esc(sub.subject_code)}</strong> — ${esc(sub.subject_title)}</td>
                  <td><span class="badge" style="font-weight:700">S${sub.semester}</span></td>
                  <td>${esc(sub.faculty_name || sub.submitted_by_name || 'Faculty Member')}</td>
                  <td style="font-variant-numeric:tabular-nums">${esc(sub.submitted_at || '—')}</td>
                  <td style="text-align:right">
                    <div class="action-group" style="justify-content:flex-end;margin:0">
                      <button class="btn small" type="button" data-review-minor-sub="${sub.id}" data-action="approve" data-title="${esc(sub.subject_code)}: ${esc(sub.subject_title)}">
                        ${ietIcon('check')} Approve &amp; Final Lock
                      </button>
                      <button class="btn danger small" type="button" data-review-minor-sub="${sub.id}" data-action="return" data-title="${esc(sub.subject_code)}: ${esc(sub.subject_title)}">
                        ${ietIcon('x')} Return to Faculty
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="6">${empty('No pending Minor submissions awaiting HoD verification.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    return topBar + trackSelector + trackDetailCard + eligibleSection + rosterSection + subjectsCard + submissionsCard;
  }

  function renderMinorCreateTrackModal() {
    if (!hodState.minorCreateTrackModal) return '';
    const schemes = hodState.minorTracksData?.schemes || [];

    return `<dialog class="modal-sheet" id="minorCreateTrackDialog" open aria-labelledby="mctTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="mctTitle">Create Optional Minor Programme Track</h2>
            <p>Define a dynamic B.Tech Minor track with custom start &amp; end semesters outside regular 6-period timetable.</p>
          </div>
          <button class="btn secondary" id="closeCreateMinorTrackBtn" type="button">Close</button>
        </div>
        <form class="form" id="createMinorTrackForm">
          <div class="field">
            <label for="mctTitleInput">Track Title</label>
            <input type="text" id="mctTitleInput" name="title" required placeholder="e.g. Software Systems / Advanced Manufacturing" />
          </div>

          <div class="field">
            <label for="mctCodeInput">Track Code</label>
            <input type="text" id="mctCodeInput" name="trackCode" required placeholder="e.g. MINOR-CS / MINOR-ME" style="text-transform:uppercase" />
            <small class="sub">Unique identifier for this Minor track (uppercase alphanumeric &amp; hyphens).</small>
          </div>

          <div class="field">
            <label for="mctSchemeSelect">Curriculum Scheme</label>
            <select id="mctSchemeSelect" name="schemeId" required>
              ${schemes.map(s => `<option value="${s.id}">${esc(s.name)} (${esc(s.code)})</option>`).join('')}
            </select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field">
              <label for="mctStartSemSelect">Start Semester</label>
              <select id="mctStartSemSelect" name="startSemester" required>
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === 4 ? 'selected' : ''}>Semester S${s}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="mctEndSemSelect">End Semester</label>
              <select id="mctEndSemSelect" name="endSemester" required>
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === 7 ? 'selected' : ''}>Semester S${s}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="mctWeeklyCapInput">Weekly Extra Hours Cap (Outside Timetable)</label>
            <input type="number" id="mctWeeklyCapInput" name="weeklyMaxHours" min="1" max="6" value="3" required />
            <small class="sub">Maximum extra hours allowed per ISO week (default: 3 hrs). Extra hours run outside 09:30 AM – 04:30 PM.</small>
          </div>

          <div style="padding:10px 14px;background:rgba(0,113,227,0.06);border-radius:10px;font-size:12.5px;margin-top:6px">
            ${ietIcon('info', 'iet-icon-xs')} <strong>100% Dynamic &amp; Isolated:</strong> Track range can be configured freely (e.g. S3–S5, S4–S7, S5–S8). Students take Minor subjects without affecting regular 6-period attendance, regular internal marks, or regular semester advancement.
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelCreateMinorTrackBtn">Cancel</button>
            <button class="btn" type="submit">Create Minor Track</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderMinorEditTrackModal() {
    if (!hodState.minorEditTrackModal) return '';
    const t = hodState.minorEditTrackModal;
    const schemes = hodState.minorTracksData?.schemes || [];

    return `<dialog class="modal-sheet" id="minorEditTrackDialog" open aria-labelledby="metTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="metTitle">Edit Minor Track · ${esc(t.track_code)}</h2>
            <p>Adjust dynamic semester range (S1–S8), weekly extra-hours cap (1–6), or active status.</p>
          </div>
          <button class="btn secondary" id="closeEditMinorTrackBtn" type="button">Close</button>
        </div>
        <form class="form" id="editMinorTrackForm">
          <input type="hidden" name="trackId" value="${t.id}" />
          <div class="field">
            <label for="metTitleInput">Track Title</label>
            <input type="text" id="metTitleInput" name="title" value="${esc(t.title)}" required />
          </div>
          <div class="field">
            <label for="metCodeInput">Track Code</label>
            <input type="text" id="metCodeInput" name="trackCode" value="${esc(t.track_code)}" required style="text-transform:uppercase" />
          </div>
          <div class="field">
            <label for="metSchemeSelect">Curriculum Scheme</label>
            <select id="metSchemeSelect" name="schemeId" required>
              ${schemes.map(s => `<option value="${s.id}" ${s.id === t.scheme_id ? 'selected' : ''}>${esc(s.name)} (${esc(s.code)})</option>`).join('')}
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field">
              <label for="metStartSemSelect">Start Semester</label>
              <select id="metStartSemSelect" name="startSemester" required>
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === t.start_semester ? 'selected' : ''}>Semester S${s}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="metEndSemSelect">End Semester</label>
              <select id="metEndSemSelect" name="endSemester" required>
                ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === t.end_semester ? 'selected' : ''}>Semester S${s}</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field">
              <label for="metWeeklyCapInput">Weekly Extra Hours Cap (1–6)</label>
              <input type="number" id="metWeeklyCapInput" name="weeklyMaxHours" min="1" max="6" value="${t.weekly_max_hours || 3}" required />
            </div>
            <div class="field">
              <label for="metStatusSelect">Track Status</label>
              <select id="metStatusSelect" name="isActive">
                <option value="1" ${t.is_active !== 0 ? 'selected' : ''}>Active</option>
                <option value="0" ${t.is_active === 0 ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelEditMinorTrackBtn">Cancel</button>
            <button class="btn" type="submit">Save Changes</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderMinorAddSubjectModal() {
    if (!hodState.minorAddSubjectModal) return '';
    const m = hodState.minorAddSubjectModal;
    const eligibleFaculty = hodState.minorTracksData?.eligibleFaculty || [];
    const sub = m.subject || {};

    const semOptions = [];
    for (let s = m.startSemester; s <= m.endSemester; s++) {
      semOptions.push(`<option value="${s}" ${sub.semester === s ? 'selected' : ''}>Semester S${s}</option>`);
    }

    return `<dialog class="modal-sheet" id="minorAddSubjectDialog" open aria-labelledby="masTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="masTitle">${sub.id ? 'Edit Track Subject' : 'Add Subject to Minor Track'}</h2>
            <p>${esc(m.trackTitle)} · Configured Range: <strong>S${m.startSemester}–S${m.endSemester}</strong></p>
          </div>
          <button class="btn secondary" id="closeAddMinorSubjectBtn" type="button">Close</button>
        </div>
        <form class="form" id="addMinorSubjectForm">
          <input type="hidden" name="trackId" value="${m.trackId}" />

          <div class="field">
            <label for="masSemesterSelect">Subject Semester (Within Dynamic Range)</label>
            <select id="masSemesterSelect" name="semester" required>
              ${semOptions.join('')}
            </select>
          </div>

          <div class="field">
            <label for="masCodeInput">Subject Code</label>
            <input type="text" id="masCodeInput" name="subjectCode" required value="${esc(sub.subject_code || '')}" placeholder="e.g. CSM401 / MEM301" style="text-transform:uppercase" />
          </div>

          <div class="field">
            <label for="masTitleInput">Subject Title</label>
            <input type="text" id="masTitleInput" name="title" required value="${esc(sub.title || '')}" placeholder="e.g. Advanced Operating Systems" />
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field">
              <label for="masTypeSelect">Subject Type</label>
              <select id="masTypeSelect" name="subjectType">
                <option value="theory" ${sub.subject_type !== 'lab' && sub.subject_type !== 'project' ? 'selected' : ''}>Theory</option>
                <option value="lab" ${sub.subject_type === 'lab' ? 'selected' : ''}>Lab / Practical</option>
                <option value="project" ${sub.subject_type === 'project' ? 'selected' : ''}>Minor Project / Capstone</option>
              </select>
            </div>
            <div class="field">
              <label for="masCreditsInput">Credits</label>
              <input type="number" id="masCreditsInput" name="credits" min="1" max="8" value="${sub.credits || 4}" required />
            </div>
          </div>

          <div class="field">
            <label for="masFacultySelect">Assigned Teaching Faculty (Offering Department)</label>
            <select id="masFacultySelect" name="facultyId">
              <option value="">-- Choose Faculty (or leave unassigned) --</option>
              ${eligibleFaculty.map(f => `<option value="${f.staff_id}" ${sub.faculty_id === f.user_id ? 'selected' : ''}>${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.designation)}</option>`).join('')}
            </select>
            <small class="sub">Faculty member from offering department or linked supporting departments who conducts extra hours and awards internal marks (/50).</small>
          </div>

          <div class="field">
            <label for="masSyllabusInput">Syllabus Outline (Optional)</label>
            <textarea id="masSyllabusInput" name="syllabus" rows="2" placeholder="Brief outline of syllabus modules…">${esc(sub.syllabus || '')}</textarea>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelAddMinorSubjectBtn">Cancel</button>
            <button class="btn" type="submit">Save Subject</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderMinorExamResultModal() {
    if (!hodState.minorExamResultModal) return '';
    const m = hodState.minorExamResultModal;
    const isPass = m.result === 'PASS';

    return `<dialog class="modal-sheet" id="minorExamResultDialog" open aria-labelledby="merTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="merTitle">Record University Exam Result</h2>
            <p>${esc(m.studentName)} (${esc(m.registerNumber)}) · Semester S${m.currentMinorSemester}</p>
          </div>
          <button class="btn secondary" id="closeMinorExamResultBtn" type="button">Close</button>
        </div>
        <form class="form" id="minorExamResultForm">
          <input type="hidden" name="enrollmentId" value="${m.enrollmentId}" />
          <input type="hidden" name="semester" value="${m.currentMinorSemester}" />

          <div style="padding:12px 16px;background:${isPass ? 'rgba(52,199,89,0.08)' : 'rgba(255,59,48,0.08)'};border-radius:12px;margin-bottom:14px">
            <div style="display:flex;align-items:center;gap:8px;font-weight:700;color:${isPass ? '#28a745' : '#c5241a'}">
              ${ietIcon(isPass ? 'check-circle' : 'alert-triangle')}
              <span>${isPass ? 'Record University Exam: PASS' : 'Record University Exam: FAIL (Stop Minor Track)'}</span>
            </div>
            <p style="margin:6px 0 0;font-size:13px;color:var(--ink)">
              ${isPass
                ? `Recording PASS will verify University Exam completion for Semester S${m.currentMinorSemester} and advance the student to Minor Semester S${m.currentMinorSemester + 1} (or mark the Minor completed if at end semester).`
                : `Recording FAIL will permanently discontinue this student from the Minor track at Semester S${m.currentMinorSemester}. Note: Regular B.Tech semester advancement remains 100% UNTOUCHED.`}
            </p>
          </div>

          <div class="field">
            <label>Exam Result Decision</label>
            <div style="display:flex;gap:12px;margin-top:4px">
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input type="radio" name="result" value="PASS" ${isPass ? 'checked' : ''} />
                <strong>PASS (Advance / Complete)</strong>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input type="radio" name="result" value="FAIL" ${!isPass ? 'checked' : ''} />
                <strong style="color:#c5241a">FAIL (Stop Minor Track)</strong>
              </label>
            </div>
          </div>

          <div class="field">
            <label for="merNotes">HoD Note / Remarks (Optional)</label>
            <input type="text" id="merNotes" name="notes" placeholder="e.g. Verified against University Calicut Gazette" />
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelMinorExamResultBtn">Cancel</button>
            <button class="btn ${isPass ? '' : 'danger'}" type="submit">${isPass ? 'Confirm Exam PASS' : 'Confirm Exam FAIL (Stop Minor)'}</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  function renderMinorReviewModal() {
    if (!hodState.minorReviewModal) return '';
    const m = hodState.minorReviewModal;
    const isApprove = m.action === 'approve';

    return `<dialog class="modal-sheet" id="minorReviewDialog" open aria-labelledby="mrvTitle">
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2 id="mrvTitle">${isApprove ? 'Approve & Final Lock Minor Marks' : 'Return Minor Marks to Faculty'}</h2>
            <p>${esc(m.title)}</p>
          </div>
          <button class="btn secondary" id="closeMinorReviewBtn" type="button">Close</button>
        </div>
        <form class="form" id="minorReviewForm">
          <input type="hidden" name="submissionId" value="${m.submissionId}" />
          <input type="hidden" name="action" value="${m.action}" />

          <div style="padding:12px 16px;background:${isApprove ? 'rgba(52,199,89,0.08)' : 'rgba(255,59,48,0.08)'};border-radius:12px;margin-bottom:14px">
            <p style="margin:0;font-size:13px;color:var(--ink)">
              ${isApprove
                ? 'Approving will Final Lock the Minor internal marks (/50) and extra-hours attendance regularity scores. Marks cannot be altered further without HoD unlock.'
                : 'Returning will send the Minor mark sheet back to the teaching faculty with your remarks for revision.'}
            </p>
          </div>

          ${!isApprove ? `
            <div class="field">
              <label for="mrvReason">Reason for Return (Required)</label>
              <textarea id="mrvReason" name="reason" rows="3" required placeholder="e.g. Please verify assignment score calculation for Register No 123456…"></textarea>
            </div>
          ` : ''}

          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn secondary" type="button" id="cancelMinorReviewBtn">Cancel</button>
            <button class="btn ${isApprove ? '' : 'danger'}" type="submit">${isApprove ? 'Confirm Approval & Final Lock' : 'Return to Faculty'}</button>
          </div>
        </form>
      </div>
    </dialog>`;
  }

  // -------------------------------------------------------------
  // 4. SECTION: CLASS TUTOR ASSIGNMENT
  // -------------------------------------------------------------
  function renderClassTutors() {
    if (!hodState.tutorsData && !hodState.tutorsLoading && !hodState.tutorsError) {
      fetchTutors();
    }

    if (hodState.tutorsError) {
      return header('Class Tutor Assignment', 'Class cohort stewardship') +
        `<div class="grid">${errorCard(hodState.tutorsError, "window.__retryHod('tutors')")}</div>`;
    }

    const d = hodState.tutorsData;
    if (!d || hodState.tutorsLoading) {
      return header('Class Tutor Assignment', 'Loading class tutor assignments…') +
        `<div class="grid">${loadingCard('Loading tutor assignments…')}</div>`;
    }

    const isGen = d.isGeneral || getState()?.isGeneral || getState()?.department?.is_general === 1 || getState()?.department?.code === 'EN';
    if (isGen) {
      goTo('Overview');
      return '';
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
              <td style="white-space:nowrap">
                <div class="action-group" style="margin:0">
                  <button class="btn small" data-open-assign-tutor="${c.class_group_id}" data-class-name="${esc(c.display_name)}" data-sem="${c.semester_no}" data-tutor-name="${esc(c.tutor_name || '')}">${c.tutor_name ? 'Change Tutor' : 'Assign Tutor'}</button>
                  ${c.tutor_name ? `<button class="btn danger small" data-revoke-tutor="${c.class_group_id}" data-class-name="${esc(c.display_name)}" data-tutor-name="${esc(c.tutor_name)}">Revoke</button>` : ''}
                </div>
              </td>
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
            <label for="atStaff">Select Eligible Faculty (Department or Supporting Branches)</label>
            <select id="atStaff" name="staffId" required>
              ${eligible.map(f => {
                const isHod = f.is_active_hod === 1;
                const isTutorElsewhere = !!f.current_tutor_class && f.current_tutor_class !== m.className;
                let extra = '';
                if (isHod) extra = ' — [Ineligible: Active HoD]';
                else if (isTutorElsewhere) extra = ` — [Already Tutor for ${f.current_tutor_class}]`;
                const homeTag = f.is_supporting_staff ? ` [Home: ${esc(f.home_dept_code)}]` : '';

                return `<option value="${f.id}" ${isHod ? 'disabled' : ''}>
                  ${esc(f.legal_name)} (${esc(f.employee_no)})${homeTag} · ${esc(f.designation)}${extra}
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
  // 5. SECTION: APPROVALS INBOX (CLASS PACKAGE APPROVAL & ATTENDANCE UNLOCKS)
  // -------------------------------------------------------------
  function renderApprovals() {
    if (!hodState.approvalsData && !hodState.approvalsLoading && !hodState.approvalsError) {
      fetchApprovals();
    }

    if (hodState.approvalsError) {
      return header('Class Package Approvals Inbox', 'Review and finalize class packages') +
        `<div class="grid">${errorCard(hodState.approvalsError, "window.__retryHod('approvals')")}</div>`;
    }

    const d = hodState.approvalsData;
    if (!d || hodState.approvalsLoading) {
      return header('Class Package Approvals Inbox', 'Loading submitted packages…') +
        `<div class="grid">${loadingCard('Loading packages…')}</div>`;
    }

    const isGen = d.isGeneral || getState()?.isGeneral || getState()?.department?.is_general === 1 || getState()?.department?.code === 'EN';
    if (isGen) {
      goTo('Overview');
      return '';
    }

    const packages = d.packages || [];
    const subTab = hodState.approvalsSubTab || 'packages';
    const pendingUnlockCount = (hodState.unlockRequestsData || []).filter(r => r.status === 'pending').length;

    const subTabSwitch = `
      <div class="span-12" style="display:flex;gap:10px;margin-bottom:14px;border-bottom:1px solid var(--line-muted);padding-bottom:12px;flex-wrap:wrap">
        <button class="btn ${subTab === 'packages' ? '' : 'secondary'} small" type="button" id="tabClassPackagesBtn">
          ${ietIcon('clipboard-check')} Class Packages (${packages.length})
        </button>
        <button class="btn ${subTab === 'unlock_requests' ? '' : 'secondary'} small" type="button" id="tabUnlockRequestsBtn">
          ${ietIcon('lock-open')} Attendance Unlock Requests ${pendingUnlockCount > 0 ? `<span class="badge warn" style="margin-left:4px;padding:1px 6px">${pendingUnlockCount} Pending</span>` : ''}
        </button>
      </div>
    `;

    let mainContent = '';
    if (subTab === 'packages') {
      mainContent = card('Submitted Class Packages for Final Approval', `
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
    } else {
      const unlockRequests = hodState.unlockRequestsData || [];
      mainContent = card('Faculty Attendance Unlock Requests', `
        <p class="sub" style="margin:0 0 14px;font-size:13px">
          Review faculty requests to amend attendance sessions or enter backdated sessions in closed monthly rolling lock windows. Approvals grant a single 24-hour editing window.
        </p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Faculty</th>
                <th>Scope &amp; Type</th>
                <th>Target Session / Date</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${unlockRequests.map(r => {
                const scopeLabel = r.scope === 'minor' ? 'Minor Extra-Hours' : 'Regular 6-Period';
                const typeLabel = r.request_type === 'backdated_entry' ? 'Backdated Entry' : 'Session Edit';
                const targetDetail = r.request_type === 'backdated_entry'
                  ? `${esc(r.target_date)} (${r.target_hours_count || (r.target_start_hour ? `Period ${r.target_start_hour}–${r.target_end_hour}` : '1h')})`
                  : `${esc(r.target_date || r.session_date || 'Past Session')} (${r.start_period ? `Period ${r.start_period}–${r.end_period}` : `${r.hours_count || 1}h`})`;

                return `
                  <tr>
                    <td><strong style="font-variant-numeric:tabular-nums">#${r.id}</strong></td>
                    <td>
                      <strong>${esc(r.requested_by_name || 'Faculty')}</strong>
                      <div style="font-size:11px;color:var(--muted)">${esc(r.requested_by_emp_no || '')}</div>
                    </td>
                    <td>
                      <span class="badge" style="font-size:11px">${scopeLabel}</span>
                      <div style="font-size:11.5px;font-weight:600;margin-top:2px">${typeLabel}</div>
                    </td>
                    <td>
                      <strong style="font-variant-numeric:tabular-nums">${targetDetail}</strong>
                      <div style="font-size:11.5px;color:var(--muted)">${esc(r.subject_code || '')} · ${esc(r.subject_title || r.class_name || '')}</div>
                    </td>
                    <td style="max-width:240px">
                      <p style="margin:0;font-size:12.5px;font-style:italic">"${esc(r.reason)}"</p>
                      ${r.review_note ? `<div style="margin-top:4px;font-size:11px;color:var(--muted)"><strong>Review Note:</strong> ${esc(r.review_note)}</div>` : ''}
                    </td>
                    <td>
                      ${r.status === 'pending' ? `
                        <span class="pill-unlock-pending">${ietIcon('clock')} Pending Review</span>
                      ` : r.status === 'approved' ? `
                        <span class="pill-unlocked">${ietIcon('lock-open')} Approved (${formatTimeRemaining(r.expires_at)})</span>
                      ` : r.status === 'consumed' ? `
                        <span class="badge ok">${ietIcon('check')} Consumed (Edited)</span>
                      ` : r.status === 'expired' ? `
                        <span class="badge" style="background:rgba(100,116,139,0.12);color:#475569">Expired</span>
                      ` : r.status === 'rejected' ? `
                        <span class="badge bad">${ietIcon('x')} Rejected</span>
                      ` : `
                        <span class="badge">${esc(r.status)}</span>
                      `}
                    </td>
                    <td style="white-space:nowrap">
                      ${r.status === 'pending' ? `
                        <button class="btn small" data-approve-hod-unlock="${r.id}">${ietIcon('check')} Approve (24h)</button>
                        <button class="btn secondary small" data-open-reject-hod-unlock="${r.id}">${ietIcon('x')} Reject</button>
                      ` : `
                        <span style="font-size:12px;color:var(--muted)">—</span>
                      `}
                    </td>
                  </tr>
                `;
              }).join('') || `<tr><td colspan="7">${empty('No attendance unlock requests found.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    return header('Approvals &amp; Governance Inbox', `Review and finalize class packages and attendance unlock requests for ${esc(d.department.name)}.`) +
      `<div class="grid">${subTabSwitch}${mainContent}</div>${renderPackageDrawer()}${renderReturnModal()}${renderRejectUnlockModal()}`;
  }

  function renderRejectUnlockModal() {
    if (!hodState.rejectUnlockModalData) return '';
    return `
      <dialog class="modal-sheet" id="rejectUnlockDialog" open aria-labelledby="rejectUnlockTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="rejectUnlockTitle">Reject Attendance Unlock Request</h2>
              <p class="sub">Provide a mandatory reason for declining request #${hodState.rejectUnlockModalData.id}.</p>
            </div>
            <button class="icon-button drawer-close" id="closeRejectUnlockBtn" type="button" aria-label="Close">×</button>
          </div>
          <form id="rejectUnlockForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
            <input type="hidden" name="requestId" value="${hodState.rejectUnlockModalData.id}" />
            <div class="field">
              <label for="rejectUnlockNote">Rejection Reason <span class="req">*</span></label>
              <textarea id="rejectUnlockNote" name="reviewNote" rows="3" required minlength="5" placeholder="Specify administrative reason for rejecting unlock (minimum 5 characters)..." style="width:100%;border-radius:12px;padding:10px"></textarea>
            </div>
            <div class="actions" style="margin-top:8px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelRejectUnlockBtn">Cancel</button>
              <button class="btn danger" type="submit" id="confirmRejectUnlockBtn">${ietIcon('x')} Confirm Rejection</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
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
          <button class="icon-button" id="closePackageBtn" type="button" aria-label="Close">${ietIcon('x')}</button>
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
            <div class="card span-12" style="margin-bottom:12px;background:var(--surface-subtle)">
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

              ${i.record_kind === 'MARKS' && i.internalMarks && i.internalMarks.length ? `
                <div style="background:rgba(0,122,255,0.03);border:1px solid rgba(0,122,255,0.15);padding:8px;border-radius:8px;margin:8px 0;font-size:12px">
                  <div style="font-weight:700;margin-bottom:6px;color:var(--blue)">
                    ${i.internalMarks[0]?.is_lab ? 'Laboratory Assessment Breakdown (50 Marks)' : 'Theory Internal Marks Breakdown (50 Marks)'}
                  </div>
                  <table style="width:100%;font-size:11px">
                    <thead>
                      <tr>
                        <th>Student</th>
                        ${i.internalMarks[0]?.is_lab ? `
                          <th>Practical (/30)</th>
                          <th>Lab Exam (/15)</th>
                          <th>Regularity (/5)</th>
                        ` : `
                          <th>Assign (/15)</th>
                          <th>Series (/30)</th>
                          <th>Regularity (/5)</th>
                        `}
                        <th>Total (/50)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${i.internalMarks.slice(0, 10).map(m => `
                        <tr>
                          <td>${esc(m.legal_name)} (${esc(m.register_number)})</td>
                          ${m.is_lab ? `
                            <td style="font-variant-numeric:tabular-nums">${m.lab_practical_record_viva ?? 0}</td>
                            <td style="font-variant-numeric:tabular-nums">${m.lab_internal_exam ?? 0}</td>
                            <td style="font-variant-numeric:tabular-nums">${m.lab_regularity ?? 0}</td>
                          ` : `
                            <td style="font-variant-numeric:tabular-nums">${m.final_assignment ?? 0}</td>
                            <td style="font-variant-numeric:tabular-nums">${m.final_series ?? 0}</td>
                            <td style="font-variant-numeric:tabular-nums">${m.regularity_mark ?? 0}</td>
                          `}
                          <td style="font-variant-numeric:tabular-nums;font-weight:700;color:var(--blue)">${m.total_internal} / 50</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                  ${i.internalMarks.length > 10 ? `<small class="sub">+ ${i.internalMarks.length - 10} more student records</small>` : ''}
                </div>
              ` : (i.record_kind === 'MARKS' && i.marks ? `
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
              ` : '')}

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
    if (!hodState.progressionData && !hodState.progressionLoading && !hodState.progressionError) {
      fetchProgression();
    }

    if (hodState.progressionError) {
      return header('Semester Progression Control', 'Review and approve cohort progression') +
        `<div class="grid">${errorCard(hodState.progressionError, "window.__retryHod('progression')")}</div>`;
    }

    const d = hodState.progressionData;
    if (!d || hodState.progressionLoading) {
      return header('Semester Progression Control', 'Loading progression status…') +
        `<div class="grid">${loadingCard('Loading progression control…')}</div>`;
    }

    const isGen = d.isGeneral || getState()?.isGeneral || getState()?.department?.is_general === 1 || getState()?.department?.code === 'EN';
    if (isGen) {
      goTo('Overview');
      return '';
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
  // Unified with full Faculty Teaching Workspace
  // -------------------------------------------------------------
  function renderMyTeaching() {
    return teachingCtrl.renderMyTeaching();
  }

  // -------------------------------------------------------------
  // 8. SECTION: REPORTS & ANALYTICS
  // -------------------------------------------------------------
  function renderReports() {
    if (!hodState.reportsData && !hodState.reportsLoading && !hodState.reportsError) {
      fetchReports();
    }

    if (hodState.reportsError) {
      return header('Department Reports & Analytics', 'Departmental summaries and exports') +
        `<div class="grid">${errorCard(hodState.reportsError, "window.__retryHod('reports')")}</div>`;
    }

    const d = hodState.reportsData;
    if (!d || hodState.reportsLoading) {
      return header('Department Reports & Analytics', 'Loading analytics summaries…') +
        `<div class="grid">${loadingCard('Loading department reports…')}</div>`;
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
          ${!isGen ? `<button class="seg-btn ${tab === 'minor' ? 'active' : ''}" data-report-tab="minor">Minor Programme Students</button>` : ''}
          ${!isGen ? `<button class="seg-btn ${tab === 'alumni' ? 'active' : ''}" data-report-tab="alumni">Alumni Archive</button>` : ''}
        </div>
        <div style="display:flex;gap:8px">
          <a class="btn secondary small" href="/api/hod/reports?type=${tab}&format=csv" download>${ietIcon('download')} Export CSV</a>
          <button class="btn secondary small" type="button" id="hodPrintReportBtn">${ietIcon('printer')} Print Summary</button>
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

    // 5. Minor Students Report
    else if (tab === 'minor') {
      const minSt = d.minorStudents || [];
      reportBody = card('Branch Students Enrolled in Optional Minor Programmes', `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Register Number</th>
                <th>Student Name</th>
                <th>Branch Sem</th>
                <th>Minor Track</th>
                <th>Offering Dept</th>
                <th>Track Range</th>
                <th>Current Sem</th>
                <th>Extra Hrs &amp; Att %</th>
                <th>Internal (/50)</th>
                <th>Minor Status</th>
              </tr>
            </thead>
            <tbody>
              ${minSt.map(s => `<tr>
                <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(s.register_number)}</td>
                <td>${esc(s.legal_name)}</td>
                <td><span class="badge" style="font-weight:700">S${s.branch_semester || '—'}</span></td>
                <td><strong>${esc(s.track_title)}</strong><br><code style="font-size:11px">${esc(s.track_code)}</code></td>
                <td><span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">${esc(s.offering_dept_name)} (${esc(s.offering_dept_code)})</span></td>
                <td style="font-variant-numeric:tabular-nums">S${s.start_semester}–S${s.end_semester}</td>
                <td><span class="badge" style="font-weight:700">S${s.current_minor_semester}</span></td>
                <td style="font-variant-numeric:tabular-nums">${s.conducted_hours ? `${s.extra_hours || 0}/${s.conducted_hours}h (${s.attendance_pct ?? 100}%)` : '—'}</td>
                <td style="font-weight:700;font-variant-numeric:tabular-nums">${s.total_mark !== null && s.total_mark !== undefined ? `${s.total_mark} / 50` : '—'}</td>
                <td>
                  ${s.status === 'active' ? `<span class="badge ok">Active · S${s.current_minor_semester}</span>` : s.status === 'completed' ? `<span class="badge ok">Completed</span>` : `<span class="badge bad">Stopped at S${s.stopped_at_semester || s.current_minor_semester}</span>`}
                </td>
              </tr>`).join('') || `<tr><td colspan="10">${empty('No students from this branch are currently enrolled in an external Minor programme.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      `, 'span-12');
    }

    // 6. Branch-Scoped Alumni Archive
    else if (tab === 'alumni') {
      reportBody = cohortCtrl.renderAlumniArchiveSection({ hideDeptFilter: true });
    }

    return header('Department Reports & Analytics', `Department-scoped operational summaries for ${esc(dept.name)} (${esc(dept.code)}).`) +
      `<div class="grid">${reportTabs}${reportBody}</div>`;
  }

  // -------------------------------------------------------------
  // 9. SECTION: SECURITY & GOVERNANCE
  // -------------------------------------------------------------
  function renderSecurity() {
    if (!hodState.securityData && !hodState.securityLoading && !hodState.securityError) {
      fetchSecurity();
    }

    if (hodState.securityError) {
      return header('Security & Governance', 'Account security and session controls') +
        `<div class="grid">${errorCard(hodState.securityError, "window.__retryHod('security')")}</div>`;
    }

    const d = hodState.securityData;
    if (!d || hodState.securityLoading) {
      return header('Security & Governance', 'Loading security profile…') +
        `<div class="grid">${loadingCard('Loading security oversight…')}</div>`;
    }

    const prof = d.profile || {};
    const sessions = d.sessions || [];
    const deptStaff = d.deptStaffSecurity || [];
    const audits = d.audits || [];

    // Profile Glass Card
    const profileCard = card('Head of Department Identity & Scope', `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
        <div class="avatar" style="width:48px;height:48px;font-size:18px">${esc((prof.name || 'HoD').slice(0, 2).toUpperCase())}</div>
        <div>
          <h3 style="margin:0;font-size:16px">${esc(prof.name || 'Head of Department')}</h3>
          <p class="sub" style="margin:2px 0 0">${esc(prof.designation || 'Head of Department')} · <code style="font-variant-numeric:tabular-nums">${esc(prof.employeeNo || 'EMP')}</code></p>
          <span class="badge ok" style="margin-top:4px">${esc(prof.departmentCode || '')} · ${esc(prof.departmentName || 'Department')}</span>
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
          <span style="color:#34C759;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('check')} Permitted:</span>
          <span>Recruit faculty and reset passwords within own department</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('check')} Permitted:</span>
          <span>Assign department faculty to S1–S8 curriculum offerings</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('check')} Permitted:</span>
          <span>Assign and replace Class Tutors for department classes</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('check')} Permitted:</span>
          <span>Review, approve, and final-lock submitted class packages</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#34C759;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('check')} Permitted:</span>
          <span>Control tutor progression permissions and approve student promotions</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
          <span style="color:#FF3B30;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('x')} Prohibited:</span>
          <span>Cannot be appointed as a Class Tutor (strict HoD ≠ Tutor rule)</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#FF3B30;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('x')} Prohibited:</span>
          <span>Cannot enter attendance or marks for classes not assigned to teach</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:#FF3B30;font-weight:bold;display:inline-flex;align-items:center;gap:4px">${ietIcon('x')} Prohibited:</span>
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
              <td><button class="btn secondary small" data-reset-staff-pwd="${s.staff_id}" data-staff-name="${esc(s.legal_name)}" data-username="${esc(s.username || '')}">Set Password</button></td>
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
      `<div class="grid">${profileCard}${passwordCard}${governanceCard}${sessionsCard}${staffSecCard}${auditCard}</div>${renderSetPasswordModal()}`;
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

    // Edit Staff Modal & Form
    document.querySelectorAll('[data-edit-staff]').forEach(b => {
      b.onclick = () => {
        const id = Number(b.dataset.editStaff);
        const list = hodState.staffData?.staff || [];
        const s = list.find(x => x.id === id);
        if (!s) return;

        hodState.editStaffModalData = {
          id: s.id,
          legalName: s.legal_name || '',
          username: s.username || '',
          email: s.email || '',
          designation: s.designation || 'Assistant Professor',
          status: s.status || 'ACTIVE'
        };
        render();
      };
    });

    const editStaffForm = document.getElementById('hodEditStaffForm');
    if (editStaffForm) {
      editStaffForm.onsubmit = async (e) => {
        e.preventDefault();
        const data = hodState.editStaffModalData;
        if (!data) return;
        const fd = new FormData(editStaffForm);
        const body = {
          name: String(fd.get('name') || '').trim(),
          username: String(fd.get('username') || '').trim().toLowerCase(),
          email: String(fd.get('email') || '').trim().toLowerCase(),
          designation: String(fd.get('designation') || '').trim(),
          status: String(fd.get('status') || '').trim().toUpperCase()
        };

        const submitBtn = editStaffForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          await api(`/api/hod/staff/${data.id}`, {
            method: 'PUT',
            body: JSON.stringify(body)
          });
          toast(`Updated details for ${body.name}!`);
          hodState.editStaffModalData = null;
          await fetchStaff();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to update staff details.', true);
          submitBtn.disabled = false;
        }
      };
    }

    const closeEditStaff = document.getElementById('closeEditStaffModalBtn');
    if (closeEditStaff) closeEditStaff.onclick = () => { hodState.editStaffModalData = null; render(); };
    const cancelEditStaff = document.getElementById('cancelEditStaffBtn');
    if (cancelEditStaff) cancelEditStaff.onclick = () => { hodState.editStaffModalData = null; render(); };

    // Set Password Modal Triggers & Form (HoD -> Staff)
    document.querySelectorAll('[data-reset-staff-pwd]').forEach(b => {
      b.onclick = () => {
        const id = Number(b.dataset.resetStaffPwd);
        const name = b.dataset.staffName || 'Faculty Member';
        const username = b.dataset.username || '';

        hodState.passwordResetModalData = {
          staffId: id,
          name,
          username,
          role: 'Faculty Member'
        };
        render();
      };
    });

    const hodSetPassForm = document.getElementById('hodSetPasswordForm');
    if (hodSetPassForm) {
      const btnGen = document.getElementById('btnHodGenStrongPass');
      if (btnGen) {
        btnGen.onclick = () => {
          const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
          const lower = 'abcdefghijkmnopqrstuvwxyz';
          const digits = '23456789';
          const symbols = '!@#$%^&*';
          const all = upper + lower + digits + symbols;
          let pass = '';
          pass += upper[Math.floor(Math.random() * upper.length)];
          pass += lower[Math.floor(Math.random() * lower.length)];
          pass += digits[Math.floor(Math.random() * digits.length)];
          pass += symbols[Math.floor(Math.random() * symbols.length)];
          for (let i = 0; i < 10; i++) {
            pass += all[Math.floor(Math.random() * all.length)];
          }
          const strong = pass.split('').sort(() => 0.5 - Math.random()).join('');
          const inp = document.getElementById('inputHodNewPassword');
          const conf = document.getElementById('inputHodConfirmPassword');
          if (inp) inp.value = strong;
          if (conf) conf.value = strong;
          const helper = document.getElementById('hodPassMatchHelper');
          if (helper) helper.textContent = 'Strong 14-character password generated and matched.';
        };
      }

      const togglePass = document.getElementById('toggleHodShowPass');
      if (togglePass) {
        togglePass.onclick = () => {
          const inp = document.getElementById('inputHodNewPassword');
          if (!inp) return;
          inp.type = inp.type === 'password' ? 'text' : 'password';
          togglePass.textContent = inp.type === 'password' ? 'Show' : 'Hide';
        };
      }
      const toggleConf = document.getElementById('toggleHodShowConfirm');
      if (toggleConf) {
        toggleConf.onclick = () => {
          const inp = document.getElementById('inputHodConfirmPassword');
          if (!inp) return;
          inp.type = inp.type === 'password' ? 'text' : 'password';
          toggleConf.textContent = inp.type === 'password' ? 'Show' : 'Hide';
        };
      }

      hodSetPassForm.onsubmit = async (e) => {
        e.preventDefault();
        const data = hodState.passwordResetModalData;
        if (!data) return;
        const pass = String(document.getElementById('inputHodNewPassword')?.value || '').trim();
        const conf = String(document.getElementById('inputHodConfirmPassword')?.value || '').trim();
        const chk = document.getElementById('checkHodMustChangePass');

        if (pass.length < 8) {
          toast('Password must be at least 8 characters long.', true);
          return;
        }
        if (pass !== conf) {
          toast('New password and confirmation password do not match.', true);
          return;
        }

        const submitBtn = hodSetPassForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          await api(`/api/hod/staff/${data.staffId}/reset-password`, {
            method: 'POST',
            body: JSON.stringify({
              password: pass,
              mustChangePassword: chk ? chk.checked : true
            })
          });
          toast(`Password updated successfully for ${data.name}!`);
          hodState.passwordResetModalData = null;
          await fetchStaff();
          if (hodState.securityData) await fetchSecurity();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to update staff password.', true);
          submitBtn.disabled = false;
        }
      };
    }

    const closeHodSetPass = document.getElementById('closeHodSetPassBtn');
    if (closeHodSetPass) closeHodSetPass.onclick = () => { hodState.passwordResetModalData = null; render(); };
    const cancelHodSetPass = document.getElementById('cancelHodSetPassBtn');
    if (cancelHodSetPass) cancelHodSetPass.onclick = () => { hodState.passwordResetModalData = null; render(); };

    // Staff status toggle / Revoke with Class Tutor check
    document.querySelectorAll('[data-toggle-staff-status]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.toggleStaffStatus;
        const next = b.dataset.nextStatus;
        const name = b.dataset.staffName || 'this staff member';

        if (next === 'DISABLED') {
          if (!confirm(`Are you sure you want to deactivate / revoke ${name}?\n\nIf they are currently assigned as a Class Tutor, their active tutor assignment will also be closed cleanly.`)) {
            return;
          }
        }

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

    // Revoke / Unassign Faculty from Offering
    document.querySelectorAll('[data-revoke-offering]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.revokeOffering;
        if (!confirm('Are you sure you want to unassign the faculty member from this subject offering?')) return;
        b.disabled = true;
        try {
          await api(`/api/hod/offerings/${id}/revoke`, { method: 'POST', body: '{}' });
          toast('Faculty unassigned from subject offering.');
          await fetchSubjectsSetup();
          await reloadState();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // Revoke Class Tutor from Class Batch
    document.querySelectorAll('[data-revoke-tutor]').forEach(b => {
      b.onclick = async () => {
        const classId = b.dataset.revokeTutor;
        const tutorName = b.dataset.tutorName || 'the Class Tutor';
        const className = b.dataset.className || 'this class';

        if (!confirm(`Are you sure you want to revoke ${tutorName} as Class Tutor for ${className}?\n\nThis faculty member will immediately lose My Class access while preserving all batch and student records.`)) {
          return;
        }

        b.disabled = true;
        try {
          await api(`/api/hod/tutors/${classId}/revoke`, { method: 'POST', body: '{}' });
          toast(`Revoked ${tutorName} as Class Tutor.`);
          await fetchTutors();
          await reloadState();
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

    // Subjects Setup Sub-Navigation (Branch Subjects / Incoming Staff Requests / Outgoing Requests / Minor Programme)
    document.querySelectorAll('[data-subject-sub]').forEach(b => {
      b.onclick = () => {
        hodState.subjectSubNav = b.dataset.subjectSub;
        if (hodState.subjectSubNav === 'incoming' || hodState.subjectSubNav === 'outgoing') {
          fetchStaffRequests();
        } else if (hodState.subjectSubNav === 'minor') {
          fetchMinorTracks();
          fetchMinorSubmissions();
        }
        render();
      };
    });

    // Minor Programme Event Handlers
    document.querySelectorAll('[data-select-minor-track]').forEach(b => {
      b.onclick = () => {
        hodState.activeMinorTrackId = Number(b.dataset.selectMinorTrack);
        render();
      };
    });

    const openCreateTrack = document.getElementById('openCreateMinorTrackBtn');
    const openCreateTrackEmpty = document.getElementById('openCreateMinorTrackBtnEmpty');
    const closeCreateTrack = document.getElementById('closeCreateMinorTrackBtn');
    const cancelCreateTrack = document.getElementById('cancelCreateMinorTrackBtn');
    if (openCreateTrack) openCreateTrack.onclick = () => { hodState.minorCreateTrackModal = true; render(); };
    if (openCreateTrackEmpty) openCreateTrackEmpty.onclick = () => { hodState.minorCreateTrackModal = true; render(); };
    if (closeCreateTrack) closeCreateTrack.onclick = () => { hodState.minorCreateTrackModal = false; render(); };
    if (cancelCreateTrack) cancelCreateTrack.onclick = () => { hodState.minorCreateTrackModal = false; render(); };

    const createTrackForm = document.getElementById('createMinorTrackForm');
    if (createTrackForm) {
      createTrackForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Creating…';
        try {
          const res = await api('/api/minor/tracks', {
            method: 'POST',
            body: JSON.stringify({
              title: f.title.value.trim(),
              trackCode: f.trackCode.value.trim(),
              schemeId: Number(f.schemeId.value),
              startSemester: Number(f.startSemester.value),
              endSemester: Number(f.endSemester.value),
              weeklyMaxHours: Number(f.weeklyMaxHours.value)
            })
          });
          toast(res.message || 'Minor track created successfully.');
          hodState.minorCreateTrackModal = false;
          hodState.activeMinorTrackId = res.id;
          await fetchMinorTracks();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Create Minor Track';
        }
      };
    }

    document.querySelectorAll('[data-open-edit-minor-track]').forEach(b => {
      b.onclick = () => {
        const trackId = Number(b.dataset.openEditMinorTrack);
        const trk = (hodState.minorTracksData?.tracks || []).find(t => t.id === trackId);
        if (!trk) return;
        hodState.minorEditTrackModal = trk;
        render();
      };
    });
    const closeEditTrack = document.getElementById('closeEditMinorTrackBtn');
    const cancelEditTrack = document.getElementById('cancelEditMinorTrackBtn');
    if (closeEditTrack) closeEditTrack.onclick = () => { hodState.minorEditTrackModal = null; render(); };
    if (cancelEditTrack) cancelEditTrack.onclick = () => { hodState.minorEditTrackModal = null; render(); };

    const editTrackForm = document.getElementById('editMinorTrackForm');
    if (editTrackForm) {
      editTrackForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const trackId = Number(f.trackId.value);
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          await api(`/api/minor/tracks/${trackId}`, {
            method: 'PUT',
            body: JSON.stringify({
              title: f.title.value.trim(),
              trackCode: f.trackCode.value.trim(),
              schemeId: Number(f.schemeId.value),
              startSemester: Number(f.startSemester.value),
              endSemester: Number(f.endSemester.value),
              weeklyMaxHours: Number(f.weeklyMaxHours.value),
              isActive: Number(f.isActive.value) === 1
            })
          });
          toast('Minor track updated.');
          hodState.minorEditTrackModal = null;
          await fetchMinorTracks();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save Changes';
        }
      };
    }

    const printOfferingMinorBtn = document.getElementById('printOfferingMinorReportBtn');
    if (printOfferingMinorBtn) {
      printOfferingMinorBtn.onclick = async () => {
        const trk = (hodState.minorTracksData?.tracks || []).find(t => t.id === hodState.activeMinorTrackId);
        if (!trk) return;
        let roster = hodState.minorRosterData?.trackId === trk.id ? hodState.minorRosterData.roster : null;
        if (!roster) {
          try {
            const res = await api(`/api/minor/tracks/${trk.id}/roster`);
            roster = res.roster || [];
            hodState.minorRosterData = { trackId: trk.id, roster };
          } catch (e) {
            return toast(e.message || 'Failed to load roster for print.', true);
          }
        }
        const rows = (roster || []).map((r, idx) => ({
          sl_no: idx + 1,
          reg_no: r.register_number,
          student_name: r.legal_name,
          home_department: r.home_department_code || r.department_code || '—',
          minor_track: trk.title,
          minor_semester: `S${r.current_minor_semester}`,
          extra_hours: r.conducted_hours ? `${r.extra_hours || 0}/${r.conducted_hours}h` : '0',
          minor_attendance_pct: r.attendance_pct !== null && r.attendance_pct !== undefined ? `${r.attendance_pct}%` : '—',
          minor_internal_50: r.total_internal !== null && r.total_internal !== undefined ? r.total_internal : '—',
          exam_gate_status: r.status === 'completed' ? 'Completed'
            : r.status === 'stopped_failed' ? `Stopped (S${r.stopped_at_semester || r.current_minor_semester})`
            : (Number(r.attendance_pct ?? 100) >= 75 ? 'Permitted' : 'Attendance Shortage')
        }));
        const payload = {
          metadata: {
            academic_year: trk.scheme_code || 'Active Scheme',
            minor_track: `${trk.title} (${trk.track_code})`,
            offering_department: `${trk.offering_department_name || ''} (${trk.offering_department_code || ''})`,
            semester_range: `S${trk.start_semester} – S${trk.end_semester}`,
            subject: (trk.subjects || []).map(s => `S${s.semester}: ${s.subject_code}`).join(', ') || trk.title,
            faculty: state.user?.name || 'Offering Department Head'
          },
          rows,
          signatures_data: {
            faculty: 'Minor Teaching Faculty',
            hod: state.user?.name || 'Offering Dept HoD'
          }
        };
        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('minor_programme_report', payload);
        } else {
          toast('Print Engine unavailable.', true);
        }
      };
    }

    document.querySelectorAll('[data-open-add-minor-subject]').forEach(b => {
      b.onclick = () => {
        const trackId = Number(b.dataset.openAddMinorSubject);
        const trk = (hodState.minorTracksData?.tracks || []).find(t => t.id === trackId);
        if (!trk) return;
        hodState.minorAddSubjectModal = {
          trackId: trk.id,
          trackTitle: trk.title,
          startSemester: trk.start_semester,
          endSemester: trk.end_semester,
          subject: null
        };
        render();
      };
    });

    document.querySelectorAll('[data-edit-minor-subject]').forEach(b => {
      b.onclick = () => {
        const subId = Number(b.dataset.editMinorSubject);
        const trk = (hodState.minorTracksData?.tracks || []).find(t => t.id === hodState.activeMinorTrackId);
        if (!trk) return;
        hodState.minorAddSubjectModal = {
          trackId: trk.id,
          trackTitle: trk.title,
          startSemester: trk.start_semester,
          endSemester: trk.end_semester,
          subject: {
            id: subId,
            semester: Number(b.dataset.sem),
            subject_code: b.dataset.code,
            title: b.dataset.title,
            subject_type: b.dataset.type,
            credits: Number(b.dataset.credits),
            faculty_id: b.dataset.fac ? Number(b.dataset.fac) : null,
            syllabus: b.dataset.syl
          }
        };
        render();
      };
    });

    const closeAddSub = document.getElementById('closeAddMinorSubjectBtn');
    const cancelAddSub = document.getElementById('cancelAddMinorSubjectBtn');
    if (closeAddSub) closeAddSub.onclick = () => { hodState.minorAddSubjectModal = null; render(); };
    if (cancelAddSub) cancelAddSub.onclick = () => { hodState.minorAddSubjectModal = null; render(); };

    const addSubForm = document.getElementById('addMinorSubjectForm');
    if (addSubForm) {
      addSubForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const trackId = Number(f.trackId.value);
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          const res = await api(`/api/minor/tracks/${trackId}/subjects`, {
            method: 'POST',
            body: JSON.stringify({
              semester: Number(f.semester.value),
              subjectCode: f.subjectCode.value.trim(),
              title: f.title.value.trim(),
              subjectType: f.subjectType.value,
              credits: Number(f.credits.value),
              facultyId: f.facultyId.value ? Number(f.facultyId.value) : null,
              syllabus: f.syllabus.value.trim()
            })
          });
          toast(res.message || 'Subject saved successfully.');
          hodState.minorAddSubjectModal = null;
          await fetchMinorTracks();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save Subject';
        }
      };
    }

    document.querySelectorAll('[data-load-minor-eligible]').forEach(b => {
      b.onclick = () => {
        const trackId = Number(b.dataset.loadMinorEligible);
        fetchMinorEligible(trackId);
      };
    });
    const closeMinorEligible = document.getElementById('closeMinorEligibleBtn');
    if (closeMinorEligible) closeMinorEligible.onclick = () => { hodState.minorEligibleData = null; render(); };

    document.querySelectorAll('[data-enroll-minor-student]').forEach(b => {
      b.onclick = async () => {
        const studentId = Number(b.dataset.enrollMinorStudent);
        const name = b.dataset.name;
        const reg = b.dataset.reg;
        const trackId = hodState.activeMinorTrackId;
        if (!confirm(`Admit ${name} (${reg}) into this Minor Programme track?`)) return;
        b.disabled = true;
        try {
          const res = await api('/api/minor/enrollments', {
            method: 'POST',
            body: JSON.stringify({ trackId, studentId })
          });
          toast(res.message || 'Student enrolled in Minor track.');
          await Promise.all([fetchMinorTracks(), fetchMinorEligible(trackId)]);
        } catch (err) {
          toast(err.message, true);
          b.disabled = false;
        }
      };
    });

    document.querySelectorAll('[data-load-minor-roster]').forEach(b => {
      b.onclick = () => {
        const trackId = Number(b.dataset.loadMinorRoster);
        fetchMinorRoster(trackId);
      };
    });
    const closeMinorRoster = document.getElementById('closeMinorRosterBtn');
    if (closeMinorRoster) closeMinorRoster.onclick = () => { hodState.minorRosterData = null; render(); };

    document.querySelectorAll('[data-exam-pass]').forEach(b => {
      b.onclick = () => {
        hodState.minorExamResultModal = {
          enrollmentId: Number(b.dataset.examPass),
          studentName: b.dataset.name,
          registerNumber: '',
          currentMinorSemester: Number(b.dataset.sem),
          trackTitle: b.dataset.track,
          result: 'PASS'
        };
        render();
      };
    });

    document.querySelectorAll('[data-exam-fail]').forEach(b => {
      b.onclick = () => {
        hodState.minorExamResultModal = {
          enrollmentId: Number(b.dataset.examFail),
          studentName: b.dataset.name,
          registerNumber: '',
          currentMinorSemester: Number(b.dataset.sem),
          trackTitle: b.dataset.track,
          result: 'FAIL'
        };
        render();
      };
    });

    const closeExamResult = document.getElementById('closeMinorExamResultBtn');
    const cancelExamResult = document.getElementById('cancelMinorExamResultBtn');
    if (closeExamResult) closeExamResult.onclick = () => { hodState.minorExamResultModal = null; render(); };
    if (cancelExamResult) cancelExamResult.onclick = () => { hodState.minorExamResultModal = null; render(); };

    const examResultForm = document.getElementById('minorExamResultForm');
    if (examResultForm) {
      examResultForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const enrollmentId = Number(f.enrollmentId.value);
        const resultVal = f.result.value;
        const notesVal = f.notes.value.trim();
        btn.disabled = true;
        btn.textContent = 'Recording…';
        try {
          const res = await api(`/api/minor/enrollments/${enrollmentId}/exam-result`, {
            method: 'POST',
            body: JSON.stringify({
              result: resultVal,
              semester: Number(f.semester.value),
              notes: notesVal
            })
          });
          toast(res.message || 'University exam result recorded.');
          hodState.minorExamResultModal = null;
          await Promise.all([fetchMinorTracks(), fetchMinorRoster(hodState.activeMinorTrackId)]);
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Confirm';
        }
      };
    }

    document.querySelectorAll('[data-review-minor-sub]').forEach(b => {
      b.onclick = () => {
        hodState.minorReviewModal = {
          submissionId: Number(b.dataset.reviewMinorSub),
          action: b.dataset.action,
          title: b.dataset.title
        };
        render();
      };
    });

    const closeMinorRev = document.getElementById('closeMinorReviewBtn');
    const cancelMinorRev = document.getElementById('cancelMinorReviewBtn');
    if (closeMinorRev) closeMinorRev.onclick = () => { hodState.minorReviewModal = null; render(); };
    if (cancelMinorRev) cancelMinorRev.onclick = () => { hodState.minorReviewModal = null; render(); };

    const minorReviewForm = document.getElementById('minorReviewForm');
    if (minorReviewForm) {
      minorReviewForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const subId = Number(f.submissionId.value);
        const actionVal = f.action.value;
        const reasonVal = f.reason ? f.reason.value.trim() : '';
        btn.disabled = true;
        btn.textContent = actionVal === 'approve' ? 'Approving…' : 'Returning…';
        try {
          const res = await api(`/api/minor/submissions/${subId}/review`, {
            method: 'POST',
            body: JSON.stringify({
              decision: actionVal,
              reason: reasonVal
            })
          });
          toast(res.message || 'Submission review saved.');
          hodState.minorReviewModal = null;
          await Promise.all([fetchMinorTracks(), fetchMinorSubmissions()]);
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Confirm';
        }
      };
    }

    document.querySelectorAll('[data-open-assign-faculty]').forEach(b => {
      b.onclick = () => {
        hodState.assignFacultyModal = {
          classGroupId: Number(b.dataset.openAssignFaculty),
          schemeSubjectId: Number(b.dataset.schemeSub),
          subjectCode: b.dataset.subCode,
          subjectTitle: b.dataset.subTitle,
          semesterNo: b.dataset.sem,
          className: b.dataset.className,
          isGeneralOwned: b.dataset.isGeneralOwned === '1' || b.dataset.owningDept === 'EN' || b.dataset.subCode?.startsWith('EN'),
          owningDept: b.dataset.owningDept || '',
          servicingDept: b.dataset.servicingDept || ''
        };
        render();
      };
    });

    const closeAssign = document.getElementById('closeAssignModalBtn');
    const cancelAssign = document.getElementById('cancelAssignModalBtn');
    if (closeAssign) closeAssign.onclick = () => { hodState.assignFacultyModal = null; render(); };
    if (cancelAssign) cancelAssign.onclick = () => { hodState.assignFacultyModal = null; render(); };

    const afDeptSelect = document.getElementById('afTeachingDept');
    if (afDeptSelect) {
      afDeptSelect.onchange = () => {
        const opt = afDeptSelect.selectedOptions[0];
        const isExt = opt?.dataset?.isExternal === '1';
        const staffGrp = document.getElementById('afStaffGroup');
        const reqGrp = document.getElementById('afRequestGroup');
        const subBtn = document.getElementById('afSubmitBtn');
        if (staffGrp) staffGrp.style.display = isExt ? 'none' : 'block';
        if (reqGrp) reqGrp.style.display = isExt ? 'block' : 'none';
        if (subBtn) {
          subBtn.textContent = isExt ? `Send Staff Request to ${opt?.dataset?.code || 'Department'} HoD` : 'Save Faculty Assignment';
        }
      };
    }

    const assignForm = document.getElementById('assignFacultyForm');
    if (assignForm) {
      assignForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const opt = f.servicingDepartmentId?.selectedOptions ? f.servicingDepartmentId.selectedOptions[0] : null;
        const isExt = opt?.dataset?.isExternal === '1';

        btn.disabled = true;
        btn.textContent = isExt ? 'Sending Request…' : 'Saving…';
        try {
          if (isExt) {
            await api('/api/hod/staff-requests', {
              method: 'POST',
              body: JSON.stringify({
                classGroupId: Number(f.classGroupId.value),
                schemeSubjectId: Number(f.schemeSubjectId.value),
                servicingDepartmentId: Number(f.servicingDepartmentId.value),
                requestNote: f.requestNote ? f.requestNote.value : ''
              })
            });
            hodState.assignFacultyModal = null;
            toast(`Staff allotment request successfully sent to ${opt?.dataset?.code || ''} Department Head.`);
            await fetchSubjectsSetup();
            if (hodState.staffRequestsData) await fetchStaffRequests();
          } else {
            await api('/api/hod/offerings', {
              method: 'POST',
              body: JSON.stringify({
                classGroupId: Number(f.classGroupId.value),
                schemeSubjectId: Number(f.schemeSubjectId.value),
                staffId: Number(f.staffId.value),
                servicingDepartmentId: Number(f.servicingDepartmentId.value)
              })
            });
            hodState.assignFacultyModal = null;
            toast('Faculty member assigned to offering.');
            await fetchSubjectsSetup();
          }
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = isExt ? `Send Staff Request to ${opt?.dataset?.code || 'Department'} HoD` : 'Save Faculty Assignment';
        }
      };
    }

    // Allocate Incoming Request
    document.querySelectorAll('[data-allocate-request]').forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.allocateRequest;
        const sel = document.getElementById(`allocStaff_${id}`);
        const facultyId = sel ? Number(sel.value) : 0;
        if (!facultyId) {
          toast('Please select an eligible faculty member to allocate.', true);
          return;
        }
        b.disabled = true;
        b.textContent = 'Allocating…';
        try {
          await api(`/api/hod/staff-requests/${id}/allocate`, {
            method: 'POST',
            body: JSON.stringify({ facultyId })
          });
          toast('Faculty member successfully allocated to the service class.');
          await fetchStaffRequests();
          await fetchSubjectsSetup();
        } catch (err) {
          toast(err.message, true);
          b.disabled = false;
          b.textContent = 'Assign & Approve';
        }
      };
    });

    // Cancel Staff Request
    document.querySelectorAll('[data-cancel-staff-request]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Are you sure you want to cancel this staff allotment request?')) return;
        const id = b.dataset.cancelStaffRequest;
        b.disabled = true;
        try {
          await api(`/api/hod/staff-requests/${id}/cancel`, { method: 'POST', body: '{}' });
          toast('Staff allotment request cancelled.');
          await fetchSubjectsSetup();
          if (hodState.staffRequestsData) await fetchStaffRequests();
        } catch (err) {
          toast(err.message, true);
          b.disabled = false;
        }
      };
    });

    // Decline Modal & Form
    document.querySelectorAll('[data-open-decline-modal]').forEach(b => {
      b.onclick = () => {
        hodState.declineModalData = {
          requestId: Number(b.dataset.openDeclineModal),
          subjectCode: b.dataset.subCode,
          className: b.dataset.className
        };
        render();
      };
    });

    const closeDecline = document.getElementById('closeDeclineModalBtn');
    const cancelDecline = document.getElementById('cancelDeclineModalBtn');
    if (closeDecline) closeDecline.onclick = () => { hodState.declineModalData = null; render(); };
    if (cancelDecline) cancelDecline.onclick = () => { hodState.declineModalData = null; render(); };

    const declineForm = document.getElementById('declineForm');
    if (declineForm) {
      declineForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const reason = String(f.reason.value || '').trim();
        if (!reason) {
          toast('Please provide a reason for declining.', true);
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Declining…';
        try {
          await api(`/api/hod/staff-requests/${f.requestId.value}/decline`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          hodState.declineModalData = null;
          toast('Staff allotment request declined.');
          await fetchStaffRequests();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Decline Request';
        }
      };
    }

    // Reassign Modal & Form
    document.querySelectorAll('[data-open-reassign-modal]').forEach(b => {
      b.onclick = () => {
        hodState.reassignModalData = {
          requestId: Number(b.dataset.openReassignModal),
          offeringId: Number(b.dataset.offeringId),
          subjectCode: b.dataset.subCode,
          subjectTitle: b.dataset.subTitle,
          className: b.dataset.className,
          currentFacultyName: b.dataset.facultyName
        };
        render();
      };
    });

    const closeReassign = document.getElementById('closeReassignModalBtn');
    const cancelReassign = document.getElementById('cancelReassignModalBtn');
    if (closeReassign) closeReassign.onclick = () => { hodState.reassignModalData = null; render(); };
    if (cancelReassign) cancelReassign.onclick = () => { hodState.reassignModalData = null; render(); };

    const reassignForm = document.getElementById('reassignForm');
    if (reassignForm) {
      reassignForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        const facultyId = Number(f.facultyId.value);
        if (!facultyId) {
          toast('Please choose a replacement faculty member.', true);
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Reassigning…';
        try {
          await api(`/api/hod/staff-requests/${f.requestId.value}/reassign`, {
            method: 'POST',
            body: JSON.stringify({
              facultyId,
              responseNote: f.responseNote ? f.responseNote.value : ''
            })
          });
          hodState.reassignModalData = null;
          toast('Faculty member reassigned. All existing attendance and marks preserved.');
          await fetchStaffRequests();
          await fetchSubjectsSetup();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Confirm Reassignment';
        }
      };
    }

    // Replacement Request Modal & Form
    document.querySelectorAll('[data-request-replacement]').forEach(b => {
      b.onclick = () => {
        hodState.replacementModalData = {
          requestId: Number(b.dataset.requestReplacement),
          subjectCode: b.dataset.subCode,
          facultyName: b.dataset.facultyName
        };
        render();
      };
    });

    const closeRep = document.getElementById('closeReplacementModalBtn');
    const cancelRep = document.getElementById('cancelReplacementModalBtn');
    if (closeRep) closeRep.onclick = () => { hodState.replacementModalData = null; render(); };
    if (cancelRep) cancelRep.onclick = () => { hodState.replacementModalData = null; render(); };

    const repForm = document.getElementById('replacementForm');
    if (repForm) {
      repForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Sending…';
        try {
          await api(`/api/hod/staff-requests/${f.requestId.value}/request-replacement`, {
            method: 'POST',
            body: JSON.stringify({
              requestNote: f.requestNote ? f.requestNote.value : ''
            })
          });
          hodState.replacementModalData = null;
          toast('Replacement request sent to servicing Department Head.');
          await fetchSubjectsSetup();
          if (hodState.staffRequestsData) await fetchStaffRequests();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Send Replacement Request';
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
    const tabPackages = document.getElementById('tabClassPackagesBtn');
    if (tabPackages) tabPackages.onclick = () => { hodState.approvalsSubTab = 'packages'; render(); };
    const tabUnlocks = document.getElementById('tabUnlockRequestsBtn');
    if (tabUnlocks) tabUnlocks.onclick = () => { hodState.approvalsSubTab = 'unlock_requests'; render(); };

    // Approve unlock request
    document.querySelectorAll('[data-approve-hod-unlock]').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.dataset.approveHodUnlock);
        if (!confirm('Approve this attendance unlock request? This grants a single 24-hour editing window. The session will automatically re-lock once saved.')) return;
        b.disabled = true;
        try {
          const res = await api(`/api/hod/attendance-unlock-requests/${id}/approve`, { method: 'POST', body: '{}' });
          toast(res.message || 'Unlock request approved.');
          await fetchAttendanceUnlockRequests();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // Open reject unlock modal
    document.querySelectorAll('[data-open-reject-hod-unlock]').forEach(b => {
      b.onclick = () => {
        hodState.rejectUnlockModalData = { id: Number(b.dataset.openRejectHodUnlock) };
        render();
      };
    });

    const closeRejectUnlock = document.getElementById('closeRejectUnlockBtn');
    if (closeRejectUnlock) closeRejectUnlock.onclick = () => { hodState.rejectUnlockModalData = null; render(); };
    const cancelRejectUnlock = document.getElementById('cancelRejectUnlockBtn');
    if (cancelRejectUnlock) cancelRejectUnlock.onclick = () => { hodState.rejectUnlockModalData = null; render(); };

    const rejectUnlockForm = document.getElementById('rejectUnlockForm');
    if (rejectUnlockForm) {
      rejectUnlockForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const id = f.requestId.value;
        const note = f.reviewNote.value.trim();
        const btn = document.getElementById('confirmRejectUnlockBtn');
        if (btn) btn.disabled = true;
        try {
          await api(`/api/hod/attendance-unlock-requests/${id}/reject`, {
            method: 'POST',
            body: JSON.stringify({ reviewNote: note })
          });
          hodState.rejectUnlockModalData = null;
          toast('Unlock request rejected.');
          await fetchAttendanceUnlockRequests();
        } catch (err) {
          toast(err.message, true);
          if (btn) btn.disabled = false;
        }
      };
    }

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
        if (hodState.activeReportTab === 'alumni') cohortCtrl.loadAlumni(true);
        render();
      };
    });
    cohortCtrl.wireAlumniEvents();

    const hodPrintBtn = document.getElementById('hodPrintReportBtn');
    if (hodPrintBtn) {
      hodPrintBtn.onclick = () => {
        const tab = hodState.activeReportTab || 'workload';
        const d = hodState.reportsData || {};
        const dept = state.department || {};
        let reportType = 'consolidated_batch_sheet';
        let rows = [];

        if (tab === 'attendance') {
          reportType = 'attendance_report';
          rows = (d.attendanceTrends || []).map((a, idx) => ({
            sl_no: idx + 1,
            reg_no: a.month || `M-${idx + 1}`,
            student_name: `Attendance Month: ${a.month}`,
            total_hours: a.recorded,
            attended_hours: a.attended,
            attendance_pct: `${a.observed_rate ?? '—'}%`,
            eligibility_status: Number(a.observed_rate) >= 75 ? 'Eligible' : 'Attendance Shortage',
            remarks: `${a.absent} absent, ${a.excused} excused`
          }));
        } else if (tab === 'marks') {
          reportType = 'internal_marks_report';
          rows = (d.marksReport || []).map((m, idx) => ({
            sl_no: idx + 1,
            reg_no: m.subject_code || `SUB-${idx + 1}`,
            student_name: m.subject_title || 'Subject',
            assignments_15: m.avg_assignment ?? '—',
            series_1: m.avg_series1 ?? '—',
            series_2: m.avg_series2 ?? '—',
            series_3: m.avg_series3 ?? '—',
            best_two_series_30: m.avg_series_total ?? '—',
            regularity_5: m.avg_regularity ?? '—',
            total_internal_50: m.avg_internal_total ?? '—',
            lock_status: m.status || 'Active'
          }));
        } else if (tab === 'minor') {
          reportType = 'minor_programme_report';
          rows = (d.minorStudents || []).map((m, idx) => ({
            sl_no: idx + 1,
            reg_no: m.register_number || `MIN-${idx + 1}`,
            student_name: m.legal_name || 'Student',
            home_department: m.home_dept_code || dept.code || '—',
            minor_track: m.track_title || 'Minor Track',
            minor_semester: m.current_minor_semester ? `S${m.current_minor_semester}` : '—',
            extra_hours: m.extra_hours || 0,
            minor_attendance_pct: m.attendance_pct !== undefined && m.attendance_pct !== null ? `${m.attendance_pct}%` : '—',
            minor_internal_50: m.total_mark !== null && m.total_mark !== undefined ? m.total_mark : '—',
            exam_gate_status: m.exam_gate_status || 'Permitted'
          }));
        } else {
          reportType = 'consolidated_batch_sheet';
          rows = (d.workload || []).map((w, idx) => ({
            sl_no: idx + 1,
            reg_no: w.employee_no || `EMP-${idx + 1}`,
            student_name: w.legal_name || 'Faculty',
            subject_summary_matrix: `${w.designation} · ${w.assigned_subjects} Assigned Subjects`,
            overall_attendance_pct: `${w.weekly_teaching_hours} hrs/wk`,
            overall_eligibility: w.weekly_teaching_hours >= 12 ? 'Full Load' : 'Partial Load',
            remarks: w.weekly_teaching_hours >= 12 ? 'Full Teaching Load' : 'Available for Allotment'
          }));
        }

        const payload = {
          metadata: {
            academic_year: 'Current Academic Year',
            scheme: 'Calicut University B.Tech Regulation',
            department: dept.name || 'Department Academic Record',
            class_tutor: state.user?.name || 'Department Head',
            student_count: rows.length
          },
          rows,
          signatures_data: {
            hod: state.user?.name || 'Head of Department'
          }
        };

        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview(reportType, payload);
        } else {
          window.print();
        }
      };
    }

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

    // Wire Unified Teaching Workspace Events
    teachingCtrl.wireEvents();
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
