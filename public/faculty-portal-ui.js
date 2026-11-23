// IET One — Classic Apple / iOS Frosted Glass Unified Faculty Portal UI & Client Controller
// Handles:
// 1. Primary Tab: My Teaching (Visible to all faculty & General Dept faculty, 5 exact sub-tabs)
// 2. Primary Tab: My Class (Strictly visible ONLY to HoD-assigned Class Tutors, 5 exact sub-tabs)

export function createFacultyPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;

  const facultyState = {
    // Top-level navigation
    activeSubjectOfferingId: null,
    teachingSubTab: 'attendance', // 'attendance' | 'assignment' | 'series' | 'calculation' | 'security'
    classSubTab: 'overview',      // 'overview' | 'admissions' | 'submissions' | 'progression' | 'activity' | 'security'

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
    oneTimeCredentialsModal: null, // { username, temporaryPassword }
    inspectDrawer: null, // { batchId, title, kind, data }
    returnModal: null, // { batchId, subjectTitle, reason }
    activityModalOpen: false,
    activeSessionsData: null,
    activeSessionsLoading: false
  };

  // Helper: fetch current faculty workspace
  async function fetchWorkspace() {
    facultyState.workspaceLoading = true;
    try {
      const data = await api('/api/faculty/workspace');
      facultyState.workspaceData = data;
      if (!facultyState.activeSubjectOfferingId && data.offerings?.length) {
        facultyState.activeSubjectOfferingId = data.offerings[0].offering_id;
      }
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.workspaceLoading = false;
    }
  }

  // Fetch Attendance for active subject
  async function fetchAttendance() {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.attendanceLoading = true;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance`);
      facultyState.attendanceData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.attendanceLoading = false;
      render();
    }
  }

  // Fetch Assignment marks for active subject
  async function fetchAssignments() {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.assignmentLoading = true;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/assignments`);
      facultyState.assignmentData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.assignmentLoading = false;
      render();
    }
  }

  // Fetch Series exam marks for active subject
  async function fetchSeries() {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.seriesLoading = true;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/series`);
      facultyState.seriesData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.seriesLoading = false;
      render();
    }
  }

  // Fetch Internal Calculation sheet
  async function fetchCalculation() {
    if (!facultyState.activeSubjectOfferingId) return;
    facultyState.calcLoading = true;
    try {
      const data = await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/internal-calculation`);
      facultyState.calcData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.calcLoading = false;
      render();
    }
  }

  // Fetch Class Overview
  async function fetchClassOverview() {
    facultyState.classOverviewLoading = true;
    try {
      const data = await api('/api/faculty/class/overview');
      facultyState.classOverviewData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classOverviewLoading = false;
      render();
    }
  }

  // Fetch Class Students
  async function fetchClassStudents() {
    facultyState.classStudentsLoading = true;
    try {
      const data = await api('/api/faculty/class/students');
      facultyState.classStudentsData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classStudentsLoading = false;
      render();
    }
  }

  // Fetch Class Submissions
  async function fetchClassSubmissions() {
    facultyState.classSubmissionsLoading = true;
    try {
      const data = await api('/api/faculty/class/submissions');
      facultyState.classSubmissionsData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classSubmissionsLoading = false;
      render();
    }
  }

  // Fetch Class Progression
  async function fetchClassProgression() {
    facultyState.classProgressionLoading = true;
    try {
      const data = await api('/api/faculty/class/progression');
      facultyState.classProgressionData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classProgressionLoading = false;
      render();
    }
  }

  // Fetch Class Activity Attendance
  async function fetchClassActivity() {
    facultyState.classActivityLoading = true;
    try {
      const data = await api('/api/faculty/class/activity-attendance');
      facultyState.classActivityData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classActivityLoading = false;
      render();
    }
  }

  // Fetch Class Security Audit
  async function fetchClassAudit() {
    facultyState.classAuditLoading = true;
    try {
      const data = await api('/api/faculty/class/audit');
      facultyState.classAuditData = data;
    } catch (e) {
      toast(e.message, true);
    } finally {
      facultyState.classAuditLoading = false;
      render();
    }
  }

  // Fetch Active Sessions
  async function fetchActiveSessions() {
    facultyState.activeSessionsLoading = true;
    try {
      const data = await api('/api/faculty/security/sessions');
      facultyState.activeSessionsData = data;
    } catch (e) {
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
    const ws = facultyState.workspaceData;
    if (!ws && !facultyState.workspaceLoading) {
      fetchWorkspace().then(() => {
        fetchAttendance();
      });
      return header('My Teaching', 'Assigned subjects and student evaluation.') + empty('Loading teaching assignments…');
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
            <select id="subjectSelect" style="min-height:42px;padding:8px 32px 8px 12px;border:1px solid rgba(0,122,255,.24);border-radius:12px;background:rgba(255,255,255,.9);font-weight:650;font-size:14px;color:var(--ink)">
              ${offerings.map(o => `<option value="${o.offering_id}" ${o.offering_id === currentOffer.offering_id ? 'selected' : ''}>${esc(o.subject_code)} · ${esc(o.subject_title)} (${esc(o.class_name)} · S${o.semester_no})</option>`).join('')}
            </select>
            <button class="btn secondary small" id="viewSyllabusBtn" type="button" style="min-height:36px">📖 Syllabus Preview</button>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <span style="font-size:13px;color:var(--muted)">Max Internal: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${currentOffer.internal_max_marks || 50} pts</strong></span>
            <span style="font-size:13px;color:var(--muted)">Enrolled: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${currentOffer.student_count || 0} students</strong></span>
            ${renderStatusBadge(currentOffer.latest_batch_status)}
          </div>
        </div>
        ${currentOffer.return_reason ? `
          <div class="alert-banner" style="margin-top:14px;margin-bottom:0;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">⚠️</span>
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

    // 5 Exact Sub-Tabs Navigation
    const tabs = [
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

    return header('My Teaching', `${esc(currentOffer.subject_code)} — ${esc(currentOffer.subject_title)} · ${esc(currentOffer.class_name)} (Semester ${currentOffer.semester_no})`) +
      `<div class="grid">${subjectSelector}</div>` +
      tabNav +
      `<div class="grid">${subTabContent}</div>` +
      renderSyllabusModal();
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

  // 1. Attendance Sub-Tab
  function renderAttendanceSubTab(offer) {
    const data = facultyState.attendanceData;
    if (!data && !facultyState.attendanceLoading) {
      fetchAttendance();
      return card('Attendance Workspace', empty('Loading attendance sessions…'), 'span-12');
    }

    const isLocked = data?.isLocked;
    const students = data?.students || [];
    const sessions = data?.sessions || [];

    const recordForm = `
      <section class="card span-12">
        <h2 class="section-title">Record Attendance Session</h2>
        <p class="sub">Log daily class instruction. Mandatory 6-hour (360-minute) daily ceiling enforced across all subjects.</p>
        ${isLocked ? `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">🔒</span>
              <div>
                <strong>Subject Record Submitted or Locked</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#167d32">Attendance entries are frozen. Edits are disabled while in tutor review or approved status.</p>
              </div>
            </div>
            <span class="badge ok">Locked</span>
          </div>
        ` : `
          <form id="recordAttendanceForm" class="form" style="margin-top:16px">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:16px">
              <div class="field">
                <label for="attDate">Session Date</label>
                <input id="attDate" name="sessionDate" type="date" value="${new Date().toISOString().slice(0, 10)}" required>
              </div>
              <div class="field">
                <label for="attPeriod">Period No (1–12)</label>
                <input id="attPeriod" name="periodNo" type="number" min="1" max="12" value="1" required>
              </div>
              <div class="field">
                <label for="attDuration">Duration (Hours / Minutes)</label>
                <select id="attDuration" name="durationMinutes" required>
                  <option value="60" selected>1 Hour (60 mins)</option>
                  <option value="120">2 Hours (120 mins)</option>
                  <option value="180">3 Hours (180 mins)</option>
                  <option value="240">4 Hours (240 mins)</option>
                  <option value="300">5 Hours (300 mins)</option>
                  <option value="360">6 Hours (360 mins — Daily Max)</option>
                </select>
              </div>
              <div class="field">
                <label for="attTopic">Topic / Module Covered</label>
                <input id="attTopic" name="topicCovered" placeholder="e.g. Module 2: Eigenvalues & Vectors" maxlength="200">
              </div>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;padding:8px 0;border-bottom:1px solid var(--line-muted)">
              <span style="font-weight:600;font-size:14px">Student Attendance Roster (${students.length} students)</span>
              <button class="btn secondary small" id="markAllPresentBtn" type="button">Mark All Present</button>
            </div>

            <div class="table-scroll" style="max-height:360px;margin-bottom:16px">
              <table>
                <thead>
                  <tr>
                    <th>Register No</th>
                    <th>Legal Name</th>
                    <th style="width:240px">Attendance Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${students.map(st => `
                    <tr>
                      <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                      <td>${esc(st.legal_name)}</td>
                      <td>
                        <select name="status_${st.enrollment_id}" data-att-enrollment="${st.enrollment_id}" style="width:100%;min-height:36px;border-radius:8px">
                          <option value="PRESENT" selected>Present</option>
                          <option value="ABSENT">Absent</option>
                          <option value="LATE">Late</option>
                          <option value="EXCUSED">Excused / Duty Leave</option>
                        </select>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>

            <button class="btn" type="submit" id="saveAttendanceBtn">Save Attendance Session</button>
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
          ${sessions.length ? sessions.map(s => `
            <div class="row">
              <div class="row-main">
                <strong style="font-variant-numeric:tabular-nums">${esc(s.session_date)} · Period ${s.period_no} (${s.duration_minutes}m)</strong>
                <small>${esc(s.topic_covered || 'Regular instruction session')}</small>
              </div>
              <span class="badge ${s.session_status === 'HELD' ? 'ok' : 'bad'}">${esc(s.session_status)}</span>
            </div>
          `).join('') : empty('No attendance sessions recorded yet.')}
        </div>
      </section>
    `;

    return recordForm + summarySheet + sessionsLog;
  }

  // 2. Assignment Marks Sub-Tab
  function renderAssignmentSubTab(offer) {
    const data = facultyState.assignmentData;
    if (!data && !facultyState.assignmentLoading) {
      fetchAssignments();
      return card('Assignment Marks Entry', empty('Loading assignment components…'), 'span-12');
    }

    const isLocked = data?.isLocked;
    const components = data?.components || [];
    const students = data?.students || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title">Offline Assignment Marks Entry</h2>
            <p class="sub">Enter assignment scores directly. Scores are live-validated against component maximums.</p>
          </div>
          ${isLocked ? '<span class="badge ok">🔒 Submitted / Locked</span>' : ''}
        </div>

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">🔒</span>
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
                    <th style="min-width:140px;text-align:right">
                      ${esc(c.name)}<br>
                      <small style="color:var(--muted);font-weight:400">Max ${c.max_score} pts</small>
                    </th>
                  `).join('')}
                  <th style="text-align:right">Assignment Total</th>
                </tr>
              </thead>
              <tbody>
                ${students.map(st => `
                  <tr>
                    <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                    <td>${esc(st.legal_name)}</td>
                    ${components.map(c => `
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
                          value="${st.scores[c.id] !== null && st.scores[c.id] !== undefined ? st.scores[c.id] : ''}"
                          ${isLocked ? 'disabled' : ''}
                          style="width:90px;text-align:right;font-variant-numeric:tabular-nums"
                          placeholder="0"
                        >
                      </td>
                    `).join('')}
                    <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums">
                      ${st.totalEarned} / ${st.totalMax}
                    </td>
                  </tr>
                `).join('')}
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

  // 3. Series Marks Sub-Tab
  function renderSeriesSubTab(offer) {
    const data = facultyState.seriesData;
    if (!data && !facultyState.seriesLoading) {
      fetchSeries();
      return card('Series Exam Marks Entry', empty('Loading series exam components…'), 'span-12');
    }

    const isLocked = data?.isLocked;
    const components = data?.components || [];
    const students = data?.students || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title">Offline Series Examination Marks Entry</h2>
            <p class="sub">Record series test results. Scores are verified against max marks with normalized score calculations.</p>
          </div>
          ${isLocked ? '<span class="badge ok">🔒 Submitted / Locked</span>' : ''}
        </div>

        ${isLocked ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:16px;border-color:rgba(52,199,89,.32);background:rgba(52,199,89,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">🔒</span>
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
                    <th style="min-width:140px;text-align:right">
                      ${esc(c.name)}<br>
                      <small style="color:var(--muted);font-weight:400">Max ${c.max_score} pts</small>
                    </th>
                  `).join('')}
                  <th style="text-align:right">Series Total</th>
                  <th style="text-align:right">Normalized %</th>
                </tr>
              </thead>
              <tbody>
                ${students.map(st => `
                  <tr>
                    <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                    <td>${esc(st.legal_name)}</td>
                    ${components.map(c => `
                      <td style="text-align:right">
                        <input
                          type="number"
                          min="0"
                          max="${c.max_score}"
                          step="0.5"
                          name="series_${st.enrollment_id}_${c.id}"
                          data-enrollment="${st.enrollment_id}"
                          data-component="${c.id}"
                          data-max="${c.max_score}"
                          value="${st.scores[c.id] !== null && st.scores[c.id] !== undefined ? st.scores[c.id] : ''}"
                          ${isLocked ? 'disabled' : ''}
                          style="width:90px;text-align:right;font-variant-numeric:tabular-nums"
                          placeholder="0"
                        >
                      </td>
                    `).join('')}
                    <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums">
                      ${st.totalEarned} / ${st.totalMax}
                    </td>
                    <td style="text-align:right;font-weight:700;font-variant-numeric:tabular-nums;color:var(--blue)">
                      ${st.normalizedScore}%
                    </td>
                  </tr>
                `).join('')}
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

  // 4. Total Internal Mark Calculation Sheet
  function renderCalculationSubTab(offer) {
    const data = facultyState.calcData;
    if (!data && !facultyState.calcLoading) {
      fetchCalculation();
      return card('Total Internal Mark Calculation', empty('Calculating internal marks…'), 'span-12');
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
            <h2 class="section-title">Total Internal Mark Calculation Sheet</h2>
            <p class="sub">Auto-calculated final internal assessment composite validated against subject ceiling (${internalMax} pts).</p>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <button class="btn secondary small" id="exportInternalCsvBtn" type="button">📥 Export CSV</button>
            <button class="btn secondary small" id="printInternalBtn" type="button">🖨️ Print Sheet</button>
            ${renderStatusBadge(overallStatus)}
          </div>
        </div>

        ${returnReason ? `
          <div class="alert-banner" style="margin-top:16px;margin-bottom:16px;border-color:rgba(255,59,48,.32);background:rgba(255,59,48,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">⚠️</span>
              <div>
                <strong>Record Returned for Correction:</strong>
                <p style="margin:2px 0 0;font-size:13px;color:#c5241a">${esc(returnReason)}</p>
              </div>
            </div>
            <span class="badge bad">Action Required</span>
          </div>
        ` : ''}

        <div class="table-scroll" style="margin-top:20px">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Student Name</th>
                <th>Attendance %</th>
                <th style="text-align:right">Assignment Total</th>
                <th style="text-align:right">Series Exam Total</th>
                <th style="text-align:right">Auto-Calculated Internal Mark (Max ${internalMax})</th>
                <th style="text-align:center">Eligibility</th>
              </tr>
            </thead>
            <tbody>
              ${matrix.map(st => `
                <tr style="${st.below75 ? 'background:rgba(255,59,48,.04)' : ''}">
                  <td style="font-weight:600;font-variant-numeric:tabular-nums">${esc(st.register_number)}</td>
                  <td>${esc(st.legal_name)}</td>
                  <td style="font-variant-numeric:tabular-nums;color:${st.below75 ? '#c5241a' : 'var(--ink)'}">
                    ${st.attendanceRate}% ${st.below75 ? '<small style="color:#c5241a">(!)</small>' : ''}
                  </td>
                  <td style="text-align:right;font-variant-numeric:tabular-nums">${st.assignmentTotal} / ${st.assignmentMax}</td>
                  <td style="text-align:right;font-variant-numeric:tabular-nums">${st.seriesTotal} / ${st.seriesMax}</td>
                  <td style="text-align:right;font-weight:800;font-size:15px;color:var(--blue);font-variant-numeric:tabular-nums">
                    ${st.finalInternalMark} / ${internalMax}
                  </td>
                  <td style="text-align:center">
                    ${st.below75 ? '<span class="badge bad">Shortage</span>' : '<span class="badge ok">Eligible</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div style="margin-top:28px;padding:20px;border-radius:14px;background:rgba(255,255,255,.75);border:1px solid var(--line-muted);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <strong>Subject Record Submission</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">Once submitted to the Class Tutor, all attendance and marks will be frozen for verification.</p>
          </div>
          <div>
            ${isSubmitted ? `
              <button class="btn secondary" disabled type="button">🔒 Subject Record Submitted to Class Tutor</button>
            ` : `
              <button class="btn" id="submitSubjectToTutorBtn" type="button">
                ${returnReason ? '🔄 Resubmit Corrected Record to Class Tutor' : 'Submit Subject Record to Class Tutor'}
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
    const ws = facultyState.workspaceData;
    if (!ws && !facultyState.workspaceLoading) {
      fetchWorkspace();
      return header('My Class', 'Assigned student class operations.') + empty('Loading class workspace…');
    }

    if (!ws?.isClassTutor || !ws?.tutorClass) {
      return header('My Class', 'Restricted Class Tutor Access') +
        `<div class="grid">${card('Class Tutor Authorization Required', `
          <div class="alert-banner" style="margin-top:12px;margin-bottom:16px;border-color:rgba(255,149,0,.32);background:rgba(255,149,0,.08)">
            <div class="alert-banner-content">
              <span class="alert-banner-icon" aria-hidden="true">🔒</span>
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
            <span style="font-size:13px;color:var(--muted)">Enrolled: <strong style="color:var(--ink);font-variant-numeric:tabular-nums">${tutorClass.student_count || 0} students</strong></span>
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
    const data = facultyState.classOverviewData;
    if (!data && !facultyState.classOverviewLoading) {
      fetchClassOverview();
      return card('Executive Overview', empty('Loading class executive overview…'), 'span-12');
    }
    if (facultyState.classOverviewLoading && !data) {
      return card('Executive Overview', empty('Loading class executive overview…'), 'span-12');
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
                <span class="alert-banner-icon" aria-hidden="true" style="font-size:18px">${a.type === 'ATTENDANCE_SHORTAGE' ? '⚠️' : a.type === 'REVIEW' ? '📬' : a.type === 'PACKAGE_READY' ? '📦' : a.type === 'PROGRESSION_OPEN' ? '🚀' : 'ℹ️'}</span>
                <div>
                  <strong style="font-size:13.5px">${esc(a.title)}</strong>
                  <p style="margin:2px 0 0;font-size:12.5px;color:var(--muted)">${esc(a.message)}</p>
                </div>
              </div>
              <button class="btn secondary small" type="button" data-jump-class-tab="${esc(a.jumpTab)}" style="min-height:32px;font-weight:650;font-size:12px">
                ${esc(a.actionLabel || 'View →')}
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
            <button class="btn small" type="button" data-jump-class-tab="admissions" data-open-modal="admit">＋ Admit Student</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="submissions">📋 Review Submissions</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="activity" data-open-modal="activity">⏱️ Add Activity Attendance</button>
            <button class="btn secondary small" type="button" data-jump-class-tab="progression">🚀 Open Progression</button>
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
          <button class="btn secondary small" type="button" data-jump-class-tab="submissions" style="min-height:30px;font-size:12px">
            Inspect / Review →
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
    const data = facultyState.classStudentsData;
    if (!data && !facultyState.classStudentsLoading) {
      fetchClassStudents();
      return card('Class Student Admissions', empty('Loading student directory…'), 'span-12');
    }

    const students = data?.items || [];

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
              <h2 class="section-title" style="margin:0">Class Student Directory (${students.length})</h2>
              ${tutorClass.batch_code ? `<span class="badge ok">${esc(tutorClass.batch_code)}</span>` : ''}
              ${tutorClass.admission_academic_year ? `<span class="badge" style="background:var(--bg-subtle, rgba(0,0,0,0.06))">${esc(tutorClass.admission_academic_year)} Admission</span>` : ''}
              ${tutorClass.semester_no === 1 ? `<span class="badge ok">S1 First-Year Admission Intake</span>` : (tutorClass.semester_no === 3 ? `<span class="badge ok">S3 Lateral Entry Intake</span>` : `<span class="badge">S${tutorClass.semester_no} Class Group</span>`)}
            </div>
            <p class="sub" style="margin:0">Admit students into ${esc(tutorClass.class_name)} and manage student registry records.</p>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <button class="btn secondary small" id="exportRosterCsvBtn" type="button">📥 Export CSV Roster</button>
            <button class="btn small" id="openAdmitModalBtn" type="button">+ Admit Student</button>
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
                  <td>${esc(st.legal_name)}</td>
                  <td>${esc(st.email || `${st.register_number.toLowerCase()}@ietcalicut.edu`)}</td>
                  <td>${esc(st.category_name || 'Regular')}</td>
                  <td style="font-variant-numeric:tabular-nums">${esc(st.admitted_on || '—')}</td>
                  <td>
                    ${st.account_status === 'ACTIVE' ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}
                  </td>
                  <td style="text-align:right">
                    <div class="actions" style="justify-content:flex-end">
                      <button class="btn secondary small" data-edit-student="${st.student_id}" data-name="${esc(st.legal_name)}" data-email="${esc(st.email || '')}" type="button">Edit</button>
                      <button class="btn secondary small" data-reset-student-pwd="${st.student_id}" data-name="${esc(st.legal_name)}" type="button">Reset Password</button>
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
    const data = facultyState.classSubmissionsData;
    if (!data && !facultyState.classSubmissionsLoading) {
      fetchClassSubmissions();
      return card('Subject Submissions Tracker', empty('Loading mapped subjects checklist…'), 'span-12');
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

        <div style="margin-top:28px;padding:20px;border-radius:14px;background:rgba(255,255,255,.75);border:1px solid var(--line-muted);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <strong>Submit Complete Class Package to HoD</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">
              Requires verified attendance and internal marks for all ${items.length} mapped subjects in this semester.
            </p>
          </div>
          <div>
            ${latestPkg && ['SUBMITTED_TO_HOD', 'APPROVED'].includes(latestPkg.status) ? `
              <button class="btn secondary" disabled type="button">🔒 Complete Package Submitted to HoD</button>
            ` : `
              <button class="btn" id="submitCompletePackageBtn" ${allVerified ? '' : 'disabled'} type="button">
                Submit Complete Class Package to HoD
              </button>
            `}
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
    const data = facultyState.classProgressionData;
    if (!data && !facultyState.classProgressionLoading) {
      fetchClassProgression();
      return card('Student Progression', empty('Checking progression permissions…'), 'span-12');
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
              <span class="alert-banner-icon" aria-hidden="true">🔒</span>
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
              <span class="alert-banner-icon" aria-hidden="true">✓</span>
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
              🚀 ${isS8 ? 'Graduate Class Cohort' : `Upgrade Cohort to Semester S${nextSem}`} (${students.length} Students)
            </button>
          </div>

          <form id="submitProgressionForm" class="form" style="margin-bottom:24px;padding:20px;border-radius:14px;background:rgba(255,255,255,.7);border:1px solid var(--line-muted)">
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
              ${renderStatusBadge(h.status)}
            </div>
          `).join('') : empty('No progression requests submitted yet.')}
        </div>
      </section>
    `;
  }

  // Sub-Tab 4: Activity Attendance (Strictly Separated Dedicated Table)
  function renderClassActivitySubTab(tutorClass) {
    const data = facultyState.classActivityData;
    if (!data && !facultyState.classActivityLoading) {
      fetchClassActivity();
      return card('Additional Activity Attendance', empty('Loading activity attendance…'), 'span-12');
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
            <span class="alert-banner-icon" aria-hidden="true">ℹ️</span>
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
                  <span class="badge ok">${esc(s.status)}</span>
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
    const data = facultyState.classStudentsData;
    const auditData = facultyState.classAuditData;
    if (!data && !facultyState.classStudentsLoading) fetchClassStudents();
    if (!auditData && !facultyState.classAuditLoading) fetchClassAudit();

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
                      <button class="btn secondary small" data-reset-student-pwd="${st.student_id}" data-name="${esc(st.legal_name)}" type="button">Reset Password</button>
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
              <h2 id="syllabusModalTitle">📖 Syllabus — ${esc(s.subjectCode)}</h2>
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
                <p>Add an enrolled student to this class group. One-time temporary credentials will be generated.</p>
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
                <label for="admitEmail">Institutional Email (Optional)</label>
                <input id="admitEmail" name="email" type="email" placeholder="anjali.krishna@ietcalicut.edu">
              </div>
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
                    <span style="margin:0 6px">→</span>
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
    if (facultyState.editStudentModal) {
      const st = facultyState.editStudentModal;
      modals += `
        <dialog class="modal-sheet" id="editStudentDialog" open aria-labelledby="editStudentTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="editStudentTitle">Edit Student Profile</h2>
                <p>Update student legal name and institutional email.</p>
              </div>
              <button class="btn secondary" id="closeEditStudentBtn" type="button">Close</button>
            </div>
            <form id="editStudentForm" class="form" style="margin-top:20px">
              <input type="hidden" name="studentId" value="${st.studentId}">
              <div class="field">
                <label for="editStudentName">Legal Name</label>
                <input id="editStudentName" name="legalName" value="${esc(st.legalName)}" required minlength="3">
              </div>
              <div class="field">
                <label for="editStudentEmail">Institutional Email</label>
                <input id="editStudentEmail" name="email" type="email" value="${esc(st.email || '')}">
              </div>
              <button class="btn" type="submit">Save Student Profile</button>
            </form>
          </div>
        </dialog>
      `;
    }

    // One-Time Credentials Modal
    if (facultyState.oneTimeCredentialsModal) {
      const c = facultyState.oneTimeCredentialsModal;
      modals += `
        <dialog class="modal-sheet" id="credentialsDialog" open aria-labelledby="credentialsTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="credentialsTitle">🔐 Temporary Credentials Generated</h2>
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
                <span style="font-size:12px;color:var(--muted)">Temporary Password:</span>
                <div style="font-size:18px;font-weight:750;font-family:monospace;letter-spacing:1px;color:var(--blue-action)">${esc(c.temporaryPassword)}</div>
              </div>
            </div>
            <button class="btn" id="copyCredentialsBtn" type="button" data-creds="${esc(c.username)} / ${esc(c.temporaryPassword)}">
              📋 Copy Sign-In Credentials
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
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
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

  // --------------------------------------------------------------------------
  // EVENT WIRING
  // --------------------------------------------------------------------------
  function wireEvents() {
    // Subject selector change
    const subSelect = document.getElementById('subjectSelect');
    if (subSelect) {
      subSelect.onchange = e => {
        facultyState.activeSubjectOfferingId = Number(e.target.value);
        if (facultyState.teachingSubTab === 'attendance') fetchAttendance();
        else if (facultyState.teachingSubTab === 'assignment') fetchAssignments();
        else if (facultyState.teachingSubTab === 'series') fetchSeries();
        else if (facultyState.teachingSubTab === 'calculation') fetchCalculation();
        render();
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
        document.querySelectorAll('[data-att-enrollment]').forEach(sel => {
          sel.value = 'PRESENT';
        });
        toast('Marked all students as Present.');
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

        const entries = [...f.querySelectorAll('[data-att-enrollment]')].map(s => ({
          enrollmentId: Number(s.dataset.attEnrollment),
          status: s.value
        }));

        const body = {
          sessionDate: f.sessionDate.value,
          periodNo: Number(f.periodNo.value),
          durationMinutes: Number(f.durationMinutes.value),
          topicCovered: f.topicCovered.value,
          entries
        };

        try {
          await api(`/api/faculty/teaching/${facultyState.activeSubjectOfferingId}/attendance`, {
            method: 'POST',
            body: JSON.stringify(body)
          });
          toast('Attendance session saved successfully.');
          await fetchAttendance();
          await fetchWorkspace();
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

    // Print Internal Calculation Sheet
    const printBtn = document.getElementById('printInternalBtn');
    if (printBtn) {
      printBtn.onclick = () => {
        window.print();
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
        facultyState.editStudentModal = {
          studentId: Number(b.dataset.editStudent),
          legalName: b.dataset.name,
          email: b.dataset.email
        };
        render();
      };
    });

    const closeEditBtn = document.getElementById('closeEditStudentBtn');
    if (closeEditBtn) {
      closeEditBtn.onclick = () => {
        facultyState.editStudentModal = null;
        render();
      };
    }

    const editForm = document.getElementById('editStudentForm');
    if (editForm) {
      editForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        try {
          await api(`/api/faculty/class/students/${f.studentId.value}`, {
            method: 'PUT',
            body: JSON.stringify({
              legalName: f.legalName.value,
              email: f.email.value
            })
          });
          facultyState.editStudentModal = null;
          toast('Student profile updated.');
          await fetchClassStudents();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // Reset Student Password buttons
    document.querySelectorAll('[data-reset-student-pwd]').forEach(b => {
      b.onclick = async () => {
        const studentId = Number(b.dataset.resetStudentPwd);
        const name = b.dataset.name;
        if (!confirm(`Reset login password for ${name}? A new one-time temporary password will be generated.`)) return;
        try {
          const res = await api(`/api/faculty/class/students/${studentId}/reset-password`, {
            method: 'POST',
            body: '{}'
          });
          facultyState.oneTimeCredentialsModal = {
            username: res.username,
            temporaryPassword: res.temporaryPassword
          };
          toast('Student password reset.');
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
