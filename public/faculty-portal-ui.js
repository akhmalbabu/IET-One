// IET One — Classic Apple / iOS Frosted Glass Unified Faculty Portal UI & Client Controller
// Handles:
// 1. Primary Tab: My Teaching (Visible to all faculty & General Dept faculty, 5 exact sub-tabs)
// 2. Primary Tab: My Class (Strictly visible ONLY to HoD-assigned Class Tutors, 5 exact sub-tabs)

export function createFacultyPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || ((n, cls) => '');
  const errorCard = ctx.errorCard || ((msg, retry) => `<div class="card error-card span-12"><div class="error-card-inner"><p class="sub error-msg">${esc(msg)}</p>${retry ? `<button class="btn secondary small error-retry-btn" onclick="${esc(retry)}">Retry</button>` : ''}</div></div>`);
  const loadingCard = ctx.loadingCard || ((msg) => `<div class="card loading-card span-12"><div class="loader-spinner"></div><p class="sub">${esc(msg || 'Loading…')}</p></div>`);

  // 6-Period College Timetable Timings & Schedule Constants
  const COLLEGE_PERIODS = [
    { period: 1, label: '1st Hour', shortLabel: '1st Hr', timeRange: '09:30 AM – 10:30 AM', compactTime: '09:30–10:30' },
    { period: 2, label: '2nd Hour', shortLabel: '2nd Hr', timeRange: '10:30 AM – 11:30 AM', compactTime: '10:30–11:30' },
    { period: 3, label: '3rd Hour', shortLabel: '3rd Hr', timeRange: '11:30 AM – 12:30 PM', compactTime: '11:30–12:30' },
    { period: 4, label: '4th Hour', shortLabel: '4th Hr', timeRange: '01:30 PM – 02:30 PM', compactTime: '01:30–02:30' },
    { period: 5, label: '5th Hour', shortLabel: '5th Hr', timeRange: '02:30 PM – 03:30 PM', compactTime: '02:30–03:30' },
    { period: 6, label: '6th Hour', shortLabel: '6th Hr', timeRange: '03:30 PM – 04:30 PM', compactTime: '03:30–04:30' }
  ];

  function computePeriodBracketLabel(startP, endP) {
    const s = Number(startP) || 1;
    const e = Number(endP) || s;
    const startObj = COLLEGE_PERIODS[s - 1] || COLLEGE_PERIODS[0];
    const endObj = COLLEGE_PERIODS[e - 1] || startObj;
    const hours = e - s + 1;
    const hrSuffix = hours === 1 ? '1 hr' : `${hours} hrs`;
    const sTime = startObj.timeRange.split('–')[0].trim();
    const eTime = endObj.timeRange.split('–')[1].trim();

    if (hours === 1) {
      return `(${startObj.label} · ${startObj.timeRange} · ${hrSuffix})`;
    }
    return `(${startObj.label} to ${endObj.label} · ${sTime} – ${eTime} · ${hrSuffix})`;
  }

  function formatTimeRemaining(isoStr) {
    if (!isoStr) return '';
    const diff = new Date(isoStr).getTime() - Date.now();
    if (diff <= 0) return 'Expired';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    if (hrs > 0) return `in ${hrs}h ${mins}m`;
    return `in ${mins}m`;
  }

  const facultyState = {
    // Top-level navigation
    activeSubjectOfferingId: null,
    teachingSubTab: 'attendance', // 'attendance' | 'assignment' | 'series' | 'calculation' | 'security'
    classSubTab: 'overview',      // 'overview' | 'admissions' | 'submissions' | 'progression' | 'activity' | 'security'

    // Timetable Attendance selection state
    attSelectedDate: new Date().toISOString().slice(0, 10),
    attStartPeriod: 1,
    attEndPeriod: 1,
    attendanceDayGrid: null,

    // Errors
    workspaceError: null,
    attendanceError: null,
    assignmentError: null,
    seriesError: null,
    calcError: null,
    classOverviewError: null,
    classStudentsError: null,
    classSubmissionsError: null,
    classProgressionError: null,
    classActivityError: null,
    classAuditError: null,
    activeSessionsError: null,

    // My Teaching data
    workspaceData: null,
    workspaceLoading: false,
    attendanceData: null,
    attendanceLoading: false,
    assignmentData: null,
    assignmentLoading: false,
    seriesData: null,
    seriesLoading: false,
    calcData: null,
    calcLoading: false,
    minorAttendanceData: null,
    minorAttendanceLoading: false,
    minorAttendanceError: null,
    minorMarksData: null,
    minorMarksLoading: false,
    minorMarksError: null,
    addAssessmentModalOpen: false,
    syllabusData: null,
    syllabusModalOpen: false,

    // My Class data
    classOverviewData: null,
    classOverviewLoading: false,
    classStudentsData: null,
    classStudentsLoading: false,
    classSubmissionsData: null,
    classSubmissionsLoading: false,
    classProgressionData: null,
    classProgressionLoading: false,
    classActivityData: null,
    classActivityLoading: false,
    classAuditData: null,
    classAuditLoading: false,

    // Modals and Drawers
    admitModalOpen: false,
    upgradeCohortModalOpen: false,
    editStudentModal: null, // { studentId, legalName, email }
    editStudentModalData: null, // { studentId, legalName, registerNumber, email, admissionCategory, status }
    passwordResetModalData: null, // { studentId, name, username, role: 'Student' }
    editActivityModalData: null, // { id, name, date, minutes }
    editAttendanceModalData: null, // { id, date, period, duration, topic }
    editingSession: null, // { id, scope: 'regular', date, startPeriod, endPeriod, topic, entries, isUnlocked }
    editingMinorSession: null, // { id, scope: 'minor', date, hoursCount, slotLabel, topic, entries, isUnlocked }
    unlockModalTarget: null, // { scope: 'regular'|'minor', sessionId, sessionDate, label, offeringId, minorSubjectId }
    backdatedModalTarget: null, // { scope: 'regular'|'minor', offeringId, minorSubjectId, offeringTitle }
    oneTimeCredentialsModal: null, // { username, temporaryPassword }
    inspectDrawer: null, // { batchId, title, kind, data }
    returnModal: null, // { batchId, subjectTitle, reason }
    activityModalOpen: false,
    activeSessionsData: null,
    activeSessionsLoading: false
  };

  window.__retryFaculty = function (section) {
    if (section === 'workspace') {
      facultyState.workspaceError = null;
      fetchWorkspace(true).then(() => {
        if (facultyState.activeSubjectOfferingId) fetchAttendance(true);
      });
    } else if (section === 'attendance') {
      facultyState.attendanceError = null;
      fetchAttendance(true);
    } else if (section === 'assignment') {
      facultyState.assignmentError = null;
      fetchAssignments(true);
    } else if (section === 'series') {
      facultyState.seriesError = null;
      fetchSeries(true);
    } else if (section === 'calculation') {
      facultyState.calcError = null;
      fetchCalculation(true);
    } else if (section === 'classOverview') {
      facultyState.classOverviewError = null;
      fetchClassOverview(true);
    } else if (section === 'classStudents') {
      facultyState.classStudentsError = null;
      fetchClassStudents(true);
    } else if (section === 'classSubmissions') {
      facultyState.classSubmissionsError = null;
      fetchClassSubmissions(true);
    } else if (section === 'classProgression') {
      facultyState.classProgressionError = null;
      fetchClassProgression(true);
    } else if (section === 'classActivity') {
      facultyState.classActivityError = null;
      fetchClassActivity(true);
    } else if (section === 'classAudit') {
      facultyState.classAuditError = null;
      facultyState.classStudentsError = null;
      fetchClassStudents(true);
      fetchClassAudit(true);
    } else if (section === 'sessions') {
      facultyState.activeSessionsError = null;
      fetchActiveSessions(true);
    } else {
      facultyState.workspaceError = null;
      facultyState.classOverviewError = null;
      fetchWorkspace(true);
      fetchClassOverview(true);
    }
  };

  // Helper: fetch current faculty workspace
  async function fetchWorkspace(force = false) {
    if (facultyState.workspaceLoading) return;
    facultyState.workspaceLoading = true;
    facultyState.workspaceError = null;
    try {
      const data = await api('/api/faculty/workspace');
      facultyState.workspaceData = data;
      if (!facultyState.activeSubjectOfferingId && data.offerings?.length) {
        facultyState.activeSubjectOfferingId = data.offerings[0].offering_id;
      }
    } catch (e) {
      facultyState.workspaceError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.workspaceLoading = false;
      render();
    }
  }

  // Fetch Day Grid for active subject and selected date
  async function fetchDayGrid(dateVal) {
    if (!facultyState.activeSubjectOfferingId) return;
    const d = dateVal || facultyState.attSelectedDate || new Date().toISOString().slice(0, 10);
    try {
      const grid = await api(`/api/faculty/attendance/day-grid?offeringId=${facultyState.activeSubjectOfferingId}&date=${d}`);
      facultyState.attendanceDayGrid = grid;
    } catch (_) {
      // non-fatal
    }
  }

  // Fetch Attendance for active subject
  async function fetchAttendance(force = false) {
    if (!facultyState.activeSubjectOfferingId) return;
    const isMinor = String(facultyState.activeSubjectOfferingId).startsWith('minor_');
    if (isMinor) {
      const minorSubjectId = Number(String(facultyState.activeSubjectOfferingId).replace('minor_', ''));
      facultyState.minorAttendanceLoading = true;
      facultyState.minorAttendanceError = null;
      try {
        const data = await api(`/api/minor/subjects/${minorSubjectId}/attendance`);
        facultyState.minorAttendanceData = data;
      } catch (e) {
        facultyState.minorAttendanceError = e.message;
        toast(e.message, true);
      } finally {
        facultyState.minorAttendanceLoading = false;
        render();
      }
      return;
    }

    facultyState.attendanceLoading = true;
    facultyState.attendanceError = null;
    try {
      const [data] = await Promise.all([
        api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance`),
        fetchDayGrid()
      ]);
      facultyState.attendanceData = data;
    } catch (e) {
      facultyState.attendanceError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.attendanceLoading = false;
      render();
    }
  }

  // Fetch Assignment marks for active subject
  async function fetchAssignments(force = false) {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.assignmentLoading = true;
    facultyState.assignmentError = null;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/assignments`);
      facultyState.assignmentData = data;
    } catch (e) {
      facultyState.assignmentError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.assignmentLoading = false;
      render();
    }
  }

  // Fetch Series exam marks for active subject
  async function fetchSeries(force = false) {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.seriesLoading = true;
    facultyState.seriesError = null;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/series`);
      facultyState.seriesData = data;
    } catch (e) {
      facultyState.seriesError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.seriesLoading = false;
      render();
    }
  }

  // Fetch Internal Calculation sheet
  async function fetchCalculation(force = false) {
    if (!facultyState.activeSubjectOfferingId) return;
    const isMinor = String(facultyState.activeSubjectOfferingId).startsWith('minor_');
    if (isMinor) {
      const minorSubjectId = Number(String(facultyState.activeSubjectOfferingId).replace('minor_', ''));
      facultyState.minorMarksLoading = true;
      facultyState.minorMarksError = null;
      try {
        const data = await api(`/api/minor/subjects/${minorSubjectId}/marks`);
        facultyState.minorMarksData = data;
      } catch (e) {
        facultyState.minorMarksError = e.message;
        toast(e.message, true);
      } finally {
        facultyState.minorMarksLoading = false;
        render();
      }
      return;
    }

    facultyState.calcLoading = true;
    facultyState.calcError = null;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/internal-calculation`);
      facultyState.calcData = data;
    } catch (e) {
      facultyState.calcError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.calcLoading = false;
      render();
    }
  }

  // Fetch Class Overview
  async function fetchClassOverview(force = false) {
    facultyState.classOverviewLoading = true;
    facultyState.classOverviewError = null;
    try {
      const data = await api('/api/faculty/class/overview');
      facultyState.classOverviewData = data;
    } catch (e) {
      facultyState.classOverviewError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classOverviewLoading = false;
      render();
    }
  }

  // Fetch Class Students
  async function fetchClassStudents(force = false) {
    facultyState.classStudentsLoading = true;
    facultyState.classStudentsError = null;
    try {
      const data = await api('/api/faculty/class/students');
      facultyState.classStudentsData = data;
    } catch (e) {
      facultyState.classStudentsError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classStudentsLoading = false;
      render();
    }
  }

  // Fetch Class Submissions
  async function fetchClassSubmissions(force = false) {
    facultyState.classSubmissionsLoading = true;
    facultyState.classSubmissionsError = null;
    try {
      const data = await api('/api/faculty/class/submissions');
      facultyState.classSubmissionsData = data;
    } catch (e) {
      facultyState.classSubmissionsError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classSubmissionsLoading = false;
      render();
    }
  }

  // Fetch Class Progression
  async function fetchClassProgression(force = false) {
    facultyState.classProgressionLoading = true;
    facultyState.classProgressionError = null;
    try {
      const data = await api('/api/faculty/class/progression');
      facultyState.classProgressionData = data;
    } catch (e) {
      facultyState.classProgressionError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classProgressionLoading = false;
      render();
    }
  }

  // Fetch Class Activity Attendance
  async function fetchClassActivity(force = false) {
    facultyState.classActivityLoading = true;
    facultyState.classActivityError = null;
    try {
      const data = await api('/api/faculty/class/activity-attendance');
      facultyState.classActivityData = data;
    } catch (e) {
      facultyState.classActivityError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classActivityLoading = false;
      render();
    }
  }

  // Fetch Class Security Audit
  async function fetchClassAudit(force = false) {
    facultyState.classAuditLoading = true;
    facultyState.classAuditError = null;
    try {
      const data = await api('/api/faculty/class/audit');
      facultyState.classAuditData = data;
    } catch (e) {
      facultyState.classAuditError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.classAuditLoading = false;
      render();
    }
  }

  // Fetch Active Sessions
  async function fetchActiveSessions(force = false) {
    facultyState.activeSessionsLoading = true;
    facultyState.activeSessionsError = null;
    try {
      const data = await api('/api/faculty/security/sessions');
      facultyState.activeSessionsData = data;
    } catch (e) {
      facultyState.activeSessionsError = e.message;
      toast(e.message, true);
    } finally {
      facultyState.activeSessionsLoading = false;
      render();
    }
  }

  // --------------------------------------------------------------------------
  // RENDER: PRIMARY TAB 1 — MY TEACHING
  // --------------------------------------------------------------------------
  function renderMyTeaching() {
    if (facultyState.workspaceError) {
      return header('My Teaching', 'Assigned subjects and student evaluation.') +
        `<div class="grid">${errorCard(facultyState.workspaceError, "window.__retryFaculty('workspace')")}</div>`;
    }

    const ws = facultyState.workspaceData;
    if (!ws && !facultyState.workspaceLoading) {
      fetchWorkspace().then(() => {
        fetchAttendance();
      });
      return header('My Teaching', 'Assigned subjects and student evaluation.') +
        `<div class="grid">${loadingCard('Loading teaching assignments…')}</div>`;
    }
    if (!ws || facultyState.workspaceLoading) {
      return header('My Teaching', 'Assigned subjects and student evaluation.') +
        `<div class="grid">${loadingCard('Loading teaching assignments…')}</div>`;
    }

    const offerings = ws?.offerings || [];
    if (!offerings.length) {
      return header('My Teaching', 'Assigned subjects and student evaluation.') +
        `<div class="grid">${card('No Active Subject Assignments', `<p class="sub">There are currently no active course offerings assigned to your faculty profile.</p><p>If you teach across departments (such as General Department EN subjects S1–S5), your Department Head will assign you to the respective class offerings in Subjects Setup.</p>`, 'span-12')}</div>`;
    }

    const currentOffer = offerings.find(o => o.offering_id === facultyState.activeSubjectOfferingId) || offerings[0];
    facultyState.activeSubjectOfferingId = currentOffer.offering_id;

    // Sticky Subject Selector Strip
    const subjectSelector = `
      <section class="card span-12 highlight-glass-card" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <label for="subjectSelect" style="font-weight:700;font-size:13px;color:var(--muted)">Assigned Subject:</label>
            <select id="subjectSelect" style="min-height:42px;padding:8px 32px 8px 12px;border:1px solid rgba(0,122,255,.24);border-radius:12px;background:var(--input-bg);font-weight:650;font-size:14px;color:var(--ink)">
              ${offerings.map(o => {
                const isService = o.is_service_class || (o.servicing_department_id && o.servicing_department_id !== o.department_id);
                const serviceTag = isService ? ' · Service Class' : '';
                const minorTag = o.is_minor ? ' · Optional Minor' : '';
                const deptTag = o.department_code ? `[${esc(o.department_code)}] ` : '';
                const cohortTag = o.cohort_code ? `${esc(o.cohort_code)} · ` : '';
                const termTag = o.term_type ? ` ${o.term_type === 'ODD' ? 'Odd' : 'Even'}` : '';
                return `<option value="${o.offering_id}" ${String(o.offering_id) === String(currentOffer.offering_id) ? 'selected' : ''}>${deptTag}${esc(o.subject_code)} · ${esc(o.subject_title)} (${cohortTag}S${o.semester_no}${termTag} · ${esc(o.class_name)}${serviceTag}${minorTag})</option>`;
              }).join('')}
            </select>
            <button class="btn secondary small" id="viewSyllabusBtn" type="button" style="min-height:36px">${ietIcon('book-open')} Syllabus Preview</button>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            ${currentOffer.cohort_code ? `<span class="badge" style="background:var(--surface-subtle);font-size:11px;font-weight:700">Cohort ${esc(currentOffer.cohort_code)}</span>` : ''}
            ${currentOffer.term_type ? `<span class="badge" style="background:${currentOffer.term_type === 'ODD' ? 'rgba(0,122,255,.12);color:var(--blue-action)' : 'rgba(88,86,214,.12);color:#5856d6'};font-size:11px;font-weight:700">S${currentOffer.semester_no} · ${currentOffer.term_type === 'ODD' ? 'Odd Sem' : 'Even Sem'}</span>` : ''}
            ${currentOffer.semester_record_status === 'locked_archived' ? `<span class="badge bad" style="font-size:11px">${ietIcon('lock', 'iet-icon-xs')} Archived (Read-Only)</span>` : ''}
            ${currentOffer.is_service_class ? `<span class="badge" style="background:rgba(88,86,214,.12);color:#5856d6;font-size:11px;font-weight:700">Cross-Dept Service Class</span>` : ''}
            ${currentOffer.is_minor ? `<span class="badge" style="background:rgba(0,113,227,.12);color:var(--accent,#0071e3);font-size:11px;font-weight:700">Optional Minor Track</span><span class="badge ok" style="font-size:11px">Weekly Cap: ${currentOffer.weekly_max_hours || 3} hrs/wk</span>` : ''}
            <span style="font-size:13px;color:var(--muted)">Max Internal: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${currentOffer.internal_max_marks || 50} pts</strong></span>
            <span style="font-size:13px;color:var(--muted)">Enrolled: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${currentOffer.student_count || 0} ${(currentOffer.student_count || 0) === 1 ? 'student' : 'students'}</strong></span>
            ${renderStatusBadge(currentOffer.latest_batch_status)}
          </div>
        </div>
        ${currentOffer.semester_record_status === 'locked_archived' ? `
          <div class="alert-banner" style="margin-top:14px;margin-bottom:0;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>Semester Archived &amp; Locked:</strong>
                <p style="margin:2px 0 0;font-size:13px;color:var(--red-action)">This semester has been closed and archived. Attendance and internal mark entries are permanently immutable.</p>
              </div>
            </div>
          </div>
        ` : ''}
        ${currentOffer.return_reason ? `
          <div class="alert-banner" style="margin-top:14px;margin-bottom:0;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('alert-triangle')}</span>
              <div>
                <strong>Returned by Class Tutor / HoD:</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#c5241a">${esc(currentOffer.return_reason)}</p>
              </div>
            </div>
            <span class="badge bad">Action Required</span>
          </div>
        ` : ''}
      </section>
    `;

    const isMinor = Boolean(currentOffer.is_minor || String(currentOffer.offering_id).startsWith('minor_'));
    if (isMinor && facultyState.teachingSubTab !== 'attendance' && facultyState.teachingSubTab !== 'calculation') {
      facultyState.teachingSubTab = 'attendance';
    }

    // Sub-Tabs Navigation (2 sub-tabs for Minor, 5 for regular)
    const tabs = isMinor ? [
      { id: 'attendance', label: '1. Extra-Hours Attendance Register' },
      { id: 'calculation', label: '2. Minor Internal Marks & Submission (/50)' }
    ] : [
      { id: 'attendance', label: '1. Attendance' },
      { id: 'assignment', label: '2. Assignment Mark' },
      { id: 'series', label: '3. Series Mark' },
      { id: 'calculation', label: '4. Total Internal Mark Calculation' },
      { id: 'security', label: '5. Security' }
    ];

    const tabNav = `
      <nav class="segmented-control" aria-label="My Teaching Sub-Tabs" style="width:100%;margin-bottom:20px">
        ${tabs.map(t => `
          <a href="#tab-${t.id}" data-teaching-subtab="${t.id}" class="${facultyState.teachingSubTab === t.id ? 'active' : ''}" style="flex:1 0 auto;min-width:max-content;text-align:center">
            ${t.label}
          </a>
        `).join('')}
      </nav>
    `;

    let subTabContent = '';
    if (isMinor) {
      if (facultyState.teachingSubTab === 'attendance') {
        subTabContent = renderMinorAttendanceSubTab(currentOffer);
      } else if (facultyState.teachingSubTab === 'calculation') {
        subTabContent = renderMinorCalculationSubTab(currentOffer);
      }
    } else {
      if (facultyState.teachingSubTab === 'attendance') {
        subTabContent = renderAttendanceSubTab(currentOffer);
      } else if (facultyState.teachingSubTab === 'assignment') {
        subTabContent = renderAssignmentSubTab(currentOffer);
      } else if (facultyState.teachingSubTab === 'series') {
        subTabContent = renderSeriesSubTab(currentOffer);
      } else if (facultyState.teachingSubTab === 'calculation') {
        subTabContent = renderCalculationSubTab(currentOffer);
      } else if (facultyState.teachingSubTab === 'security') {
        subTabContent = renderTeachingSecuritySubTab();
      }
    }

    return header('My Teaching', `${esc(currentOffer.subject_code)} — ${esc(currentOffer.subject_title)} · ${esc(currentOffer.class_name)} (Semester ${currentOffer.semester_no})`) +
      `<div class="grid">${subjectSelector}</div>` +
      tabNav +
      `<div class="grid">${subTabContent}</div>` +
      renderSyllabusModal() +
      renderTeachingModals() +
      renderAddAssessmentModal();
  }

  function renderStatusBadge(status) {
    if (!status || status === 'DRAFT') return '<span class="badge">Draft</span>';
    if (status === 'SUBMITTED_TO_TUTOR') return '<span class="badge warn">Submitted to Tutor</span>';
    if (status === 'ACCEPTED_BY_TUTOR') return '<span class="badge ok">Verified by Tutor</span>';
    if (status === 'IN_HOD_PACKAGE') return '<span class="badge warn">In HoD Package</span>';
    if (status === 'APPROVED') return '<span class="badge ok">Final &amp; Locked</span>';
    if (['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(status)) return '<span class="badge bad">Returned</span>';
    return `<span class="badge">${esc(status)}</span>`;
  }

  // --------------------------------------------------------------------------
  // MINOR PROGRAMME SUB-TABS (Extra-Hours Register & Direct HoD Submission)
  // --------------------------------------------------------------------------
  function renderMinorAttendanceSubTab(offer) {
    if (facultyState.minorAttendanceError) {
      return `<div class="span-12">${errorCard(facultyState.minorAttendanceError, "window.__retryFaculty('attendance')")}</div>`;
    }
    const data = facultyState.minorAttendanceData;
    if (!data && !facultyState.minorAttendanceLoading) {
      fetchAttendance();
      return `<div class="span-12">${loadingCard('Loading Minor extra-hours sessions…')}</div>`;
    }
    if (!data || facultyState.minorAttendanceLoading) {
      return `<div class="span-12">${loadingCard('Loading Minor extra-hours sessions…')}</div>`;
    }

    const isLocked = Boolean(data.isLocked);
    const monthlyWindow = data.monthlyWindow;
    const approvedBackdated = data.approvedBackdatedRequests || [];
    const students = data.students || [];
    const sessions = data.sessions || [];
    const weeklyHoursUsed = data.weeklyHoursUsed || 0;
    const weeklyMaxHours = data.weeklyMaxHours || offer.weekly_max_hours || 3;
    const isCapReached = weeklyHoursUsed >= weeklyMaxHours;
    const minorSubjectId = offer.minor_subject_id || Number(String(offer.offering_id).replace('minor_', ''));

    const isEditing = facultyState.editingMinorSession && facultyState.editingMinorSession.scope === 'minor';
    const curDate = isEditing ? facultyState.editingMinorSession.date : (facultyState.minorAttSelectedDate || new Date().toISOString().slice(0, 10));
    const curHours = isEditing ? facultyState.editingMinorSession.hoursCount : 1;
    const curSlot = isEditing ? (facultyState.editingMinorSession.slotLabel || '04:45 PM – 05:45 PM') : '04:45 PM – 05:45 PM';
    const curTopic = isEditing ? (facultyState.editingMinorSession.topic || '') : '';

    const entryFormCard = `
      <section class="card span-12 highlight-glass-card" style="padding:18px 20px" id="minorAttendanceRegisterCard">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 class="section-title" style="margin:0">Minor Extra-Hours Attendance Register</h2>
              ${monthlyWindow ? `
                <span class="pill-month-window" title="Monthly Rolling Lock Window">
                  ${ietIcon('clock')} ${esc(monthlyWindow.label)}
                </span>
              ` : ''}
              <span class="badge ${isCapReached ? 'warn' : 'ok'}" style="font-weight:700">
                Weekly Extra Hours: ${weeklyHoursUsed} / ${weeklyMaxHours} hrs ${isCapReached ? '(Weekly Cap Reached)' : ''}
              </span>
              ${isLocked ? '<span class="badge ok">Final Locked by Offering HoD</span>' : ''}
            </div>
            <p class="sub" style="margin:4px 0 0;font-size:13px">
              Conducted outside regular 6-period timetable (09:30 AM – 04:30 PM). Maximum ${weeklyMaxHours} hours/week cap. Kept 100% separate from regular timetable.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3);font-size:12px;font-weight:700">
              Track: ${esc(offer.track_title || 'Minor Track')} · S${offer.semester_no || offer.semester}${offer.start_semester && offer.end_semester ? ` (Range S${offer.start_semester}–S${offer.end_semester})` : ''}
            </span>
            <button class="btn secondary small" type="button" id="printMinorFacultyAttendanceBtn" style="padding:4px 10px;font-size:11.5px">
              ${ietIcon('printer')} Print Report
            </button>
            ${!isLocked && !isEditing ? `
              <button class="btn secondary small" type="button" id="openMinorBackdatedRequestBtn" style="padding:4px 10px;font-size:11.5px">
                ${ietIcon('clock')} Request Backdated Entry
              </button>
            ` : ''}
          </div>
        </div>

        ${isEditing ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;background:rgba(0,113,227,0.08);border-color:var(--accent,#0071e3)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon">${ietIcon('edit')}</span>
              <div>
                <strong>Editing Minor Session #${facultyState.editingMinorSession.id} · ${esc(curDate)} (${curHours}h)</strong>
                <p style="margin:2px 0 0;font-size:13px">${facultyState.editingMinorSession.isUnlocked ? 'Unlocked by Approver: Single edit allowed — session will automatically re-lock upon saving.' : 'Modify extra hours, slot, or student attendance. Click Update to save changes.'}</p>
              </div>
            </div>
            <button class="btn secondary small" type="button" id="cancelEditingMinorSessionBtn">Cancel Edit</button>
          </div>
        ` : ''}

        ${approvedBackdated.length > 0 && !isEditing ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:12px;background:rgba(34,197,94,0.08);border-color:#22c55e">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" style="color:#15803d">${ietIcon('check-circle')}</span>
              <div>
                <strong>Approved Backdated Entry Available:</strong>
                <p style="margin:2px 0 0;font-size:12.5px">
                  Approved to record backdated session for:
                  ${approvedBackdated.map(r => `<strong>${esc(r.target_date)} (${r.target_hours_count || 1}h)</strong>`).join(', ')}.
                  Single use · expires ${formatTimeRemaining(approvedBackdated[0].expires_at)}.
                </p>
              </div>
            </div>
            <button class="btn small" type="button" data-use-backdated-minor="${approvedBackdated[0].id}" data-date="${esc(approvedBackdated[0].target_date)}" data-hours="${approvedBackdated[0].target_hours_count || 1}">Use Approved Date</button>
          </div>
        ` : ''}

        ${isCapReached && !isEditing ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:0;background:rgba(255,149,0,0.08);border-color:#ff9500">
            <div class="alert-banner-content">
              <span class="alert-banner-icon">${ietIcon('alert-triangle')}</span>
              <div>
                <strong>Weekly Extra-Hours Cap Reached:</strong>
                <p style="margin:2px 0 0;font-size:12.5px">This Minor track has used all ${weeklyMaxHours} allowed extra hours for this week. Additional sessions must be scheduled in a subsequent week.</p>
              </div>
            </div>
          </div>
        ` : ''}

        <form id="saveMinorAttendanceForm" style="margin-top:16px">
          <input type="hidden" name="minorSubjectId" value="${minorSubjectId}" />
          ${isEditing ? `<input type="hidden" name="editingSessionId" value="${facultyState.editingMinorSession.id}" />` : ''}

          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:14px;margin-bottom:16px">
            <div class="field" style="margin:0">
              <label for="matDate">Session Date</label>
              <input type="date" id="matDate" name="sessionDate" value="${esc(curDate)}" required ${isLocked ? 'disabled' : ''} ${isEditing && facultyState.editingMinorSession.isUnlocked ? 'readonly title="Cannot change session date on unlocked past-month session."' : ''} />
            </div>
            <div class="field" style="margin:0">
              <label for="matHours">Extra Hours Count</label>
              <select id="matHours" name="hoursCount" ${isLocked ? 'disabled' : ''}>
                ${[1, 2, 3, 4, 5, 6].filter(h => h <= Math.min(6, Number(weeklyMaxHours) || 3)).map(h => `
                  <option value="${h}" ${curHours === h ? 'selected' : ''}>${h} Hour${h > 1 ? 's' : ''}</option>
                `).join('')}
              </select>
            </div>
            <div class="field" style="margin:0">
              <label for="matSlot">Extra Time Slot Label</label>
              <input type="text" id="matSlot" name="slotLabel" value="${esc(curSlot)}" required placeholder="e.g. 04:45 PM – 05:45 PM" ${isLocked ? 'disabled' : ''} />
            </div>
            <div class="field" style="margin:0">
              <label for="matTopic">Topic / Session Details</label>
              <input type="text" id="matTopic" name="topic" value="${esc(curTopic)}" placeholder="e.g. Unit 2: Process Scheduling Algorithms" ${isLocked ? 'disabled' : ''} />
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">
            <span style="font-weight:700;font-size:13px">Enrolled Students Roster (${students.length} students):</span>
            <div style="display:flex;gap:8px">
              <button class="btn secondary small" type="button" id="selectAllMinorAttBtn" ${isLocked ? 'disabled' : ''}>Mark All Present</button>
              <button class="btn secondary small" type="button" id="deselectAllMinorAttBtn" ${isLocked ? 'disabled' : ''}>Mark All Absent</button>
            </div>
          </div>

          <div class="table-scroll" style="margin-bottom:16px">
            <table>
              <thead>
                <tr>
                  <th style="width:40px;text-align:center">Present</th>
                  <th>Register Number</th>
                  <th>Student Full Legal Name</th>
                  <th>Home Department</th>
                </tr>
              </thead>
              <tbody>
                ${students.length > 0 ? students.map(st => {
                  let isPresent = true;
                  if (isEditing && facultyState.editingMinorSession.entries) {
                    const entry = facultyState.editingMinorSession.entries.find(e => e.enrollment_id === st.enrollment_id || e.student_id === st.student_id);
                    if (entry) isPresent = entry.present === 1 || entry.present === true;
                  }
                  return `
                    <tr>
                      <td style="text-align:center">
                        <input type="checkbox" name="present_${st.enrollment_id}" value="1" ${isPresent ? 'checked' : ''} class="minor-att-cb" ${isLocked ? 'disabled' : ''} style="width:18px;height:18px;cursor:pointer" />
                      </td>
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td><strong>${esc(st.legal_name)}</strong></td>
                      <td><span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">${esc(st.home_department_code || st.home_dept_code || '')}</span></td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="4">${empty('No students enrolled in this Minor track yet.')}</td></tr>`}
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px">
            ${isEditing ? `
              <button class="btn secondary" type="button" id="cancelEditingMinorSessionBtn2">Cancel Edit</button>
              <button class="btn" type="submit" id="saveMinorAttBtn">
                ${ietIcon('check')} Update Extra-Hours Attendance Session
              </button>
            ` : `
              <button class="btn" type="submit" id="saveMinorAttBtn" ${isLocked || students.length === 0 ? 'disabled' : ''}>
                ${ietIcon('check')} Save Extra-Hours Attendance Session
              </button>
            `}
          </div>
        </form>
      </section>
    `;

    const sessionsCard = `
      <section class="card span-12" style="padding:18px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:750">Past Extra-Hours Attendance Sessions (${sessions.length})</h3>
            <p class="sub" style="margin:2px 0 0;font-size:12.5px">Historical record of all extra-hours conducted for this Minor subject.</p>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Hours</th>
                <th>Time Slot</th>
                <th>Topic</th>
                <th>Attendance Count</th>
                <th>Lock State</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${sessions.length > 0 ? sessions.map(s => `
                <tr>
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(s.session_date)}</td>
                  <td><span class="badge" style="font-weight:700">${s.hours_count} hr${s.hours_count > 1 ? 's' : ''}</span></td>
                  <td>${esc(s.slot_label || '—')}</td>
                  <td>${esc(s.topic || '—')}</td>
                  <td style="font-variant-numeric:tabular-nums"><strong>${s.present_count || (s.entries ? s.entries.filter(e => e.present === 1).length : 0)} / ${s.total_students || students.length}</strong></td>
                  <td>
                    ${s.lock_state === 'open_current_month' ? `
                      <span class="badge ok">Open</span>
                    ` : s.lock_state === 'locked_month_closed' ? `
                      <span class="pill-month-closed">${ietIcon('lock')} Locked · Month Closed</span>
                    ` : s.lock_state === 'unlock_pending' ? `
                      <span class="pill-unlock-pending">${ietIcon('clock')} Unlock Pending (${s.approver_role === 'principal' ? 'Principal' : 'Offering HoD'})</span>
                    ` : s.lock_state === 'unlocked_by_approver' ? `
                      <span class="pill-unlocked">${ietIcon('lock-open')} Unlocked (${formatTimeRemaining(s.active_unlock_request?.expires_at)} · 1 Edit)</span>
                    ` : `
                      <span class="pill-final-locked">${ietIcon('lock')} Final &amp; Locked</span>
                    `}
                  </td>
                  <td style="white-space:nowrap">
                    ${s.can_edit ? `
                      <button class="btn secondary small" data-edit-minor-att-session="${s.id}" type="button">Edit</button>
                    ` : ''}
                    ${s.can_delete ? `
                      <button class="btn danger small" data-delete-minor-att-session="${s.id}" type="button">Revoke</button>
                    ` : ''}
                    ${s.can_request_unlock ? `
                      <button class="btn small" data-open-minor-unlock-modal="${s.id}" data-date="${esc(s.session_date)}" data-hours="${s.hours_count}" type="button">Request Unlock</button>
                    ` : ''}
                    ${s.lock_state === 'unlock_pending' ? `
                      <button class="btn secondary small" data-cancel-unlock-req="${s.active_unlock_request?.id}" type="button">Cancel</button>
                    ` : ''}
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="7">${empty('No extra-hours sessions conducted yet.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return entryFormCard + sessionsCard;
  }

  function renderMinorCalculationSubTab(offer) {
    if (facultyState.minorMarksError) {
      return `<div class="span-12">${errorCard(facultyState.minorMarksError, "window.__retryFaculty('calculation')")}</div>`;
    }
    const data = facultyState.minorMarksData;
    if (!data && !facultyState.minorMarksLoading) {
      fetchCalculation();
      return `<div class="span-12">${loadingCard('Loading Minor internal marks sheet…')}</div>`;
    }
    if (!data || facultyState.minorMarksLoading) {
      return `<div class="span-12">${loadingCard('Loading Minor internal marks sheet…')}</div>`;
    }

    const isLocked = Boolean(data.isLocked);
    const subStatus = data.submissionStatus || data.submission?.status || 'draft';
    const students = data.students || [];
    const minorSubjectId = offer.minor_subject_id || Number(String(offer.offering_id).replace('minor_', ''));
    const subjectType = String(data.subject?.subject_type || offer.subject_type || 'theory').toLowerCase();
    const isPracticalOrProject = subjectType === 'lab' || subjectType === 'project';

    let statusBanner = '';
    if (subStatus === 'final_locked') {
      statusBanner = `
        <div class="alert-banner" style="margin-bottom:16px;background:rgba(52,199,89,0.08);border-color:#34c759">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">${ietIcon('lock')}</span>
            <div>
              <strong>Final &amp; Locked by Offering HoD:</strong>
              <p style="margin:2px 0 0;font-size:13px">Minor internal marks have been verified and approved by the offering Department Head. All scores are final.</p>
            </div>
          </div>
        </div>
      `;
    } else if (subStatus === 'submitted_to_offering_hod') {
      statusBanner = `
        <div class="alert-banner" style="margin-bottom:16px;background:rgba(255,149,0,0.08);border-color:#ff9500">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">${ietIcon('clock')}</span>
            <div>
              <strong>Submitted to Offering HoD:</strong>
              <p style="margin:2px 0 0;font-size:13px">Marks have been submitted directly to the offering Department Head for review and final lock. Editing is disabled during review.</p>
            </div>
          </div>
        </div>
      `;
    } else if (subStatus === 'returned') {
      statusBanner = `
        <div class="alert-banner" style="margin-bottom:16px;background:rgba(255,59,48,0.08);border-color:#ff3b30">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">${ietIcon('alert-triangle')}</span>
            <div>
              <strong>Returned by Offering HoD for Revision:</strong>
              <p style="margin:2px 0 0;font-size:13px;color:#c5241a">${esc(data.submission?.review_note || data.submission?.review_notes || 'Please revise student marks and resubmit.')}</p>
            </div>
          </div>
        </div>
      `;
    }

    const calcCard = `
      <section class="card span-12 highlight-glass-card" style="padding:18px 20px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 class="section-title" style="margin:0">Minor Internal Marks Calculation Sheet (/50)</h2>
              <span class="badge" style="font-weight:700">${isPracticalOrProject ? (subjectType === 'project' ? 'Minor Project (/50)' : 'Lab / Practical (/50)') : 'Theory (/50)'}</span>
              ${subStatus === 'final_locked' ? '<span class="badge ok">Final Locked</span>' : subStatus === 'submitted_to_offering_hod' ? '<span class="badge warn">Submitted to HoD</span>' : subStatus === 'returned' ? '<span class="badge bad">Returned</span>' : '<span class="badge">Draft</span>'}
            </div>
            <p class="sub" style="margin:4px 0 0;font-size:13px">
              Direct submission to Offering Department Head (${esc(data.subject?.offering_dept_code || 'Offering Dept')}). No Class Tutor intermediary.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button class="btn secondary small" type="button" id="printMinorFacultyMarksBtn">
              ${ietIcon('printer')} Print Minor Report
            </button>
            <button class="btn secondary small" type="button" id="submitMinorMarksBtn" ${isLocked || subStatus === 'submitted_to_offering_hod' || students.length === 0 ? 'disabled' : ''}>
              ${ietIcon('send')} Submit to Offering HoD
            </button>
          </div>
        </div>

        ${statusBanner}

        <div style="padding:12px 16px;background:rgba(0,113,227,0.06);border-radius:12px;margin:14px 0;font-size:12.5px">
          <strong>Minor Internal Evaluation Formula (Max 50 Marks):</strong>
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:10px;margin-top:6px">
            ${isPracticalOrProject ? `
              <div>1. <strong>${subjectType === 'project' ? 'Project Work / Viva' : 'Practical Work / Viva'}:</strong> Max 30 pts</div>
              <div>2. <strong>Internal Evaluation / Exam:</strong> Max 15 pts</div>
            ` : `
              <div>1. <strong>Assignments / Seminars:</strong> Max 15 pts</div>
              <div>2. <strong>Series Examinations:</strong> Max 30 pts</div>
            `}
            <div>3. <strong>Regularity (/5):</strong> Auto-derived from Minor Attendance % (&ge;90%: 5, &ge;85%: 4, &ge;80%: 3, &ge;75%: 2, &lt;75%: 0)</div>
          </div>
        </div>

        <form id="saveMinorMarksForm">
          <input type="hidden" name="minorSubjectId" value="${minorSubjectId}" />
          <input type="hidden" name="minorSubjectType" value="${esc(subjectType)}" />

          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  <th>Home Dept</th>
                  <th>Extra Hours Attended</th>
                  <th>Attendance %</th>
                  <th>Regularity (/5)</th>
                  ${isPracticalOrProject ? `
                    <th>${subjectType === 'project' ? 'Project Work / Viva (/30)' : 'Practical &amp; Viva (/30)'}</th>
                    <th>Internal Review (/15)</th>
                  ` : `
                    <th>Assignment (/15)</th>
                    <th>Series Exam (/30)</th>
                  `}
                  <th>Total Internal (/50)</th>
                </tr>
              </thead>
              <tbody>
                ${students.length > 0 ? students.map(st => {
                  const regScore = st.regularity_score !== null && st.regularity_score !== undefined ? Number(st.regularity_score) : (st.attendance_pct >= 90 ? 5 : st.attendance_pct >= 85 ? 4 : st.attendance_pct >= 80 ? 3 : st.attendance_pct >= 75 ? 2 : 0);
                  const val1 = isPracticalOrProject ? Number(st.practical_score ?? 0) : Number(st.assignment_score ?? 0);
                  const val2 = isPracticalOrProject ? Number(st.internal_exam_score ?? 0) : Number(st.series_score ?? 0);
                  const total = (st.total_internal !== null && st.total_internal !== undefined)
                    ? Number(st.total_internal).toFixed(1)
                    : (val1 + val2 + regScore).toFixed(1);
                  const inputsLocked = isLocked || subStatus === 'submitted_to_offering_hod';
                  return `
                    <tr>
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td><strong>${esc(st.legal_name)}</strong></td>
                      <td><span class="badge" style="background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">${esc(st.home_department_code || st.home_dept_code || '')}</span></td>
                      <td style="font-variant-numeric:tabular-nums">${st.attended_hours || 0} / ${st.conducted_hours || 0} hrs</td>
                      <td style="font-variant-numeric:tabular-nums"><strong>${st.attendance_pct ?? 100}%</strong></td>
                      <td style="font-weight:700;font-variant-numeric:tabular-nums">${regScore} / 5</td>
                      ${isPracticalOrProject ? `
                        <td>
                          <input type="number" class="minor-mark-input" data-enr="${st.enrollment_id}" data-reg="${regScore}" name="practical_${st.enrollment_id}" min="0" max="30" step="0.5" value="${val1}" style="width:78px" ${inputsLocked ? 'disabled' : ''} />
                        </td>
                        <td>
                          <input type="number" class="minor-mark-input" data-enr="${st.enrollment_id}" data-reg="${regScore}" name="internal_exam_${st.enrollment_id}" min="0" max="15" step="0.5" value="${val2}" style="width:78px" ${inputsLocked ? 'disabled' : ''} />
                        </td>
                      ` : `
                        <td>
                          <input type="number" class="minor-mark-input" data-enr="${st.enrollment_id}" data-reg="${regScore}" name="assignment_${st.enrollment_id}" min="0" max="15" step="0.5" value="${val1}" style="width:78px" ${inputsLocked ? 'disabled' : ''} />
                        </td>
                        <td>
                          <input type="number" class="minor-mark-input" data-enr="${st.enrollment_id}" data-reg="${regScore}" name="series_${st.enrollment_id}" min="0" max="30" step="0.5" value="${val2}" style="width:78px" ${inputsLocked ? 'disabled' : ''} />
                        </td>
                      `}
                      <td id="minorTotal_${st.enrollment_id}" style="font-weight:800;font-size:15px;font-variant-numeric:tabular-nums;color:var(--ink)">
                        ${total} / 50
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="9">${empty('No students enrolled in this Minor track yet.')}</td></tr>`}
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:flex-end;margin-top:16px;gap:8px">
            <button class="btn" type="submit" id="saveMinorMarksBtn" ${isLocked || subStatus === 'submitted_to_offering_hod' || students.length === 0 ? 'disabled' : ''}>
              ${ietIcon('check')} Save Minor Marks
            </button>
          </div>
        </form>
      </section>
    `;

    return calcCard;
  }

  // 1. Attendance Sub-Tab (6-Period College Timetable Tick-Mark Register)
  function renderAttendanceSubTab(offer) {
    if (facultyState.attendanceError) {
      return `<div class="span-12">${errorCard(facultyState.attendanceError, "window.__retryFaculty('attendance')")}</div>`;
    }
    const data = facultyState.attendanceData;
    if (!data && !facultyState.attendanceLoading) {
      fetchAttendance();
      return `<div class="span-12">${loadingCard('Loading attendance sessions…')}</div>`;
    }
    if (!data || facultyState.attendanceLoading) {
      return `<div class="span-12">${loadingCard('Loading attendance sessions…')}</div>`;
    }

    const isLocked = data?.isLocked;
    const monthlyWindow = data?.monthlyWindow;
    const approvedBackdated = data?.approvedBackdatedRequests || [];
    const students = data?.students || [];
    const sessions = data?.sessions || [];

    const isEditing = facultyState.editingSession && facultyState.editingSession.scope === 'regular';
    const curDate = isEditing ? facultyState.editingSession.date : (facultyState.attSelectedDate || new Date().toISOString().slice(0, 10));
    const startPeriod = isEditing ? facultyState.editingSession.startPeriod : (facultyState.attStartPeriod || 1);
    const endPeriod = isEditing ? facultyState.editingSession.endPeriod : (facultyState.attEndPeriod || startPeriod);
    const curTopic = isEditing ? (facultyState.editingSession.topic || '') : '';
    const dayGrid = facultyState.attendanceDayGrid;
    const dayPeriods = (dayGrid?.periods && dayGrid.periods.length === 6) ? dayGrid.periods : COLLEGE_PERIODS;
    const dayStudentTicks = {};
    if (dayGrid?.students) {
      for (const st of dayGrid.students) {
        dayStudentTicks[st.enrollmentId] = st.periodTicks;
      }
    }

    const recordForm = `
      <section class="card span-12" id="regularAttendanceRegisterCard">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 class="section-title" style="margin:0">6-Period Timetable Attendance Register</h2>
            ${monthlyWindow ? `
              <span class="pill-month-window" title="Monthly Rolling Lock Window">
                ${ietIcon('clock')} ${esc(monthlyWindow.label)}
              </span>
            ` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="font-size:12px;font-weight:700;color:var(--text-secondary,#6b7280)">
              Batch: ${esc(offer.subject_code)} · ${esc(offer.subject_title)}
            </span>
            ${!isLocked && !isEditing ? `
              <button class="btn secondary small" type="button" id="openBackdatedRequestBtn" style="padding:4px 10px;font-size:11.5px">
                ${ietIcon('clock')} Request Backdated Entry
              </button>
            ` : ''}
            <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">
              <input type="month" id="facultyPrintMonth" class="form-input" style="padding:3px 6px;font-size:11.5px;width:auto;height:28px" value="${facultyState.attendanceMonth || new Date().toISOString().slice(0, 7)}">
              <button class="btn secondary small" type="button" id="printMonthlyAttendanceBtn" style="padding:4px 8px;font-size:11.5px" title="Print Monthly Attendance Sheet">
                ${ietIcon('printer')} Monthly Attendance
              </button>
              <button class="btn secondary small" type="button" id="printSubjectAttendanceBtn" style="padding:4px 8px;font-size:11.5px" title="Print Subject Attendance Register">
                ${ietIcon('printer')} Subject Attendance
              </button>
              <button class="btn secondary small" type="button" id="printSemesterAttendanceBtn" style="padding:4px 8px;font-size:11.5px" title="Print Total Semester Attendance">
                ${ietIcon('printer')} Total Semester Attendance
              </button>
            </div>
            <button class="btn secondary small" type="button" id="printAttendanceRegisterBtn" style="display:none;padding:4px 10px;font-size:11.5px">
              ${ietIcon('printer')} Print Register
            </button>
          </div>
        </div>
        <p class="sub">Fixed college timetable schedule (09:30 AM – 04:30 PM). Checked = Present; Blank = Absent. Capped at 6 hours daily.</p>

        ${isEditing ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;background:rgba(0,113,227,0.08);border-color:var(--accent,#0071e3)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon">${ietIcon('edit')}</span>
              <div>
                <strong>Editing Session #${facultyState.editingSession.id} · Date: ${esc(curDate)} · ${esc(computePeriodBracketLabel(startPeriod, endPeriod))}</strong>
                <p style="margin:2px 0 0;font-size:13px">${facultyState.editingSession.isUnlocked ? 'Unlocked by Approver: Single edit allowed — session will automatically re-lock upon saving.' : 'Modify periods, topic, or student presence. Click Update to save changes.'}</p>
              </div>
            </div>
            <button class="btn secondary small" type="button" id="cancelEditingSessionBtn">Cancel Edit</button>
          </div>
        ` : ''}

        ${approvedBackdated.length > 0 && !isEditing ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:12px;background:rgba(34,197,94,0.08);border-color:#22c55e">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" style="color:#15803d">${ietIcon('check-circle')}</span>
              <div>
                <strong>Approved Backdated Entry Available:</strong>
                <p style="margin:2px 0 0;font-size:12.5px">
                  Approved unlock permission to record backdated session for:
                  ${approvedBackdated.map(r => `<strong>${esc(r.target_date)} (Period ${r.target_start_hour}–${r.target_end_hour})</strong>`).join(', ')}.
                  Single use · expires ${formatTimeRemaining(approvedBackdated[0].expires_at)}.
                </p>
              </div>
            </div>
            <button class="btn small" type="button" data-use-backdated-regular="${approvedBackdated[0].id}" data-date="${esc(approvedBackdated[0].target_date)}" data-start-period="${approvedBackdated[0].target_start_hour}" data-end-period="${approvedBackdated[0].target_end_hour}">Use Approved Date</button>
          </div>
        ` : ''}

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>Subject Record Submitted or Locked</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#167d32">Attendance entries are frozen. Edits are disabled while in tutor review or approved status.</p>
              </div>
            </div>
            <span class="badge ok">Locked</span>
          </div>
        ` : `
          <form id="recordAttendanceForm" class="form" style="margin-top:16px">
            ${isEditing ? `<input type="hidden" name="editingSessionId" value="${facultyState.editingSession.id}">` : ''}
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px;margin-bottom:16px">
              <div class="field">
                <label for="attDate">Session Date</label>
                <input id="attDate" name="sessionDate" type="date" value="${esc(curDate)}" required ${isEditing && facultyState.editingSession.isUnlocked ? 'readonly title="Cannot change session date on unlocked past-month session."' : ''}>
              </div>
              <div class="field">
                <label for="attStartPeriod">Start Hour</label>
                <select id="attStartPeriod" name="startPeriod" required>
                  ${COLLEGE_PERIODS.map(p => {
                    const info = dayPeriods.find(x => x.period === p.period);
                    const isTaken = info && info.taken && (!isEditing || info.sessionId !== facultyState.editingSession.id);
                    return `
                      <option value="${p.period}" ${p.period === startPeriod ? 'selected' : ''}>
                        ${esc(p.label)} (${esc(p.compactTime)})${isTaken ? ` — Taken: ${esc(info.subjectCode || 'Logged')}` : ''}
                      </option>
                    `;
                  }).join('')}
                </select>
              </div>
              <div class="field">
                <label for="attEndPeriod">End Hour</label>
                <select id="attEndPeriod" name="endPeriod" required>
                  ${COLLEGE_PERIODS.filter(p => p.period >= startPeriod).map(p => {
                    const info = dayPeriods.find(x => x.period === p.period);
                    const isTaken = info && info.taken && (!isEditing || info.sessionId !== facultyState.editingSession.id);
                    return `
                      <option value="${p.period}" ${p.period === endPeriod ? 'selected' : ''}>
                        ${esc(p.label)} (${esc(p.compactTime)})${isTaken ? ` — Taken: ${esc(info.subjectCode || 'Logged')}` : ''}
                      </option>
                    `;
                  }).join('')}
                </select>
              </div>
              <div class="field">
                <label for="attTopic">Topic / Module Covered</label>
                <input id="attTopic" name="topicCovered" value="${esc(curTopic)}" placeholder="e.g. Module 2: Eigenvalues & Vectors" maxlength="200">
              </div>
            </div>

            <!-- Dynamic Bracket Header Pill & Quick Ticking Controls -->
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin:16px 0 12px;padding:8px 0;border-bottom:1px solid var(--line-muted);flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:10px">
                <span id="attBracketPill" class="bracket-pill">${esc(computePeriodBracketLabel(startPeriod, endPeriod))}</span>
                <span style="font-size:12px;opacity:0.65">Active hour columns highlighted below</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <button class="btn secondary small" id="markAllPresentBtn" type="button">${ietIcon('check')} Tick All Present</button>
                <button class="btn secondary small" id="clearAllBtn" type="button">Clear All (Blank)</button>
              </div>
            </div>

            <!-- 6-Column Student Timetable Register -->
            <div class="table-scroll table-responsive" style="max-height:380px;margin-bottom:16px">
              <table class="period-register-table">
                <thead>
                  <tr>
                    <th class="sticky-reg-col" style="width:110px">Register No</th>
                    <th class="sticky-student-col" style="min-width:160px">Student Name</th>
                    ${COLLEGE_PERIODS.map(p => {
                      const isActive = p.period >= startPeriod && p.period <= endPeriod;
                      const info = dayPeriods.find(x => x.period === p.period);
                      const isTaken = info && info.taken && (!isEditing || info.sessionId !== facultyState.editingSession.id);
                      return `
                        <th class="period-col-header ${isActive ? 'period-col-active' : 'period-col-locked'}" data-period-col="${p.period}">
                          <div>${esc(p.shortLabel)}</div>
                          <div style="font-size:10px;font-weight:normal;opacity:0.8">${esc(p.compactTime)}</div>
                          ${isTaken ? `<span class="badge" style="font-size:9px;padding:1px 4px;margin-top:2px;background:rgba(239,68,68,0.12);color:#b91c1c">Taken: ${esc(info.subjectCode || '')}</span>` : ''}
                        </th>
                      `;
                    }).join('')}
                    <th style="width:80px;text-align:center">Row Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${students.map(st => {
                    let studentWasPresent = true;
                    if (isEditing && facultyState.editingSession.entries) {
                      const entry = facultyState.editingSession.entries.find(e => e.semester_enrollment_id === st.enrollment_id);
                      if (entry) {
                        studentWasPresent = entry.status === 'PRESENT' || entry.status === 'LATE' || (entry.attended_hours && entry.attended_hours > 0);
                      }
                    }
                    return `
                      <tr data-student-row="${st.enrollment_id}">
                        <td class="sticky-reg-col" style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                        <td class="sticky-student-col" style="cursor:pointer" data-toggle-student="${st.enrollment_id}" title="Click to toggle active hours for this student">
                          <strong class="student-name-text">${esc(st.legal_name)}</strong>
                        </td>
                        ${COLLEGE_PERIODS.map(p => {
                          const isActive = p.period >= startPeriod && p.period <= endPeriod;
                          const info = dayPeriods.find(x => x.period === p.period);
                          const isPastRecorded = info && info.taken && (!isEditing || info.sessionId !== facultyState.editingSession.id);
                          const wasPresent = dayStudentTicks[st.enrollment_id]?.[p.period];
                          const isTicked = isEditing ? studentWasPresent : true;

                          return `
                            <td class="period-cell ${isActive ? 'active-slot' : 'locked-slot'}" data-cell-period="${p.period}">
                              ${isActive ? `
                                <input
                                  type="checkbox"
                                  class="period-tick-box active-tick"
                                  data-att-enrollment="${st.enrollment_id}"
                                  data-att-period="${p.period}"
                                  ${isTicked ? 'checked' : ''}
                                  title="Hour ${p.period} (${p.compactTime}): Checked = Present, Blank = Absent"
                                >
                              ` : `
                                <input
                                  type="checkbox"
                                  class="period-tick-box"
                                  disabled
                                  ${wasPresent ? 'checked' : ''}
                                  title="${isPastRecorded ? `Hour ${p.period} Taken: ${esc(info.subjectCode || 'Past Session')}` : `Hour ${p.period} Locked (Outside active selection)`}"
                                >
                              `}
                            </td>
                          `;
                        }).join('')}
                        <td style="text-align:center">
                          <button type="button" class="btn secondary small" data-toggle-student="${st.enrollment_id}" style="padding:4px 8px;font-size:11px">
                            Toggle
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <div style="display:flex;gap:10px;align-items:center">
              ${isEditing ? `
                <button class="btn" type="submit" id="saveAttendanceBtn">${ietIcon('check')} Update Attendance Session</button>
                <button class="btn secondary" type="button" id="cancelEditingSessionBtn2">Cancel Edit</button>
              ` : `
                <button class="btn" type="submit" id="saveAttendanceBtn">Save Attendance Session</button>
              `}
            </div>
          </form>
        `}
      </section>
    `;

    // Attendance Summary Sheet with < 75% Highlight
    const summarySheet = `
      <section class="card span-7">
        <h2 class="section-title">Attendance Summary (% Rate)</h2>
        <p class="sub">Students below 75% attendance threshold are highlighted with alert indicators.</p>
        <div class="table-scroll" style="margin-top:16px;max-height:400px">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Student Name</th>
                <th>Attended / Total</th>
                <th>Attendance %</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${students.map(st => `
                <tr style="${st.below75 ? 'background:rgba(255,59,48,.05)' : ''}">
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                  <td>${esc(st.legal_name)}</td>
                  <td style="font-variant-numeric:tabular-nums">${st.presentCount} / ${st.totalSessions}</td>
                  <td style="font-variant-numeric:tabular-nums;font-weight:700;color:${st.below75 ? '#c5241a' : '#167d32'}">
                    ${st.rate}%
                  </td>
                  <td>
                    ${st.below75 ? '<span class="badge bad">&lt; 75% Shortage</span>' : '<span class="badge ok">Eligible</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    // Past Sessions Log
    const sessionsLog = `
      <section class="card span-5">
        <h2 class="section-title">Recorded Sessions Log (${sessions.length})</h2>
        <p class="sub">Held instruction hours for ${esc(offer.subject_code)}.</p>
        <div class="list" style="margin-top:16px;max-height:400px;overflow-y:auto">
          ${sessions.length ? sessions.map(s => {
            const startP = s.start_period || s.period_no || 1;
            const endP = s.end_period || s.period_no || startP;
            const rangeText = computePeriodBracketLabel(startP, endP);
            return `
              <div class="row">
                <div class="row-main">
                  <strong style="font-variant-numeric:tabular-nums">${esc(s.session_date)} · ${esc(rangeText)}</strong>
                  <small>${esc(s.topic_covered || 'Regular instruction session')}</small>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  ${s.lock_state === 'open_current_month' ? `
                    <span class="badge ok">Open</span>
                    <div class="action-group" style="margin:0">
                      <button class="btn secondary small" data-edit-att-session="${s.id}" type="button">Edit</button>
                      <button class="btn danger small" data-delete-att-session="${s.id}" type="button">Revoke</button>
                    </div>
                  ` : s.lock_state === 'locked_month_closed' ? `
                    <span class="pill-month-closed">${ietIcon('lock')} Locked · Month Closed</span>
                    <button class="btn small" data-open-unlock-modal="${s.id}" data-date="${esc(s.session_date)}" data-hours="${startP}–${endP}" type="button">Request Unlock</button>
                  ` : s.lock_state === 'unlock_pending' ? `
                    <span class="pill-unlock-pending">${ietIcon('clock')} Unlock Pending (${s.approver_role === 'principal' ? 'Principal' : 'HoD'})</span>
                    <button class="btn secondary small" data-cancel-unlock-req="${s.active_unlock_request?.id}" type="button">Cancel</button>
                  ` : s.lock_state === 'unlocked_by_approver' ? `
                    <span class="pill-unlocked">${ietIcon('lock-open')} Unlocked (${formatTimeRemaining(s.active_unlock_request?.expires_at)} · 1 Edit)</span>
                    <div class="action-group" style="margin:0">
                      <button class="btn secondary small" data-edit-att-session="${s.id}" type="button">Edit</button>
                    </div>
                  ` : `
                    <span class="pill-final-locked">${ietIcon('lock')} Final &amp; Locked</span>
                  `}
                </div>
              </div>
            `;
          }).join('') : empty('No attendance sessions recorded yet.')}
        </div>
      </section>
    `;

    return recordForm + summarySheet + sessionsLog;
  }

  // 2. Assignment Marks Sub-Tab (Theory: Assignments/Seminars out of 15)
  function renderAssignmentSubTab(offer) {
    if (facultyState.assignmentError) {
      return `<div class="span-12">${errorCard(facultyState.assignmentError, "window.__retryFaculty('assignment')")}</div>`;
    }
    const data = facultyState.assignmentData;
    if (!data && !facultyState.assignmentLoading) {
      fetchAssignments();
      return `<div class="span-12">${loadingCard('Loading assignment components…')}</div>`;
    }
    if (!data || facultyState.assignmentLoading) {
      return `<div class="span-12">${loadingCard('Loading assignment components…')}</div>`;
    }

    if (data?.isLab || offer.category === 'LAB' || (Number(offer.practical_hours) > 0 && Number(offer.lecture_hours) === 0)) {
      return renderLabEvaluationSubTab(offer);
    }

    const isLocked = data?.isLocked;
    const components = data?.components || [];
    const students = data?.students || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <h2 class="section-title" style="margin:0">Theory Assessment Items (Assignments &amp; Seminars)</h2>
              <span class="badge" style="font-size:11px">Max 15 Marks</span>
            </div>
            <p class="sub">Enter assignment / seminar scores directly (Max 15 pts each). Final assignment mark is the average of entered assignments out of 15.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button class="btn secondary small" id="printAssignmentMarksBtn" type="button">
              ${ietIcon('printer')} Print Assignment Sheet
            </button>
            ${!isLocked ? `
              <button class="btn secondary small" id="openAddAssessmentBtn" type="button">
                + Add Assignment / Seminar
              </button>
            ` : ''}
            ${isLocked ? `<span class="badge ok">${ietIcon('lock')} Submitted / Locked</span>` : ''}
          </div>
        </div>

        <div class="assessment-manager-bar" style="margin-top:16px">
          <div>
            <strong>Assessment Items Configured:</strong>
            <span class="sub" style="margin-left:6px;font-size:13px">
              ${components.map(c => `${esc(c.name)} (${c.max_score} pts)`).join(' · ')}
            </span>
          </div>
          <span class="badge" style="background:rgba(0,122,255,0.08);color:var(--blue);font-weight:600">
            Formula: (A1 + A2) / 2 = Max 15 Marks
          </span>
        </div>

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>Assignment Marks Frozen</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#167d32">These marks have been submitted for verification. Inputs are read-only.</p>
              </div>
            </div>
            <span class="badge ok">Read-Only</span>
          </div>
        ` : ''}

        <form id="saveAssignmentsForm" class="form" style="margin-top:16px">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  ${components.map(c => `
                    <th style="min-width:130px;text-align:right">
                      ${esc(c.name)}<br>
                      <small style="color:var(--muted);font-weight:400">Max ${c.max_score} pts</small>
                    </th>
                  `).join('')}
                  <th style="text-align:right;min-width:150px">Final Assignment (/15)</th>
                </tr>
              </thead>
              <tbody>
                ${students.map(st => {
                  const a1 = st.scores[components[0]?.id];
                  const a2 = st.scores[components[1]?.id];
                  const mA1 = Number.isFinite(Number(a1)) ? Number(a1) : 0;
                  const mA2 = Number.isFinite(Number(a2)) ? Number(a2) : 0;
                  const finalA = st.finalAssignment !== null && st.finalAssignment !== undefined
                    ? st.finalAssignment
                    : (Math.round(((mA1 + mA2) / 2) * 10) / 10);

                  return `
                    <tr data-student-row="${st.enrollment_id}">
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      ${components.map((c, idx) => `
                        <td style="text-align:right">
                          <input
                            type="number"
                            min="0"
                            max="${c.max_score}"
                            step="0.5"
                            name="assign_${st.enrollment_id}_${c.id}"
                            data-enrollment="${st.enrollment_id}"
                            data-component="${c.id}"
                            data-max="${c.max_score}"
                            data-slot="${idx + 1}"
                            class="assign-score-input"
                            value="${st.scores[c.id] !== null && st.scores[c.id] !== undefined ? st.scores[c.id] : ''}"
                            ${isLocked ? 'disabled' : ''}
                            style="width:90px;text-align:right;font-variant-numeric:tabular-nums"
                            placeholder="0"
                          >
                        </td>
                      `).join('')}
                      <td style="text-align:right;font-weight:800;font-variant-numeric:tabular-nums;color:var(--blue)" data-final-assign="${st.enrollment_id}">
                        ${finalA} / 15
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${!isLocked ? `
            <div style="margin-top:20px;display:flex;justify-content:flex-end">
              <button class="btn" type="submit" id="saveAssignmentsBtn">Save Assignment Marks</button>
            </div>
          ` : ''}
        </form>
      </section>
    `;
  }

  // 3. Series Marks Sub-Tab (Theory: Best 2 out of 3 Series Exams /30)
  function renderSeriesSubTab(offer) {
    if (facultyState.seriesError) {
      return `<div class="span-12">${errorCard(facultyState.seriesError, "window.__retryFaculty('series')")}</div>`;
    }
    const data = facultyState.seriesData;
    if (!data && !facultyState.seriesLoading) {
      fetchSeries();
      return `<div class="span-12">${loadingCard('Loading series exam components…')}</div>`;
    }
    if (!data || facultyState.seriesLoading) {
      return `<div class="span-12">${loadingCard('Loading series exam components…')}</div>`;
    }

    if (data?.isLab || offer.category === 'LAB' || (Number(offer.practical_hours) > 0 && Number(offer.lecture_hours) === 0)) {
      return renderLabEvaluationSubTab(offer);
    }

    const isLocked = data?.isLocked;
    const components = data?.components || [];
    const students = data?.students || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <h2 class="section-title" style="margin:0">Series Examination Marks Entry</h2>
              <span class="badge" style="font-size:11px">Best 2 of 3 · Max 30 Marks</span>
            </div>
            <p class="sub">Record Series 1, 2, and 3 marks (Max 30 pts each). The Best 2 exam scores are highlighted and averaged for the 30-mark component.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button class="btn secondary small" id="printSeriesMarksBtn" type="button">
              ${ietIcon('printer')} Print Series Sheet
            </button>
            ${isLocked ? `<span class="badge ok">${ietIcon('lock')} Submitted / Locked</span>` : ''}
          </div>
        </div>

        <div class="assessment-manager-bar" style="margin-top:16px">
          <div>
            <strong>Series Configuration:</strong>
            <span class="sub" style="margin-left:6px;font-size:13px">
              ${components.map(c => `${esc(c.name)} (${c.max_score} pts)`).join(' · ')}
            </span>
          </div>
          <span class="badge ok" style="font-weight:600">
            Formula: Best 2 Average = (Best_1 + Best_2) / 2 (Max 30 Marks)
          </span>
        </div>

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>Series Exam Marks Frozen</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#167d32">Series examination marks are locked under tutor review or final approval.</p>
              </div>
            </div>
            <span class="badge ok">Read-Only</span>
          </div>
        ` : ''}

        <form id="saveSeriesForm" class="form" style="margin-top:16px">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  ${components.map(c => `
                    <th style="min-width:130px;text-align:right">
                      ${esc(c.name)}<br>
                      <small style="color:var(--muted);font-weight:400">Max ${c.max_score} pts</small>
                    </th>
                  `).join('')}
                  <th style="text-align:right;min-width:150px">Best 2 Series (/30)</th>
                  <th style="text-align:right">Normalized %</th>
                </tr>
              </thead>
              <tbody>
                ${students.map(st => {
                  const sVals = components.map(c => {
                    const sc = st.scores[c.id];
                    return Number.isFinite(Number(sc)) ? Number(sc) : 0;
                  });
                  const indexed = sVals.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
                  const bestIndices = [indexed[0]?.i, indexed[1]?.i];
                  const finalSeries = st.finalSeries !== null && st.finalSeries !== undefined
                    ? st.finalSeries
                    : (Math.round(((indexed[0]?.v || 0 + indexed[1]?.v || 0) / 2) * 10) / 10);
                  const norm = Math.round((finalSeries / 30) * 1000) / 10;

                  return `
                    <tr data-series-row="${st.enrollment_id}">
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      ${components.map((c, idx) => {
                        const isBest = bestIndices.includes(idx);
                        return `
                          <td style="text-align:right">
                            <div style="display:inline-flex;align-items:center;gap:4px">
                              <input
                                type="number"
                                min="0"
                                max="${c.max_score}"
                                step="0.5"
                                name="series_${st.enrollment_id}_${c.id}"
                                data-enrollment="${st.enrollment_id}"
                                data-component="${c.id}"
                                data-max="${c.max_score}"
                                data-series-idx="${idx}"
                                class="series-score-input"
                                value="${st.scores[c.id] !== null && st.scores[c.id] !== undefined ? st.scores[c.id] : ''}"
                                ${isLocked ? 'disabled' : ''}
                                style="width:80px;text-align:right;font-variant-numeric:tabular-nums"
                                placeholder="0"
                              >
                              <span class="best-2-pill" style="${isBest ? '' : 'display:none'}" data-best-badge="${st.enrollment_id}_${idx}">Best 2</span>
                            </div>
                          </td>
                        `;
                      }).join('')}
                      <td style="text-align:right;font-weight:800;font-variant-numeric:tabular-nums;color:var(--blue)" data-final-series="${st.enrollment_id}">
                        ${finalSeries} / 30
                      </td>
                      <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ink)" data-norm-series="${st.enrollment_id}">
                        ${norm}%
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${!isLocked ? `
            <div style="margin-top:20px;display:flex;justify-content:flex-end">
              <button class="btn" type="submit" id="saveSeriesBtn">Save Series Exam Marks</button>
            </div>
          ` : ''}
        </form>
      </section>
    `;
  }

  // 4. Total Internal Mark Calculation Sheet (Theory & Lab · Exact 50 Marks)
  function renderCalculationSubTab(offer) {
    if (facultyState.calcError) {
      return `<div class="span-12">${errorCard(facultyState.calcError, "window.__retryFaculty('calculation')")}</div>`;
    }
    const data = facultyState.calcData;
    if (!data && !facultyState.calcLoading) {
      fetchCalculation();
      return `<div class="span-12">${loadingCard('Calculating internal marks…')}</div>`;
    }
    if (!data || facultyState.calcLoading) {
      return `<div class="span-12">${loadingCard('Calculating internal marks…')}</div>`;
    }

    if (data?.isLab || offer.category === 'LAB' || (Number(offer.practical_hours) > 0 && Number(offer.lecture_hours) === 0)) {
      return renderLabEvaluationSubTab(offer);
    }

    const matrix = data?.matrix || [];
    const internalMax = data?.internalMax || 50;
    const isSubmitted = data?.isSubmitted;
    const overallStatus = data?.overallStatus;
    const returnReason = data?.returnReason;

    return `
      <section class="card span-12" id="printableInternalSheet">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <h2 class="section-title" style="margin:0">Total Internal Mark Calculation Sheet</h2>
              <span class="badge" style="font-size:11px">Theory · Out of 50</span>
            </div>
            <p class="sub">Final Assignment (15) + Series Best 2 (30) + Regularity in Class (5) = Total Internal (50 pts).</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button class="btn secondary small" id="exportInternalCsvBtn" type="button">${ietIcon('download')} Export CSV</button>
            <button class="btn secondary small" id="printInternalBtn" type="button">${ietIcon('printer')} Print Sheet</button>
            ${!isSubmitted ? `<button class="btn secondary small" id="autoFillAllRegBtn" type="button">${ietIcon('zap')} Auto-Fill All Regularity</button>` : ''}
            ${renderStatusBadge(overallStatus)}
          </div>
        </div>

        ${returnReason ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:16px;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('alert-triangle')}</span>
              <div>
                <strong>Record Returned for Correction:</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#c5241a">${esc(returnReason)}</p>
              </div>
            </div>
            <span class="badge bad">Action Required</span>
          </div>
        ` : ''}

        <form id="saveRegularityForm" class="form" style="margin-top:16px">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  <th>Attendance %</th>
                  <th style="text-align:right">Assignment (/15)</th>
                  <th style="text-align:right">Series (/30)</th>
                  <th style="text-align:right;min-width:180px">Regularity in Class (/5)</th>
                  <th style="text-align:right;min-width:130px">Total Internal (/50)</th>
                  <th style="text-align:center">Eligibility</th>
                </tr>
              </thead>
              <tbody>
                ${matrix.map(st => {
                  const curReg = st.regularityMark !== null && st.regularityMark !== undefined ? st.regularityMark : st.recommendedRegularity;
                  const finalInt = Math.min(50, Math.round((Number(st.assignmentTotal || 0) + Number(st.seriesTotal || 0) + Number(curReg || 0)) * 10) / 10);

                  return `
                    <tr style="${st.below75 ? 'background:rgba(255,59,48,.04)' : ''}" data-calc-row="${st.enrollment_id}">
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      <td style="font-variant-numeric:tabular-nums;color:${st.below75 ? '#c5241a' : 'var(--ink)'}">
                        ${st.attendanceRate}% ${st.below75 ? '<small style="color:#c5241a">(!)</small>' : ''}
                      </td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums" data-calc-assign="${st.enrollment_id}">
                        ${st.assignmentTotal} / 15
                      </td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums" data-calc-series="${st.enrollment_id}">
                        ${st.seriesTotal} / 30
                      </td>
                      <td style="text-align:right">
                        <div style="display:inline-flex;align-items:center;gap:6px">
                          <input
                            type="number"
                            min="0"
                            max="5"
                            step="0.5"
                            name="reg_${st.enrollment_id}"
                            data-calc-enrollment="${st.enrollment_id}"
                            data-assign-val="${st.assignmentTotal || 0}"
                            data-series-val="${st.seriesTotal || 0}"
                            class="regularity-input"
                            value="${curReg}"
                            ${isSubmitted ? 'disabled' : ''}
                            style="width:65px;text-align:right;font-variant-numeric:tabular-nums"
                            placeholder="0"
                          >
                          ${!isSubmitted ? `
                            <button
                              type="button"
                              class="auto-fill-reg-btn"
                              data-autofill-btn="${st.enrollment_id}"
                              data-recommended="${st.recommendedRegularity}"
                              title="Auto-fill based on ${st.attendanceRate}% attendance (Scale: >=90:5, >=85:4, >=80:3, >=75:2, <75:0)"
                            >
                              ${ietIcon('zap')} ${st.recommendedRegularity}
                            </button>
                          ` : ''}
                        </div>
                      </td>
                      <td style="text-align:right;font-weight:800;font-size:15px;color:var(--blue);font-variant-numeric:tabular-nums" data-calc-total="${st.enrollment_id}">
                        ${finalInt} / ${internalMax}
                      </td>
                      <td style="text-align:center">
                        ${st.below75 ? '<span class="badge bad">Shortage</span>' : '<span class="badge ok">Eligible</span>'}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${!isSubmitted ? `
            <div style="margin-top:16px;display:flex;justify-content:flex-end">
              <button class="btn secondary" type="submit" id="saveRegularityBtn">Save Regularity Marks</button>
            </div>
          ` : ''}
        </form>

        <div style="margin-top:28px;padding:20px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <strong>Subject Record Submission</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">Once submitted to the Class Tutor, all attendance and marks will be frozen for verification.</p>
          </div>
          <div>
            ${isSubmitted ? `
              <div class="action-group">
                <button class="btn secondary" disabled type="button">${ietIcon('lock')} Submitted to Tutor</button>
                <button class="btn danger small" id="withdrawSubjectSubmissionBtn" type="button">${ietIcon('refresh')} Withdraw Submission</button>
              </div>
            ` : `
              <button class="btn" id="submitSubjectToTutorBtn" type="button">
                ${returnReason ? `${ietIcon('refresh')} Resubmit Corrected Record to Class Tutor` : `${ietIcon('inbox')} Submit Subject Record to Class Tutor`}
              </button>
            `}
          </div>
        </div>
      </section>
    `;
  }

  // Lab Evaluation Sub-Tab (Unified Practical 30 + Internal Exam 15 + Regularity 5 = 50 Marks)
  function renderLabEvaluationSubTab(offer) {
    if (facultyState.calcError) {
      return `<div class="span-12">${errorCard(facultyState.calcError, "window.__retryFaculty('calculation')")}</div>`;
    }
    const data = facultyState.calcData;
    if (!data && !facultyState.calcLoading) {
      fetchCalculation();
      return `<div class="span-12">${loadingCard('Loading lab evaluation records…')}</div>`;
    }
    if (!data || facultyState.calcLoading) {
      return `<div class="span-12">${loadingCard('Loading lab evaluation records…')}</div>`;
    }

    const matrix = data?.matrix || [];
    const isSubmitted = data?.isSubmitted;
    const overallStatus = data?.overallStatus;
    const returnReason = data?.returnReason;

    return `
      <section class="card span-12" id="printableLabSheet">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <h2 class="section-title" style="margin:0">Laboratory Evaluation &amp; Assessment</h2>
              <span class="lab-badge">LAB EVALUATION · OUT OF 50</span>
            </div>
            <p class="sub">Practical, Record &amp; Viva Voce (30 pts) + Lab Internal Exam (15 pts) + Regularity in Lab (5 pts) = 50 pts Total.</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button class="btn secondary small" id="exportInternalCsvBtn" type="button">${ietIcon('download')} Export CSV</button>
            <button class="btn secondary small" id="printInternalBtn" type="button">${ietIcon('printer')} Print Sheet</button>
            ${!isSubmitted ? `<button class="btn secondary small" id="autoFillAllLabRegBtn" type="button">${ietIcon('zap')} Auto-Fill All Regularity</button>` : ''}
            ${renderStatusBadge(overallStatus)}
          </div>
        </div>

        <div class="assessment-manager-bar" style="margin-top:16px">
          <div>
            <strong>Laboratory Evaluation Scheme:</strong>
            <span class="sub" style="margin-left:6px;font-size:13px">
              Practical, Record &amp; Viva (30) · Lab Internal Exam (15) · Regularity (5)
            </span>
          </div>
          <span class="badge ok" style="font-weight:600">
            Total Internal: 50 Marks
          </span>
        </div>

        ${returnReason ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:16px;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('alert-triangle')}</span>
              <div>
                <strong>Record Returned for Correction:</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#c5241a">${esc(returnReason)}</p>
              </div>
            </div>
            <span class="badge bad">Action Required</span>
          </div>
        ` : ''}

        <form id="saveLabMarksForm" class="form" style="margin-top:16px">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Register No</th>
                  <th>Student Name</th>
                  <th>Attendance %</th>
                  <th style="text-align:right;min-width:140px">Practical, Record &amp; Viva (/30)</th>
                  <th style="text-align:right;min-width:130px">Internal Exam (/15)</th>
                  <th style="text-align:right;min-width:160px">Regularity in Lab (/5)</th>
                  <th style="text-align:right;min-width:130px">Total Lab Internal (/50)</th>
                  <th style="min-width:160px">Remarks / Feedback</th>
                  <th style="text-align:center">Eligibility</th>
                </tr>
              </thead>
              <tbody>
                ${matrix.map(st => {
                  const pVal = st.practicalRecordViva !== null && st.practicalRecordViva !== undefined ? st.practicalRecordViva : '';
                  const eVal = st.internalExam !== null && st.internalExam !== undefined ? st.internalExam : '';
                  const curReg = st.regularityMark !== null && st.regularityMark !== undefined ? st.regularityMark : st.recommendedRegularity;
                  const total = Math.min(50, Math.round(((Number(pVal) || 0) + (Number(eVal) || 0) + (Number(curReg) || 0)) * 10) / 10);

                  return `
                    <tr style="${st.below75 ? 'background:rgba(255,59,48,.04)' : ''}" data-lab-row="${st.enrollment_id}">
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      <td style="font-variant-numeric:tabular-nums;color:${st.below75 ? '#c5241a' : 'var(--ink)'}">
                        ${st.attendanceRate}% ${st.below75 ? '<small style="color:#c5241a">(!)</small>' : ''}
                      </td>
                      <td style="text-align:right">
                        <input
                          type="number"
                          min="0"
                          max="30"
                          step="0.5"
                          name="lab_practical_${st.enrollment_id}"
                          data-lab-practical="${st.enrollment_id}"
                          class="lab-score-input"
                          value="${pVal}"
                          ${isSubmitted ? 'disabled' : ''}
                          style="width:85px;text-align:right;font-variant-numeric:tabular-nums"
                          placeholder="0"
                        >
                      </td>
                      <td style="text-align:right">
                        <input
                          type="number"
                          min="0"
                          max="15"
                          step="0.5"
                          name="lab_exam_${st.enrollment_id}"
                          data-lab-exam="${st.enrollment_id}"
                          class="lab-score-input"
                          value="${eVal}"
                          ${isSubmitted ? 'disabled' : ''}
                          style="width:80px;text-align:right;font-variant-numeric:tabular-nums"
                          placeholder="0"
                        >
                      </td>
                      <td style="text-align:right">
                        <div style="display:inline-flex;align-items:center;gap:6px">
                          <input
                            type="number"
                            min="0"
                            max="5"
                            step="0.5"
                            name="lab_reg_${st.enrollment_id}"
                            data-lab-reg="${st.enrollment_id}"
                            class="lab-score-input lab-reg-input"
                            value="${curReg}"
                            ${isSubmitted ? 'disabled' : ''}
                            style="width:65px;text-align:right;font-variant-numeric:tabular-nums"
                            placeholder="0"
                          >
                          ${!isSubmitted ? `
                            <button
                              type="button"
                              class="auto-fill-reg-btn"
                              data-autofill-lab-btn="${st.enrollment_id}"
                              data-recommended="${st.recommendedRegularity}"
                              title="Auto-fill based on ${st.attendanceRate}% attendance"
                            >
                              ${ietIcon('zap')} ${st.recommendedRegularity}
                            </button>
                          ` : ''}
                        </div>
                      </td>
                      <td style="text-align:right;font-weight:800;font-size:15px;color:var(--blue);font-variant-numeric:tabular-nums" data-lab-total="${st.enrollment_id}">
                        ${total} / 50
                      </td>
                      <td>
                        <input
                          type="text"
                          name="lab_remarks_${st.enrollment_id}"
                          data-lab-remarks="${st.enrollment_id}"
                          value="${esc(st.remarks || '')}"
                          ${isSubmitted ? 'disabled' : ''}
                          placeholder="Optional feedback"
                          style="width:100%;font-size:12px"
                        >
                      </td>
                      <td style="text-align:center">
                        ${st.below75 ? '<span class="badge bad">Shortage</span>' : '<span class="badge ok">Eligible</span>'}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${!isSubmitted ? `
            <div style="margin-top:20px;display:flex;justify-content:flex-end">
              <button class="btn" type="submit" id="saveLabMarksBtn">Save Lab Evaluation Marks</button>
            </div>
          ` : ''}
        </form>

        <div style="margin-top:28px;padding:20px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <strong>Laboratory Record Submission</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">Once submitted to the Class Tutor, all attendance and marks will be frozen for verification.</p>
          </div>
          <div>
            ${isSubmitted ? `
              <div class="action-group">
                <button class="btn secondary" disabled type="button">${ietIcon('lock')} Submitted to Tutor</button>
                <button class="btn danger small" id="withdrawSubjectSubmissionBtn" type="button">${ietIcon('refresh')} Withdraw Submission</button>
              </div>
            ` : `
              <button class="btn" id="submitSubjectToTutorBtn" type="button">
                ${returnReason ? `${ietIcon('refresh')} Resubmit Corrected Record to Class Tutor` : `${ietIcon('inbox')} Submit Subject Record to Class Tutor`}
              </button>
            `}
          </div>
        </div>
      </section>
    `;
  }

  // 5. Teaching Security Sub-Tab
  function renderTeachingSecuritySubTab() {
    const sess = facultyState.activeSessionsData;
    if (!sess && !facultyState.activeSessionsLoading) {
      fetchActiveSessions();
    }

    const sessionsList = (sess?.items || []).map(s => `
      <div class="row">
        <div class="row-main">
          <strong style="font-variant-numeric:tabular-nums">Session #${s.id} ${s.is_current ? '· Current Device' : ''}</strong>
          <small>Last seen: ${esc(s.last_seen_at || 'Just now')} · Expires: ${esc(s.expires_at)}</small>
        </div>
        ${s.is_current ? '<span class="badge ok">Active</span>' : '<span class="badge">Other</span>'}
      </div>
    `).join('') || empty('No other active web sessions.');

    return `
      ${card('Change Password', `
        <form class="form" id="teachingPasswordForm">
          <div class="field">
            <label for="teachCurPass">Current Password</label>
            <input id="teachCurPass" name="currentPassword" type="password" autocomplete="current-password" required>
          </div>
          <div class="field">
            <label for="teachNewPass">New Password</label>
            <input id="teachNewPass" name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
            <small class="helper">Use at least 12 characters.</small>
          </div>
          <div class="field">
            <label for="teachConfPass">Confirm New Password</label>
            <input id="teachConfPass" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
          </div>
          <button class="btn" type="submit">Update Password</button>
        </form>
      `, 'span-6')}

      ${card('Active Web Sessions', `
        <p class="sub" style="margin-bottom:12px">Manage active logins across your browsers and devices.</p>
        <div class="list">${sessionsList}</div>
        <div style="margin-top:16px">
          <button class="btn secondary small" id="revokeOtherFacultySessionsBtn" type="button">Revoke All Other Sessions</button>
        </div>
      `, 'span-6')}

      ${card('Teaching Governance & Evaluation Ethics', `
        <div class="sub" style="display:flex;flex-direction:column;gap:10px">
          <p><strong>1. Daily Attendance Limit:</strong> The university mandates a strict 6-hour (360-minute) daily ceiling for classroom instruction. Exceeding this limit will be rejected by the server.</p>
          <p><strong>2. Offline Evaluation Integrity:</strong> Marks entered offline must be verified against course evaluation rubrics. Scores cannot exceed published component ceilings.</p>
          <p><strong>3. Submission Immutability:</strong> Submitting a subject record locks all data until reviewed by the Class Tutor. If returned, revisions are tracked and prior approved records remain preserved.</p>
        </div>
      `, 'span-12')}
    `;
  }

  // --------------------------------------------------------------------------
  // RENDER: PRIMARY TAB 2 — MY CLASS (STRICTLY CLASS TUTORS)
  // --------------------------------------------------------------------------
  function renderMyClass(initialView) {
    if (facultyState.workspaceError) {
      return header('My Class', 'Assigned student class operations.') +
        `<div class="grid">${errorCard(facultyState.workspaceError, "window.__retryFaculty('workspace')")}</div>`;
    }

    const ws = facultyState.workspaceData;
    if (!ws && !facultyState.workspaceLoading) {
      fetchWorkspace();
      return header('My Class', 'Assigned student class operations.') +
        `<div class="grid">${loadingCard('Loading class workspace…')}</div>`;
    }
    if (!ws || facultyState.workspaceLoading) {
      return header('My Class', 'Assigned student class operations.') +
        `<div class="grid">${loadingCard('Loading class workspace…')}</div>`;
    }

    if (!ws?.isClassTutor || !ws?.tutorClass) {
      return header('My Class', 'Restricted Class Tutor Access') +
        `<div class="grid">${card('Class Tutor Authorization Required', `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(255,149,0,.32);background:rgba(255,149,0,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>No Active Class Tutor Assignment</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#9a5b00">You are currently signed in as a faculty member without an active Class Tutor assignment. Class administration (admissions, subject verification, package submissions, progression, and activity attendance) is reserved for HoD-assigned Class Tutors.</p>
              </div>
            </div>
            <span class="badge warn">Restricted</span>
          </div>
        `, 'span-12')}</div>`;
    }

    const tutorClass = ws.tutorClass;

    // Assigned Class Header Strip
    const classHeaderStrip = `
      <section class="card span-12 highlight-glass-card" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="badge ok" style="font-weight:750">Class Tutor</span>
              <h2 style="margin:0;font-size:20px;font-weight:750;letter-spacing:-.03em">${esc(tutorClass.class_name)}</h2>
            </div>
            <p class="sub" style="margin-top:4px">
              ${esc(tutorClass.program_code || 'B.Tech')} · Department of ${esc(tutorClass.department_code)} · Semester ${tutorClass.semester_no} · ${tutorClass.academic_year || 'Current Academic Year'}
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <span style="font-size:13px;color:var(--muted)">Enrolled: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${tutorClass.student_count || 0} ${(tutorClass.student_count || 0) === 1 ? 'student' : 'students'}</strong></span>
            <span style="font-size:13px;color:var(--muted)">Package: ${renderStatusBadge(tutorClass.package_status)}</span>
            <span style="font-size:13px;color:var(--muted)">Progression:
              ${tutorClass.tutor_progression_allowed ? '<span class="badge ok">Enabled by HoD</span>' : '<span class="badge warn">Locked by HoD</span>'}
            </span>
          </div>
        </div>
      </section>
    `;

    // 6 Exact Sub-Tabs in Order
    const classTabs = [
      { id: 'overview', label: '1. Overview' },
      { id: 'admissions', label: '2. Students Admissions' },
      { id: 'submissions', label: '3. Submissions' },
      { id: 'progression', label: '4. Progression' },
      { id: 'activity', label: '5. Activity Attendance' },
      { id: 'security', label: '6. Security' }
    ];

    const tabNav = `
      <nav class="segmented-control" aria-label="My Class Sub-Tabs" style="width:100%;margin-bottom:20px">
        ${classTabs.map(t => `
          <a href="#class-${t.id}" data-class-subtab="${t.id}" class="${facultyState.classSubTab === t.id ? 'active' : ''}" style="flex:1 0 auto;min-width:max-content;text-align:center">
            ${t.label}
          </a>
        `).join('')}
      </nav>
    `;

    let subTabContent = '';
    if (facultyState.classSubTab === 'overview') {
      subTabContent = renderClassOverviewSubTab(tutorClass);
    } else if (facultyState.classSubTab === 'admissions') {
      subTabContent = renderClassAdmissionsSubTab(tutorClass);
    } else if (facultyState.classSubTab === 'submissions') {
      subTabContent = renderClassSubmissionsSubTab(tutorClass);
    } else if (facultyState.classSubTab === 'progression') {
      subTabContent = renderClassProgressionSubTab(tutorClass);
    } else if (facultyState.classSubTab === 'activity') {
      subTabContent = renderClassActivitySubTab(tutorClass);
    } else if (facultyState.classSubTab === 'security') {
      subTabContent = renderClassSecuritySubTab(tutorClass);
    }

    return header('My Class', `Class Tutor Portal · ${esc(tutorClass.class_name)} (Semester ${tutorClass.semester_no})`) +
      `<div class="grid">${classHeaderStrip}</div>` +
      tabNav +
      `<div class="grid">${subTabContent}</div>` +
      renderClassModals();
  }

  // Sub-Tab 1: Class Tutor Executive Overview
  function renderClassOverviewSubTab(tutorClass) {
    if (facultyState.classOverviewError) {
      return `<div class="span-12">${errorCard(facultyState.classOverviewError, "window.__retryFaculty('classOverview')")}</div>`;
    }
    const data = facultyState.classOverviewData;
    if (!data && !facultyState.classOverviewLoading) {
      fetchClassOverview();
      return `<div class="span-12">${loadingCard('Loading class executive overview…')}</div>`;
    }
    if (facultyState.classOverviewLoading && !data) {
      return `<div class="span-12">${loadingCard('Loading class executive overview…')}</div>`;
    }

    const students = data?.studentsCount || { total: 0, regular: 0, lateral: 0 };
    const readiness = data?.subjectsReadiness || { total: 0, verified: 0, pendingReview: 0, returned: 0, draft: 0 };
    const attHealth = data?.attendanceHealth || { averageRate: 100, shortageCount: 0 };
    const attRate = attHealth.averageRate ?? 100;
    const attRateColor = attRate < 75 ? '#ff3b30' : 'var(--ink)';
    const actHours = Number(data?.activityHoursGranted || 0);
    const gateAllowed = Boolean(data?.progressionGate?.allowed);

    // 1. 6 Apple Glass KPI Cards with tabular-nums
    const kpiCards = `
      <div class="kpi-grid span-12">
        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">1. Admitted Students</div>
          <div class="metric" style="font-size:32px;font-weight:750;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:8px 0 4px">${students.total}</div>
          <small style="color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums">${students.regular} Regular · ${students.lateral} Lateral</small>
        </section>

        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">2. Subject Readiness</div>
          <div class="metric" style="font-size:32px;font-weight:750;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:8px 0 4px">${readiness.verified} / ${readiness.total}</div>
          <small style="color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums">${readiness.pendingReview} pending · ${readiness.returned} returned</small>
        </section>

        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">3. Class Attendance</div>
          <div class="metric" style="font-size:32px;font-weight:750;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:${attRateColor};margin:8px 0 4px">${attRate}%</div>
          <small style="color:${attHealth.shortageCount > 0 ? '#ff3b30' : 'var(--muted)'};font-size:12px;font-weight:${attHealth.shortageCount > 0 ? '700' : '400'};font-variant-numeric:tabular-nums">
            ${attHealth.shortageCount} student(s) &lt; 75% shortage
          </small>
        </section>

        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">4. Activity Attendance</div>
          <div class="metric" style="font-size:32px;font-weight:750;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:8px 0 4px">${actHours.toFixed(1)} <span style="font-size:16px;font-weight:600">hrs</span></div>
          <small style="color:var(--muted);font-size:12px">Duty leave &amp; extracurricular</small>
        </section>

        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">5. Package Status</div>
          <div style="margin:14px 0 10px">${renderStatusBadge(data?.packageStatus)}</div>
          <small style="color:var(--muted);font-size:12px">${data?.isPackageReady ? 'Verified &amp; ready for HoD' : 'Pending subject audits'}</small>
        </section>

        <section class="card kpi-card highlight-glass-card" style="padding:18px 20px">
          <div class="metric-label" style="font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">6. HoD Progression Gate</div>
          <div style="margin:14px 0 10px">${gateAllowed ? '<span class="badge ok">Unlocked · Open</span>' : '<span class="badge warn">Locked by HoD</span>'}</div>
          <small style="color:var(--muted);font-size:12px">${gateAllowed ? 'Ready for next semester' : 'Semester promotion locked'}</small>
        </section>
      </div>
    `;

    // 2. Action Alerts Strip with 1-click jumps
    const alerts = data?.alerts || [];
    const alertsStrip = alerts.length ? `
      <section class="card span-12" style="padding:16px 20px;border-left:4px solid var(--accent,#0071e3)">
        <h3 style="margin:0 0 12px;font-size:15px;font-weight:750;letter-spacing:-.02em">Attention Required</h3>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${alerts.map(a => `
            <div class="alert-banner" style="margin:0;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
              <div class="alert-banner-content" style="display:flex;align-items:center;gap:12px">
                <span class="alert-banner-icon" aria-hidden="true" style="font-size:18px">${a.type === 'ATTENDANCE_SHORTAGE' ? ietIcon('alert-triangle') : a.type === 'REVIEW' ? ietIcon('inbox') : a.type === 'PACKAGE_READY' ? ietIcon('clipboard-check') : a.type === 'PROGRESSION_OPEN' ? ietIcon('trending-up') : ietIcon('info')}</span>
                <div>
                  <strong style="font-size:13.5px">${esc(a.title)}</strong>
                  <p style="margin:2px 0 0;font-size:12.5px;color:var(--muted)">${esc(a.message)}</p>
                </div>
              </div>
              <button class="btn secondary small" type="button" data-jump-class-tab="${esc(a.jumpTab)}" style="min-height:32px;font-weight:650;font-size:12px;display:inline-flex;align-items:center;gap:4px">
                ${esc((a.actionLabel || 'View').replace(' →', ''))} ${ietIcon('arrow-right', 'iet-icon-xs')}
              </button>
            </div>
          `).join('')}
        </div>
      </section>
    ` : '';

    // 3. Quick-Action Glass Buttons
    const quickActionsCard = `
      <section class="card span-12 highlight-glass-card" style="padding:16px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:750;letter-spacing:-.02em">Class Tutor Workflows</h3>
            <p class="sub" style="margin:2px 0 0;font-size:13px">Direct shortcuts to key student administration and semester review actions.</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button class="btn small" type="button" data-jump-class-tab="admissions" data-open-modal="admit">${ietIcon('plus')} Admit Student</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="submissions">${ietIcon('clipboard-check')} Review Submissions</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="activity" data-open-modal="activity">${ietIcon('clock')} Add Activity Attendance</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="progression">${ietIcon('trending-up')} Open Progression</button>
            <div style="display:inline-flex;align-items:center;gap:6px;border-left:1px solid var(--border-subtle);padding-left:10px;margin-left:4px;flex-wrap:wrap">
              <input type="month" id="tutorPrintMonth" class="form-input" style="padding:4px 8px;font-size:12px;width:auto;height:32px" value="${new Date().toISOString().slice(0, 7)}">
              <button class="btn secondary small" type="button" id="tutorPrintMonthlyAttendanceBtn" title="Print Class Monthly Attendance">${ietIcon('printer')} Monthly Attendance</button>
              <button class="btn secondary small" type="button" id="tutorPrintSemesterAttendanceBtn" title="Print Total Semester Attendance">${ietIcon('printer')} Total Semester Attendance</button>
            </div>
          </div>
        </div>
      </section>
    `;

    // 4. Compact Class Snapshot Table
    const subjects = data?.subjects || [];
    const subjectRows = subjects.map(s => `
      <tr>
        <td>
          <div style="font-weight:700;color:var(--ink)">${esc(s.subject_code)}</div>
          <div style="font-size:12px;color:var(--muted)">${esc(s.subject_title)} · <span style="font-variant-numeric:tabular-nums">${s.credits} cr</span></div>
        </td>
        <td>
          <div style="font-weight:600">${esc(s.faculty_name || 'Unassigned')}</div>
          <div style="font-size:12px;color:var(--muted)">Dept of ${esc(s.faculty_dept || s.department_code || 'CS')}</div>
        </td>
        <td>${renderStatusBadge(s.attendance_status)}</td>
        <td>${renderStatusBadge(s.marks_status)}</td>
        <td>${renderStatusBadge(s.overall_status)}</td>
        <td style="text-align:right">
          <button class="btn secondary small" type="button" data-jump-class-tab="submissions" style="min-height:30px;font-size:12px;display:inline-flex;align-items:center;gap:4px">
            Inspect / Review ${ietIcon('arrow-right', 'iet-icon-xs')}
          </button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--muted)">No curriculum subjects mapped to this class group.</td></tr>';

    const snapshotCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:14px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">Curriculum Subjects Snapshot</h2>
            <p class="sub" style="margin:2px 0 0">Class subject offerings, assigned faculty, and attendance/marks completeness.</p>
          </div>
          <span class="badge ok" style="font-variant-numeric:tabular-nums">${readiness.verified} of ${readiness.total} Verified</span>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Assigned Faculty</th>
                <th>Attendance Batch</th>
                <th>Marks Batch</th>
                <th>Overall Readiness</th>
                <th style="text-align:right">Action</th>
              </tr>
            </thead>
            <tbody>
              ${subjectRows}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return `
      ${kpiCards}
      ${alertsStrip}
      ${quickActionsCard}
      ${snapshotCard}
    `;
  }

  // Sub-Tab 2: Students Admissions
  function renderClassAdmissionsSubTab(tutorClass) {
    if (facultyState.classStudentsError) {
      return `<div class="span-12">${errorCard(facultyState.classStudentsError, "window.__retryFaculty('classStudents')")}</div>`;
    }
    const data = facultyState.classStudentsData;
    if (!data && !facultyState.classStudentsLoading) {
      fetchClassStudents();
      return `<div class="span-12">${loadingCard('Loading student directory…')}</div>`;
    }
    if (!data || facultyState.classStudentsLoading) {
      return `<div class="span-12">${loadingCard('Loading student directory…')}</div>`;
    }

    const students = data?.items || [];
    const gate = data?.admissionGate || { allowed: true, onboarded: false };
    const gateDisabled = gate.allowed === false;
    const gateBadge = gateDisabled
      ? `<span class="badge bad">${ietIcon('lock', 'iet-icon-xs')} Admission Gate Closed</span>`
      : (!gate.onboarded
        ? `<span class="badge warn">${ietIcon('zap', 'iet-icon-xs')} Day-1 Onboarding Mode (S1–S8 Open)</span>`
        : `<span class="badge ok">${ietIcon('check-circle', 'iet-icon-xs')} ${gate.semesterNo === 3 ? 'S3 Lateral Entry Gate Open' : 'S1 Fresh Gate Open'}</span>`);

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
              <h2 class="section-title" style="margin:0">Class Student Directory (${students.length})</h2>
              ${tutorClass.batch_code ? `<span class="badge ok">${esc(tutorClass.batch_code)}</span>` : ''}
              ${tutorClass.cohort_code ? `<span class="badge" style="background:var(--surface-subtle)">Cohort ${esc(tutorClass.cohort_code)}</span>` : (tutorClass.admission_academic_year ? `<span class="badge" style="background:var(--surface-subtle)">${esc(tutorClass.admission_academic_year)} Admission</span>` : '')}
              ${tutorClass.term_type ? `<span class="badge">${tutorClass.term_type === 'ODD' ? 'Odd Sem' : 'Even Sem'}</span>` : ''}
              ${gateBadge}
            </div>
            <p class="sub" style="margin:0">${gateDisabled ? esc(gate.reason || 'Student admission is locked for this semester.') : `Admit students into ${esc(tutorClass.class_name)} and manage student registry records.`}</p>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <button class="btn secondary small" id="exportRosterCsvBtn" type="button">${ietIcon('download')} Export CSV Roster</button>
            <button class="btn small" id="openAdmitModalBtn" type="button" ${gateDisabled ? `disabled title="${esc(gate.reason || 'Admission gate locked')}"` : ''}>${ietIcon('plus')} Admit Student</button>
          </div>
        </div>

        <div class="table-scroll" style="margin-top:20px">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Full Legal Name</th>
                <th>Institutional Email</th>
                <th>Category</th>
                <th>Admitted Date</th>
                <th>Account Status</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${students.length ? students.map(st => `
                <tr>
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                  <td>
                    <strong>${esc(st.legal_name)}</strong>
                    ${st.minor_info ? `<br><span class="badge" style="font-size:10px;margin-top:2px;background:rgba(0,113,227,0.1);color:var(--accent,#0071e3)">Minor: ${esc(st.minor_info.track_title || st.minor_info.track_code || '')} (S${st.minor_info.current_minor_semester} · ${esc(st.minor_info.offering_dept_code || '')})</span>` : ''}
                  </td>
                  <td>${esc(st.email || '—')}</td>
                  <td>${esc(st.category_name || 'Regular')}</td>
                  <td style="font-variant-numeric:tabular-nums">${esc(st.admitted_on || '—')}</td>
                  <td>
                    ${st.account_status === 'ACTIVE' ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}
                  </td>
                  <td style="text-align:right">
                    <div class="action-group" style="justify-content:flex-end;margin:0">
                      <button class="btn secondary small" data-edit-student="${st.student_id}" data-name="${esc(st.legal_name)}" data-reg="${esc(st.register_number)}" data-email="${esc(st.email || '')}" data-category="${esc(st.category_name || 'REGULAR')}" data-status="${st.account_status || 'ACTIVE'}" type="button">Edit</button>
                      <button class="btn secondary small" data-reset-student-pwd="${st.student_id}" data-name="${esc(st.legal_name)}" data-reg="${esc(st.register_number)}" type="button">Set Password</button>
                      <button class="btn danger small" data-revoke-student="${st.student_id}" data-name="${esc(st.legal_name)}" data-reg="${esc(st.register_number)}" type="button">Revoke</button>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="7">${empty('No students admitted yet in this class group.')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  // Sub-Tab 2: Class Submissions
  function renderClassSubmissionsSubTab(tutorClass) {
    if (facultyState.classSubmissionsError) {
      return `<div class="span-12">${errorCard(facultyState.classSubmissionsError, "window.__retryFaculty('classSubmissions')")}</div>`;
    }
    const data = facultyState.classSubmissionsData;
    if (!data && !facultyState.classSubmissionsLoading) {
      fetchClassSubmissions();
      return `<div class="span-12">${loadingCard('Loading mapped subjects checklist…')}</div>`;
    }
    if (!data || facultyState.classSubmissionsLoading) {
      return `<div class="span-12">${loadingCard('Loading mapped subjects checklist…')}</div>`;
    }

    const items = data?.items || [];
    const latestPkg = data?.latestPackage;
    const allVerified = items.length > 0 && items.every(s => ['VERIFIED_BY_TUTOR', 'FINAL_LOCKED'].includes(s.overallStatus));

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title">Subject Submissions &amp; Verification Checklist</h2>
            <p class="sub">Verify attendance sessions and internal marks from faculty before packaging for HoD approval.</p>
          </div>
          <div>
            ${renderStatusBadge(latestPkg?.status || 'DRAFT')}
          </div>
        </div>

        <div class="table-scroll" style="margin-top:20px">
          <table>
            <thead>
              <tr>
                <th>Subject Code &amp; Title</th>
                <th>Assigned Faculty</th>
                <th>Attendance Status</th>
                <th>Internal Marks Status</th>
                <th>Overall Status</th>
                <th style="text-align:right">Tutor Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items.length ? items.map(s => `
                <tr>
                  <td>
                    <strong>${esc(s.subject_code)}</strong> — ${esc(s.subject_title)}
                    <br><small style="color:var(--muted)">${s.credits} Credits</small>
                  </td>
                  <td>
                    ${esc(s.faculty_name || 'Unassigned')}
                    <br><small style="color:var(--muted)">${esc(s.faculty_dept || '')} ${s.faculty_employee_no ? `· ${esc(s.faculty_employee_no)}` : ''}</small>
                  </td>
                  <td>
                    ${renderStatusBadge(s.attendance_status)}
                    <br><small style="color:var(--muted)">${s.attendance_sessions_count || 0} sessions held</small>
                  </td>
                  <td>
                    ${renderStatusBadge(s.marks_status)}
                    <br><small style="color:var(--muted)">${s.marks_scored_count || 0} students scored</small>
                  </td>
                  <td>
                    ${renderOverallStatusPill(s.overallStatus)}
                  </td>
                  <td style="text-align:right">
                    <div class="actions" style="justify-content:flex-end">
                      ${s.attendance_batch_id || s.marks_batch_id ? `
                        <button class="btn secondary small" data-inspect-batch="${s.attendance_batch_id || s.marks_batch_id}" data-title="${esc(s.subject_code)} ${esc(s.subject_title)}" type="button">Inspect</button>
                      ` : ''}
                      ${['SUBMITTED_TO_TUTOR', 'DRAFT'].includes(s.attendance_status) || ['SUBMITTED_TO_TUTOR', 'DRAFT'].includes(s.marks_status) ? `
                        <button class="btn ok small" data-verify-batch="${s.attendance_batch_id || s.marks_batch_id}" type="button">Verify</button>
                        <button class="btn bad small" data-return-batch="${s.attendance_batch_id || s.marks_batch_id}" data-title="${esc(s.subject_code)}" type="button">Return</button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="6">${empty('No subjects mapped to this class group.')}</td></tr>`}
            </tbody>
          </table>
        </div>

        <div style="margin-top:28px;padding:20px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <strong>Submit Complete Class Package to HoD</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">
              Requires verified attendance and internal marks for all ${items.length} mapped subjects in this semester.
            </p>
          </div>
          <div>
            ${latestPkg && latestPkg.status === 'SUBMITTED_TO_HOD' ? `
              <div class="action-group">
                <button class="btn secondary" disabled type="button">${ietIcon('lock')} Complete Package Submitted to HoD</button>
                <button class="btn danger small" id="withdrawClassPackageBtn" type="button">${ietIcon('refresh')} Withdraw Package</button>
              </div>
            ` : (latestPkg && latestPkg.status === 'APPROVED' ? `
              <button class="btn secondary" disabled type="button">${ietIcon('lock')} Final &amp; Approved by HoD</button>
            ` : `
              <button class="btn" id="submitCompletePackageBtn" ${allVerified ? '' : 'disabled'} type="button">
                Submit Complete Class Package to HoD
              </button>
            `)}
          </div>
        </div>
      </section>
    `;
  }

  function renderOverallStatusPill(status) {
    if (status === 'FINAL_LOCKED') return '<span class="badge ok">Final &amp; Locked</span>';
    if (status === 'IN_HOD_PACKAGE') return '<span class="badge warn">In HoD Package</span>';
    if (status === 'VERIFIED_BY_TUTOR') return '<span class="badge ok">Verified by Tutor</span>';
    if (status === 'RETURNED') return '<span class="badge bad">Returned</span>';
    if (status === 'SUBMITTED_TO_TUTOR') return '<span class="badge warn">Submitted to Tutor</span>';
    return '<span class="badge">Draft</span>';
  }

  // Sub-Tab 3: Progression (Strict HoD Gate)
  function renderClassProgressionSubTab(tutorClass) {
    if (facultyState.classProgressionError) {
      return `<div class="span-12">${errorCard(facultyState.classProgressionError, "window.__retryFaculty('classProgression')")}</div>`;
    }
    const data = facultyState.classProgressionData;
    if (!data && !facultyState.classProgressionLoading) {
      fetchClassProgression();
      return `<div class="span-12">${loadingCard('Checking progression permissions…')}</div>`;
    }
    if (!data || facultyState.classProgressionLoading) {
      return `<div class="span-12">${loadingCard('Checking progression permissions…')}</div>`;
    }

    const isLocked = data?.isLocked;
    const batch = data?.batch;
    const students = data?.students || [];
    const history = data?.history || [];
    const currentSem = batch?.current_semester || tutorClass.semester_no;
    const isS8 = currentSem >= 8;
    const nextSem = isS8 ? 'Graduation' : currentSem + 1;

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">Semester Progression Workspace</h2>
            <p class="sub" style="margin:4px 0 0">Assigned Class Tutor drives cohort advancement semester-by-semester under HoD Progression permissions.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${batch?.batch_code || tutorClass.batch_code ? `<span class="badge ok">${esc(batch?.batch_code || tutorClass.batch_code)}</span>` : ''}
            <span class="badge" style="background:var(--bg-subtle, rgba(0,0,0,0.06))">${esc(batch?.admission_academic_year || tutorClass.admission_academic_year || tutorClass.academic_year)} Cohort</span>
            <span class="badge ok">S${currentSem} Active</span>
          </div>
        </div>

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:20px;border-color:rgba(255,149,0,.32);background:rgba(255,149,0,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('lock')}</span>
              <div>
                <strong>Progression Submissions Locked by Department Head</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#9a5b00">Your Department Head has locked semester progression requests for ${esc(tutorClass.class_name)}. Progression requests cannot be submitted until unlocked in HoD Portal.</p>
              </div>
            </div>
            <span class="badge warn">Locked</span>
          </div>
        ` : `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:20px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">${ietIcon('check-circle')}</span>
              <div>
                <strong>Progression Submissions Enabled by Department Head</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#167d32">Department Head has unlocked progression for this class group. You may advance the entire cohort or submit individual requests.</p>
              </div>
            </div>
            <span class="badge ok">Unlocked</span>
          </div>

          <div style="background:rgba(52,199,89,.08);border:1px solid rgba(52,199,89,.28);border-radius:14px;padding:18px 20px;margin-bottom:24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
            <div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
                <strong style="font-size:15px">Cohort Upgradation: ${esc(batch?.batch_code || tutorClass.batch_code || tutorClass.class_name)}</strong>
                <span class="badge ok">Current: S${currentSem}</span>
                <span class="badge" style="background:var(--primary);color:#fff">Target: ${isS8 ? 'Graduated' : `S${nextSem}`}</span>
              </div>
              <p style="margin:0;font-size:13px;color:var(--text-secondary)">
                Advance all eligible students in this class group to ${isS8 ? 'Graduated status' : `Semester S${nextSem}`}. Promoted students are enrolled in S${nextSem} and Admin Portal's Academic Year directory is updated live.
              </p>
            </div>
            <button class="btn" type="button" id="btnOpenUpgradeCohortModal" style="background:#167d32;color:#fff;font-weight:600;padding:10px 18px">
              ${ietIcon('trending-up')} ${isS8 ? 'Graduate Class Cohort' : `Upgrade Cohort to Semester S${nextSem}`} (${students.length} Students)
            </button>
          </div>

          <form id="submitProgressionForm" class="form" style="margin-bottom:24px;padding:20px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle)">
            <h3 style="margin:0 0 12px;font-size:15px;font-weight:700">Submit Individual Student Progression Request</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:14px">
              <div class="field">
                <label for="progStudent">Select Student</label>
                <select id="progStudent" name="enrollmentId" required>
                  ${students.map(st => `<option value="${st.enrollment_id}">${esc(st.register_number)} · ${esc(st.legal_name)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="progTarget">Target Next Semester</label>
                <select id="progTarget" name="targetSemesterId" required>
                  <option value="${tutorClass.semester_no + 1}">Semester ${tutorClass.semester_no + 1}</option>
                </select>
              </div>
            </div>
            <div class="field" style="margin-bottom:14px">
              <label for="progReason">Progression Justification / Reason</label>
              <textarea id="progReason" name="reason" minlength="4" required placeholder="Completed semester requirements and attendance criteria."></textarea>
            </div>
            <button class="btn" type="submit" id="submitProgressionBtn">Submit Progression Request to HoD</button>
          </form>
        `}

        <h3 style="margin:24px 0 12px;font-size:16px;font-weight:750">Class Student Roster &amp; Eligibility</h3>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Student Name</th>
                <th>Current Semester</th>
                <th>Target Semester</th>
                <th>Progression Status</th>
              </tr>
            </thead>
            <tbody>
              ${students.map(st => `
                <tr>
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                  <td>${esc(st.legal_name)}</td>
                  <td>Semester ${st.current_semester}</td>
                  <td>Semester ${st.target_semester_no}</td>
                  <td>${renderStatusBadge(st.progression_status || 'PENDING_ELIGIBILITY')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <h3 style="margin:28px 0 12px;font-size:16px;font-weight:750">Progression Request History</h3>
        <div class="list">
          ${history.length ? history.map(h => `
            <div class="row">
              <div class="row-main">
                <strong style="font-variant-numeric:tabular-nums">${esc(h.register_number)} · ${esc(h.legal_name)}</strong>
                <small>Semester ${h.from_semester} → ${h.target_semester} · ${esc(h.reason)}</small>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                ${renderStatusBadge(h.status)}
                ${h.status === 'PENDING' ? `
                  <button class="btn danger small" data-withdraw-progression="${h.id}" type="button">Withdraw</button>
                ` : ''}
              </div>
            </div>
          `).join('') : empty('No progression requests submitted yet.')}
        </div>
      </section>
    `;
  }

  // Sub-Tab 4: Activity Attendance (Strictly Separated Dedicated Table)
  function renderClassActivitySubTab(tutorClass) {
    if (facultyState.classActivityError) {
      return `<div class="span-12">${errorCard(facultyState.classActivityError, "window.__retryFaculty('classActivity')")}</div>`;
    }
    const data = facultyState.classActivityData;
    if (!data && !facultyState.classActivityLoading) {
      fetchClassActivity();
      return `<div class="span-12">${loadingCard('Loading activity attendance…')}</div>`;
    }
    if (!data || facultyState.classActivityLoading) {
      return `<div class="span-12">${loadingCard('Loading activity attendance…')}</div>`;
    }

    const sessions = data?.sessions || [];
    const students = data?.students || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title">Additional Activity Attendance Workspace</h2>
            <p class="sub">Track duty leaves, NSS, sports, and union work hours in dedicated isolated records.</p>
          </div>
          <button class="btn small" id="openAddActivityModalBtn" type="button">+ Add Activity Attendance</button>
        </div>

        <div class="alert-banner" style="margin-top:16px;margin-bottom:20px;border-color:rgba(0,122,255,.24);background:rgba(0,122,255,.06)">
          <div class="alert-banner-content">
            <span class="alert-banner-icon" aria-hidden="true">${ietIcon('info')}</span>
            <div>
              <strong>Strict Governance Separation</strong>
              <p style="margin:2px 0 0;font-size:13px;color:#0066cc">Activity hours are tracked independently in a dedicated audit table and are never blended into official regular classroom attendance without a published institution policy version.</p>
            </div>
          </div>
          <span class="badge ok">Isolated Record</span>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px">
          <div>
            <h3 style="margin:0 0 12px;font-size:15px;font-weight:700">Activity Attendance Sessions (${sessions.length})</h3>
            <div class="list" style="max-height:360px;overflow-y:auto">
              ${sessions.length ? sessions.map(s => `
                <div class="row">
                  <div class="row-main">
                    <strong style="font-variant-numeric:tabular-nums">${esc(s.activity_name)} · ${esc(s.session_date)}</strong>
                    <small>${s.duration_minutes} minutes · ${s.present_count} students attended</small>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px">
                    <span class="badge ok">${esc(s.status)}</span>
                    <div class="action-group" style="margin:0">
                      <button class="btn secondary small" data-edit-activity="${s.id}" data-name="${esc(s.activity_name)}" data-date="${esc(s.session_date)}" data-minutes="${s.duration_minutes}" type="button">Edit</button>
                      <button class="btn danger small" data-delete-activity="${s.id}" data-name="${esc(s.activity_name)}" type="button">Revoke</button>
                    </div>
                  </div>
                </div>
              `).join('') : empty('No activity attendance sessions recorded yet.')}
            </div>
          </div>

          <div>
            <h3 style="margin:0 0 12px;font-size:15px;font-weight:700">Student Activity Hours Summary</h3>
            <div class="table-scroll" style="max-height:360px">
              <table>
                <thead>
                  <tr>
                    <th>Register No</th>
                    <th>Student Name</th>
                    <th style="text-align:right">Activity Minutes</th>
                    <th style="text-align:right">Activity Hours</th>
                  </tr>
                </thead>
                <tbody>
                  ${students.map(st => `
                    <tr>
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums">${st.total_activity_minutes}m</td>
                      <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums">
                        ${Math.round((st.total_activity_minutes / 60) * 10) / 10}h
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // Sub-Tab 5: Class Security & Audit
  function renderClassSecuritySubTab(tutorClass) {
    if (facultyState.classStudentsError || facultyState.classAuditError) {
      return `<div class="span-12">${errorCard(facultyState.classStudentsError || facultyState.classAuditError, "window.__retryFaculty('classAudit')")}</div>`;
    }
    const data = facultyState.classStudentsData;
    const auditData = facultyState.classAuditData;
    if (!data && !facultyState.classStudentsLoading) fetchClassStudents();
    if (!auditData && !facultyState.classAuditLoading) fetchClassAudit();
    if ((!data && facultyState.classStudentsLoading) || (!auditData && facultyState.classAuditLoading)) {
      return `<div class="span-12">${loadingCard('Loading class security & credentials…')}</div>`;
    }

    const students = data?.items || [];
    const auditEvents = auditData?.items || [];

    return `
      <section class="card span-12">
        <h2 class="section-title">Class Student Account Security &amp; Credentials</h2>
        <p class="sub">Manage student credentials, issue temporary one-time password resets, and audit class security events.</p>

        <div class="table-scroll" style="margin-top:16px;max-height:340px">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Student Name</th>
                <th>Account Status</th>
                <th>Password Reset State</th>
                <th style="text-align:right">Security Actions</th>
              </tr>
            </thead>
            <tbody>
              ${students.map(st => `
                <tr>
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                  <td>${esc(st.legal_name)}</td>
                  <td>${st.account_status === 'ACTIVE' ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}</td>
                  <td>${st.must_change_password ? '<span class="badge warn">Change Required</span>' : '<span class="badge ok">Normal</span>'}</td>
                  <td style="text-align:right">
                    <div class="actions" style="justify-content:flex-end">
                      <button class="btn secondary small" data-reset-student-pwd="${st.student_id}" data-name="${esc(st.legal_name)}" data-reg="${esc(st.register_number)}" type="button">Set Password</button>
                      <button class="btn secondary small" data-toggle-student-status="${st.student_id}" data-status="${st.account_status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'}" type="button">
                        ${st.account_status === 'ACTIVE' ? 'Disable' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card span-7">
        <h2 class="section-title">Recent Class Audit Activity Feed</h2>
        <p class="sub">Audited admissions, progression, and submission actions for ${esc(tutorClass.class_name)}.</p>
        <div class="list" style="margin-top:16px;max-height:360px;overflow-y:auto">
          ${auditEvents.length ? auditEvents.map(a => `
            <div class="row">
              <div class="row-main">
                <strong>${esc(a.action)} · ${esc(a.entity_type)} #${a.entity_id}</strong>
                <small>${esc(a.reason || 'Operational action')} · By ${esc(a.actor_name || 'System')} · ${esc(a.created_at)}</small>
              </div>
            </div>
          `).join('') : empty('No class audit events recorded yet.')}
        </div>
      </section>

      <section class="card span-5">
        <h2 class="section-title">Class Tutor Governance Card</h2>
        <div class="sub" style="display:flex;flex-direction:column;gap:12px;margin-top:12px">
          <p><strong>1. Strict Department Boundaries:</strong> All tutor actions are confined strictly to ${esc(tutorClass.class_name)}. Cross-class access is blocked.</p>
          <p><strong>2. Complete Package Verification:</strong> Tutors cannot submit an incomplete class package to the HoD; every active subject requires verified attendance and marks.</p>
          <p><strong>3. Student Credential Privacy:</strong> Temporary passwords generated during admission or reset must be delivered securely to the student.</p>
        </div>
      </section>
    `;
  }

  // --------------------------------------------------------------------------
  // MODALS & DRAWERS
  // --------------------------------------------------------------------------

  function renderSyllabusModal() {
    if (!facultyState.syllabusModalOpen || !facultyState.syllabusData) return '';
    const s = facultyState.syllabusData;
    const json = s.syllabus || {};

    return `
      <dialog class="modal-sheet" id="syllabusModal" open aria-labelledby="syllabusModalTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="syllabusModalTitle">${ietIcon('book-open')} Syllabus — ${esc(s.subjectCode)}</h2>
              <p>${esc(s.subjectTitle)} · ${s.credits} Credits · Max Internal: ${s.internalMaxMarks} pts</p>
            </div>
            <button class="btn secondary" id="closeSyllabusModalBtn" type="button">Close</button>
          </div>
          <div style="margin-top:20px;display:flex;flex-direction:column;gap:16px">
            <div>
              <strong>Course Objectives</strong>
              <p style="margin:4px 0 0;font-size:14px;color:var(--muted)">${esc(json.objectives || 'To provide foundational principles and practical problem solving skills.')}</p>
            </div>
            <div>
              <strong>Modules Breakdown</strong>
              <div class="list" style="margin-top:8px">
                ${(json.modules || ['Module 1: Fundamental Concepts', 'Module 2: Core Analysis & Methods', 'Module 3: Advanced Topics', 'Module 4: Applications & Synthesis']).map((m, i) => `
                  <div class="row">
                    <div class="row-main">
                      <strong>Module ${i + 1}</strong>
                      <small>${esc(m)}</small>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </dialog>
    `;
  }

  function renderClassModals() {
    let modals = '';

    // Admit Student Modal
    if (facultyState.admitModalOpen) {
      modals += `
        <dialog class="modal-sheet" id="admitStudentModal" open aria-labelledby="admitStudentTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="admitStudentTitle">+ Admit Student</h2>
                <p>Add an enrolled student to this class group. Default login credentials will be generated.</p>
              </div>
              <button class="btn secondary" id="closeAdmitModalBtn" type="button">Close</button>
            </div>
            <form id="admitStudentForm" class="form" style="margin-top:20px">
              <div class="field">
                <label for="admitReg">Register Number</label>
                <input id="admitReg" name="registerNumber" required placeholder="IET26CSE050" maxlength="40">
              </div>
              <div class="field">
                <label for="admitName">Full Legal Name</label>
                <input id="admitName" name="legalName" required minlength="3" maxlength="160" placeholder="Anjali Krishna">
              </div>
              <div class="field">
                <label for="admitEmail">Email (Optional)</label>
                <input id="admitEmail" name="email" type="email" placeholder="ietstudent@uoc.ac.in">
              </div>
              <p class="helper" style="margin-top:10px">Default password is automatically set to: <code>password</code></p>
              <button class="btn" type="submit" id="submitAdmitStudentBtn">Complete Admission</button>
            </form>
          </div>
        </dialog>
      `;
    }

    // Upgrade Cohort Modal
    if (facultyState.upgradeCohortModalOpen) {
      const data = facultyState.classProgressionData;
      const batch = data?.batch;
      const students = data?.students || [];
      const currentSem = batch?.current_semester || tutorClass.semester_no;
      const isS8 = currentSem >= 8;
      const nextSem = isS8 ? 'Graduation' : currentSem + 1;

      modals += `
        <dialog class="modal-sheet" id="upgradeCohortModal" open aria-labelledby="upgradeCohortTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="upgradeCohortTitle">${isS8 ? 'Graduate Class Cohort' : `Upgrade Cohort to Semester S${nextSem}`}</h2>
                <p>${esc(batch?.batch_code || tutorClass.batch_code || tutorClass.class_name)} · Admission: ${esc(batch?.admission_academic_year || tutorClass.admission_academic_year || tutorClass.academic_year)}</p>
              </div>
              <button class="btn secondary" id="closeUpgradeCohortModalBtn" type="button">Close</button>
            </div>

            <form id="upgradeCohortForm" class="form" style="margin-top:20px;display:flex;flex-direction:column;gap:16px">
              <div style="background:var(--bg-subtle, rgba(0,0,0,0.03));border:1px solid var(--line-muted);border-radius:12px;padding:14px">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                  <strong>Semester Transition</strong>
                  <div>
                    <span class="badge ok">Current: S${currentSem}</span>
                    <span style="margin:0 6px;display:inline-flex;align-items:center">${ietIcon('arrow-right', 'iet-icon-xs')}</span>
                    <span class="badge" style="background:var(--primary);color:#fff">Target: ${isS8 ? 'Graduated' : `S${nextSem}`}</span>
                  </div>
                </div>
                <p style="margin:0;font-size:13px;color:var(--text-secondary)">
                  ${isS8 ? 'Cohort has completed S8. Students will complete their final semester and the batch status will be updated to GRADUATED.' : `All selected students will complete Semester ${currentSem} and be enrolled in the Semester ${nextSem} class group. Class Tutor assignment advances with the cohort.`}
                </p>
              </div>

              <div>
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                  <label style="font-weight:700;font-size:13px">Student Promotion Roster (${students.length} Total)</label>
                  <small class="helper">Uncheck any detained students</small>
                </div>
                <div style="max-height:220px;overflow-y:auto;border:1px solid var(--line-muted);border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:6px">
                  ${students.length ? students.map(st => `
                    <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line-subtle, rgba(0,0,0,0.04));cursor:pointer">
                      <div style="display:flex;align-items:center;gap:10px">
                        <input type="checkbox" name="promoteStudent" value="${st.enrollment_id}" checked>
                        <span style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</span>
                        <span>${esc(st.legal_name)}</span>
                      </div>
                      <span class="badge ok" style="font-size:10px">Promote to S${nextSem}</span>
                    </label>
                  `).join('') : '<p class="helper">No active students enrolled in this class group.</p>'}
                </div>
              </div>

              <div class="field">
                <label for="upgradeCohortReason">Progression Note / Reason *</label>
                <textarea id="upgradeCohortReason" name="reason" required minlength="4" placeholder="Completed semester course requirements and internal assessments.">Completed Semester ${currentSem} curricular requirements and verified attendance criteria.</textarea>
              </div>

              <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:10px">
                <button class="btn secondary" type="button" id="cancelUpgradeCohortBtn">Cancel</button>
                <button class="btn" type="submit" id="btnConfirmUpgradeCohort" style="background:#167d32;color:#fff">
                  ${isS8 ? 'Confirm Cohort Graduation' : `Confirm Semester S${nextSem} Upgradation`}
                </button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    // Edit Student Modal
    if (facultyState.editStudentModalData) {
      modals += renderEditStudentModal();
    }

    // Set Student Password Modal
    if (facultyState.passwordResetModalData) {
      modals += renderSetPasswordModal();
    }

    // Edit Activity Modal
    if (facultyState.editActivityModalData) {
      modals += renderEditActivityModal();
    }

    // One-Time Credentials Modal
    if (facultyState.oneTimeCredentialsModal) {
      const c = facultyState.oneTimeCredentialsModal;
      modals += `
        <dialog class="modal-sheet" id="credentialsDialog" open aria-labelledby="credentialsTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="credentialsTitle">${ietIcon('key')} Login Credentials Generated</h2>
                <p>Deliver these details securely to the student. They will be required to change their password on first sign-in.</p>
              </div>
              <button class="btn secondary" id="closeCredentialsBtn" type="button">Done</button>
            </div>
            <div style="margin:20px 0;padding:20px;border-radius:14px;background:rgba(0,122,255,.08);border:1px solid rgba(0,122,255,.2)">
              <div style="margin-bottom:12px">
                <span style="font-size:12px;color:var(--muted)">Username / Register No:</span>
                <div style="font-size:18px;font-weight:750;font-variant-numeric:tabular-nums">${esc(c.username)}</div>
              </div>
              <div>
                <span style="font-size:12px;color:var(--muted)">Default Password:</span>
                <div style="font-size:18px;font-weight:750;font-family:monospace;letter-spacing:1px;color:var(--blue-action)">${esc(c.temporaryPassword)}</div>
              </div>
            </div>
            <button class="btn" id="copyCredentialsBtn" type="button" data-creds="${esc(c.username)} / ${esc(c.temporaryPassword)}">
              ${ietIcon('copy')} Copy Sign-In Credentials
            </button>
          </div>
        </dialog>
      `;
    }

    // Inspect Drawer
    if (facultyState.inspectDrawer) {
      const d = facultyState.inspectDrawer;
      modals += `
        <div class="slide-over-backdrop open" id="inspectBackdrop"></div>
        <aside class="slide-over-drawer open" id="inspectDrawerAside" aria-labelledby="drawerTitle">
          <div class="slide-over-header">
            <div>
              <h2 id="drawerTitle">Inspect Record — ${esc(d.title)}</h2>
              <p>Batch #${d.batchId}</p>
            </div>
            <button class="btn secondary small" id="closeInspectDrawerBtn" type="button">Close</button>
          </div>
          <div class="slide-over-body">
            ${d.data?.batch ? `
              <div class="list">
                <div class="row">
                  <div class="row-main">
                    <strong>Batch Kind: ${esc(d.data.batch.record_kind)}</strong>
                    <small>Status: ${esc(d.data.batch.status)} · Faculty: ${esc(d.data.batch.faculty_name)}</small>
                  </div>
                </div>
              </div>
            ` : ''}
            ${d.data?.details?.sessions ? `
              <h3 style="margin:0;font-size:15px;font-weight:700">Attendance Sessions (${d.data.details.sessions.length})</h3>
              <div class="list">
                ${d.data.details.sessions.map(s => `
                  <div class="row">
                    <div class="row-main">
                      <strong style="font-variant-numeric:tabular-nums">${esc(s.session_date)} · Period ${s.period_no} (${s.duration_minutes}m)</strong>
                      <small>${esc(s.topic_covered || 'Standard lecture')}</small>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            ${d.data?.details?.markEntries ? `
              <h3 style="margin:0;font-size:15px;font-weight:700">Student Mark Entries (${d.data.details.markEntries.length})</h3>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Register No</th>
                      <th>Component</th>
                      <th style="text-align:right">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${d.data.details.markEntries.map(m => `
                      <tr>
                        <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(m.register_number)}</td>
                        <td>${esc(m.component_name)}</td>
                        <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums">${m.score} / ${m.max_score}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        </aside>
      `;
    }

    // Return Batch Modal
    if (facultyState.returnModal) {
      const rm = facultyState.returnModal;
      modals += `
        <dialog class="modal-sheet" id="returnBatchDialog" open aria-labelledby="returnBatchTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="returnBatchTitle">Return Subject Record to Faculty</h2>
                <p>${esc(rm.subjectTitle)} · Provide a clear return reason.</p>
              </div>
              <button class="btn secondary" id="closeReturnModalBtn" type="button">Close</button>
            </div>
            <form id="returnBatchForm" class="form" style="margin-top:20px">
              <input type="hidden" name="batchId" value="${rm.batchId}">
              <div class="field">
                <label for="returnReasonInput">Mandatory Return Reason (Min 4 characters)</label>
                <textarea id="returnReasonInput" name="reason" required minlength="4" placeholder="Please correct the session hours recorded on 2026-06-08..."></textarea>
              </div>
              <button class="btn bad" type="submit" id="confirmReturnBatchBtn">Return Record to Faculty</button>
            </form>
          </div>
        </dialog>
      `;
    }

    // Add Activity Attendance Modal
    if (facultyState.activityModalOpen) {
      const students = facultyState.classStudentsData?.items || [];
      modals += `
        <dialog class="modal-sheet" id="addActivityDialog" open aria-labelledby="addActivityTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="addActivityTitle">+ Record Activity Attendance</h2>
                <p>NSS, Sports, Cultural, or Duty Leave. Stored in dedicated isolated table.</p>
              </div>
              <button class="btn secondary" id="closeActivityModalBtn" type="button">Close</button>
            </div>
            <form id="addActivityForm" class="form" style="margin-top:20px">
              <div class="field">
                <label for="actName">Activity Name / Event</label>
                <input id="actName" name="name" required minlength="3" placeholder="NSS Annual Camp / University Sports">
              </div>
              <div class="grid-2" style="gap:16px">
                <div class="field">
                  <label for="actDate">Date</label>
                  <input id="actDate" name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" required>
                </div>
                <div class="field">
                  <label for="actMinutes">Duration (Minutes)</label>
                  <input id="actMinutes" name="minutes" type="number" min="1" max="720" value="120" required>
                </div>
              </div>
              <div class="field">
                <label>Participating Students</label>
                <div style="max-height:200px;overflow-y:auto;padding:8px;border:1px solid var(--line-muted);border-radius:10px">
                  ${students.map(s => `
                    <label class="helper" style="display:block;margin-bottom:6px">
                      <input type="checkbox" name="enrollmentIds" value="${s.enrollment_id}" checked>
                      ${esc(s.register_number)} · ${esc(s.legal_name)}
                    </label>
                  `).join('')}
                </div>
              </div>
              <button class="btn" type="submit" id="saveActivityBtn">Save Activity Attendance</button>
            </form>
          </div>
        </dialog>
      `;
    }

    return modals;
  }

  // Edit Student Profile Modal
  function renderEditStudentModal() {
    const st = facultyState.editStudentModalData;
    if (!st) return '';

    return `
      <dialog class="modal-sheet" id="editStudentDialog" open aria-labelledby="editStudentTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="editStudentTitle">Edit Student Profile</h2>
              <p>Update student legal name, register number, institutional email, category, and status.</p>
            </div>
            <button class="icon-button drawer-close" id="closeEditStudentBtn" type="button" aria-label="Close">×</button>
          </div>
          <form id="editStudentForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
            <input type="hidden" name="studentId" value="${st.studentId}">
            <div class="field">
              <label for="editStudentName">Legal Name *</label>
              <input id="editStudentName" name="legalName" value="${esc(st.legalName || '')}" required minlength="3">
            </div>
            <div class="field">
              <label for="editStudentReg">Register Number *</label>
              <input id="editStudentReg" name="registerNumber" value="${esc(st.registerNumber || '')}" required minlength="3" placeholder="e.g. IET26CSE001">
            </div>
            <div class="field">
              <label for="editStudentEmail">Email (Optional)</label>
              <input id="editStudentEmail" name="email" type="email" value="${esc(st.email || '')}" placeholder="ietstudent@uoc.ac.in">
            </div>
            <div class="grid-2" style="gap:16px">
              <div class="field">
                <label for="editStudentCategory">Admission Category</label>
                <select id="editStudentCategory" name="admissionCategory">
                  <option value="REGULAR" ${st.admissionCategory === 'REGULAR' || !st.admissionCategory ? 'selected' : ''}>Regular</option>
                  <option value="LATERAL" ${st.admissionCategory === 'LATERAL' ? 'selected' : ''}>Lateral Entry</option>
                </select>
              </div>
              <div class="field">
                <label for="editStudentStatus">Account Status</label>
                <select id="editStudentStatus" name="status">
                  <option value="ACTIVE" ${st.status === 'ACTIVE' || !st.status ? 'selected' : ''}>Active</option>
                  <option value="DISABLED" ${st.status === 'DISABLED' ? 'selected' : ''}>Disabled</option>
                </select>
              </div>
            </div>
            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelEditStudentBtn">Cancel</button>
              <button class="btn" type="submit">Save Student Profile</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Set / Reset Student Password Modal (Shared Apple-Standard Standard)
  function renderSetPasswordModal() {
    const data = facultyState.passwordResetModalData;
    if (!data) return '';

    return `
      <dialog class="modal-sheet" id="studentSetPasswordDialog" open aria-labelledby="studentSetPassTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="studentSetPassTitle">Set / Reset Student Password</h2>
              <p>Set a secure custom password for this student account</p>
            </div>
            <button class="icon-button drawer-close" id="closeStudentSetPassBtn" type="button" aria-label="Close">×</button>
          </div>
          <form class="form" id="studentSetPasswordForm" style="display:flex;flex-direction:column;gap:16px">
            <div class="card" style="background:var(--surface-subtle);padding:14px;margin:0">
              <div style="font-size:13px;color:var(--muted);font-weight:600">Target Student</div>
              <div style="font-size:17px;font-weight:750;color:var(--text);margin-top:2px">${esc(data.name || '')}</div>
              <div style="font-size:13px;color:var(--muted)">Register No / Username: <code>${esc(data.username || '')}</code> · Role: <strong>Student</strong></div>
            </div>

            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <label for="inputStudentNewPassword" style="margin:0">New Password *</label>
                <button class="btn secondary small" type="button" id="btnStudentGenStrongPass" style="font-size:11px;padding:3px 8px">
                  ${ietIcon('zap')} Generate Strong Password
                </button>
              </div>
              <div style="position:relative">
                <input id="inputStudentNewPassword" name="password" type="password" required minlength="8" placeholder="Enter custom password (min 8 characters)" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleStudentShowPass" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
            </div>

            <div class="field">
              <label for="inputStudentConfirmPassword">Confirm Password *</label>
              <div style="position:relative">
                <input id="inputStudentConfirmPassword" name="confirmPassword" type="password" required minlength="8" placeholder="Re-enter password to confirm" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleStudentShowConfirm" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
              <small class="helper" id="studentPassMatchHelper">Password must be at least 8 characters.</small>
            </div>

            <div class="field" style="display:flex;align-items:center;gap:10px;margin-top:4px">
              <input type="checkbox" id="checkStudentMustChangePass" name="mustChangePassword" checked style="width:18px;height:18px;margin:0">
              <label for="checkStudentMustChangePass" style="margin:0;font-weight:500;font-size:13px;cursor:pointer">
                Require student to change password on next sign-in
              </label>
            </div>

            <small class="helper" style="color:var(--muted)">
              Setting a new password immediately invalidates all active web sessions for this student.
            </small>

            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelStudentSetPassBtn">Cancel</button>
              <button class="btn" type="submit">Save Password</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Edit Activity Attendance Modal
  function renderEditActivityModal() {
    const act = facultyState.editActivityModalData;
    if (!act) return '';
    const students = facultyState.classStudentsData?.items || [];

    return `
      <dialog class="modal-sheet" id="editActivityDialog" open aria-labelledby="editActivityTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="editActivityTitle">Edit Activity Attendance</h2>
              <p>Update activity details, instruction date, duration, and participating students.</p>
            </div>
            <button class="icon-button drawer-close" id="closeEditActivityBtn" type="button" aria-label="Close">×</button>
          </div>
          <form id="editActivityForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
            <input type="hidden" name="activityId" value="${act.id}">
            <div class="field">
              <label for="editActName">Activity Name / Event *</label>
              <input id="editActName" name="name" value="${esc(act.name || '')}" required minlength="3">
            </div>
            <div class="grid-2" style="gap:16px">
              <div class="field">
                <label for="editActDate">Date *</label>
                <input id="editActDate" name="date" type="date" value="${esc(act.date || '')}" required>
              </div>
              <div class="field">
                <label for="editActMinutes">Duration (Minutes) *</label>
                <input id="editActMinutes" name="minutes" type="number" min="1" max="720" value="${act.minutes || 120}" required>
              </div>
            </div>
            <div class="field">
              <label>Participating Students</label>
              <div style="max-height:200px;overflow-y:auto;padding:8px;border:1px solid var(--line-muted);border-radius:10px">
                ${students.map(s => `
                  <label class="helper" style="display:block;margin-bottom:6px">
                    <input type="checkbox" name="enrollmentIds" value="${s.enrollment_id}" checked>
                    ${esc(s.register_number)} · ${esc(s.legal_name)}
                  </label>
                `).join('')}
              </div>
            </div>
            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelEditActivityBtn">Cancel</button>
              <button class="btn" type="submit">Update Activity Session</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Add Assessment Item Modal
  function renderAddAssessmentModal() {
    if (!facultyState.addAssessmentModalOpen) return '';
    return `
      <dialog class="modal-sheet" id="addAssessmentDialog" open aria-labelledby="addAssessTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="addAssessTitle">Add Assessment Item</h2>
              <p>Configure custom assignment, seminar, case study, or quiz component.</p>
            </div>
            <button class="icon-button drawer-close" id="closeAddAssessBtn" type="button" aria-label="Close">×</button>
          </div>
          <form id="addAssessmentItemForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
            <div class="field">
              <label for="assessItemType">Item Type</label>
              <select id="assessItemType" name="item_type" required>
                <option value="ASSIGNMENT">Offline Assignment</option>
                <option value="SEMINAR">Technical Seminar</option>
                <option value="CASE_STUDY">Case Study</option>
                <option value="QUIZ">Quiz / Mini-Test</option>
                <option value="OTHER">Other Academic Assessment</option>
              </select>
            </div>
            <div class="field">
              <label for="assessTitle">Title</label>
              <input id="assessTitle" name="title" placeholder="e.g. Assignment 3, Research Paper Review" required maxlength="100">
            </div>
            <div class="grid-2" style="gap:16px">
              <div class="field">
                <label for="assessMaxMarks">Max Marks (Max 15)</label>
                <input id="assessMaxMarks" name="max_marks" type="number" min="1" max="15" step="0.5" value="15" required>
              </div>
              <div class="field">
                <label for="assessDueDate">Due Date</label>
                <input id="assessDueDate" name="due_date" type="date">
              </div>
            </div>
            <div class="field">
              <label for="assessDesc">Description / Instructions</label>
              <input id="assessDesc" name="description" placeholder="Optional guidelines" maxlength="200">
            </div>
            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelAddAssessBtn">Cancel</button>
              <button class="btn" type="submit" id="saveAddAssessBtn">Add Item</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Edit Attendance Session Modal for My Teaching (6-Period Timetable Register)
  function renderTeachingModals() {
    let out = '';
    const att = facultyState.editAttendanceModalData;
    if (att) {
      const students = facultyState.attendanceData?.students || [];
      const curStart = att.startPeriod || 1;
      const curEnd = att.endPeriod || curStart;

      out += `
        <dialog class="modal-sheet" id="editAttendanceSessionDialog" open aria-labelledby="editAttTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="editAttTitle">Edit Attendance Session</h2>
                <p>Update session date, period range, and student attendance register.</p>
              </div>
              <button class="icon-button drawer-close" id="closeEditAttBtn" type="button" aria-label="Close">×</button>
            </div>
            <form id="editAttendanceSessionForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
              <input type="hidden" name="sessionId" value="${att.id}">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px">
                <div class="field">
                  <label for="editAttDate">Session Date</label>
                  <input id="editAttDate" name="sessionDate" type="date" value="${esc(att.date || '')}" required>
                </div>
                <div class="field">
                  <label for="editAttStartPeriod">Start Hour</label>
                  <select id="editAttStartPeriod" name="startPeriod" required>
                    ${COLLEGE_PERIODS.map(p => `
                      <option value="${p.period}" ${p.period === curStart ? 'selected' : ''}>
                        ${esc(p.label)} (${esc(p.compactTime)})
                      </option>
                    `).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="editAttEndPeriod">End Hour</label>
                  <select id="editAttEndPeriod" name="endPeriod" required>
                    ${COLLEGE_PERIODS.filter(p => p.period >= curStart).map(p => `
                      <option value="${p.period}" ${p.period === curEnd ? 'selected' : ''}>
                        ${esc(p.label)} (${esc(p.compactTime)})
                      </option>
                    `).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="editAttTopic">Topic Covered</label>
                  <input id="editAttTopic" name="topicCovered" value="${esc(att.topic || '')}" maxlength="200">
                </div>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--line-muted);flex-wrap:wrap">
                <span id="editAttBracketPill" class="bracket-pill">${esc(computePeriodBracketLabel(curStart, curEnd))}</span>
                <div style="display:flex;gap:8px">
                  <button class="btn secondary small" id="editMarkAllPresentBtn" type="button">${ietIcon('check')} Tick All Present</button>
                  <button class="btn secondary small" id="editClearAllBtn" type="button">Clear All (Blank)</button>
                </div>
              </div>

              <div class="table-scroll table-responsive" style="max-height:280px">
                <table class="period-register-table">
                  <thead>
                    <tr>
                      <th class="sticky-reg-col" style="width:110px">Register No</th>
                      <th class="sticky-student-col">Legal Name</th>
                      ${COLLEGE_PERIODS.map(p => {
        const isActive = p.period >= curStart && p.period <= curEnd;
        return `
                          <th class="period-col-header ${isActive ? 'period-col-active' : 'period-col-locked'}">
                            ${esc(p.shortLabel)}
                          </th>
                        `;
      }).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${students.map(st => `
                      <tr>
                        <td class="sticky-reg-col" style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                        <td class="sticky-student-col"><strong class="student-name-text">${esc(st.legal_name)}</strong></td>
                        ${COLLEGE_PERIODS.map(p => {
        const isActive = p.period >= curStart && p.period <= curEnd;
        return `
                            <td class="period-cell ${isActive ? 'active-slot' : 'locked-slot'}">
                              <input
                                type="checkbox"
                                class="period-tick-box ${isActive ? 'edit-active-tick' : ''}"
                                data-edit-enrollment="${st.enrollment_id}"
                                data-edit-period="${p.period}"
                                ${isActive ? 'checked' : 'disabled'}
                              >
                            </td>
                          `;
      }).join('')}
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>

              <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
                <button class="btn secondary" type="button" id="cancelEditAttBtn">Cancel</button>
                <button class="btn" type="submit" id="saveEditAttBtn">Update Attendance Session</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    if (facultyState.unlockModalTarget) {
      out += `
        <dialog class="modal-sheet" id="attendanceUnlockDialog" open aria-labelledby="unlockModalTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="unlockModalTitle">Request Attendance Unlock</h2>
                <p class="sub">Request approval from Department Head to edit a session in a closed month.</p>
              </div>
              <button class="icon-button drawer-close" id="closeUnlockModalBtn" type="button" aria-label="Close">×</button>
            </div>
            <form id="attendanceUnlockForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
              <input type="hidden" name="scope" value="${facultyState.unlockModalTarget.scope}" />
              <input type="hidden" name="sessionId" value="${facultyState.unlockModalTarget.sessionId}" />
              ${facultyState.unlockModalTarget.offeringId ? `<input type="hidden" name="offeringId" value="${facultyState.unlockModalTarget.offeringId}" />` : ''}
              ${facultyState.unlockModalTarget.minorSubjectId ? `<input type="hidden" name="minorSubjectId" value="${facultyState.unlockModalTarget.minorSubjectId}" />` : ''}

              <div class="card span-12" style="background:rgba(0,113,227,0.06);border:1px solid rgba(0,113,227,0.2);padding:12px 16px">
                <strong>Target Session:</strong>
                <p style="margin:2px 0 0;font-size:13px">${esc(facultyState.unlockModalTarget.label)}</p>
                <small style="color:var(--muted)">Approval grants a single 24-hour editing window. The session will automatically re-lock upon saving.</small>
              </div>

              <div class="field">
                <label for="unlockReason">Reason for Unlock Request <span class="req">*</span></label>
                <textarea id="unlockReason" name="reason" rows="3" required minlength="10" placeholder="Provide an administrative reason for amending past attendance records (minimum 10 characters)..." style="width:100%;border-radius:12px;padding:10px"></textarea>
              </div>

              <div class="actions" style="margin-top:8px;justify-content:flex-end;gap:10px">
                <button class="btn secondary" type="button" id="cancelUnlockModalBtn">Cancel</button>
                <button class="btn" type="submit" id="submitUnlockRequestBtn">${ietIcon('send')} Submit Unlock Request</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    if (facultyState.backdatedModalTarget) {
      out += `
        <dialog class="modal-sheet" id="backdatedEntryDialog" open aria-labelledby="backdatedModalTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="backdatedModalTitle">Request Backdated Attendance Entry</h2>
                <p class="sub">Request approval from Department Head to record attendance for a date in a closed past month.</p>
              </div>
              <button class="icon-button drawer-close" id="closeBackdatedModalBtn" type="button" aria-label="Close">×</button>
            </div>
            <form id="backdatedEntryForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
              <input type="hidden" name="scope" value="${facultyState.backdatedModalTarget.scope}" />
              ${facultyState.backdatedModalTarget.offeringId ? `<input type="hidden" name="offeringId" value="${facultyState.backdatedModalTarget.offeringId}" />` : ''}
              ${facultyState.backdatedModalTarget.minorSubjectId ? `<input type="hidden" name="minorSubjectId" value="${facultyState.backdatedModalTarget.minorSubjectId}" />` : ''}

              <div class="card span-12" style="background:rgba(0,113,227,0.06);border:1px solid rgba(0,113,227,0.2);padding:12px 16px">
                <strong>Target Subject:</strong>
                <p style="margin:2px 0 0;font-size:13px">${esc(facultyState.backdatedModalTarget.offeringTitle)}</p>
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px">
                <div class="field">
                  <label for="backdatedTargetDate">Target Date (Closed Month) <span class="req">*</span></label>
                  <input type="date" id="backdatedTargetDate" name="targetDate" required />
                </div>
                ${facultyState.backdatedModalTarget.scope === 'regular' ? `
                  <div class="field">
                    <label for="backdatedStartHour">Start Hour <span class="req">*</span></label>
                    <select id="backdatedStartHour" name="targetStartHour" required>
                      ${COLLEGE_PERIODS.map(p => `<option value="${p.period}">${esc(p.label)} (${esc(p.compactTime)})</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label for="backdatedEndHour">End Hour <span class="req">*</span></label>
                    <select id="backdatedEndHour" name="targetEndHour" required>
                      ${COLLEGE_PERIODS.map(p => `<option value="${p.period}">${esc(p.label)} (${esc(p.compactTime)})</option>`).join('')}
                    </select>
                  </div>
                ` : `
                  <div class="field">
                    <label for="backdatedHoursCount">Extra Hours Count (1–3 hrs) <span class="req">*</span></label>
                    <select id="backdatedHoursCount" name="targetHoursCount" required>
                      <option value="1">1 Hour</option>
                      <option value="2">2 Hours</option>
                      <option value="3">3 Hours</option>
                    </select>
                  </div>
                `}
              </div>

              <div class="field">
                <label for="backdatedReason">Reason for Backdated Entry <span class="req">*</span></label>
                <textarea id="backdatedReason" name="reason" rows="3" required minlength="10" placeholder="State why attendance was not recorded during the open monthly window (minimum 10 characters)..." style="width:100%;border-radius:12px;padding:10px"></textarea>
              </div>

              <div class="actions" style="margin-top:8px;justify-content:flex-end;gap:10px">
                <button class="btn secondary" type="button" id="cancelBackdatedModalBtn">Cancel</button>
                <button class="btn" type="submit" id="submitBackdatedRequestBtn">${ietIcon('send')} Submit Backdated Request</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    return out;
  }

  // --------------------------------------------------------------------------
  // EVENT WIRING
  // --------------------------------------------------------------------------
  function wireEvents() {
    // Subject selector change
    const subSelect = document.getElementById('subjectSelect');
    if (subSelect) {
      subSelect.onchange = e => {
        facultyState.activeSubjectOfferingId = String(e.target.value).startsWith('minor_') ? e.target.value : Number(e.target.value);
        if (facultyState.teachingSubTab === 'attendance') fetchAttendance();
        else if (facultyState.teachingSubTab === 'assignment') fetchAssignments();
        else if (facultyState.teachingSubTab === 'series') fetchSeries();
        else if (facultyState.teachingSubTab === 'calculation') fetchCalculation();
        render();
      };
    }

    // Minor Attendance select / deselect all
    const selAllMinor = document.getElementById('selectAllMinorAttBtn');
    const deselAllMinor = document.getElementById('deselectAllMinorAttBtn');
    if (selAllMinor) {
      selAllMinor.onclick = () => {
        document.querySelectorAll('.minor-att-cb').forEach(cb => { cb.checked = true; });
      };
    }
    if (deselAllMinor) {
      deselAllMinor.onclick = () => {
        document.querySelectorAll('.minor-att-cb').forEach(cb => { cb.checked = false; });
      };
    }

    // Minor Attendance Session Form Submit
    const saveMinorAttForm = document.getElementById('saveMinorAttendanceForm');
    if (saveMinorAttForm) {
      saveMinorAttForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = document.getElementById('saveMinorAttBtn');
        const minorSubjectId = Number(f.minorSubjectId.value);
        const sessionDate = f.sessionDate.value;
        const hoursCount = Number(f.hoursCount.value);
        const slotLabel = f.slotLabel.value.trim();
        const topic = f.topic.value.trim();
        const isEditing = facultyState.editingMinorSession && facultyState.editingMinorSession.scope === 'minor';

        const entries = [];
        document.querySelectorAll('.minor-att-cb').forEach(cb => {
          const name = cb.name; // present_123
          const enrollmentId = Number(name.replace('present_', ''));
          entries.push({
            enrollmentId,
            present: cb.checked ? 1 : 0
          });
        });

        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        try {
          if (isEditing) {
            await api(`/api/minor/attendance-sessions/${facultyState.editingMinorSession.id}`, {
              method: 'PUT',
              body: JSON.stringify({
                sessionDate,
                hoursCount,
                slotLabel,
                topic,
                entries
              })
            });
            facultyState.editingMinorSession = null;
            toast('Minor extra-hours attendance updated successfully.');
          } else {
            const res = await api(`/api/minor/subjects/${minorSubjectId}/attendance`, {
              method: 'POST',
              body: JSON.stringify({
                sessionDate,
                hoursCount,
                slotLabel,
                topic,
                entries
              })
            });
            toast(res.message || 'Extra-hours attendance saved.');
          }
          await fetchAttendance(true);
        } catch (err) {
          toast(err.message, true);
          if (btn) { btn.disabled = false; btn.textContent = isEditing ? 'Update Extra-Hours Attendance Session' : 'Save Extra-Hours Attendance Session'; }
        }
      };
    }

    // Minor Edit & Cancel buttons
    document.querySelectorAll('[data-edit-minor-att-session]').forEach(b => {
      b.onclick = () => {
        const sessId = Number(b.dataset.editMinorAttSession);
        const sess = facultyState.minorAttendanceData?.sessions?.find(s => s.id === sessId);
        if (!sess) return;
        facultyState.editingMinorSession = {
          id: sess.id,
          scope: 'minor',
          date: sess.session_date,
          hoursCount: sess.hours_count,
          slotLabel: sess.slot_label,
          topic: sess.topic,
          entries: sess.entries || [],
          isUnlocked: sess.lock_state === 'unlocked_by_approver'
        };
        render();
        document.getElementById('minorAttendanceRegisterCard')?.scrollIntoView({ behavior: 'smooth' });
      };
    });

    const cancelMinorEdit = document.getElementById('cancelEditingMinorSessionBtn');
    if (cancelMinorEdit) cancelMinorEdit.onclick = () => { facultyState.editingMinorSession = null; render(); };
    const cancelMinorEdit2 = document.getElementById('cancelEditingMinorSessionBtn2');
    if (cancelMinorEdit2) cancelMinorEdit2.onclick = () => { facultyState.editingMinorSession = null; render(); };

    // Minor Delete button
    document.querySelectorAll('[data-delete-minor-att-session]').forEach(b => {
      b.onclick = async () => {
        const sessId = Number(b.dataset.deleteMinorAttSession);
        if (!confirm('Revoke / delete this Minor extra-hours session?')) return;
        try {
          await api(`/api/minor/attendance-sessions/${sessId}`, { method: 'DELETE' });
          toast('Minor attendance session deleted.');
          await fetchAttendance(true);
        } catch (e) { toast(e.message, true); }
      };
    });

    // Minor Request Backdated Entry button
    const openMinorBackdatedBtn = document.getElementById('openMinorBackdatedRequestBtn');
    if (openMinorBackdatedBtn) {
      openMinorBackdatedBtn.onclick = () => {
        const curr = getCurrentOffer();
        const minorSubId = curr.minor_subject_id || Number(String(curr.offering_id).replace('minor_', ''));
        facultyState.backdatedModalTarget = {
          scope: 'minor',
          minorSubjectId: minorSubId,
          offeringTitle: `Minor: ${curr.track_title || 'Track'} - S${curr.semester_no || curr.semester || 1}`
        };
        render();
      };
    }

    // Minor Use Approved Backdated Entry
    document.querySelectorAll('[data-use-backdated-minor]').forEach(b => {
      b.onclick = () => {
        facultyState.minorAttSelectedDate = b.dataset.date;
        render();
        toast(`Loaded approved backdated date: ${b.dataset.date}`);
      };
    });

    // Minor Open Unlock Modal
    document.querySelectorAll('[data-open-minor-unlock-modal]').forEach(b => {
      b.onclick = () => {
        const curr = getCurrentOffer();
        const minorSubId = curr.minor_subject_id || Number(String(curr.offering_id).replace('minor_', ''));
        facultyState.unlockModalTarget = {
          scope: 'minor',
          sessionId: Number(b.dataset.openMinorUnlockModal),
          sessionDate: b.dataset.date,
          label: `Minor: ${curr.track_title || 'Track'} · ${b.dataset.date} (${b.dataset.hours}h)`,
          minorSubjectId: minorSubId
        };
        render();
      };
    });

    // Minor Marks live recalculation & form submit
    document.querySelectorAll('.minor-mark-input').forEach(inp => {
      inp.oninput = () => {
        const enrId = inp.dataset.enr;
        const reg = Number(inp.dataset.reg || 0);
        const f = document.getElementById('saveMinorMarksForm');
        if (!f) return;
        const isPrac = f.minorSubjectType?.value === 'lab' || f.minorSubjectType?.value === 'project';
        const v1 = Number((isPrac ? f[`practical_${enrId}`]?.value : f[`assignment_${enrId}`]?.value) || 0);
        const v2 = Number((isPrac ? f[`internal_exam_${enrId}`]?.value : f[`series_${enrId}`]?.value) || 0);
        const cell = document.getElementById(`minorTotal_${enrId}`);
        if (cell) cell.textContent = `${Math.min(50, Math.round((v1 + v2 + reg) * 10) / 10).toFixed(1)} / 50`;
      };
    });

    const saveMinorMarksForm = document.getElementById('saveMinorMarksForm');
    if (saveMinorMarksForm) {
      saveMinorMarksForm.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = document.getElementById('saveMinorMarksBtn');
        const minorSubjectId = Number(f.minorSubjectId.value);
        const isPrac = f.minorSubjectType?.value === 'lab' || f.minorSubjectType?.value === 'project';

        const marks = [];
        const students = facultyState.minorMarksData?.students || [];
        for (const st of students) {
          if (isPrac) {
            const pInput = f[`practical_${st.enrollment_id}`];
            const eInput = f[`internal_exam_${st.enrollment_id}`];
            if (pInput && eInput) {
              marks.push({
                enrollmentId: st.enrollment_id,
                practicalScore: Number(pInput.value),
                internalExamScore: Number(eInput.value)
              });
            }
          } else {
            const aInput = f[`assignment_${st.enrollment_id}`];
            const sInput = f[`series_${st.enrollment_id}`];
            if (aInput && sInput) {
              marks.push({
                enrollmentId: st.enrollment_id,
                assignmentScore: Number(aInput.value),
                seriesScore: Number(sInput.value)
              });
            }
          }
        }

        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        try {
          const res = await api(`/api/minor/subjects/${minorSubjectId}/marks`, {
            method: 'POST',
            body: JSON.stringify({ marks })
          });
          toast(res.message || 'Minor internal marks saved.');
          await fetchCalculation(true);
        } catch (err) {
          toast(err.message, true);
          if (btn) { btn.disabled = false; btn.textContent = 'Save Minor Marks'; }
        }
      };
    }

    // Print Minor Report from Teaching Workspace (Attendance or Calculation sub-tab)
    async function openMinorFacultyPrintReport() {
      const state = (typeof getState === 'function' ? getState() : null) || {};
      const currentOffer = getCurrentOffer();
      if (!currentOffer) return;
      const minorSubjectId = currentOffer.minor_subject_id || Number(String(currentOffer.offering_id).replace('minor_', ''));
      try {
        const ws = await api(`/api/minor/subjects/${minorSubjectId}/workspace`);
        const sub = ws.subject || {};
        const rows = (ws.students || []).map((st, idx) => ({
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          home_department: st.home_department_code || st.home_dept_code || '—',
          minor_track: sub.track_title || currentOffer.track_title || 'Minor Track',
          minor_semester: `S${sub.semester || currentOffer.semester_no || ''}`,
          extra_hours: `${st.attended_hours || 0}/${st.conducted_hours || 0}h`,
          minor_attendance_pct: `${st.attendance_pct ?? 100}%`,
          minor_internal_50: st.total_internal ?? '—',
          exam_gate_status: Number(st.attendance_pct ?? 100) >= 75 ? 'Permitted' : 'Attendance Shortage'
        }));
        const payload = {
          metadata: {
            academic_year: 'Current Academic Year',
            minor_track: `${sub.track_title || currentOffer.track_title} (${sub.track_code || currentOffer.track_code || ''})`,
            offering_department: `${sub.offering_dept_name || ''} (${sub.offering_dept_code || currentOffer.department_code || ''})`,
            semester_range: `S${sub.start_semester || currentOffer.start_semester || 1} – S${sub.end_semester || currentOffer.end_semester || 8}`,
            subject: `${sub.subject_code || currentOffer.subject_code} · ${sub.title || currentOffer.subject_title}`,
            faculty: sub.faculty_name || state.user?.name || 'Minor Faculty'
          },
          rows,
          is_final: Boolean(ws.isLocked),
          signatures_data: {
            faculty: sub.faculty_name || state.user?.name || 'Minor Faculty',
            hod: `Head of Dept (${sub.offering_dept_code || currentOffer.department_code || ''})`
          }
        };
        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('minor_programme_report', payload);
        } else {
          toast('Print Engine unavailable.', true);
        }
      } catch (e) {
        toast(e.message || 'Failed to prepare Minor report.', true);
      }
    }
    const printMinorAttBtn = document.getElementById('printMinorFacultyAttendanceBtn');
    if (printMinorAttBtn) printMinorAttBtn.onclick = openMinorFacultyPrintReport;
    const printMinorMarksBtn = document.getElementById('printMinorFacultyMarksBtn');
    if (printMinorMarksBtn) printMinorMarksBtn.onclick = openMinorFacultyPrintReport;

    // Submit Minor Marks directly to Offering HoD
    const submitMinorMarksBtn = document.getElementById('submitMinorMarksBtn');
    if (submitMinorMarksBtn) {
      submitMinorMarksBtn.onclick = async () => {
        const currentOffer = (facultyState.workspaceData?.offerings || []).find(o => String(o.offering_id) === String(facultyState.activeSubjectOfferingId));
        if (!currentOffer) return;
        const minorSubjectId = currentOffer.minor_subject_id || Number(String(currentOffer.offering_id).replace('minor_', ''));
        if (!confirm('Submit Minor internal marks directly to the offering Department Head for review and final lock?\n\nYou will not be able to edit scores while the submission is pending review.')) return;
        submitMinorMarksBtn.disabled = true;
        submitMinorMarksBtn.textContent = 'Submitting…';
        try {
          const res = await api(`/api/minor/subjects/${minorSubjectId}/submit`, {
            method: 'POST',
            body: JSON.stringify({ notes: 'Submitted by teaching faculty' })
          });
          toast(res.message || 'Submitted to Offering HoD.');
          await fetchCalculation(true);
        } catch (err) {
          toast(err.message, true);
          submitMinorMarksBtn.disabled = false;
          submitMinorMarksBtn.textContent = 'Submit to Offering HoD';
        }
      };
    }

    // View syllabus preview button
    const viewSyllabusBtn = document.getElementById('viewSyllabusBtn');
    if (viewSyllabusBtn) {
      viewSyllabusBtn.onclick = async () => {
        if (!facultyState.activeSubjectOfferingId) return;
        try {
          const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/syllabus`);
          facultyState.syllabusData = data;
          facultyState.syllabusModalOpen = true;
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    }

    const closeSyllabusModalBtn = document.getElementById('closeSyllabusModalBtn');
    if (closeSyllabusModalBtn) {
      closeSyllabusModalBtn.onclick = () => {
        facultyState.syllabusModalOpen = false;
        render();
      };
    }

    // Teaching Sub-Tabs
    document.querySelectorAll('[data-teaching-subtab]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        const tab = a.dataset.teachingSubtab;
        facultyState.teachingSubTab = tab;
        if (tab === 'attendance') fetchAttendance();
        else if (tab === 'assignment') fetchAssignments();
        else if (tab === 'series') fetchSeries();
        else if (tab === 'calculation') fetchCalculation();
        else if (tab === 'security') fetchActiveSessions();
        render();
      };
    });

    // Class Sub-Tabs
    document.querySelectorAll('[data-class-subtab]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        const tab = a.dataset.classSubtab;
        facultyState.classSubTab = tab;
        if (tab === 'overview') fetchClassOverview();
        else if (tab === 'admissions') fetchClassStudents();
        else if (tab === 'submissions') fetchClassSubmissions();
        else if (tab === 'progression') fetchClassProgression();
        else if (tab === 'activity') fetchClassActivity();
        else if (tab === 'security') {
          fetchClassStudents();
          fetchClassAudit();
        }
        render();
      };
    });

    // 1-Click Jump to Class Sub-Tabs (From Overview Alerts and Quick Actions)
    document.querySelectorAll('[data-jump-class-tab]').forEach(btn => {
      btn.onclick = () => {
        const targetTab = btn.dataset.jumpClassTab;
        facultyState.classSubTab = targetTab;
        if (targetTab === 'overview') {
          fetchClassOverview();
        } else if (targetTab === 'admissions') {
          fetchClassStudents();
          if (btn.dataset.openModal === 'admit') facultyState.admitModalOpen = true;
        } else if (targetTab === 'submissions') {
          fetchClassSubmissions();
        } else if (targetTab === 'progression') {
          fetchClassProgression();
        } else if (targetTab === 'activity') {
          fetchClassActivity();
          if (btn.dataset.openModal === 'activity') facultyState.activityModalOpen = true;
        } else if (targetTab === 'security') {
          fetchClassStudents();
          fetchClassAudit();
        }
        render();
      };
    });

    // Mark All Present button
    const markAllPresentBtn = document.getElementById('markAllPresentBtn');
    if (markAllPresentBtn) {
      markAllPresentBtn.onclick = () => {
        document.querySelectorAll('.active-tick').forEach(cb => { cb.checked = true; });
        toast('Ticked all active hours as Present.');
      };
    }

    const clearAllBtn = document.getElementById('clearAllBtn');
    if (clearAllBtn) {
      clearAllBtn.onclick = () => {
        document.querySelectorAll('.active-tick').forEach(cb => { cb.checked = false; });
        toast('Cleared all active hours (Blank / Absent).');
      };
    }

    // Toggle student row
    document.querySelectorAll('[data-toggle-student]').forEach(el => {
      el.onclick = () => {
        const enrollmentId = el.dataset.toggleStudent;
        const boxes = document.querySelectorAll(`.active-tick[data-att-enrollment="${enrollmentId}"]`);
        if (!boxes.length) return;
        const allChecked = Array.from(boxes).every(b => b.checked);
        boxes.forEach(b => { b.checked = !allChecked; });
      };
    });

    // Date picker change
    const attDateInput = document.getElementById('attDate');
    if (attDateInput) {
      attDateInput.onchange = async () => {
        facultyState.attSelectedDate = attDateInput.value;
        await fetchDayGrid(attDateInput.value);
        render();
      };
    }

    // Start Period change
    const startSelect = document.getElementById('attStartPeriod');
    if (startSelect) {
      startSelect.onchange = () => {
        const s = Number(startSelect.value);
        facultyState.attStartPeriod = s;
        if (facultyState.attEndPeriod < s) {
          facultyState.attEndPeriod = s;
        }
        render();
      };
    }

    // End Period change
    const endSelect = document.getElementById('attEndPeriod');
    if (endSelect) {
      endSelect.onchange = () => {
        facultyState.attEndPeriod = Number(endSelect.value);
        render();
      };
    }

    // Record Attendance Form
    const attForm = document.getElementById('recordAttendanceForm');
    if (attForm) {
      attForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveAttendanceBtn');
        if (submitBtn) submitBtn.disabled = true;

        const startP = facultyState.attStartPeriod || 1;
        const endP = facultyState.attEndPeriod || startP;

        // Group entries by student enrollmentId
        const studentEnrollments = [...new Set([...document.querySelectorAll('.active-tick')].map(cb => Number(cb.dataset.attEnrollment)))];
        const entries = studentEnrollments.map(enrollmentId => {
          const checkedPeriods = [...document.querySelectorAll(`.active-tick[data-att-enrollment="${enrollmentId}"]:checked`)]
            .map(cb => Number(cb.dataset.attPeriod));
          return {
            enrollmentId,
            periods: checkedPeriods,
            status: checkedPeriods.length > 0 ? 'PRESENT' : 'ABSENT'
          };
        });

        const body = {
          sessionDate: f.sessionDate.value,
          startPeriod: startP,
          endPeriod: endP,
          topicCovered: f.topicCovered.value.trim(),
          entries
        };

        const isEditing = facultyState.editingSession && facultyState.editingSession.scope === 'regular';
        if (isEditing) {
          try {
            await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance/${facultyState.editingSession.id}`, {
              method: 'PUT',
              body: JSON.stringify(body)
            });
            facultyState.editingSession = null;
            toast('Attendance session updated successfully.');
            await fetchDayGrid(f.sessionDate.value);
            await fetchAttendance();
            await fetchWorkspace();
            render();
          } catch (err) {
            toast(err.message, true);
            if (submitBtn) submitBtn.disabled = false;
          }
          return;
        }

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance`, {
            method: 'POST',
            body: JSON.stringify(body)
          });
          toast('Attendance session saved successfully.');
          await fetchDayGrid(f.sessionDate.value);
          await fetchAttendance();
          await fetchWorkspace();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Assessment Items Modal buttons
    const openAddAssessBtn = document.getElementById('openAddAssessmentBtn');
    if (openAddAssessBtn) {
      openAddAssessBtn.onclick = () => {
        facultyState.addAssessmentModalOpen = true;
        render();
      };
    }
    const closeAddAssessBtn = document.getElementById('closeAddAssessBtn');
    if (closeAddAssessBtn) {
      closeAddAssessBtn.onclick = () => {
        facultyState.addAssessmentModalOpen = false;
        render();
      };
    }
    const cancelAddAssessBtn = document.getElementById('cancelAddAssessBtn');
    if (cancelAddAssessBtn) {
      cancelAddAssessBtn.onclick = () => {
        facultyState.addAssessmentModalOpen = false;
        render();
      };
    }

    // Add Assessment Item Form
    const addAssessForm = document.getElementById('addAssessmentItemForm');
    if (addAssessForm) {
      addAssessForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveAddAssessBtn');
        if (submitBtn) submitBtn.disabled = true;

        const payload = {
          item_type: f.item_type.value,
          title: f.title.value.trim(),
          max_marks: Number(f.max_marks.value),
          due_date: f.due_date.value || undefined,
          description: f.description.value.trim() || undefined
        };

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/assessment-items`, {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          toast(`Assessment item "${payload.title}" created successfully.`);
          facultyState.addAssessmentModalOpen = false;
          await fetchAssignments();
          await fetchSeries();
          await fetchCalculation();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Live Assignment input calculations
    document.querySelectorAll('.assign-score-input').forEach(inp => {
      inp.oninput = () => {
        const enrollment = inp.dataset.enrollment;
        const row = document.querySelector(`tr[data-student-row="${enrollment}"]`);
        if (!row) return;
        const inputs = [...row.querySelectorAll('.assign-score-input')];
        const scores = inputs.map(i => Number(i.value) || 0);
        const avg = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
        const finalCell = row.querySelector(`[data-final-assign="${enrollment}"]`);
        if (finalCell) finalCell.textContent = `${avg} / 15`;
      };
    });

    // Live Series input calculations & Best 2 pill highlights
    document.querySelectorAll('.series-score-input').forEach(inp => {
      inp.oninput = () => {
        const enrollment = inp.dataset.enrollment;
        const row = document.querySelector(`tr[data-series-row="${enrollment}"]`);
        if (!row) return;
        const inputs = [...row.querySelectorAll('.series-score-input')];
        const vals = inputs.map((i, idx) => ({ v: Number(i.value) || 0, idx }));
        vals.sort((a, b) => b.v - a.v);
        const bestIndices = [vals[0]?.idx, vals[1]?.idx];

        inputs.forEach((i, idx) => {
          const badge = row.querySelector(`[data-best-badge="${enrollment}_${idx}"]`);
          if (badge) {
            badge.style.display = bestIndices.includes(idx) ? '' : 'none';
          }
        });

        const best1 = vals[0]?.v || 0;
        const best2 = vals[1]?.v || 0;
        const finalS = Math.round(((best1 + best2) / 2) * 10) / 10;
        const norm = Math.round((finalS / 30) * 1000) / 10;
        const finalCell = row.querySelector(`[data-final-series="${enrollment}"]`);
        if (finalCell) finalCell.textContent = `${finalS} / 30`;
        const normCell = row.querySelector(`[data-norm-series="${enrollment}"]`);
        if (normCell) normCell.textContent = `${norm}%`;
      };
    });

    // Auto-Fill Regularity from Attendance (Individual button)
    document.querySelectorAll('[data-autofill-btn]').forEach(btn => {
      btn.onclick = () => {
        const enrollment = btn.dataset.autofillBtn;
        const recommended = Number(btn.dataset.recommended || 0);
        const input = document.querySelector(`input[name="reg_${enrollment}"]`);
        if (input) {
          input.value = recommended;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
    });

    // Auto-Fill All Regularity from Attendance button
    const autoFillAllRegBtn = document.getElementById('autoFillAllRegBtn');
    if (autoFillAllRegBtn) {
      autoFillAllRegBtn.onclick = () => {
        document.querySelectorAll('[data-autofill-btn]').forEach(btn => {
          const enrollment = btn.dataset.autofillBtn;
          const recommended = Number(btn.dataset.recommended || 0);
          const input = document.querySelector(`input[name="reg_${enrollment}"]`);
          if (input) {
            input.value = recommended;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        toast('Auto-filled regularity marks for all students from attendance rates.');
      };
    }

    // Live calculation of Theory Internal Mark on regularity input change
    document.querySelectorAll('.regularity-input').forEach(inp => {
      inp.oninput = () => {
        const enrollment = inp.dataset.calcEnrollment;
        const assign = Number(inp.dataset.assignVal || 0);
        const series = Number(inp.dataset.seriesVal || 0);
        const reg = Math.max(0, Math.min(5, Number(inp.value) || 0));
        const total = Math.min(50, Math.round((assign + series + reg) * 10) / 10);
        const totalCell = document.querySelector(`[data-calc-total="${enrollment}"]`);
        if (totalCell) totalCell.textContent = `${total} / 50`;
      };
    });

    // Save Regularity Marks Form
    const regForm = document.getElementById('saveRegularityForm');
    if (regForm) {
      regForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveRegularityBtn');
        if (submitBtn) submitBtn.disabled = true;

        const inputs = [...f.querySelectorAll('.regularity-input')];
        const entries = [];
        for (const input of inputs) {
          const enrollmentId = Number(input.dataset.calcEnrollment);
          const regularityMark = input.value !== '' ? Number(input.value) : 0;
          if (regularityMark < 0 || regularityMark > 5) {
            toast(`Regularity score must be between 0 and 5.`, true);
            if (submitBtn) submitBtn.disabled = false;
            input.focus();
            return;
          }
          entries.push({ enrollmentId, regularityMark });
        }

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/internal-calculation`, {
            method: 'POST',
            body: JSON.stringify({ entries })
          });
          toast('Regularity marks saved and internal calculations updated.');
          await fetchCalculation();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Auto-Fill Lab Regularity (Individual button)
    document.querySelectorAll('[data-autofill-lab-btn]').forEach(btn => {
      btn.onclick = () => {
        const enrollment = btn.dataset.autofillLabBtn;
        const recommended = Number(btn.dataset.recommended || 0);
        const input = document.querySelector(`input[name="lab_reg_${enrollment}"]`);
        if (input) {
          input.value = recommended;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
    });

    // Auto-Fill All Lab Regularity button
    const autoFillAllLabRegBtn = document.getElementById('autoFillAllLabRegBtn');
    if (autoFillAllLabRegBtn) {
      autoFillAllLabRegBtn.onclick = () => {
        document.querySelectorAll('[data-autofill-lab-btn]').forEach(btn => {
          const enrollment = btn.dataset.autofillLabBtn;
          const recommended = Number(btn.dataset.recommended || 0);
          const input = document.querySelector(`input[name="lab_reg_${enrollment}"]`);
          if (input) {
            input.value = recommended;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        toast('Auto-filled lab regularity marks for all students from attendance rates.');
      };
    }

    // Live calculation of Lab Total Internal Mark
    document.querySelectorAll('.lab-score-input').forEach(inp => {
      inp.oninput = () => {
        const row = inp.closest('tr');
        if (!row) return;
        const enrollment = row.dataset.labRow;
        const practicalInput = row.querySelector(`[data-lab-practical="${enrollment}"]`);
        const examInput = row.querySelector(`[data-lab-exam="${enrollment}"]`);
        const regInput = row.querySelector(`[data-lab-reg="${enrollment}"]`);

        const p = Math.max(0, Math.min(30, Number(practicalInput?.value) || 0));
        const exam = Math.max(0, Math.min(15, Number(examInput?.value) || 0));
        const reg = Math.max(0, Math.min(5, Number(regInput?.value) || 0));
        const total = Math.min(50, Math.round((p + exam + reg) * 10) / 10);
        const totalCell = row.querySelector(`[data-lab-total="${enrollment}"]`);
        if (totalCell) totalCell.textContent = `${total} / 50`;
      };
    });

    // Save Lab Evaluation Marks Form
    const labForm = document.getElementById('saveLabMarksForm');
    if (labForm) {
      labForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveLabMarksBtn');
        if (submitBtn) submitBtn.disabled = true;

        const rows = [...f.querySelectorAll('tr[data-lab-row]')];
        const entries = [];
        for (const row of rows) {
          const enrollmentId = Number(row.dataset.labRow);
          const practicalInput = row.querySelector(`[data-lab-practical="${enrollmentId}"]`);
          const examInput = row.querySelector(`[data-lab-exam="${enrollmentId}"]`);
          const regInput = row.querySelector(`[data-lab-reg="${enrollmentId}"]`);
          const remarksInput = row.querySelector(`[data-lab-remarks="${enrollmentId}"]`);

          const practical = practicalInput && practicalInput.value !== '' ? Number(practicalInput.value) : null;
          const exam = examInput && examInput.value !== '' ? Number(examInput.value) : null;
          const reg = regInput && regInput.value !== '' ? Number(regInput.value) : null;
          const remarks = remarksInput ? remarksInput.value.trim() : '';

          if (practical !== null && (practical < 0 || practical > 30)) {
            toast(`Practical mark must be between 0 and 30.`, true);
            if (submitBtn) submitBtn.disabled = false;
            practicalInput.focus();
            return;
          }
          if (exam !== null && (exam < 0 || exam > 15)) {
            toast(`Internal exam mark must be between 0 and 15.`, true);
            if (submitBtn) submitBtn.disabled = false;
            examInput.focus();
            return;
          }
          if (reg !== null && (reg < 0 || reg > 5)) {
            toast(`Regularity mark must be between 0 and 5.`, true);
            if (submitBtn) submitBtn.disabled = false;
            regInput.focus();
            return;
          }

          entries.push({
            enrollmentId,
            practicalRecordViva: practical,
            internalExam: exam,
            regularityMark: reg,
            remarks
          });
        }

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/lab-marks`, {
            method: 'POST',
            body: JSON.stringify({ entries })
          });
          toast('Lab evaluation marks saved successfully.');
          await fetchCalculation();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Save Assignment Marks Form
    const assignForm = document.getElementById('saveAssignmentsForm');
    if (assignForm) {
      assignForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveAssignmentsBtn');
        if (submitBtn) submitBtn.disabled = true;

        const inputs = [...f.querySelectorAll('input[data-component]')];
        const entries = [];
        for (const input of inputs) {
          if (input.value !== '') {
            const score = Number(input.value);
            const max = Number(input.dataset.max);
            if (score > max) {
              toast(`Score ${score} exceeds max score ${max}.`, true);
              if (submitBtn) submitBtn.disabled = false;
              input.focus();
              return;
            }
            entries.push({
              enrollmentId: Number(input.dataset.enrollment),
              componentId: Number(input.dataset.component),
              score
            });
          }
        }

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/assignments`, {
            method: 'POST',
            body: JSON.stringify({ entries })
          });
          toast('Assignment marks saved successfully.');
          await fetchAssignments();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Save Series Exam Marks Form
    const seriesForm = document.getElementById('saveSeriesForm');
    if (seriesForm) {
      seriesForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('saveSeriesBtn');
        if (submitBtn) submitBtn.disabled = true;

        const inputs = [...f.querySelectorAll('input[data-component]')];
        const entries = [];
        for (const input of inputs) {
          if (input.value !== '') {
            const score = Number(input.value);
            const max = Number(input.dataset.max);
            if (score > max) {
              toast(`Score ${score} exceeds max score ${max}.`, true);
              if (submitBtn) submitBtn.disabled = false;
              input.focus();
              return;
            }
            entries.push({
              enrollmentId: Number(input.dataset.enrollment),
              componentId: Number(input.dataset.component),
              score
            });
          }
        }

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/series`, {
            method: 'POST',
            body: JSON.stringify({ entries })
          });
          toast('Series examination marks saved successfully.');
          await fetchSeries();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Submit Subject Record to Class Tutor
    const submitSubjectBtn = document.getElementById('submitSubjectToTutorBtn');
    if (submitSubjectBtn) {
      submitSubjectBtn.onclick = async () => {
        if (!confirm('Submit this subject record (attendance and internal marks) to the Class Tutor for verification? Edits will be frozen.')) return;
        submitSubjectBtn.disabled = true;
        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/submit`, {
            method: 'POST',
            body: '{}'
          });
          toast('Subject record submitted to Class Tutor.');
          await fetchCalculation();
          await fetchWorkspace();
        } catch (e) {
          toast(e.message, true);
          submitSubjectBtn.disabled = false;
        }
      };
    }

    // Withdraw Subject Record Submission from Class Tutor
    const withdrawSubjectBtn = document.getElementById('withdrawSubjectSubmissionBtn');
    if (withdrawSubjectBtn) {
      withdrawSubjectBtn.onclick = async () => {
        if (!confirm('Withdraw subject submission from Class Tutor and return records to Draft?')) return;
        withdrawSubjectBtn.disabled = true;
        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/withdraw`, {
            method: 'POST',
            body: '{}'
          });
          toast('Subject submission withdrawn. Records returned to Draft.');
          await fetchCalculation();
          await fetchAttendance();
          await fetchWorkspace();
          render();
        } catch (e) {
          toast(e.message, true);
          withdrawSubjectBtn.disabled = false;
        }
      };
    }

    // Edit Attendance Session buttons (Direct In-Register Edit & Modals)
    document.querySelectorAll('[data-edit-att-session]').forEach(b => {
      b.onclick = () => {
        const sessId = Number(b.dataset.editAttSession);
        const sess = facultyState.attendanceData?.sessions?.find(s => s.id === sessId);
        if (!sess) return;
        facultyState.editingSession = {
          id: sess.id,
          scope: 'regular',
          date: sess.session_date,
          startPeriod: sess.start_period || sess.period_no || 1,
          endPeriod: sess.end_period || sess.period_no || 1,
          topic: sess.topic_covered || '',
          entries: sess.entries || [],
          isUnlocked: sess.lock_state === 'unlocked_by_approver'
        };
        facultyState.attSelectedDate = sess.session_date;
        facultyState.attStartPeriod = sess.start_period || sess.period_no || 1;
        facultyState.attEndPeriod = sess.end_period || sess.period_no || 1;
        render();
        document.getElementById('regularAttendanceRegisterCard')?.scrollIntoView({ behavior: 'smooth' });
      };
    });

    const cancelRegEdit = document.getElementById('cancelEditingSessionBtn');
    if (cancelRegEdit) cancelRegEdit.onclick = () => { facultyState.editingSession = null; render(); };
    const cancelRegEdit2 = document.getElementById('cancelEditingSessionBtn2');
    if (cancelRegEdit2) cancelRegEdit2.onclick = () => { facultyState.editingSession = null; render(); };

    // Request Backdated Entry Button (Regular)
    const openBackdatedBtn = document.getElementById('openBackdatedRequestBtn');
    if (openBackdatedBtn) {
      openBackdatedBtn.onclick = () => {
        const curr = getCurrentOffer();
        facultyState.backdatedModalTarget = {
          scope: 'regular',
          offeringId: curr.offering_id,
          offeringTitle: `${curr.subject_code} - ${curr.subject_title}`
        };
        render();
      };
    }

    // Use Approved Backdated Entry (Regular)
    document.querySelectorAll('[data-use-backdated-regular]').forEach(b => {
      b.onclick = () => {
        facultyState.attSelectedDate = b.dataset.date;
        facultyState.attStartPeriod = Number(b.dataset.startPeriod || 1);
        facultyState.attEndPeriod = Number(b.dataset.endPeriod || 1);
        render();
        toast(`Loaded approved backdated date: ${b.dataset.date}`);
      };
    });

    // Open Unlock Modal (Regular)
    document.querySelectorAll('[data-open-unlock-modal]').forEach(b => {
      b.onclick = () => {
        const curr = getCurrentOffer();
        facultyState.unlockModalTarget = {
          scope: 'regular',
          sessionId: Number(b.dataset.openUnlockModal),
          sessionDate: b.dataset.date,
          label: `${curr.subject_code} · ${b.dataset.date} (Hours ${b.dataset.hours})`,
          offeringId: curr.offering_id
        };
        render();
      };
    });

    // Cancel Unlock Request
    document.querySelectorAll('[data-cancel-unlock-req]').forEach(b => {
      b.onclick = async () => {
        const reqId = Number(b.dataset.cancelUnlockReq);
        if (!confirm('Cancel this pending attendance unlock request?')) return;
        try {
          await api(`/api/attendance-unlock-requests/${reqId}/cancel`, { method: 'POST', body: '{}' });
          toast('Unlock request cancelled.');
          await fetchAttendance(true);
        } catch (e) { toast(e.message, true); }
      };
    });

    // Unlock Form Submit
    const unlockForm = document.getElementById('attendanceUnlockForm');
    if (unlockForm) {
      unlockForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('submitUnlockRequestBtn');
        if (submitBtn) submitBtn.disabled = true;
        try {
          const payload = {
            scope: f.scope.value,
            requestType: 'edit_session',
            sessionId: Number(f.sessionId.value),
            offeringId: f.offeringId ? Number(f.offeringId.value) : null,
            minorSubjectId: f.minorSubjectId ? Number(f.minorSubjectId.value) : null,
            reason: f.reason.value.trim()
          };
          const res = await api('/api/attendance-unlock-requests', { method: 'POST', body: JSON.stringify(payload) });
          facultyState.unlockModalTarget = null;
          toast(res.message || 'Unlock request submitted.');
          await fetchAttendance(true);
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }
    const closeUnlockBtn = document.getElementById('closeUnlockModalBtn');
    if (closeUnlockBtn) closeUnlockBtn.onclick = () => { facultyState.unlockModalTarget = null; render(); };
    const cancelUnlockBtn = document.getElementById('cancelUnlockModalBtn');
    if (cancelUnlockBtn) cancelUnlockBtn.onclick = () => { facultyState.unlockModalTarget = null; render(); };

    // Backdated Form Submit
    const backdatedForm = document.getElementById('backdatedEntryForm');
    if (backdatedForm) {
      backdatedForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('submitBackdatedRequestBtn');
        if (submitBtn) submitBtn.disabled = true;
        try {
          const payload = {
            scope: f.scope.value,
            requestType: 'backdated_entry',
            offeringId: f.offeringId ? Number(f.offeringId.value) : null,
            minorSubjectId: f.minorSubjectId ? Number(f.minorSubjectId.value) : null,
            targetDate: f.targetDate.value,
            targetStartHour: f.targetStartHour ? Number(f.targetStartHour.value) : null,
            targetEndHour: f.targetEndHour ? Number(f.targetEndHour.value) : null,
            targetHoursCount: f.targetHoursCount ? Number(f.targetHoursCount.value) : null,
            reason: f.reason.value.trim()
          };
          const res = await api('/api/attendance-unlock-requests', { method: 'POST', body: JSON.stringify(payload) });
          facultyState.backdatedModalTarget = null;
          toast(res.message || 'Backdated entry request submitted.');
          await fetchAttendance(true);
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }
    const closeBackdatedBtn = document.getElementById('closeBackdatedModalBtn');
    if (closeBackdatedBtn) closeBackdatedBtn.onclick = () => { facultyState.backdatedModalTarget = null; render(); };
    const cancelBackdatedBtn = document.getElementById('cancelBackdatedModalBtn');
    if (cancelBackdatedBtn) cancelBackdatedBtn.onclick = () => { facultyState.backdatedModalTarget = null; render(); };

    const closeEditAtt = document.getElementById('closeEditAttBtn');
    if (closeEditAtt) closeEditAtt.onclick = () => { facultyState.editAttendanceModalData = null; render(); };
    const cancelEditAtt = document.getElementById('cancelEditAttBtn');
    if (cancelEditAtt) cancelEditAtt.onclick = () => { facultyState.editAttendanceModalData = null; render(); };

    const editStartSelect = document.getElementById('editAttStartPeriod');
    if (editStartSelect) {
      editStartSelect.onchange = () => {
        if (!facultyState.editAttendanceModalData) return;
        const s = Number(editStartSelect.value);
        facultyState.editAttendanceModalData.startPeriod = s;
        if ((facultyState.editAttendanceModalData.endPeriod || s) < s) {
          facultyState.editAttendanceModalData.endPeriod = s;
        }
        render();
      };
    }

    const editEndSelect = document.getElementById('editAttEndPeriod');
    if (editEndSelect) {
      editEndSelect.onchange = () => {
        if (!facultyState.editAttendanceModalData) return;
        facultyState.editAttendanceModalData.endPeriod = Number(editEndSelect.value);
        render();
      };
    }

    const editMarkAllBtn = document.getElementById('editMarkAllPresentBtn');
    if (editMarkAllBtn) {
      editMarkAllBtn.onclick = () => {
        document.querySelectorAll('.edit-active-tick').forEach(cb => { cb.checked = true; });
        toast('Ticked all active hours as Present.');
      };
    }

    const editClearAllBtn = document.getElementById('editClearAllBtn');
    if (editClearAllBtn) {
      editClearAllBtn.onclick = () => {
        document.querySelectorAll('.edit-active-tick').forEach(cb => { cb.checked = false; });
        toast('Cleared all active hours (Blank / Absent).');
      };
    }

    const editAttForm = document.getElementById('editAttendanceSessionForm');
    if (editAttForm) {
      editAttForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const sessionId = f.sessionId.value;
        const submitBtn = document.getElementById('saveEditAttBtn');
        if (submitBtn) submitBtn.disabled = true;

        const startP = Number(f.startPeriod?.value || facultyState.editAttendanceModalData?.startPeriod || 1);
        const endP = Number(f.endPeriod?.value || facultyState.editAttendanceModalData?.endPeriod || startP);

        const studentEnrollments = [...new Set([...document.querySelectorAll('.edit-active-tick')].map(cb => Number(cb.dataset.editEnrollment)))];
        const entries = studentEnrollments.map(enrollmentId => {
          const checkedPeriods = [...document.querySelectorAll(`.edit-active-tick[data-edit-enrollment="${enrollmentId}"]:checked`)]
            .map(cb => Number(cb.dataset.editPeriod));
          return {
            enrollmentId,
            periods: checkedPeriods,
            status: checkedPeriods.length > 0 ? 'PRESENT' : 'ABSENT'
          };
        });

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance/${sessionId}`, {
            method: 'PUT',
            body: JSON.stringify({
              sessionDate: f.sessionDate.value,
              startPeriod: startP,
              endPeriod: endP,
              topicCovered: f.topicCovered.value.trim(),
              entries
            })
          });
          facultyState.editAttendanceModalData = null;
          toast('Attendance session updated successfully.');
          await fetchDayGrid(f.sessionDate.value);
          await fetchAttendance();
          await fetchWorkspace();
          render();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Delete Attendance Session buttons
    document.querySelectorAll('[data-delete-att-session]').forEach(b => {
      b.onclick = async () => {
        const sessionId = Number(b.dataset.deleteAttSession);
        if (!confirm('Revoke / delete this attendance session? Daily hour totals and attendance percentage will be recalculated.')) return;
        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance/${sessionId}`, {
            method: 'DELETE'
          });
          toast('Attendance session deleted.');
          await fetchAttendance();
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Export Internal Calculation CSV
    const exportCsvBtn = document.getElementById('exportInternalCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.onclick = () => {
        const matrix = facultyState.calcData?.matrix || [];
        if (!matrix.length) return toast('No data to export.', true);
        let csv = 'Register Number,Legal Name,Attendance Rate,Assignment Total,Series Total,Final Internal Mark\n';
        for (const st of matrix) {
          csv += `"${st.register_number}","${st.legal_name.replaceAll('"', '""')}","${st.attendanceRate}%","${st.assignmentTotal}","${st.seriesTotal}","${st.finalInternalMark}"\n`;
        }
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Internal_Marks_${facultyState.activeSubjectOfferingId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast('CSV sheet exported.');
      };
    }

    // Print Internal Calculation Sheet via Centralized A4 Print Engine
    const printBtn = document.getElementById('printInternalBtn');
    if (printBtn) {
      printBtn.onclick = () => {
        const state = (typeof getState === 'function' ? getState() : null) || {};
        const offer = (state.offerings || []).find(o => o.offering_id === facultyState.activeSubjectOfferingId) || {};
        const isLab = offer.category === 'LAB' || Boolean(facultyState.internalMarksData?.isLab);
        const matrix = facultyState.internalMarksData?.matrix || [];
        const isSubmitted = Boolean(facultyState.internalMarksData?.isSubmitted);
        const overallStatus = facultyState.internalMarksData?.overallStatus || '';

        const rows = matrix.map((st, idx) => ({
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          assignments_15: st.assignmentTotal ?? 0,
          series_1: st.series1 ?? '—',
          series_2: st.series2 ?? '—',
          series_3: st.series3 ?? '—',
          best_two_series_30: st.seriesTotal ?? 0,
          regularity_5: st.regularityMark ?? 0,
          total_internal_50: st.finalTotal ?? 0,
          practical_30: st.practicalScore ?? st.practical ?? 0,
          internal_exam_15: st.internalExamScore ?? st.internalExam ?? 0,
          lock_status: isSubmitted ? overallStatus : 'DRAFT'
        }));

        const payload = {
          metadata: {
            subject: `${offer.subject_code || ''} · ${offer.subject_title || ''}`,
            subject_type: isLab ? 'LAB' : 'THEORY',
            batch: offer.class_name || '',
            semester: offer.semester_no ? `Semester ${offer.semester_no}` : '',
            faculty: state.user?.name || '',
            academic_year: offer.academic_year || '',
            department: offer.department_name || ''
          },
          rows,
          signatures_data: {
            faculty: state.user?.name || '',
            tutor: offer.tutor_name || '',
            hod: offer.hod_name || ''
          },
          is_final: isSubmitted && overallStatus === 'APPROVED',
          is_lab: isLab
        };

        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('internal_marks_report', payload);
        } else {
          window.print();
        }
      };
    }

    // Print Attendance Register via Centralized A4 Print Engine
    const printAttBtn = document.getElementById('printAttendanceRegisterBtn');
    if (printAttBtn) {
      printAttBtn.onclick = () => {
        const state = (typeof getState === 'function' ? getState() : null) || {};
        const offer = (state.offerings || []).find(o => o.offering_id === facultyState.activeSubjectOfferingId) || {};
        const roster = facultyState.roster || [];
        const rows = roster.map((st, idx) => {
          const pct = st.attendanceRate !== undefined ? Number(st.attendanceRate) : (st.totalHours ? Math.round((st.attendedHours / st.totalHours) * 100) : 100);
          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            total_hours: st.totalHours ?? st.total_hours ?? '—',
            attended_hours: st.attendedHours ?? st.attended_hours ?? '—',
            attendance_pct: `${pct}%`,
            eligibility_status: pct >= 75 ? 'Eligible' : (pct >= 65 ? 'Condonation Required' : 'Detained'),
            remarks: pct >= 75 ? 'Regular' : 'Attendance Shortage'
          };
        });

        const payload = {
          metadata: {
            subject: `${offer.subject_code || ''} · ${offer.subject_title || ''}`,
            batch: offer.class_name || '',
            semester: offer.semester_no ? `Semester ${offer.semester_no}` : '',
            faculty: state.user?.name || '',
            academic_year: offer.academic_year || '',
            department: offer.department_name || '',
            date_range: 'Current Semester Session Register'
          },
          rows,
          signatures_data: {
            faculty: state.user?.name || '',
            tutor: offer.tutor_name || '',
            hod: offer.hod_name || ''
          }
        };

        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('attendance_report', payload);
        } else {
          window.print();
        }
      };
    }

    // Faculty Attendance live print buttons
    const printMonthlyBtn = document.getElementById('printMonthlyAttendanceBtn');
    if (printMonthlyBtn) {
      printMonthlyBtn.onclick = async () => {
        const offerId = facultyState.activeSubjectOfferingId;
        if (!offerId) return toast('Select a subject offering first.', true);
        const monthInput = document.getElementById('facultyPrintMonth');
        const month = monthInput?.value || new Date().toISOString().slice(0, 7);
        try {
          const res = await api(`/api/reports/monthly_attendance_report/data?offeringId=${offerId}&month=${month}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('monthly_attendance_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate monthly attendance report.', true);
        }
      };
    }

    const printSubjAttBtn = document.getElementById('printSubjectAttendanceBtn');
    if (printSubjAttBtn) {
      printSubjAttBtn.onclick = async () => {
        const offerId = facultyState.activeSubjectOfferingId;
        if (!offerId) return toast('Select a subject offering first.', true);
        try {
          const res = await api(`/api/reports/subject_attendance_report/data?offeringId=${offerId}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('subject_attendance_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate subject attendance report.', true);
        }
      };
    }

    const printSemAttBtn = document.getElementById('printSemesterAttendanceBtn');
    if (printSemAttBtn) {
      printSemAttBtn.onclick = async () => {
        const offerId = facultyState.activeSubjectOfferingId;
        if (!offerId) return toast('Select a subject offering first.', true);
        try {
          const res = await api(`/api/reports/semester_attendance_report/data?offeringId=${offerId}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('semester_attendance_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate semester attendance report.', true);
        }
      };
    }

    // Assignment & Series marks print buttons
    const printAssignBtn = document.getElementById('printAssignmentMarksBtn');
    if (printAssignBtn) {
      printAssignBtn.onclick = async () => {
        const offerId = facultyState.activeSubjectOfferingId;
        if (!offerId) return toast('Select a subject offering first.', true);
        try {
          const res = await api(`/api/reports/assignment_marks_report/data?offeringId=${offerId}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('assignment_marks_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate assignment marks report.', true);
        }
      };
    }

    const printSeriesBtn = document.getElementById('printSeriesMarksBtn');
    if (printSeriesBtn) {
      printSeriesBtn.onclick = async () => {
        const offerId = facultyState.activeSubjectOfferingId;
        if (!offerId) return toast('Select a subject offering first.', true);
        try {
          const res = await api(`/api/reports/series_exam_marks_report/data?offeringId=${offerId}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('series_exam_marks_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate series exam marks report.', true);
        }
      };
    }

    // Class Tutor Monthly & Semester Attendance Print buttons
    const tutorMonthBtn = document.getElementById('tutorPrintMonthlyAttendanceBtn');
    if (tutorMonthBtn) {
      tutorMonthBtn.onclick = async () => {
        const classGroupId = facultyState.workspaceData?.tutorClass?.class_group_id || facultyState.workspaceData?.tutorClassId;
        if (!classGroupId) return toast('No active class group found.', true);
        const monthInput = document.getElementById('tutorPrintMonth');
        const month = monthInput?.value || new Date().toISOString().slice(0, 7);
        try {
          const res = await api(`/api/reports/monthly_attendance_report/data?classGroupId=${classGroupId}&month=${month}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('monthly_attendance_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate class monthly attendance report.', true);
        }
      };
    }

    const tutorSemBtn = document.getElementById('tutorPrintSemesterAttendanceBtn');
    if (tutorSemBtn) {
      tutorSemBtn.onclick = async () => {
        const classGroupId = facultyState.workspaceData?.tutorClass?.class_group_id || facultyState.workspaceData?.tutorClassId;
        if (!classGroupId) return toast('No active class group found.', true);
        try {
          const res = await api(`/api/reports/semester_attendance_report/data?classGroupId=${classGroupId}`);
          if (window.IETPrintEngine?.openPrintPreview) {
            window.IETPrintEngine.openPrintPreview('semester_attendance_report', res);
          } else {
            toast('Print Engine unavailable.', true);
          }
        } catch (e) {
          toast(e.message || 'Failed to generate class semester attendance report.', true);
        }
      };
    }

    // Teaching Change Password Form
    const passForm = document.getElementById('teachingPasswordForm');
    if (passForm) {
      passForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        if (f.newPassword.value !== f.confirmPassword.value) {
          return toast('New password and confirmation do not match.', true);
        }
        try {
          await api('/api/auth/password', {
            method: 'POST',
            body: JSON.stringify({
              currentPassword: f.currentPassword.value,
              newPassword: f.newPassword.value
            })
          });
          toast('Password updated successfully.');
          f.reset();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Revoke Other Sessions
    const revokeBtn = document.getElementById('revokeOtherFacultySessionsBtn');
    if (revokeBtn) {
      revokeBtn.onclick = async () => {
        if (!confirm('Revoke all other active web sessions? You will stay signed in on this device.')) return;
        revokeBtn.disabled = true;
        try {
          await api('/api/faculty/security/revoke-others', { method: 'POST', body: '{}' });
          toast('Other active sessions revoked.');
          await fetchActiveSessions();
        } catch (e) {
          toast(e.message, true);
          revokeBtn.disabled = false;
        }
      };
    }

    // Admit Student Modal Buttons
    const openAdmitBtn = document.getElementById('openAdmitModalBtn');
    if (openAdmitBtn) {
      openAdmitBtn.onclick = () => {
        facultyState.admitModalOpen = true;
        render();
      };
    }

    const closeAdmitBtn = document.getElementById('closeAdmitModalBtn');
    if (closeAdmitBtn) {
      closeAdmitBtn.onclick = () => {
        facultyState.admitModalOpen = false;
        render();
      };
    }

    // Admit Student Form Submit
    const admitForm = document.getElementById('admitStudentForm');
    if (admitForm) {
      admitForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('submitAdmitStudentBtn');
        if (submitBtn) submitBtn.disabled = true;

        try {
          const res = await api('/api/faculty/class/students', {
            method: 'POST',
            body: JSON.stringify({
              registerNumber: f.registerNumber.value,
              legalName: f.legalName.value,
              email: f.email.value
            })
          });
          facultyState.admitModalOpen = false;
          facultyState.oneTimeCredentialsModal = {
            username: res.username,
            temporaryPassword: res.temporaryPassword
          };
          toast('Student admitted successfully.');
          await fetchClassStudents();
          await fetchWorkspace();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Edit Student buttons
    document.querySelectorAll('[data-edit-student]').forEach(b => {
      b.onclick = () => {
        facultyState.editStudentModalData = {
          studentId: Number(b.dataset.editStudent),
          legalName: b.dataset.name,
          registerNumber: b.dataset.reg,
          email: b.dataset.email,
          admissionCategory: b.dataset.category,
          status: b.dataset.status
        };
        render();
      };
    });

    const closeEditStudent = document.getElementById('closeEditStudentBtn');
    if (closeEditStudent) closeEditStudent.onclick = () => { facultyState.editStudentModalData = null; render(); };
    const cancelEditStudent = document.getElementById('cancelEditStudentBtn');
    if (cancelEditStudent) cancelEditStudent.onclick = () => { facultyState.editStudentModalData = null; render(); };

    const editForm = document.getElementById('editStudentForm');
    if (editForm) {
      editForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          await api(`/api/faculty/class/students/${f.studentId.value}`, {
            method: 'PUT',
            body: JSON.stringify({
              legalName: f.legalName.value.trim(),
              registerNumber: f.registerNumber.value.trim(),
              email: f.email.value.trim(),
              admissionCategory: f.admissionCategory.value,
              status: f.status.value
            })
          });
          facultyState.editStudentModalData = null;
          toast('Student profile updated.');
          await fetchClassStudents();
          await fetchWorkspace();
          render();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Set Student Password buttons & Modal Logic (Shared Apple Standard)
    document.querySelectorAll('[data-reset-student-pwd]').forEach(b => {
      b.onclick = () => {
        const studentId = Number(b.dataset.resetStudentPwd);
        const name = b.dataset.name || 'Student';
        const username = b.dataset.reg || '';
        facultyState.passwordResetModalData = { studentId, name, username, role: 'Student' };
        render();
      };
    });

    const closeStudentSetPass = document.getElementById('closeStudentSetPassBtn');
    if (closeStudentSetPass) closeStudentSetPass.onclick = () => { facultyState.passwordResetModalData = null; render(); };
    const cancelStudentSetPass = document.getElementById('cancelStudentSetPassBtn');
    if (cancelStudentSetPass) cancelStudentSetPass.onclick = () => { facultyState.passwordResetModalData = null; render(); };

    const genStudentPassBtn = document.getElementById('btnStudentGenStrongPass');
    if (genStudentPassBtn) {
      genStudentPassBtn.onclick = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
        let gen = '';
        for (let i = 0; i < 14; i++) gen += chars.charAt(Math.floor(Math.random() * chars.length));
        const p1 = document.getElementById('inputStudentNewPassword');
        const p2 = document.getElementById('inputStudentConfirmPassword');
        if (p1 && p2) {
          p1.value = gen;
          p2.value = gen;
          p1.type = 'text';
          p2.type = 'text';
          const t1 = document.getElementById('toggleStudentShowPass');
          const t2 = document.getElementById('toggleStudentShowConfirm');
          if (t1) t1.textContent = 'Hide';
          if (t2) t2.textContent = 'Hide';
          const helper = document.getElementById('studentPassMatchHelper');
          if (helper) {
            helper.textContent = 'Strong 14-char password generated.';
            helper.style.color = '#167d32';
          }
        }
      };
    }

    const tShowPass = document.getElementById('toggleStudentShowPass');
    if (tShowPass) {
      tShowPass.onclick = () => {
        const p = document.getElementById('inputStudentNewPassword');
        if (!p) return;
        if (p.type === 'password') {
          p.type = 'text';
          tShowPass.textContent = 'Hide';
        } else {
          p.type = 'password';
          tShowPass.textContent = 'Show';
        }
      };
    }

    const tShowConfirm = document.getElementById('toggleStudentShowConfirm');
    if (tShowConfirm) {
      tShowConfirm.onclick = () => {
        const p = document.getElementById('inputStudentConfirmPassword');
        if (!p) return;
        if (p.type === 'password') {
          p.type = 'text';
          tShowConfirm.textContent = 'Hide';
        } else {
          p.type = 'password';
          tShowConfirm.textContent = 'Show';
        }
      };
    }

    const setPassForm = document.getElementById('studentSetPasswordForm');
    if (setPassForm) {
      setPassForm.onsubmit = async e => {
        e.preventDefault();
        const data = facultyState.passwordResetModalData;
        if (!data) return;
        const pass = document.getElementById('inputStudentNewPassword')?.value || '';
        const confirmPass = document.getElementById('inputStudentConfirmPassword')?.value || '';
        const helper = document.getElementById('studentPassMatchHelper');

        if (pass.length < 8) {
          if (helper) { helper.textContent = 'Password must be at least 8 characters long.'; helper.style.color = '#c5241a'; }
          return;
        }
        if (pass !== confirmPass) {
          if (helper) { helper.textContent = 'Passwords do not match.'; helper.style.color = '#c5241a'; }
          return;
        }

        const mustChangePassword = document.getElementById('checkStudentMustChangePass')?.checked ?? true;

        try {
          const res = await api(`/api/faculty/class/students/${data.studentId}/reset-password`, {
            method: 'POST',
            body: JSON.stringify({
              password: pass,
              mustChangePassword
            })
          });
          facultyState.passwordResetModalData = null;
          facultyState.oneTimeCredentialsModal = {
            username: res.username,
            temporaryPassword: res.password || pass
          };
          toast('Student password updated successfully.');
          render();
        } catch (err) {
          if (helper) { helper.textContent = err.message; helper.style.color = '#c5241a'; }
          else toast(err.message, true);
        }
      };
    }

    // Revoke / Delete or Deactivate student
    document.querySelectorAll('[data-revoke-student]').forEach(b => {
      b.onclick = async () => {
        const studentId = Number(b.dataset.revokeStudent);
        const name = b.dataset.name || 'Student';
        const reg = b.dataset.reg || '';
        if (!confirm(`Revoke admission / deactivate student ${name} (${reg})?\n\nIf no attendance or marks exist, admission will be deleted cleanly from records. If academic records exist, the student will be deactivated to Inactive/Disabled to preserve audit integrity.`)) return;
        try {
          const res = await api(`/api/faculty/class/students/${studentId}/revoke`, {
            method: 'POST',
            body: '{}'
          });
          toast(res.message || 'Student revoked.');
          await fetchClassStudents();
          await fetchWorkspace();
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Toggle Student Status
    document.querySelectorAll('[data-toggle-student-status]').forEach(b => {
      b.onclick = async () => {
        const studentId = Number(b.dataset.toggleStudentStatus);
        const status = b.dataset.status;
        try {
          await api(`/api/faculty/class/students/${studentId}/status`, {
            method: 'POST',
            body: JSON.stringify({ status })
          });
          toast(`Student status updated to ${status}.`);
          await fetchClassStudents();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Close Credentials Dialog
    const closeCredsBtn = document.getElementById('closeCredentialsBtn');
    if (closeCredsBtn) {
      closeCredsBtn.onclick = () => {
        facultyState.oneTimeCredentialsModal = null;
        render();
      };
    }

    // Copy Credentials Button
    const copyCredsBtn = document.getElementById('copyCredentialsBtn');
    if (copyCredsBtn) {
      copyCredsBtn.onclick = () => {
        navigator.clipboard.writeText(copyCredsBtn.dataset.creds).then(() => {
          toast('Credentials copied to clipboard.');
        }).catch(() => {
          toast('Select and copy the credentials manually.', true);
        });
      };
    }

    // Inspect batch drawer
    document.querySelectorAll('[data-inspect-batch]').forEach(b => {
      b.onclick = async () => {
        const batchId = Number(b.dataset.inspectBatch);
        const title = b.dataset.title;
        try {
          const data = await api(`/api/faculty/class/submissions/${batchId}/inspect`);
          facultyState.inspectDrawer = {
            batchId,
            title,
            data
          };
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    const closeInspectBtn = document.getElementById('closeInspectDrawerBtn');
    if (closeInspectBtn) {
      closeInspectBtn.onclick = () => {
        facultyState.inspectDrawer = null;
        render();
      };
    }

    const inspectBackdrop = document.getElementById('inspectBackdrop');
    if (inspectBackdrop) {
      inspectBackdrop.onclick = () => {
        facultyState.inspectDrawer = null;
        render();
      };
    }

    // Verify batch button
    document.querySelectorAll('[data-verify-batch]').forEach(b => {
      b.onclick = async () => {
        const batchId = Number(b.dataset.verifyBatch);
        b.disabled = true;
        try {
          await api(`/api/faculty/class/submissions/${batchId}/verify`, {
            method: 'POST',
            body: '{}'
          });
          toast('Record verified for class package.');
          await fetchClassSubmissions();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    // Return batch button
    document.querySelectorAll('[data-return-batch]').forEach(b => {
      b.onclick = () => {
        facultyState.returnModal = {
          batchId: Number(b.dataset.returnBatch),
          subjectTitle: b.dataset.title,
          reason: ''
        };
        render();
      };
    });

    const closeReturnBtn = document.getElementById('closeReturnModalBtn');
    if (closeReturnBtn) {
      closeReturnBtn.onclick = () => {
        facultyState.returnModal = null;
        render();
      };
    }

    const returnForm = document.getElementById('returnBatchForm');
    if (returnForm) {
      returnForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const reason = f.reason.value.trim();
        if (reason.length < 4) {
          return toast('A return reason of at least 4 characters is required.', true);
        }
        try {
          await api(`/api/faculty/class/submissions/${f.batchId.value}/return`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
          facultyState.returnModal = null;
          toast('Record returned to faculty with reason.');
          await fetchClassSubmissions();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Submit complete class package
    const submitPkgBtn = document.getElementById('submitCompletePackageBtn');
    if (submitPkgBtn) {
      submitPkgBtn.onclick = async () => {
        if (!confirm('Submit complete class package (all verified attendance & marks) to Department Head?')) return;
        submitPkgBtn.disabled = true;
        try {
          await api('/api/faculty/class/package/submit', {
            method: 'POST',
            body: '{}'
          });
          toast('Complete class package submitted to HoD.');
          await fetchClassSubmissions();
          await fetchWorkspace();
        } catch (e) {
          toast(e.message, true);
          submitPkgBtn.disabled = false;
        }
      };
    }

    // Withdraw Complete Class Package from HoD
    const withdrawPkgBtn = document.getElementById('withdrawClassPackageBtn');
    if (withdrawPkgBtn) {
      withdrawPkgBtn.onclick = async () => {
        if (!confirm('Withdraw class package from Department Head and return records to Verified status?')) return;
        withdrawPkgBtn.disabled = true;
        try {
          await api('/api/faculty/class/package/withdraw', {
            method: 'POST',
            body: '{}'
          });
          toast('Class package withdrawn from HoD.');
          await fetchClassSubmissions();
          await fetchWorkspace();
          render();
        } catch (e) {
          toast(e.message, true);
          withdrawPkgBtn.disabled = false;
        }
      };
    }

    // Upgrade Cohort Modal Controls
    const openUpgradeBtn = document.getElementById('btnOpenUpgradeCohortModal');
    if (openUpgradeBtn) {
      openUpgradeBtn.onclick = () => {
        facultyState.upgradeCohortModalOpen = true;
        render();
      };
    }

    const closeUpgradeBtn = document.getElementById('closeUpgradeCohortModalBtn');
    if (closeUpgradeBtn) {
      closeUpgradeBtn.onclick = () => {
        facultyState.upgradeCohortModalOpen = false;
        render();
      };
    }

    const cancelUpgradeBtn = document.getElementById('cancelUpgradeCohortBtn');
    if (cancelUpgradeBtn) {
      cancelUpgradeBtn.onclick = () => {
        facultyState.upgradeCohortModalOpen = false;
        render();
      };
    }

    // Submit Upgrade Cohort Form
    const upgradeForm = document.getElementById('upgradeCohortForm');
    if (upgradeForm) {
      upgradeForm.onsubmit = async e => {
        e.preventDefault();
        const allCheckboxes = Array.from(upgradeForm.querySelectorAll('input[name="promoteStudent"]'));
        const detainedEnrollmentIds = allCheckboxes.filter(cb => !cb.checked).map(cb => Number(cb.value));
        const reason = document.getElementById('upgradeCohortReason')?.value.trim();

        const submitBtn = document.getElementById('btnConfirmUpgradeCohort');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Upgrading...';
        }

        try {
          const res = await api('/api/faculty/class/progression/upgrade-batch', {
            method: 'POST',
            body: JSON.stringify({ detainedEnrollmentIds, reason })
          });
          facultyState.upgradeCohortModalOpen = false;
          toast(res.message || 'Cohort upgraded successfully!', 'ok');
          await fetchClassProgression();
          await reloadState();
          render();
        } catch (err) {
          toast(err.message || 'Failed to upgrade cohort.', true);
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Confirm Semester Upgradation';
          }
        }
      };
    }

    // Submit Progression Request
    const progForm = document.getElementById('submitProgressionForm');
    if (progForm) {
      progForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const submitBtn = document.getElementById('submitProgressionBtn');
        if (submitBtn) submitBtn.disabled = true;

        try {
          await api('/api/faculty/class/progression', {
            method: 'POST',
            body: JSON.stringify({
              enrollmentId: Number(f.enrollmentId.value),
              targetSemesterId: Number(f.targetSemesterId.value),
              reason: f.reason.value
            })
          });
          toast('Progression request submitted to HoD.');
          await fetchClassProgression();
        } catch (err) {
          toast(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      };
    }

    // Withdraw Progression Request
    document.querySelectorAll('[data-withdraw-progression]').forEach(b => {
      b.onclick = async () => {
        const reqId = Number(b.dataset.withdrawProgression);
        if (!confirm('Withdraw this pending progression request?')) return;
        try {
          await api('/api/faculty/class/progression/withdraw', {
            method: 'POST',
            body: JSON.stringify({ id: reqId })
          });
          toast('Progression request withdrawn.');
          await fetchClassProgression();
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Activity Attendance Modal
    const openActBtn = document.getElementById('openAddActivityModalBtn');
    if (openActBtn) {
      openActBtn.onclick = () => {
        facultyState.activityModalOpen = true;
        render();
      };
    }

    const closeActBtn = document.getElementById('closeActivityModalBtn');
    if (closeActBtn) {
      closeActBtn.onclick = () => {
        facultyState.activityModalOpen = false;
        render();
      };
    }

    const actForm = document.getElementById('addActivityForm');
    if (actForm) {
      actForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const checkedBoxes = [...f.querySelectorAll('input[name="enrollmentIds"]:checked')];
        if (!checkedBoxes.length) return toast('Select at least one student.', true);

        try {
          await api('/api/faculty/class/activity-attendance', {
            method: 'POST',
            body: JSON.stringify({
              name: f.name.value,
              date: f.date.value,
              minutes: Number(f.minutes.value),
              enrollmentIds: checkedBoxes.map(cb => Number(cb.value))
            })
          });
          facultyState.activityModalOpen = false;
          toast('Activity attendance recorded.');
          await fetchClassActivity();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Edit Activity Attendance buttons
    document.querySelectorAll('[data-edit-activity]').forEach(b => {
      b.onclick = () => {
        facultyState.editActivityModalData = {
          id: Number(b.dataset.editActivity),
          name: b.dataset.name,
          date: b.dataset.date,
          minutes: Number(b.dataset.minutes)
        };
        render();
      };
    });

    const closeEditAct = document.getElementById('closeEditActivityBtn');
    if (closeEditAct) closeEditAct.onclick = () => { facultyState.editActivityModalData = null; render(); };
    const cancelEditAct = document.getElementById('cancelEditActivityBtn');
    if (cancelEditAct) cancelEditAct.onclick = () => { facultyState.editActivityModalData = null; render(); };

    const editActForm = document.getElementById('editActivityForm');
    if (editActForm) {
      editActForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const checkedBoxes = [...f.querySelectorAll('input[name="enrollmentIds"]:checked')];
        if (!checkedBoxes.length) return toast('Select at least one student.', true);

        try {
          await api(`/api/faculty/class/activity-attendance/${f.activityId.value}`, {
            method: 'PUT',
            body: JSON.stringify({
              name: f.name.value,
              date: f.date.value,
              minutes: Number(f.minutes.value),
              enrollmentIds: checkedBoxes.map(cb => Number(cb.value))
            })
          });
          facultyState.editActivityModalData = null;
          toast('Activity attendance session updated.');
          await fetchClassActivity();
          render();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Delete / Revoke Activity Attendance buttons
    document.querySelectorAll('[data-delete-activity]').forEach(b => {
      b.onclick = async () => {
        const actId = Number(b.dataset.deleteActivity);
        const name = b.dataset.name || 'Activity';
        if (!confirm(`Revoke / delete activity session "${name}"?`)) return;
        try {
          await api(`/api/faculty/class/activity-attendance/${actId}`, {
            method: 'DELETE'
          });
          toast('Activity session deleted.');
          await fetchClassActivity();
          render();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Export CSV Roster
    const exportRosterBtn = document.getElementById('exportRosterCsvBtn');
    if (exportRosterBtn) {
      exportRosterBtn.onclick = () => {
        const students = facultyState.classStudentsData?.items || [];
        if (!students.length) return toast('No students to export.', true);
        let csv = 'Register Number,Legal Name,Email,Admission Category,Admitted On,Status\n';
        for (const st of students) {
          csv += `"${st.register_number}","${st.legal_name.replaceAll('"', '""')}","${st.email || ''}","${st.category_name || ''}","${st.admitted_on || ''}","${st.account_status}"\n`;
        }
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Class_Roster_${facultyState.workspaceData?.tutorClass?.class_group_id || 'Roster'}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast('CSV roster exported.');
      };
    }
  }

  return {
    renderMyTeaching,
    renderMyClass,
    renderSecurity: renderTeachingSecuritySubTab,
    wireEvents
  };
}
