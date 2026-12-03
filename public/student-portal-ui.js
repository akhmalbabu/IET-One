// IET One — Classic Apple / Pastel-Gradient Bento Dashboard Student Portal UI & Controller
// 100% View-Only Institutional Records: Overview, My Records, Attendance, Profile, Security
// Features: Floating Bento cards, solid black active pills, circular bubble calendar, diagonal-hatched progress bars

export function createStudentPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || ((n, cls) => '');
  const errorCard = ctx.errorCard || ((msg, retry) => `<div class="card error-card span-12"><div class="error-card-inner"><p class="sub error-msg">${esc(msg)}</p>${retry ? `<button class="btn secondary small error-retry-btn" onclick="${esc(retry)}">Retry</button>` : ''}</div></div>`);
  const loadingCard = ctx.loadingCard || ((msg) => `<div class="card loading-card span-12"><div class="loader-spinner"></div><p class="sub">${esc(msg || 'Loading…')}</p></div>`);

  const state = {
    // Sub-tab selection
    recordsSubTab: 'assignments', // 'assignments' | 'series' | 'internal'
    attendanceSubTab: 'day',      // 'day' | 'month' | 'sem'
    selectedSemesterNo: null,     // null means current active semester
    activeDate: null,             // YYYY-MM-DD
    activeMonth: null,            // YYYY-MM
    overviewFilter: 'ALL',        // 'ALL' | 'THEORY' | 'LAB' | 'FINAL_LOCKED' | 'PROVISIONAL'
    searchQuery: '',

    // Errors
    overviewError: null,
    recordsError: null,
    attendanceError: null,
    profileError: null,
    sessionsError: null,

    // Data cache
    overview: null,
    overviewLoading: false,
    records: null,
    recordsLoading: false,
    attendance: null,
    attendanceLoading: false,
    profile: null,
    profileLoading: false,
    notifications: [],
    notificationsOpen: false,
    sessions: null,

    // Modals
    syllabusModal: null, // { subjectCode, subjectTitle, credits, syllabus, syllabusKind }
    dayModal: null       // { date, sessions, activity }
  };

  window.__retryStudent = function (tab) {
    if (tab === 'overview') {
      state.overviewError = null;
      fetchOverview(true);
      fetchNotifications();
    } else if (tab === 'records') {
      state.recordsError = null;
      fetchRecords(true);
    } else if (tab === 'attendance') {
      state.attendanceError = null;
      fetchAttendance(true);
    } else if (tab === 'profile') {
      state.profileError = null;
      fetchProfile(true);
    } else if (tab === 'security') {
      state.sessionsError = null;
      fetchSessions();
    } else {
      state.overviewError = null;
      fetchOverview(true);
    }
  };

  // Helper: fetch Overview data
  async function fetchOverview(force = false) {
    if (state.overviewLoading && !force) return;
    state.overviewLoading = true;
    state.overviewError = null;
    try {
      const monthQuery = state.activeMonth ? `?month=${encodeURIComponent(state.activeMonth)}` : '';
      const data = await api(`/api/student/overview${monthQuery}`);
      state.overview = data;
      if (!state.activeMonth && data.calendar?.month) {
        state.activeMonth = data.calendar.month;
      }
    } catch (e) {
      state.overviewError = e.message;
      toast(e.message, true);
    } finally {
      state.overviewLoading = false;
      render();
    }
  }

  // Helper: fetch Records data
  async function fetchRecords(force = false) {
    if (state.recordsLoading && !force) return;
    state.recordsLoading = true;
    state.recordsError = null;
    try {
      const semQuery = state.selectedSemesterNo ? `?semesterNo=${state.selectedSemesterNo}` : '';
      const data = await api(`/api/student/records${semQuery}`);
      state.records = data;
      if (!state.selectedSemesterNo && data.selectedSemester?.semester_no) {
        state.selectedSemesterNo = data.selectedSemester.semester_no;
      }
    } catch (e) {
      state.recordsError = e.message;
      toast(e.message, true);
    } finally {
      state.recordsLoading = false;
      render();
    }
  }

  // Helper: fetch Attendance data
  async function fetchAttendance(force = false) {
    if (state.attendanceLoading && !force) return;
    state.attendanceLoading = true;
    state.attendanceError = null;
    try {
      const params = new URLSearchParams();
      if (state.selectedSemesterNo) params.set('semesterNo', state.selectedSemesterNo);
      if (state.activeDate) params.set('date', state.activeDate);
      if (state.activeMonth) params.set('month', state.activeMonth);

      const data = await api(`/api/student/attendance?${params.toString()}`);
      state.attendance = data;
      if (!state.activeDate && data.day?.activeDate) state.activeDate = data.day.activeDate;
      if (!state.activeMonth && data.month?.activeMonth) state.activeMonth = data.month.activeMonth;
    } catch (e) {
      state.attendanceError = e.message;
      toast(e.message, true);
    } finally {
      state.attendanceLoading = false;
      render();
    }
  }

  // Helper: fetch Profile data
  async function fetchProfile(force = false) {
    if (state.profileLoading && !force) return;
    state.profileLoading = true;
    state.profileError = null;
    try {
      const data = await api('/api/student/profile');
      state.profile = data;
    } catch (e) {
      state.profileError = e.message;
      toast(e.message, true);
    } finally {
      state.profileLoading = false;
      render();
    }
  }

  // Helper: fetch Notifications
  async function fetchNotifications() {
    try {
      const data = await api('/api/student/notifications');
      state.notifications = data.items || [];
    } catch { }
  }

  // Helper: fetch Security Sessions
  async function fetchSessions() {
    state.sessionsError = null;
    try {
      const data = await api('/api/student/security/sessions');
      state.sessions = data.items || [];
    } catch (e) {
      state.sessionsError = e.message;
    } finally {
      render();
    }
  }

  // --------------------------------------------------------------------------
  // BENTO UI ATOMS
  // --------------------------------------------------------------------------

  // Diagonal-hatched progress bar atom
  function renderProgressBar(percentage, displayLabel, isCoral = false) {
    const pct = Math.min(100, Math.max(0, Number(percentage) || 0));
    const fillColor = isCoral ? 'var(--bento-coral, #FF6B47)' : 'var(--bento-lime, #9EE84B)';
    const textColor = isCoral ? '#FFFFFF' : '#182908';
    return `
      <div class="bento-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" style="position:relative;height:24px;border-radius:12px;overflow:hidden;background:repeating-linear-gradient(-45deg,rgba(0,0,0,0.04),rgba(0,0,0,0.04) 8px,rgba(0,0,0,0.08) 8px,rgba(0,0,0,0.08) 16px);width:100%">
        <div class="bento-progress-fill" style="width:${pct}%;height:100%;background:${fillColor};border-radius:12px;transition:width 0.4s cubic-bezier(0.16,1,0.3,1)"></div>
        <span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;color:${pct > 40 ? textColor : 'var(--ink)'};text-shadow:0 1px 2px rgba(255,255,255,0.4)">
          ${esc(displayLabel || `${pct}%`)}
        </span>
      </div>
    `;
  }

  // Status pill atom: Final & Locked (sky-blue) vs Provisional (coral/amber)
  function renderStatusPill(status) {
    if (status === 'FINAL_LOCKED' || status === 'Final & Locked' || status === 'APPROVED') {
      return `<span class="bento-pill bento-pill-locked" title="Approved and Final Locked by Head of Department"><span aria-hidden="true" style="display:inline-flex;align-items:center">${ietIcon('lock', 'iet-icon-xs')}</span> Final &amp; Locked</span>`;
    }
    return `<span class="bento-pill bento-pill-provisional" title="Subject to tutor &amp; department review"><span aria-hidden="true" style="display:inline-flex;align-items:center">${ietIcon('clock', 'iet-icon-xs')}</span> Provisional</span>`;
  }

  // Top Floating Bar with Instant Search & Notification Bell
  function renderTopHeaderBar(studentName) {
    const unreadCount = state.notifications.filter(n => !n.read_at).length;
    return `
      <div class="bento-topbar-wrapper" style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px;flex-wrap:wrap">
        <div class="bento-search-box" style="flex:1;min-width:min(100%,260px);max-width:440px;position:relative">
          <input
            id="studentSearchInput"
            type="search"
            placeholder="Search subjects, marks, attendance..."
            value="${esc(state.searchQuery)}"
            aria-label="Instant search"
            style="width:100%;padding:10px 16px 10px 38px;border-radius:9999px;border:1px solid var(--border-subtle);background:var(--surface-card);color:var(--text-primary);font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,0.02);outline:none"
          >
          <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);opacity:0.4;pointer-events:none;display:flex;align-items:center">${ietIcon('search', 'iet-icon-sm')}</span>
        </div>

        <div style="display:flex;align-items:center;gap:12px;position:relative">
          <button id="studentNotifBell" type="button" class="bento-icon-btn" aria-label="Notifications" style="width:40px;height:40px;border-radius:50%;border:1px solid var(--border-subtle);background:var(--surface-subtle);color:var(--text-primary);display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer">
            ${ietIcon('bell', 'iet-icon-md')}
            ${unreadCount > 0 ? `<span style="position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:#FF3B30"></span>` : ''}
          </button>

          ${state.notificationsOpen ? renderNotificationsPopover() : ''}

          <div style="display:flex;align-items:center;gap:10px;padding:4px 12px 4px 6px;border-radius:9999px;background:var(--surface-subtle);border:1px solid var(--border-subtle);color:var(--text-primary)">
            <span class="avatar" style="width:32px;height:32px;font-size:13px" aria-hidden="true">${esc((studentName || 'Student').split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase())}</span>
            <span style="font-size:14px;font-weight:600">${esc(studentName || 'Student')}</span>
          </div>
        </div>
      </div>
    `;
  }

  // Notifications Popover Box
  function renderNotificationsPopover() {
    return `
      <div id="studentNotifPopover" class="bento-popover" style="position:absolute;right:0;top:48px;width:340px;max-width:calc(100vw - 32px);background:var(--surface-elevated);color:var(--text-primary);border-radius:20px;box-shadow:0 12px 36px rgba(0,0,0,0.18);border:1px solid var(--border-subtle);padding:16px;z-index:100">
        <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:10px;border-bottom:1px solid var(--border-subtle)">
          <strong style="font-size:15px">Academic Notifications</strong>
          <span style="font-size:12px;opacity:0.6">${state.notifications.length} alerts</span>
        </div>
        <div style="max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;margin-top:10px">
          ${state.notifications.length ? state.notifications.map(n => `
            <div style="padding:10px;border-radius:12px;background:var(--surface-subtle);font-size:13px">
              <strong style="display:block;margin-bottom:2px;color:var(--text-primary)">${esc(n.title)}</strong>
              <p style="margin:0;opacity:0.8;font-size:12px;line-height:1.4">${esc(n.body)}</p>
              <small style="display:block;margin-top:4px;opacity:0.4;font-size:11px">${esc(n.created_at || '')}</small>
            </div>
          `).join('') : '<div style="text-align:center;padding:20px 0;opacity:0.5;font-size:13px">No recent notifications</div>'}
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 1. OVERVIEW TAB (Asymmetric 2-Column Bento Dashboard)
  // --------------------------------------------------------------------------
  function renderOverview() {
    const ws = getState();
    const student = ws?.studentProfile || {};

    if (state.overviewError) {
      return `<div class="bento-grid-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${errorCard(state.overviewError, "window.__retryStudent('overview')")}</div></div>`;
    }

    if (!state.overview && !state.overviewLoading) {
      fetchOverview();
      fetchNotifications();
      return `<div class="bento-grid-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your academic dashboard…')}</div></div>`;
    }

    if (!state.overview || state.overviewLoading) {
      return `<div class="bento-grid-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your academic dashboard…')}</div></div>`;
    }

    const data = state.overview || {};
    const kpis = data.kpis || {};
    const internalKpi = kpis.internal || {};
    const attKpi = kpis.attendance || {};
    const calendar = data.calendar || { days: [] };
    const facultyList = data.facultyList || [];

    // Filter subjects
    let subjects = data.subjects || [];
    if (state.overviewFilter === 'THEORY') {
      subjects = subjects.filter(s => s.category === 'THEORY' || s.category === 'BSC' || s.category === 'PCC');
    } else if (state.overviewFilter === 'LAB') {
      subjects = subjects.filter(s => s.category === 'LAB' || s.category === 'ESC' || s.category === 'PCC_LAB');
    } else if (state.overviewFilter === 'FINAL_LOCKED') {
      subjects = subjects.filter(s => s.status === 'FINAL_LOCKED');
    } else if (state.overviewFilter === 'PROVISIONAL') {
      subjects = subjects.filter(s => s.status === 'PROVISIONAL');
    }

    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase();
      subjects = subjects.filter(s =>
        s.subjectCode.toLowerCase().includes(q) ||
        s.subjectTitle.toLowerCase().includes(q) ||
        (s.handlingDeptCode || '').toLowerCase().includes(q)
      );
    }

    // Left Column Content:
    // Top Row: 2 Equal KPI Cards
    const internalCard = `
      <div class="bento-card bento-card-kpi" style="flex:1 1 200px;min-width:min(100%,180px)">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:8px">
          <span style="font-size:13px;font-weight:600;opacity:0.7">Internal Score</span>
          <a href="${pathFor('My Records')}" data-nav="My Records" class="bento-icon-link" aria-label="Go to My Records" style="display:inline-flex;align-items:center">${ietIcon('arrow-up-right', 'iet-icon-sm')}</a>
        </div>
        <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:8px">
          <strong class="bento-kpi-val" style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums">
            ${internalKpi.earned !== undefined ? internalKpi.earned : '—'}<span style="font-size:16px;opacity:0.5"> / ${internalKpi.max || 50}</span>
          </strong>
          <span class="bento-pill ${internalKpi.isHigh ? 'bento-pill-lime' : 'bento-pill-coral'}" style="margin-left:auto">
            ${internalKpi.isHigh ? 'High' : 'Needs Focus'}
          </span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;opacity:0.7">
          <span>Semester ${student.current_semester || '1'}</span>
          ${renderStatusPill(internalKpi.lockStatus)}
        </div>
      </div>
    `;

    const attendanceCard = `
      <div class="bento-card bento-card-kpi" style="flex:1 1 200px;min-width:min(100%,180px)">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:8px">
          <span style="font-size:13px;font-weight:600;opacity:0.7">Attendance Rate</span>
          <a href="${pathFor('Attendance')}" data-nav="Attendance" class="bento-icon-link" aria-label="Go to Attendance" style="display:inline-flex;align-items:center">${ietIcon('arrow-up-right', 'iet-icon-sm')}</a>
        </div>
        <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:8px">
          <strong class="bento-kpi-val" style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums">
            ${attKpi.regularRate !== undefined ? attKpi.regularRate : 100}%
          </strong>
          <span class="bento-pill ${attKpi.isEligible ? 'bento-pill-lime' : 'bento-pill-coral'}" style="margin-left:auto">
            ${attKpi.isEligible ? 'Eligible ≥75%' : 'Below 75%'}
          </span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;opacity:0.7">
          <span>${attKpi.regularAttendedHours || 0} / ${attKpi.regularConductedHours || 0} hrs</span>
          <span class="bento-pill bento-pill-sky">+${attKpi.activityHours || 0} hrs Activity</span>
        </div>
      </div>
    `;

    // Bottom Main Card: My Subjects & Marks
    const filterTabs = [
      { id: 'ALL', label: 'All' },
      { id: 'THEORY', label: 'Theory' },
      { id: 'LAB', label: 'Lab' },
      { id: 'FINAL_LOCKED', label: 'Final & Locked' },
      { id: 'PROVISIONAL', label: 'Provisional' }
    ];

    const subjectsCard = `
      <div class="bento-card" style="margin-top:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0;font-size:18px;font-weight:700">My Subjects &amp; Marks</h2>
            <small style="opacity:0.6;font-size:12px">Semester ${student.current_semester || '1'} enrolled courses</small>
          </div>
          <div class="bento-filter-pills" style="display:flex;gap:6px;flex-wrap:wrap">
            ${filterTabs.map(f => `
              <button
                type="button"
                data-overview-filter="${f.id}"
                class="bento-pill-btn ${state.overviewFilter === f.id ? 'active' : ''}"
              >${f.label}</button>
            `).join('')}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px">
          ${subjects.length ? subjects.map(s => `
            <div class="bento-subject-row" style="padding:14px;border-radius:18px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:8px">
                <div>
                  <strong style="font-size:15px;color:var(--text-primary)">${esc(s.subjectTitle)}</strong>
                  <div style="display:flex;align-items:center;gap:8px;margin-top:2px;font-size:12px;opacity:0.6">
                    <span style="font-weight:600">${esc(s.subjectCode)}</span>
                    <span>•</span>
                    <span>Dept: ${esc(s.handlingDeptCode || 'CS')}</span>
                    <span>•</span>
                    <span>${s.credits} Credits</span>
                  </div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:16px;font-weight:800;font-variant-numeric:tabular-nums;color:#111827">
                    ${s.finalInternalMark} <span style="font-size:12px;opacity:0.5">/ ${s.internalMax}</span>
                  </div>
                  ${renderStatusPill(s.status)}
                </div>
              </div>
              ${renderProgressBar(s.progressPercent, `${s.finalInternalMark} / ${s.internalMax} (${s.progressPercent}%)`, s.progressPercent < 50)}
            </div>
          `).join('') : '<div style="text-align:center;padding:32px 0;opacity:0.5">No subjects match the selected filter</div>'}
        </div>

        <div style="margin-top:20px;text-align:center">
          <a href="${pathFor('My Records')}" data-nav="My Records" class="bento-btn-primary" style="display:inline-block;width:100%;text-align:center">
            View all records
          </a>
        </div>
      </div>
    `;

    // Optional B.Tech Minor Programme Bento Card (Zero touch on regular tables/cards)
    let minorCard = '';
    const mp = data.minor_programme || data.minorProgramme;
    if (mp && mp.trackCode) {
      const minorSubs = mp.subjects || [];
      const isStopped = mp.status === 'stopped_failed';
      const isCompleted = mp.status === 'completed';
      const statusPill = isCompleted
        ? `<span class="bento-pill bento-pill-lime">Completed</span>`
        : isStopped
          ? `<span class="bento-pill bento-pill-coral">Discontinued at S${mp.stoppedAtSemester || mp.currentMinorSemester}</span>`
          : `<span class="bento-pill bento-pill-lime">Active · S${mp.currentMinorSemester}</span>`;

      minorCard = `
        <div class="bento-card" style="margin-top:16px">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <h2 style="margin:0;font-size:18px;font-weight:700">My Minor Programme (Optional)</h2>
                ${statusPill}
              </div>
              <div style="display:flex;align-items:center;gap:8px;margin-top:4px;font-size:12.5px;opacity:0.7;flex-wrap:wrap">
                <strong>${esc(mp.trackTitle)}</strong>
                <span>•</span>
                <span>Code: <code>${esc(mp.trackCode)}</code></span>
                <span>•</span>
                <span>Offering Dept: <strong>${esc(mp.offeringDeptName)} (${esc(mp.offeringDeptCode)})</strong></span>
                <span>•</span>
                <span>Track Range: <strong>${esc(mp.rangeLabel)}</strong></span>
              </div>
            </div>
            <div style="font-size:12px;opacity:0.7">
              <span>Weekly Cap: <strong>${mp.weeklyMaxHours || 3} hrs/wk</strong> (Extra Hours)</span>
            </div>
          </div>

          <div style="font-size:12.5px;padding:10px 14px;border-radius:12px;background:rgba(0,113,227,0.06);color:var(--ink);margin-bottom:14px">
            ${ietIcon('info', 'iet-icon-xs')} <strong>Separate Extra-Hours Track:</strong> Conducted outside the regular 6-period timetable (09:30 AM – 04:30 PM). 100% isolated from regular attendance, internal marks, and regular B.Tech semester advancement.
          </div>

          <div style="display:flex;flex-direction:column;gap:12px">
            ${minorSubs.length > 0 ? minorSubs.map(s => {
        const sType = String(s.subject_type || 'theory').toLowerCase();
        const isProjOrLab = sType === 'lab' || sType === 'project';
        const typeLabel = sType === 'project' ? 'Project' : (sType === 'lab' ? 'Lab / Practical' : 'Theory');
        const examBadge = s.university_exam_status === 'passed'
          ? '<span class="bento-pill bento-pill-lime">Univ Exam: Passed</span>'
          : s.university_exam_status === 'failed'
            ? '<span class="bento-pill bento-pill-coral">Univ Exam: Failed</span>'
            : '<span class="bento-pill">Univ Exam: Pending</span>';
        return `
              <div class="bento-subject-row" style="padding:14px;border-radius:18px;background:var(--surface-subtle);border:1px solid var(--line-soft)">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:8px;flex-wrap:wrap">
                  <div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                      <span class="badge" style="font-size:11px;font-weight:700">Semester ${s.semester}</span>
                      <span class="badge" style="font-size:11px">${typeLabel}</span>
                      ${examBadge}
                    </div>
                    <strong style="font-size:15px;color:var(--ink);display:block">${esc(s.title || s.subject_title)}</strong>
                    <div style="display:flex;align-items:center;gap:8px;margin-top:2px;font-size:12px;opacity:0.75;flex-wrap:wrap">
                      <span style="font-weight:600">${esc(s.subject_code)}</span>
                      <span>•</span>
                      <span>Faculty: ${esc(s.faculty_name || 'Assigned Staff')}</span>
                      <span>•</span>
                      <span>${s.credits} Credits</span>
                    </div>
                  </div>
                  <div style="text-align:right">
                    <div style="font-size:16px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--ink)">
                      ${s.total_internal !== null && s.total_internal !== undefined ? s.total_internal : '—'} <span style="font-size:12px;opacity:0.6">/ 50</span>
                    </div>
                    <div style="font-size:12px;opacity:0.85;margin-top:2px">
                      ${s.submission_status === 'final_locked' ? '<span class="bento-pill bento-pill-lime">Final &amp; Locked</span>' : '<span class="bento-pill bento-pill-amber">Provisional</span>'}
                    </div>
                  </div>
                </div>

                <div style="display:flex;gap:16px;align-items:center;justify-content:space-between;font-size:12px;opacity:0.85;padding-top:8px;border-top:1px solid var(--line-soft);flex-wrap:wrap">
                  <div>Extra Hours Attended: <strong>${s.attendedHours || 0} / ${s.totalConductedHours || 0} hrs</strong> (${s.attendancePct ?? 100}%)</div>
                  <div>Regularity Score: <strong>${s.regularity_score !== null && s.regularity_score !== undefined ? s.regularity_score : '—'} / 5</strong></div>
                  ${isProjOrLab ? `
                    <div>Practical / Work: <strong>${s.practical_score !== null && s.practical_score !== undefined ? s.practical_score : '—'} / 30</strong></div>
                    <div>Internal Review: <strong>${s.internal_exam_score !== null && s.internal_exam_score !== undefined ? s.internal_exam_score : '—'} / 15</strong></div>
                  ` : `
                    <div>Assignment: <strong>${s.assignment_score !== null && s.assignment_score !== undefined ? s.assignment_score : '—'} / 15</strong></div>
                    <div>Series: <strong>${s.series_score !== null && s.series_score !== undefined ? s.series_score : '—'} / 30</strong></div>
                  `}
                </div>
              </div>
              `;
      }).join('') : '<div style="text-align:center;padding:16px 0;opacity:0.6">No subjects configured for this Minor track yet.</div>'}
          </div>
        </div>
      `;
    }

    // Right Column Content:
    // Top Card: Monthly Bubble Calendar Preview
    const calendarCard = `
      <div class="bento-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
          <div>
            <h2 style="margin:0;font-size:18px;font-weight:700">Class Attendance</h2>
            <small style="opacity:0.6;font-size:12px">Monthly day-by-day record</small>
          </div>
          <div style="position:relative">
            <span class="bento-pill-black" style="font-size:12px">
              ${esc(calendar.month || state.activeMonth || 'Current Month')}
            </span>
          </div>
        </div>

        <div class="bento-calendar-grid" style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;text-align:center;margin-bottom:12px">
          ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `
            <div style="font-size:11px;font-weight:700;opacity:0.4;padding:4px 0">${w}</div>
          `).join('')}

          ${calendar.days.map(d => {
      let bg = 'rgba(0,0,0,0.03)';
      let color = '#9CA3AF';
      let symbol = d.day;
      let title = `${d.date}: No classes`;

      if (d.isWeekend) {
        bg = 'rgba(0,0,0,0.02)';
        color = '#D1D5DB';
        title = `${d.date}: Weekend`;
      } else if (d.status === 'PRESENT') {
        bg = 'var(--bento-lime, #9EE84B)';
        color = '#182908';
        symbol = ietIcon('check', 'iet-icon-sm');
        title = `${d.date}: Present (${d.presentHours} hrs)`;
      } else if (d.status === 'ABSENT') {
        bg = 'var(--bento-coral, #FF6B47)';
        color = '#FFFFFF';
        symbol = ietIcon('x', 'iet-icon-sm');
        title = `${d.date}: Absent (${d.conductedHours} hrs)`;
      }

      return `
              <button
                type="button"
                data-calendar-day="${esc(d.date)}"
                class="bento-calendar-bubble"
                title="${esc(title)}${d.hasActivity ? ' · ' + esc(d.activityTitle) : ''}"
                style="aspect-ratio:1;border-radius:50%;border:none;background:${bg};color:${color};font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;transition:transform 0.15s ease"
              >
                ${symbol}
                ${d.hasActivity ? `<span style="position:absolute;top:2px;right:2px;color:#0284C7;display:flex">${ietIcon('star', 'iet-icon-xs')}</span>` : ''}
              </button>
            `;
    }).join('')}
        </div>

        <div style="display:flex;align-items:center;justify-content:space-around;padding-top:10px;border-top:1px solid rgba(0,0,0,0.06);font-size:11px;opacity:0.7">
          <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:var(--bento-lime, #9EE84B)"></span> Present</span>
          <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:var(--bento-coral, #FF6B47)"></span> Absent</span>
          <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:rgba(0,0,0,0.04)"></span> Off</span>
          <span style="display:flex;align-items:center;gap:4px;color:#0284C7">${ietIcon('star', 'iet-icon-xs')} Activity</span>
        </div>
      </div>
    `;

    // Bottom Card: My Subjects & Faculty (Clickable Syllabus Drawer)
    const facultyCard = `
      <div class="bento-card" style="margin-top:16px">
        <div style="margin-bottom:14px">
          <h2 style="margin:0;font-size:18px;font-weight:700">My Subjects &amp; Faculty</h2>
          <small style="opacity:0.6;font-size:12px">Click any subject to view syllabus</small>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px">
          ${facultyList.map(f => `
            <div
              data-open-syllabus="${esc(f.subjectCode)}"
              class="bento-faculty-row"
              style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:14px;cursor:pointer"
            >
              <div>
                <strong style="font-size:14px;color:var(--text-primary)">${esc(f.subjectTitle)}</strong>
                <div style="font-size:12px;opacity:0.6">${esc(f.subjectCode)} · ${esc(f.handlingDeptCode || 'CS')} · ${f.credits} Credits</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="avatar" style="width:28px;height:28px;font-size:11px" aria-hidden="true">${esc(f.facultyName.split(' ').map(x => x[0]).slice(0, 2).join(''))}</span>
                <span style="font-size:13px;font-weight:600">${esc(f.facultyName)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    return `
      <div class="bento-root">
        ${renderTopHeaderBar(student.legal_name)}

        <div class="bento-asymmetric-grid" style="display:grid;grid-template-columns:1.2fr 0.8fr;gap:20px;align-items:start">
          <div class="bento-col-left">
            <div style="display:flex;gap:16px;flex-wrap:wrap">
              ${internalCard}
              ${attendanceCard}
            </div>
            ${subjectsCard}
            ${minorCard}
          </div>

          <div class="bento-col-right">
            ${calendarCard}
            ${facultyCard}
          </div>
        </div>

        ${renderSyllabusModal()}
        ${renderDayModal()}
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 2. MY RECORDS TAB (3 Exact Sub-Tabs: Assignments, Series, Internal)
  // --------------------------------------------------------------------------
  function renderRecords() {
    const ws = getState();
    const student = ws?.studentProfile || {};

    if (state.recordsError) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${errorCard(state.recordsError, "window.__retryStudent('records')")}</div></div>`;
    }

    if (!state.records && !state.recordsLoading) {
      fetchRecords();
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your academic records…')}</div></div>`;
    }

    if (!state.records || state.recordsLoading) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your academic records…')}</div></div>`;
    }

    const data = state.records || {};
    const sem = data.selectedSemester || {};
    const semesters = data.availableSemesters || [];

    const isSelectedArchived = sem.csr_status === 'locked_archived' || sem.enrollment_status === 'COMPLETED' || student.academic_status === 'graduated';
    const stickyBar = `
      <div class="bento-sticky-filter" style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:20px;padding:12px 18px;border-radius:18px;background:var(--surface-card);backdrop-filter:blur(16px);border:1px solid var(--border-subtle);flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <label for="recordsSemSelect" style="font-size:13px;font-weight:600;opacity:0.7">Semester:</label>
          <select id="recordsSemSelect" class="bento-select" style="padding:6px 14px;border-radius:9999px;border:1px solid var(--input-border);background:var(--input-bg);font-size:13px;font-weight:600">
            ${semesters.map(s => {
      const statusTag = s.semester_no === (student.current_semester || 1) && student.academic_status !== 'graduated'
        ? 'Current'
        : (s.csr_status === 'locked_archived' ? 'Archived' : (s.is_enrolled ? 'Recorded' : 'Upcoming'));
      const ayTag = s.academic_year_code ? ` · ${esc(s.academic_year_code)}` : '';
      return `<option value="${s.semester_no}" ${state.selectedSemesterNo === s.semester_no ? 'selected' : ''}>Semester ${s.semester_no}${ayTag} (${statusTag})</option>`;
    }).join('')}
          </select>
          ${isSelectedArchived ? `<span class="badge ok" style="font-size:11px">${ietIcon('lock', 'iet-icon-xs')} Archived &amp; Final Locked</span>` : ''}
        </div>

        <div style="display:flex;align-items:center;gap:12px">
          <span class="bento-pill bento-pill-locked" style="font-size:12px;display:inline-flex;align-items:center;gap:5px">
            ${ietIcon('lock', 'iet-icon-xs')} View-Only Institutional Records
          </span>
          <button id="printRecordsBtn" type="button" class="bento-pill-btn" style="background:var(--surface-card);border:1px solid var(--border-subtle);display:flex;align-items:center;gap:6px">
            ${ietIcon('printer', 'iet-icon-xs')} Print Records
          </button>
        </div>
      </div>
    `;

    // 3 Exact Sub-Tabs Navigation (Solid black active pill)
    const subTabs = [
      { id: 'assignments', label: '1. Assignments Mark' },
      { id: 'series', label: '2. Series Exam Marks' },
      { id: 'internal', label: '3. Internal Mark' }
    ];

    const tabNav = `
      <nav class="bento-segmented-control" aria-label="Records sub-tabs" style="display:flex;gap:8px;margin-bottom:20px;background:rgba(0,0,0,0.04);padding:4px;border-radius:9999px;width:fit-content;max-width:100%;overflow-x:auto">
        ${subTabs.map(t => `
          <button
            type="button"
            data-records-subtab="${t.id}"
            class="bento-segment-btn ${state.recordsSubTab === t.id ? 'active' : ''}"
            style="padding:8px 20px;border-radius:9999px;border:none;cursor:pointer;font-size:13px;font-weight:700;white-space:nowrap;flex:0 0 auto;min-width:max-content;transition:all 0.2s"
          >
            ${t.label}
          </button>
        `).join('')}
      </nav>
    `;

    let subTabContent = '';
    if (state.recordsSubTab === 'assignments') {
      subTabContent = renderAssignmentsSubTab(data.assignments || []);
    } else if (state.recordsSubTab === 'series') {
      subTabContent = renderSeriesSubTab(data.series || []);
    } else if (state.recordsSubTab === 'internal') {
      subTabContent = renderInternalSubTab(data.internal || []);
    }

    return `
      <div class="bento-root">
        ${renderTopHeaderBar(student.legal_name)}
        ${stickyBar}
        ${tabNav}
        <div class="bento-subtab-body">
          ${subTabContent}
        </div>
      </div>
    `;
  }

  // Sub-Tab 1: Assignments Mark
  function renderAssignmentsSubTab(items) {
    if (!items.length) {
      return `<div class="bento-card"><div class="empty">No assignment marks recorded for this semester.</div></div>`;
    }

    return `
      <div class="bento-card">
        <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Assignments Mark Evaluation</h2>
        <div style="display:flex;flex-direction:column;gap:16px">
          ${items.map(item => `
            <div style="padding:16px;border-radius:20px;background:var(--surface-subtle);border:1px solid var(--border-subtle)">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
                <div>
                  <strong style="font-size:16px;color:var(--text-primary)">${esc(item.subjectTitle)}</strong>
                  <div style="font-size:12px;opacity:0.6;margin-top:2px">
                    ${esc(item.subjectCode)} · Dept: ${esc(item.handlingDeptCode || 'CS')} · ${item.credits} Credits
                  </div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:18px;font-weight:800;font-variant-numeric:tabular-nums">
                    ${item.totalScore} <span style="font-size:13px;opacity:0.5">/ ${item.totalMax}</span>
                  </div>
                  ${renderStatusPill(item.status)}
                </div>
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:12px">
                ${item.entries.map(e => `
                  <div style="padding:10px;border-radius:12px;background:rgba(0,0,0,0.02)">
                    <small style="display:block;opacity:0.6;font-size:11px">${esc(e.name)}</small>
                    <strong style="font-size:14px;font-variant-numeric:tabular-nums">${e.score} / ${e.maxScore}</strong>
                  </div>
                `).join('')}
              </div>

              ${renderProgressBar(item.percentage, `${item.totalScore} / ${item.totalMax} (${item.percentage}%)`, item.percentage < 50)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Sub-Tab 2: Series Exam Marks
  function renderSeriesSubTab(items) {
    if (!items.length) {
      return `<div class="bento-card"><div class="empty">No series exam marks recorded for this semester.</div></div>`;
    }

    return `
      <div class="bento-card">
        <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Continuous Assessment Series Examination Marks</h2>
        <div style="display:flex;flex-direction:column;gap:16px">
          ${items.map(item => `
            <div style="padding:16px;border-radius:20px;background:var(--surface-subtle);border:1px solid var(--border-subtle)">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
                <div>
                  <strong style="font-size:16px;color:var(--text-primary)">${esc(item.subjectTitle)}</strong>
                  <div style="font-size:12px;opacity:0.6;margin-top:2px">
                    ${esc(item.subjectCode)} · Dept: ${esc(item.handlingDeptCode || 'CS')} · ${item.credits} Credits
                  </div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:18px;font-weight:800;font-variant-numeric:tabular-nums">
                    ${item.totalScore} <span style="font-size:13px;opacity:0.5">/ ${item.totalMax}</span>
                  </div>
                  ${renderStatusPill(item.status)}
                </div>
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:12px">
                ${item.entries.map(e => `
                  <div style="padding:10px;border-radius:12px;background:rgba(0,0,0,0.02)">
                    <small style="display:block;opacity:0.6;font-size:11px">${esc(e.name)}</small>
                    <strong style="font-size:14px;font-variant-numeric:tabular-nums">${e.score} / ${e.maxScore}</strong>
                  </div>
                `).join('')}
              </div>

              ${renderProgressBar(item.normalizedScore, `Normalized: ${item.normalizedScore}%`, item.normalizedScore < 50)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Sub-Tab 3: Internal Mark
  function renderInternalSubTab(items) {
    if (!items.length) {
      return `<div class="bento-card"><div class="empty">No consolidated internal marks available yet.</div></div>`;
    }

    return `
      <div class="bento-card">
        <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Consolidated Internal Marks Sheet</h2>
        <p style="font-size:13px;opacity:0.7;margin:-10px 0 16px">
          Auto-calculated directly from Faculty and Tutor evaluation sheets. Governed by scheme assessment rules.
        </p>

        <div class="table-scroll">
          <table style="width:100%;border-collapse:separate;border-spacing:0 8px">
            <thead>
              <tr style="font-size:12px;opacity:0.6;text-align:left">
                <th style="padding:8px 12px">Subject</th>
                <th style="padding:8px 12px">Part 1 (Assign / Practical)</th>
                <th style="padding:8px 12px">Part 2 (Series / Lab Exam)</th>
                <th style="padding:8px 12px">Part 3 (Regularity)</th>
                <th style="padding:8px 12px">Total Internal</th>
                <th style="padding:8px 12px;min-width:140px">Progress</th>
                <th style="padding:8px 12px">Status</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(i => {
      const isLab = i.isLab || !!i.labBreakdown;
      const part1Label = isLab ? `Practical: ${i.labBreakdown?.practicalRecordViva ?? i.assignmentScore} / 30` : `Assign: ${i.theoryBreakdown?.finalAssignment ?? i.assignmentScore} / 15`;
      const part2Label = isLab ? `Lab Exam: ${i.labBreakdown?.internalExam ?? i.seriesScore} / 15` : `Series (Best 2): ${i.theoryBreakdown?.finalSeries ?? i.seriesScore} / 30`;
      const part3Label = isLab ? `Regularity: ${i.labBreakdown?.regularityMark ?? i.otherScore} / 5` : `Regularity: ${i.theoryBreakdown?.regularityMark ?? i.otherScore} / 5`;

      return `
                  <tr style="background:var(--surface-subtle);border-radius:14px">
                    <td style="padding:12px;font-weight:600">
                      <div>${esc(i.subjectTitle)} ${isLab ? '<span class="badge" style="font-size:10px;margin-left:4px">LAB</span>' : ''}</div>
                      <small style="opacity:0.5;font-weight:normal">${esc(i.subjectCode)} · ${esc(i.handlingDeptCode || 'CS')}</small>
                    </td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">${part1Label}</td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">${part2Label}</td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">${part3Label}</td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums;font-weight:800;font-size:15px;color:var(--blue)">
                      ${i.finalInternalMark} <span style="font-size:12px;opacity:0.5">/ ${i.internalMax}</span>
                    </td>
                    <td style="padding:12px">
                      ${renderProgressBar(i.progressPercent, `${i.finalInternalMark} / ${i.internalMax}`, i.progressPercent < 50)}
                    </td>
                    <td style="padding:12px">
                      ${renderStatusPill(i.status)}
                    </td>
                  </tr>
                `;
    }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 3. ATTENDANCE TAB (3 Exact Sub-Tabs: Day, Month, Sem)
  // --------------------------------------------------------------------------
  function renderAttendance() {
    const ws = getState();
    const student = ws?.studentProfile || {};

    if (state.attendanceError) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${errorCard(state.attendanceError, "window.__retryStudent('attendance')")}</div></div>`;
    }

    if (!state.attendance && !state.attendanceLoading) {
      fetchAttendance();
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your attendance records…')}</div></div>`;
    }

    if (!state.attendance || state.attendanceLoading) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading your attendance records…')}</div></div>`;
    }

    const data = state.attendance || {};
    const summary = data.summary || {};
    const sem = data.selectedSemester || {};
    const attSemesters = data.availableSemesters || [];
    const isAttArchived = sem.csr_status === 'locked_archived' || student.academic_status === 'graduated';

    const attSemBar = attSemesters.length ? `
      <div class="bento-sticky-filter" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;padding:10px 16px;border-radius:16px;background:var(--surface-card);border:1px solid var(--border-subtle);flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label for="attendanceSemSelect" style="font-size:13px;font-weight:600;opacity:0.75">Semester:</label>
          <select id="attendanceSemSelect" class="bento-select" style="padding:6px 14px;border-radius:9999px;border:1px solid var(--input-border);background:var(--input-bg);font-size:13px;font-weight:600">
            ${attSemesters.map(s => {
      const statusTag = s.semester_no === (student.current_semester || 1) && student.academic_status !== 'graduated'
        ? 'Current'
        : (s.csr_status === 'locked_archived' ? 'Archived' : (s.is_enrolled ? 'Recorded' : 'Upcoming'));
      const ayTag = s.academic_year_code ? ` · ${esc(s.academic_year_code)}` : '';
      return `<option value="${s.semester_no}" ${(state.selectedSemesterNo || sem.semester_no || student.current_semester) === s.semester_no ? 'selected' : ''}>Semester ${s.semester_no}${ayTag} (${statusTag})</option>`;
    }).join('')}
          </select>
          ${isAttArchived ? `<span class="badge ok" style="font-size:11px">${ietIcon('lock', 'iet-icon-xs')} Archived Historical Semester</span>` : ''}
        </div>
      </div>
    ` : '';

    // Top Summary KPI Strip
    const kpiStrip = `${attSemBar}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:20px">
        <div class="bento-card bento-card-kpi">
          <small style="font-size:12px;font-weight:600;opacity:0.7">Regular Attendance %</small>
          <div style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;margin:6px 0">
            ${summary.regularRate !== undefined ? summary.regularRate : 100}%
          </div>
          <span class="bento-pill ${summary.isEligible ? 'bento-pill-lime' : 'bento-pill-coral'}">
            ${summary.isEligible ? 'Eligible ≥75%' : 'Below 75%'}
          </span>
        </div>

        <div class="bento-card bento-card-kpi">
          <small style="font-size:12px;font-weight:600;opacity:0.7">Regular Hours</small>
          <div style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;margin:6px 0">
            ${summary.regularAttendedHours || 0} <span style="font-size:16px;opacity:0.5">/ ${summary.regularConductedHours || 0} hrs</span>
          </div>
          <small style="opacity:0.6;font-size:12px">${summary.regularAbsentHours || 0} hrs absent</small>
        </div>

        <div class="bento-card bento-card-kpi">
          <small style="font-size:12px;font-weight:600;opacity:0.7">Activity Attendance</small>
          <div style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;margin:6px 0">
            +${summary.activityHours || 0} <span style="font-size:16px;opacity:0.5">hrs</span>
          </div>
          <span class="bento-pill bento-pill-sky">Class Tutor Credited</span>
        </div>

        <div class="bento-card bento-card-kpi">
          <small style="font-size:12px;font-weight:600;opacity:0.7">Effective Policy-Adjusted %</small>
          <div style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;margin:6px 0">
            ${summary.effectiveRate !== undefined ? summary.effectiveRate : 100}%
          </div>
          <small style="opacity:0.6;font-size:12px">Includes credited extracurricular</small>
        </div>
      </div>
    `;

    // 3 Exact Sub-Tabs Navigation
    const subTabs = [
      { id: 'day', label: '1. Day Attendance' },
      { id: 'month', label: '2. Month Attendance' },
      { id: 'sem', label: '3. Sem Attendance' }
    ];

    const tabNav = `
      <nav class="bento-segmented-control" aria-label="Attendance sub-tabs" style="display:flex;gap:8px;margin-bottom:20px;background:rgba(0,0,0,0.04);padding:4px;border-radius:9999px;width:fit-content;max-width:100%;overflow-x:auto">
        ${subTabs.map(t => `
          <button
            type="button"
            data-attendance-subtab="${t.id}"
            class="bento-segment-btn ${state.attendanceSubTab === t.id ? 'active' : ''}"
            style="padding:8px 20px;border-radius:9999px;border:none;cursor:pointer;font-size:13px;font-weight:700;white-space:nowrap;flex:0 0 auto;min-width:max-content;transition:all 0.2s"
          >
            ${t.label}
          </button>
        `).join('')}
      </nav>
    `;

    let subTabContent = '';
    if (state.attendanceSubTab === 'day') {
      subTabContent = renderDayAttendanceSubTab(data.day || {});
    } else if (state.attendanceSubTab === 'month') {
      subTabContent = renderMonthAttendanceSubTab(data.month || {});
    } else if (state.attendanceSubTab === 'sem') {
      subTabContent = renderSemAttendanceSubTab(data.sem || {});
    }

    return `
      <div class="bento-root">
        ${renderTopHeaderBar(student.legal_name)}
        ${kpiStrip}
        ${tabNav}
        <div class="bento-subtab-body">
          ${subTabContent}
        </div>
      </div>
    `;
  }

  // Sub-Tab 1: Day Attendance (6-Period College Timetable Register Grid)
  function renderDayAttendanceSubTab(dayData) {
    const sessions = dayData.sessions || [];
    const act = dayData.activityCredit;
    const curDate = dayData.activeDate || state.activeDate || new Date().toISOString().slice(0, 10);

    const defaultPeriods = [
      { period: 1, label: '1st Hour', compactTime: '09:30–10:30', timeRange: '09:30 AM – 10:30 AM', status: 'NOT_CONDUCTED', displaySymbol: '—' },
      { period: 2, label: '2nd Hour', compactTime: '10:30–11:30', timeRange: '10:30 AM – 11:30 AM', status: 'NOT_CONDUCTED', displaySymbol: '—' },
      { period: 3, label: '3rd Hour', compactTime: '11:30–12:30', timeRange: '11:30 AM – 12:30 PM', status: 'NOT_CONDUCTED', displaySymbol: '—' },
      { period: 4, label: '4th Hour', compactTime: '01:30–02:30', timeRange: '01:30 PM – 02:30 PM', status: 'NOT_CONDUCTED', displaySymbol: '—' },
      { period: 5, label: '5th Hour', compactTime: '02:30–03:30', timeRange: '02:30 PM – 03:30 PM', status: 'NOT_CONDUCTED', displaySymbol: '—' },
      { period: 6, label: '6th Hour', compactTime: '03:30–04:30', timeRange: '03:30 PM – 04:30 PM', status: 'NOT_CONDUCTED', displaySymbol: '—' }
    ];
    const periods = (dayData.periods && dayData.periods.length === 6) ? dayData.periods : defaultPeriods;

    return `
      <div class="bento-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0;font-size:18px;font-weight:700">6-Period Daily Attendance Register</h2>
            <small style="opacity:0.6;font-size:12px">College timetable schedule · 6 daily instruction periods (09:30 AM – 04:30 PM)</small>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <input
              id="attendanceDatePicker"
              type="date"
              value="${esc(curDate)}"
              class="bento-date-input"
              style="padding:6px 14px;border-radius:9999px;border:1px solid rgba(0,0,0,0.1);background:#FFF;font-size:13px;font-weight:600"
            >
          </div>
        </div>

        ${act ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-radius:16px;background:rgba(2,132,199,0.08);border:1px solid rgba(2,132,199,0.2);margin-bottom:16px">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="color:#0284C7;display:flex">${ietIcon('star', 'iet-icon-md')}</span>
              <div>
                <strong style="color:#0369A1;font-size:14px">${esc(act.activity_name)}</strong>
                <small style="display:block;opacity:0.7;font-size:12px">Approved by ${esc(act.approved_by_name || 'Class Tutor')}</small>
              </div>
            </div>
            <span class="bento-pill bento-pill-sky">+${Math.round((act.duration_minutes / 60) * 10) / 10} hrs Credited</span>
          </div>
        ` : ''}

        <!-- 6-Period Daily Register Timetable Grid -->
        <div class="timetable-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:24px">
          ${periods.map(p => {
      const isPresent = p.status === 'PRESENT';
      const isAbsent = p.status === 'ABSENT';
      const isNotConducted = p.status === 'NOT_CONDUCTED';
      const cardClass = isPresent ? 'timetable-period-card period-present' : (isAbsent ? 'timetable-period-card period-absent' : 'timetable-period-card period-free');

      return `
              <div class="${cardClass}" style="position:relative;border-radius:18px;padding:16px 12px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:120px">
                <span style="font-size:11px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;opacity:0.65;margin-bottom:2px">${esc(p.label)}</span>
                <span style="font-size:11px;opacity:0.5;margin-bottom:10px">${esc(p.compactTime)}</span>
                
                <div style="font-size:24px;font-weight:900;line-height:1;margin-bottom:8px;height:30px;display:flex;align-items:center;justify-content:center;color:${isPresent ? '#2e7d32' : (isAbsent ? '#d32f2f' : 'var(--muted, #9e9e9e)')}">
                  ${isPresent ? ietIcon('check', 'iet-icon-md') : (isAbsent ? '' : '—')}
                </div>

                <div style="font-size:12px;font-weight:700;color:var(--text-main,#111827);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">
                  ${p.subjectCode ? esc(p.subjectCode) : '<span style="opacity:0.35">—</span>'}
                </div>
                <div style="font-size:11px;font-weight:500;margin-top:2px;color:${isPresent ? '#2e7d32' : (isAbsent ? '#d32f2f' : 'inherit')};opacity:${isNotConducted ? '0.45' : '0.85'}">
                  ${isPresent ? 'Present' : (isAbsent ? 'Absent' : 'Free / No Class')}
                </div>
              </div>
            `;
    }).join('')}
        </div>

        <h3 style="margin:20px 0 12px;font-size:15px;font-weight:700">Detailed Instruction Sessions</h3>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${sessions.length ? sessions.map(s => {
      const isPresent = ['PRESENT', 'LATE'].includes(s.status);
      const periodLabel = s.start_period && s.end_period
        ? (s.start_period === s.end_period ? `P${s.start_period}` : `P${s.start_period}–P${s.end_period}`)
        : `P${s.period_no}`;
      return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-radius:16px;background:var(--surface-subtle);border:1px solid var(--border-subtle)">
                <div style="display:flex;align-items:center;gap:14px">
                  <div style="width:48px;height:40px;border-radius:12px;background:var(--bg-canvas);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700">
                    ${periodLabel}
                  </div>
                  <div>
                    <strong style="font-size:14px;color:var(--text-primary)">${esc(s.subject_title)}</strong>
                    <div style="font-size:12px;opacity:0.6;margin-top:2px">
                      ${esc(s.subject_code)} · ${esc(s.faculty_name || 'Faculty')} · ${s.duration_minutes || 60} mins
                      ${s.topic_covered ? ` · <span style="font-style:italic">"${esc(s.topic_covered)}"</span>` : ''}
                    </div>
                  </div>
                </div>
                <div>
                  <span class="bento-pill ${isPresent ? 'bento-pill-lime' : 'bento-pill-coral'}" style="display:inline-flex;align-items:center;gap:4px">
                    ${isPresent ? `${ietIcon('check', 'iet-icon-xs')} Present` : `${ietIcon('x', 'iet-icon-xs')} Absent`}
                  </span>
                </div>
              </div>
            `;
    }) : '<div style="text-align:center;padding:24px 0;opacity:0.5">No class sessions conducted on this date</div>'}
        </div>
      </div>
    `;
  }

  // Sub-Tab 2: Month Attendance
  function renderMonthAttendanceSubTab(monthData) {
    const days = monthData.days || [];
    const subjects = monthData.subjectSummary || [];
    const acts = monthData.activities || [];
    const curMonth = monthData.activeMonth || state.activeMonth || '2026-06';

    return `
      <div style="display:grid;grid-template-columns:1.2fr 0.8fr;gap:20px;align-items:start">
        <div class="bento-card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
            <div>
              <h2 style="margin:0;font-size:18px;font-weight:700">Monthly Bubble Calendar</h2>
              <small style="opacity:0.6;font-size:12px">Visual attendance verification map</small>
            </div>
            <input
              id="attendanceMonthPicker"
              type="month"
              value="${esc(curMonth)}"
              class="bento-date-input"
              style="padding:6px 14px;border-radius:9999px;border:1px solid rgba(0,0,0,0.1);background:#FFF;font-size:13px;font-weight:600"
            >
          </div>

          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:8px;text-align:center;margin-bottom:16px">
            ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `
              <div style="font-size:11px;font-weight:700;opacity:0.4;padding:4px 0">${w}</div>
            `).join('')}

            ${days.map(d => {
      let bg = 'rgba(0,0,0,0.03)';
      let color = '#9CA3AF';
      let symbol = d.day;
      if (d.isWeekend) {
        bg = 'rgba(0,0,0,0.02)';
        color = '#D1D5DB';
      } else if (d.status === 'PRESENT') {
        bg = 'var(--bento-lime, #9EE84B)';
        color = '#182908';
        symbol = ietIcon('check', 'iet-icon-sm');
      } else if (d.status === 'ABSENT') {
        bg = 'var(--bento-coral, #FF6B47)';
        color = '#FFFFFF';
        symbol = ietIcon('x', 'iet-icon-sm');
      }
      return `
                <button
                  type="button"
                  data-calendar-day="${esc(d.date)}"
                  style="aspect-ratio:1;border-radius:50%;border:none;background:${bg};color:${color};font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer"
                >
                  ${symbol}
                  ${d.hasActivity ? `<span style="position:absolute;top:2px;right:2px;color:#0284C7;display:flex">${ietIcon('star', 'iet-icon-xs')}</span>` : ''}
                </button>
              `;
    }).join('')}
          </div>

          <div style="display:flex;align-items:center;justify-content:space-around;padding-top:12px;border-top:1px solid rgba(0,0,0,0.06);font-size:12px;opacity:0.7">
            <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:var(--bento-lime, #9EE84B)"></span> Present</span>
            <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:var(--bento-coral, #FF6B47)"></span> Absent</span>
            <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;border-radius:50%;background:rgba(0,0,0,0.04)"></span> Weekend/Off</span>
            <span style="display:flex;align-items:center;gap:4px;color:#0284C7">${ietIcon('star', 'iet-icon-xs')} Activity Credited</span>
          </div>
        </div>

        <div>
          <div class="bento-card">
            <h3 style="margin:0 0 12px;font-size:16px;font-weight:700">Subject-wise Monthly Summary</h3>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${subjects.length ? subjects.map(s => {
      const totalH = Math.round((s.conducted / 60) * 10) / 10;
      const presH = Math.round((s.present / 60) * 10) / 10;
      const rate = s.conducted > 0 ? Math.round((s.present / s.conducted) * 100) : 100;
      return `
                  <div style="padding:10px 14px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between">
                    <div>
                      <strong style="font-size:13px;color:var(--text-primary)">${esc(s.title)}</strong>
                      <small style="display:block;opacity:0.5;font-size:11px">${esc(s.code)} · ${presH} / ${totalH} hrs</small>
                    </div>
                    <span class="bento-pill ${rate >= 75 ? 'bento-pill-lime' : 'bento-pill-coral'}">${rate}%</span>
                  </div>
                `;
    }).join('') : '<div style="opacity:0.5;font-size:13px">No sessions in this month</div>'}
            </div>
          </div>

          ${acts.length ? `
            <div class="bento-card" style="margin-top:16px">
              <h3 style="margin:0 0 12px;font-size:16px;font-weight:700">Activity Credits in ${esc(curMonth)}</h3>
              <div style="display:flex;flex-direction:column;gap:8px">
                ${acts.map(a => `
                  <div style="padding:10px 14px;border-radius:14px;background:rgba(2,132,199,0.06);border:1px solid rgba(2,132,199,0.15);display:flex;align-items:center;justify-content:space-between">
                    <div>
                      <strong style="font-size:13px;color:#0369A1">${esc(a.activity_name)}</strong>
                      <small style="display:block;opacity:0.6;font-size:11px">${esc(a.session_date)}</small>
                    </div>
                    <span class="bento-pill bento-pill-sky">+${Math.round((a.duration_minutes / 60) * 10) / 10} hrs</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Sub-Tab 3: Sem Attendance
  function renderSemAttendanceSubTab(semData) {
    const subjects = semData.subjects || [];
    const log = semData.activityLog || [];

    return `
      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="bento-card">
          <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Semester Course Attendance &amp; Eligibility</h2>
          <div class="table-scroll">
            <table style="width:100%;border-collapse:separate;border-spacing:0 8px">
              <thead>
                <tr style="font-size:12px;opacity:0.6;text-align:left">
                  <th style="padding:8px 12px">Subject</th>
                  <th style="padding:8px 12px">Dept</th>
                  <th style="padding:8px 12px">Conducted</th>
                  <th style="padding:8px 12px">Attended</th>
                  <th style="padding:8px 12px;min-width:140px">Regular %</th>
                  <th style="padding:8px 12px">Activity Credit</th>
                  <th style="padding:8px 12px">Effective %</th>
                  <th style="padding:8px 12px">Eligibility</th>
                </tr>
              </thead>
              <tbody>
                ${subjects.map(s => `
                  <tr style="background:var(--surface-subtle);border-radius:14px">
                    <td style="padding:12px;font-weight:600">
                      <div>${esc(s.subjectTitle)}</div>
                      <small style="opacity:0.5;font-weight:normal">${esc(s.subjectCode)}</small>
                    </td>
                    <td style="padding:12px;font-size:13px">${esc(s.handlingDeptCode || 'CS')}</td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">${s.conductedHours} hrs</td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">${s.presentHours} hrs</td>
                    <td style="padding:12px">
                      ${renderProgressBar(s.regularRate, `${s.regularRate}%`, s.regularRate < 75)}
                    </td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums">
                      <span class="bento-pill bento-pill-sky">+${s.activityHours} hrs</span>
                    </td>
                    <td style="padding:12px;font-variant-numeric:tabular-nums;font-weight:700">
                      ${s.effectiveRate}%
                    </td>
                    <td style="padding:12px">
                      <span class="bento-pill ${s.isEligible ? 'bento-pill-lime' : 'bento-pill-coral'}">
                        ${s.isEligible ? 'Eligible ≥75%' : 'Shortage <75%'}
                      </span>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="bento-card">
          <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Semester Activity Attendance Log (Extracurricular / Duty Leave)</h2>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${log.length ? log.map(l => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:16px;background:rgba(2,132,199,0.06);border:1px solid rgba(2,132,199,0.15)">
                <div>
                  <strong style="font-size:14px;color:#0369A1">${esc(l.activity_name)}</strong>
                  <div style="font-size:12px;opacity:0.6;margin-top:2px">
                    Date: ${esc(l.session_date)} · Approved by ${esc(l.approved_by_name || 'Class Tutor')}
                  </div>
                </div>
                <div style="text-align:right">
                  <span class="bento-pill bento-pill-sky">+${l.hours} Hours Credited</span>
                </div>
              </div>
            `).join('') : '<div style="text-align:center;padding:24px 0;opacity:0.5">No activity attendance credited in this semester</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 4. PROFILE TAB (Strictly View-Only — Zero Editing Controls)
  // --------------------------------------------------------------------------
  function renderProfile() {
    const ws = getState();
    const student = ws?.studentProfile || {};

    if (state.profileError) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${errorCard(state.profileError, "window.__retryStudent('profile')")}</div></div>`;
    }

    if (!state.profile && !state.profileLoading) {
      fetchProfile();
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading official academic profile…')}</div></div>`;
    }

    if (!state.profile || state.profileLoading) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading official academic profile…')}</div></div>`;
    }

    const data = state.profile || {};
    const p = data.profile || student;
    const history = data.semesterHistory || [];

    return `
      <div class="bento-root">
        ${renderTopHeaderBar(p.legal_name)}

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px;margin-bottom:20px">
          <!-- Identity Card -->
          <div class="bento-card">
            <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px">
              <span class="avatar" style="width:56px;height:56px;font-size:22px" aria-hidden="true">${esc(p.legal_name.split(' ').map(x => x[0]).slice(0, 2).join(''))}</span>
              <div>
                <h2 style="margin:0;font-size:20px;font-weight:800;color:#111827">${esc(p.legal_name)}</h2>
                <div style="font-size:13px;opacity:0.6;font-variant-numeric:tabular-nums;margin-top:2px">${esc(p.register_number)}</div>
              </div>
              <span class="bento-pill bento-pill-lime" style="margin-left:auto">Active</span>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;border-top:1px solid rgba(0,0,0,0.06);padding-top:14px">
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Official Email</span>
                <strong>${esc(p.email || 'Not provided')}</strong>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Admission Date</span>
                <span>${esc(p.admitted_on || '2026-06-01')}</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Admission Category</span>
                <span>${esc(p.admission_category || 'Regular')}</span>
              </div>
            </div>

            <div style="margin-top:16px;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,0.02);font-size:12px;opacity:0.7;line-height:1.4;display:flex;align-items:center;gap:6px">
              ${ietIcon('info', 'iet-icon-xs')} ${esc(data.note || 'Profile details are strictly view-only and maintained by your Class Tutor / Department.')}
            </div>
          </div>

          <!-- Academic Enrollment Card -->
          <div class="bento-card">
            <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Academic Enrollment &amp; Structure</h2>
            <div style="display:flex;flex-direction:column;gap:10px;font-size:13px">
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Department</span>
                <strong>${esc(p.department_name || 'Computer Science & Engineering')} (${esc(p.department_code || 'CS')})</strong>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Curriculum Scheme</span>
                <span>${esc(p.scheme_name || '2024 Scheme')} (v${esc(p.version_code || '1.0')})</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Total Degree Credits</span>
                <span style="font-variant-numeric:tabular-nums">${p.total_credits || 173} Credits</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Activity Points Target</span>
                <span style="font-variant-numeric:tabular-nums">${p.activity_points_target || 100} Points</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Academic Year / Cohort</span>
                <span>${esc(p.cohort_code || p.academic_year || '2026-27')} · Intake ${esc(p.intake_code || 'BTECH-CSE')}${p.entry_type === 'lateral' ? ' (Lateral)' : ''}</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="opacity:0.6">Standing / Semester</span>
                <strong>${p.academic_status === 'graduated' ? 'Graduated Alumni (S1–S8 Archived)' : `Semester ${p.current_semester || '1'} (${esc(p.current_class || 'CSE S1 - A')})`}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;border-top:1px solid rgba(0,0,0,0.06);padding-top:10px">
                <span style="opacity:0.6">Assigned Class Tutor</span>
                <strong>${esc(p.tutor_name || 'Meera Iyer')}</strong>
              </div>
            </div>
          </div>
        </div>

        <!-- Curriculum & S1-S8 Progression Snapshot -->
        <div class="bento-card">
          <h2 style="margin:0 0 16px;font-size:18px;font-weight:700">Curriculum &amp; S1–S8 Progression Snapshot</h2>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
            ${history.map(h => {
      const isCurrent = h.display_status === 'Active';
      const isLocked = h.display_status === 'Completed & Locked';
      return `
                <div style="padding:14px;border-radius:16px;background:var(--surface-subtle);border:1px solid ${isCurrent ? 'var(--blue)' : 'var(--border-subtle)'}">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                    <strong style="font-size:15px;color:var(--text-primary)">Semester ${h.semester_no}</strong>
                    <span class="bento-pill ${isCurrent ? 'bento-pill-lime' : (isLocked ? 'bento-pill-locked' : 'bento-pill-gray')}">
                      ${h.display_status}
                    </span>
                  </div>
                  <div style="font-size:12px;opacity:0.6">${esc(h.semester_name || `Semester ${h.semester_no}`)}</div>
                  ${h.academic_year ? `<small style="display:block;opacity:0.4;font-size:11px;margin-top:4px">${esc(h.academic_year)}</small>` : ''}
                </div>
              `;
    }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 5. SECURITY TAB (Personal Account Security Only)
  // --------------------------------------------------------------------------
  function renderSecurity() {
    const ws = getState();
    const student = ws?.studentProfile || {};

    if (state.sessionsError) {
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${errorCard(state.sessionsError, "window.__retryStudent('security')")}</div></div>`;
    }

    if (!state.sessions) {
      fetchSessions();
      return `<div class="bento-root">${renderTopHeaderBar(student.legal_name)}<div class="grid">${loadingCard('Loading security profile…')}</div></div>`;
    }

    const sessions = state.sessions || [];

    return `
      <div class="bento-root">
        ${renderTopHeaderBar(student.legal_name)}

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px">
          <!-- View-Only Governance Card -->
          <div class="bento-card">
            <h2 style="margin:0 0 14px;font-size:18px;font-weight:700">Student Account Governance</h2>
            <p style="font-size:13px;opacity:0.7;line-height:1.5">
              Your student account is assigned strictly read-only access to institutional academic records, attendance logs, and curriculum data.
            </p>
            <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;margin:16px 0">
              <div style="display:flex;align-items:center;gap:8px"><span style="color:#10B981;display:flex">${ietIcon('check', 'iet-icon-xs')}</span> View own marks and assessment details</div>
              <div style="display:flex;align-items:center;gap:8px"><span style="color:#10B981;display:flex">${ietIcon('check', 'iet-icon-xs')}</span> View daily and monthly attendance records</div>
              <div style="display:flex;align-items:center;gap:8px"><span style="color:#10B981;display:flex">${ietIcon('check', 'iet-icon-xs')}</span> Download / print official semester mark sheets</div>
              <div style="display:flex;align-items:center;gap:8px"><span style="color:#EF4444;display:flex">${ietIcon('x', 'iet-icon-xs')}</span> Zero write / edit access to grades or attendance</div>
              <div style="display:flex;align-items:center;gap:8px"><span style="color:#EF4444;display:flex">${ietIcon('x', 'iet-icon-xs')}</span> Isolated from other students' private records</div>
            </div>
            <div style="padding:10px;border-radius:12px;background:rgba(0,0,0,0.02);font-size:12px;opacity:0.6">
              Scope: Individual Student (Role Code: STUDENT)
            </div>
          </div>

          <!-- Change Password Card (The ONLY Form in the Student Portal) -->
          <div class="bento-card">
            <h2 style="margin:0 0 14px;font-size:18px;font-weight:700">Change Account Password</h2>
            <form id="studentPasswordForm" class="form" style="display:flex;flex-direction:column;gap:12px">
              <div class="field">
                <label for="curPassword">Current Password</label>
                <input id="curPassword" name="currentPassword" type="password" autocomplete="current-password" required>
              </div>
              <div class="field">
                <label for="newPassword">New Password</label>
                <input id="newPassword" name="newPassword" type="password" minlength="12" maxlength="200" autocomplete="new-password" required>
                <small style="opacity:0.5;font-size:11px">Must contain at least 12 characters</small>
              </div>
              <div class="field">
                <label for="confirmPassword">Confirm New Password</label>
                <input id="confirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="200" autocomplete="new-password" required>
              </div>
              <button class="bento-btn-primary" type="submit" style="margin-top:6px">Update Password</button>
            </form>
          </div>

          <!-- Active Web Sessions Card -->
          <div class="bento-card" style="grid-column:1/-1">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:10px">
              <div>
                <h2 style="margin:0;font-size:18px;font-weight:700">Active Web Sessions</h2>
                <small style="opacity:0.6;font-size:12px">Devices logged into your student account</small>
              </div>
              <button id="studentRevokeOthersBtn" type="button" class="bento-pill-btn">
                Revoke Other Sessions
              </button>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px">
              ${sessions.map(s => `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border-subtle)">
                  <div style="display:flex;align-items:center;gap:12px">
                    <span style="display:flex;align-items:center;opacity:0.7">${ietIcon('laptop', 'iet-icon-md')}</span>
                    <div>
                      <strong style="font-size:14px">${s.isCurrent ? 'Current Web Session' : 'Active Web Session'}</strong>
                      <small style="display:block;opacity:0.6;font-size:12px">Last active: ${esc(s.lastSeenAt || s.createdAt)}</small>
                    </div>
                  </div>
                  <div>
                    ${s.isCurrent ? '<span class="bento-pill bento-pill-lime">Current Device</span>' : '<span class="bento-pill bento-pill-gray">Active</span>'}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // MODALS & DRAWERS
  // --------------------------------------------------------------------------

  // Syllabus Drawer / Modal
  function renderSyllabusModal() {
    if (!state.syllabusModal) return '';
    const m = state.syllabusModal;
    const modules = Array.isArray(m.syllabus) ? m.syllabus : [];

    return `
      <div id="syllabusBackdrop" class="bento-modal-backdrop" style="position:fixed;inset:0;background:rgba(0,0,0,0.4);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;z-index:999;padding:16px">
        <div class="bento-modal-card" style="width:600px;max-width:100%;max-height:85vh;backdrop-filter:blur(24px);border-radius:24px;box-shadow:0 16px 40px rgba(0,0,0,0.16);display:flex;flex-direction:column;overflow:hidden">
          <div style="padding:20px 24px;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between">
            <div>
              <h3 style="margin:0;font-size:18px;font-weight:700">${esc(m.subjectTitle)}</h3>
              <small style="opacity:0.6;font-size:12px">${esc(m.subjectCode)} · ${m.credits} Credits · Scheme Syllabus</small>
            </div>
            <button id="closeSyllabusBtn" type="button" style="border:none;background:rgba(0,0,0,0.05);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:18px">×</button>
          </div>

          <div style="padding:24px;overflow-y:auto;display:flex;flex-direction:column;gap:14px">
            ${modules.length ? modules.map((mod, idx) => `
              <div style="padding:14px;border-radius:16px;background:rgba(0,0,0,0.02)">
                <strong style="display:block;margin-bottom:4px;font-size:14px;color:#111827">
                  ${esc(mod.title || `Module ${idx + 1}`)}
                </strong>
                <p style="margin:0;font-size:13px;opacity:0.8;line-height:1.5">${esc(mod.content || '')}</p>
              </div>
            `).join('') : '<div style="opacity:0.5;text-align:center;padding:24px 0">Syllabus details available in curriculum handbook</div>'}
          </div>

          <div style="padding:16px 24px;border-top:1px solid rgba(0,0,0,0.06);text-align:right">
            <button id="closeSyllabusFooterBtn" type="button" class="bento-btn-primary" style="padding:8px 20px">Close</button>
          </div>
        </div>
      </div>
    `;
  }

  // Day Attendance Inspection Modal (Opened on calendar bubble click)
  function renderDayModal() {
    if (!state.dayModal) return '';
    const d = state.dayModal;

    return `
      <div id="dayBackdrop" class="bento-modal-backdrop" style="position:fixed;inset:0;background:rgba(0,0,0,0.4);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;z-index:999;padding:16px">
        <div class="bento-modal-card" style="width:480px;max-width:100%;max-height:80vh;backdrop-filter:blur(24px);border-radius:24px;box-shadow:0 16px 40px rgba(0,0,0,0.16);display:flex;flex-direction:column;overflow:hidden">
          <div style="padding:18px 24px;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between">
            <div>
              <h3 style="margin:0;font-size:17px;font-weight:700">Date: ${esc(d.date)}</h3>
              <small style="opacity:0.6;font-size:12px">Class instruction &amp; activity logs</small>
            </div>
            <button id="closeDayBtn" type="button" style="border:none;background:rgba(0,0,0,0.05);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:18px">×</button>
          </div>

          <div style="padding:20px;overflow-y:auto;display:flex;flex-direction:column;gap:10px">
            ${d.activityTitle ? `
              <div style="padding:12px;border-radius:14px;background:rgba(2,132,199,0.08);border:1px solid rgba(2,132,199,0.2)">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <strong style="color:#0369A1;font-size:13px">${esc(d.activityTitle)}</strong>
                  <span class="bento-pill bento-pill-sky">+${Math.round((d.activityMinutes / 60) * 10) / 10} hrs</span>
                </div>
              </div>
            ` : ''}

            ${d.status === 'WEEKEND' ? '<div style="text-align:center;padding:20px 0;opacity:0.5">Weekend / No classes scheduled</div>' : ''}
            ${d.status === 'NO_CLASS' ? '<div style="text-align:center;padding:20px 0;opacity:0.5">No classroom sessions held on this date</div>' : ''}
            ${d.sessionsCount > 0 ? `
              <div style="font-size:13px;opacity:0.8">
                Sessions held: <strong>${d.sessionsCount}</strong> · Total instruction: <strong>${d.conductedHours} hrs</strong> · Present: <strong>${d.presentHours} hrs</strong>
              </div>
            ` : ''}
          </div>

          <div style="padding:14px 20px;border-top:1px solid rgba(0,0,0,0.06);display:flex;justify-content:space-between;align-items:center">
            <a href="${pathFor('Attendance')}" data-nav="Attendance" class="bento-icon-link" style="font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:4px">Open Attendance Tab ${ietIcon('arrow-up-right', 'iet-icon-xs')}</a>
            <button id="closeDayFooterBtn" type="button" class="bento-btn-primary" style="padding:6px 18px;font-size:13px">Done</button>
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // EVENT WIRING
  // --------------------------------------------------------------------------
  function wireEvents() {
    // 1. Instant Search
    const searchInput = document.getElementById('studentSearchInput');
    if (searchInput) {
      searchInput.oninput = (e) => {
        state.searchQuery = e.target.value;
        render();
        const fresh = document.getElementById('studentSearchInput');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      };
    }

    // 2. Notification Bell Toggle
    const notifBell = document.getElementById('studentNotifBell');
    if (notifBell) {
      notifBell.onclick = (e) => {
        e.stopPropagation();
        state.notificationsOpen = !state.notificationsOpen;
        render();
      };
    }

    // Close notifications on outside click
    document.addEventListener('click', (e) => {
      if (state.notificationsOpen && !e.target.closest('#studentNotifPopover') && !e.target.closest('#studentNotifBell')) {
        state.notificationsOpen = false;
        render();
      }
    }, { once: true });

    // 3. Overview Filter Buttons
    document.querySelectorAll('[data-overview-filter]').forEach(btn => {
      btn.onclick = () => {
        state.overviewFilter = btn.dataset.overviewFilter;
        render();
      };
    });

    // 4. Records Sub-Tabs
    document.querySelectorAll('[data-records-subtab]').forEach(btn => {
      btn.onclick = () => {
        state.recordsSubTab = btn.dataset.recordsSubtab;
        render();
      };
    });

    // 5. Records & Attendance Semester Selector
    const semSelect = document.getElementById('recordsSemSelect');
    if (semSelect) {
      semSelect.onchange = async () => {
        state.selectedSemesterNo = Number(semSelect.value);
        await fetchRecords();
        render();
      };
    }

    const attSemSelect = document.getElementById('attendanceSemSelect');
    if (attSemSelect) {
      attSemSelect.onchange = async () => {
        state.selectedSemesterNo = Number(attSemSelect.value);
        await fetchAttendance();
        render();
      };
    }

    // 6. Print Records Button via Centralized A4 Print Engine
    const printBtn = document.getElementById('printRecordsBtn');
    if (printBtn) {
      printBtn.onclick = () => {
        const student = state.studentProfile || {};
        const internalRecords = state.records?.internal || [];
        const rows = internalRecords.map(r => ({
          subject_code: r.code || r.subject_code || '—',
          subject_title: r.title || r.subject_title || '—',
          subject_type: r.type || r.subject_type || (r.code?.includes('L') ? 'Lab' : 'Theory'),
          credits: r.credits !== undefined ? r.credits : '—',
          attendance_pct: r.attendance_rate !== undefined ? `${r.attendance_rate}%` : (r.attendance_pct || '—'),
          internal_score_50: r.total_internal_50 !== undefined ? `${r.total_internal_50} / 50` : (r.score !== undefined ? `${r.score} / 50` : '—'),
          record_status: r.status || (r.is_locked ? 'Approved' : 'Provisional')
        }));

        const payload = {
          metadata: {
            student_name: student.legal_name || state.user?.name || '',
            register_no: student.register_number || '',
            department: student.department_name || student.program_code || '',
            program: student.program_title || student.program_code || 'B.Tech Degree Programme',
            batch: student.batch_name || '',
            semester: state.selectedSemesterNo ? `Semester ${state.selectedSemesterNo}` : (student.current_semester ? `Semester ${student.current_semester}` : ''),
            admission_year: student.admission_year || '',
            class_tutor: student.tutor_name || ''
          },
          rows,
          signatures_data: {
            tutor: student.tutor_name || 'Class Tutor',
            hod: student.hod_name || 'Head of Department'
          }
        };

        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('student_record_card', payload);
        } else {
          window.print();
        }
      };
    }

    // 7. Attendance Sub-Tabs
    document.querySelectorAll('[data-attendance-subtab]').forEach(btn => {
      btn.onclick = () => {
        state.attendanceSubTab = btn.dataset.attendanceSubtab;
        render();
      };
    });

    // 8. Attendance Date Picker
    const datePicker = document.getElementById('attendanceDatePicker');
    if (datePicker) {
      datePicker.onchange = async () => {
        state.activeDate = datePicker.value;
        await fetchAttendance();
        render();
      };
    }

    // 9. Attendance Month Picker
    const monthPicker = document.getElementById('attendanceMonthPicker');
    if (monthPicker) {
      monthPicker.onchange = async () => {
        state.activeMonth = monthPicker.value;
        await fetchAttendance();
        render();
      };
    }

    // 10. Open Syllabus Modal
    document.querySelectorAll('[data-open-syllabus]').forEach(el => {
      el.onclick = () => {
        const code = el.dataset.openSyllabus;
        const sub = state.overview?.facultyList?.find(f => f.subjectCode === code);
        if (sub) {
          state.syllabusModal = sub;
          render();
        }
      };
    });

    const closeSyllabus = () => {
      state.syllabusModal = null;
      render();
    };
    const c1 = document.getElementById('closeSyllabusBtn');
    const c2 = document.getElementById('closeSyllabusFooterBtn');
    const b1 = document.getElementById('syllabusBackdrop');
    if (c1) c1.onclick = closeSyllabus;
    if (c2) c2.onclick = closeSyllabus;
    if (b1) b1.onclick = (e) => { if (e.target === b1) closeSyllabus(); };

    // 11. Calendar Day Bubble Modal
    document.querySelectorAll('[data-calendar-day]').forEach(btn => {
      btn.onclick = () => {
        const dStr = btn.dataset.calendarDay;
        const dayData = state.overview?.calendar?.days?.find(d => d.date === dStr) ||
          state.attendance?.month?.days?.find(d => d.date === dStr);
        if (dayData) {
          state.dayModal = dayData;
          render();
        }
      };
    });

    const closeDay = () => {
      state.dayModal = null;
      render();
    };
    const cd1 = document.getElementById('closeDayBtn');
    const cd2 = document.getElementById('closeDayFooterBtn');
    const db1 = document.getElementById('dayBackdrop');
    if (cd1) cd1.onclick = closeDay;
    if (cd2) cd2.onclick = closeDay;
    if (db1) db1.onclick = (e) => { if (e.target === db1) closeDay(); };

    // 12. Student Password Change (The ONLY form in student portal)
    const passForm = document.getElementById('studentPasswordForm');
    if (passForm) {
      passForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(passForm);
        const curPassword = fd.get('currentPassword');
        const newPassword = fd.get('newPassword');
        const confirmPassword = fd.get('confirmPassword');

        if (newPassword !== confirmPassword) {
          return toast('New password and confirmation do not match.', true);
        }
        if (newPassword.length < 12) {
          return toast('New password must contain at least 12 characters.', true);
        }

        try {
          await api('/api/auth/password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword: curPassword, newPassword, confirmPassword })
          });
          toast('Password updated successfully.');
          passForm.reset();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    // 13. Revoke Other Sessions
    const revokeBtn = document.getElementById('studentRevokeOthersBtn');
    if (revokeBtn) {
      revokeBtn.onclick = async () => {
        try {
          await api('/api/student/security/revoke-others', { method: 'POST', body: '{}' });
          toast('Other sessions revoked.');
          await fetchSessions();
          render();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }
  }

  return {
    renderOverview,
    renderRecords,
    renderAttendance,
    renderProfile,
    renderSecurity,
    wireEvents
  };
}
