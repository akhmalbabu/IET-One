// IET One — Apple-Grade Principal Portal UI & Client Controller
// 5 Exact Sections: Overview, Departments, HoD Recruitment & Assign, Reports, Security.

import { createCohortControl } from './cohort-control-ui.js';

export function createPrincipalPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || ((n, cls) => '');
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

  const principalState = {
    // Overview data
    overviewData: null,
    overviewLoading: false,
    overviewError: null,
    unlockRequestsData: null,
    unlockRequestsLoading: false,
    rejectUnlockModalData: null, // { id }

    // Departments Directory & Drawer
    departmentsData: null,
    departmentsLoading: false,
    departmentsError: null,
    deptSearch: '',
    deptFilter: 'ALL', // 'ALL' | 'BRANCHES' | 'GENERAL' | 'ASSIGNED' | 'VACANT'
    activeDrawerDeptId: null,
    drawerData: null,
    drawerLoading: false,

    // HoD Recruitment & Assign
    hodsData: null,
    hodsLoading: false,
    hodsError: null,
    recruitModalOpen: false,
    recruitMode: 'RECRUIT', // 'RECRUIT' | 'ASSIGN'
    recruitDeptId: null,
    eligibleFaculty: [],
    eligibleFacultyLoading: false,
    historyModalOpen: false,
    historyDeptId: null,
    historyData: [],
    historyLoading: false,
    oneTimeModalData: null,
    editHodModalData: null,
    setPasswordModalData: null,

    // Reports
    activeReport: 'department-summary', // 'department-summary' | 'attendance-health' | 'package-pipeline' | 'progression'
    reportFilterDeptId: '',
    reportFilterSemesterNo: '',
    reportsData: null,
    reportsLoading: false,
    reportsError: null,

    // Security
    securityData: null,
    securityLoading: false,
    securityError: null
  };

  // Global window retry helper for Principal portal
  window.__retryPrincipal = function (tab) {
    if (tab === 'overview') {
      principalState.overviewError = null;
      fetchOverview();
    } else if (tab === 'departments') {
      principalState.departmentsError = null;
      fetchDepartments();
    } else if (tab === 'hods') {
      principalState.hodsError = null;
      fetchHods();
    } else if (tab === 'reports') {
      principalState.reportsError = null;
      fetchReports();
    } else if (tab === 'security') {
      principalState.securityError = null;
      fetchSecurity();
    }
    render();
  };

  // -------------------------------------------------------------
  // DATA FETCHING HELPERS
  // -------------------------------------------------------------
  async function fetchOverview() {
    if (principalState.overviewLoading) return;
    principalState.overviewLoading = true;
    principalState.overviewError = null;
    try {
      const [data, unl] = await Promise.all([
        api('/api/principal/overview'),
        api('/api/principal/attendance-unlock-requests').catch(() => ({ requests: [] }))
      ]);
      principalState.overviewData = data;
      principalState.unlockRequestsData = unl?.requests || [];
      principalState.overviewError = null;
    } catch (e) {
      console.error('Fetch overview failed:', e);
      principalState.overviewError = e.message || 'Failed to load institution overview.';
    } finally {
      principalState.overviewLoading = false;
      render();
    }
  }

  async function fetchPrincipalUnlockRequests() {
    try {
      const unl = await api('/api/principal/attendance-unlock-requests');
      principalState.unlockRequestsData = unl?.requests || [];
      render();
    } catch (e) {
      console.error('Fetch Principal unlock requests failed:', e);
    }
  }

  async function fetchDepartments() {
    if (principalState.departmentsLoading) return;
    principalState.departmentsLoading = true;
    principalState.departmentsError = null;
    try {
      const data = await api('/api/principal/departments');
      principalState.departmentsData = data.departments || [];
      principalState.departmentsError = null;
    } catch (e) {
      console.error('Fetch departments failed:', e);
      principalState.departmentsError = e.message || 'Failed to load departments directory.';
    } finally {
      principalState.departmentsLoading = false;
      render();
    }
  }

  async function openDrawer(deptId) {
    principalState.activeDrawerDeptId = deptId;
    principalState.drawerData = null;
    principalState.drawerLoading = true;
    render();
    try {
      const data = await api(`/api/principal/departments/${deptId}/drawer`);
      principalState.drawerData = data;
    } catch (e) {
      toast(e.message || 'Failed to load department drawer.', true);
      closeDrawer();
    } finally {
      principalState.drawerLoading = false;
      render();
    }
  }

  function closeDrawer() {
    principalState.activeDrawerDeptId = null;
    principalState.drawerData = null;
    render();
  }

  async function fetchHods() {
    if (principalState.hodsLoading) return;
    principalState.hodsLoading = true;
    principalState.hodsError = null;
    try {
      const data = await api('/api/principal/hods');
      principalState.hodsData = data;
      principalState.hodsError = null;
    } catch (e) {
      console.error('Fetch HODs failed:', e);
      principalState.hodsError = e.message || 'Failed to load department heads.';
    } finally {
      principalState.hodsLoading = false;
      render();
    }
  }

  async function loadEligibleFaculty(deptId) {
    if (!deptId) {
      principalState.eligibleFaculty = [];
      return;
    }
    principalState.eligibleFacultyLoading = true;
    try {
      const data = await api(`/api/principal/departments/${deptId}/eligible-faculty`);
      principalState.eligibleFaculty = data.faculty || [];
    } catch (e) {
      console.error('Load eligible faculty failed:', e);
    } finally {
      principalState.eligibleFacultyLoading = false;
      render();
    }
  }

  async function openRecruitModal(deptId, mode = 'RECRUIT') {
    principalState.recruitDeptId = deptId || null;
    principalState.recruitMode = mode;
    principalState.recruitModalOpen = true;
    if (deptId && mode === 'ASSIGN') {
      await loadEligibleFaculty(deptId);
    } else {
      principalState.eligibleFaculty = [];
      render();
    }
  }

  function closeRecruitModal() {
    principalState.recruitModalOpen = false;
    principalState.recruitDeptId = null;
    principalState.eligibleFaculty = [];
    render();
  }

  async function openHistoryModal(deptId = null) {
    principalState.historyDeptId = deptId;
    principalState.historyModalOpen = true;
    principalState.historyLoading = true;
    principalState.historyData = [];
    render();
    try {
      const query = deptId ? `?departmentId=${deptId}` : '';
      const data = await api(`/api/principal/hods/history${query}`);
      principalState.historyData = data.history || [];
    } catch (e) {
      toast(e.message || 'Failed to load HOD history.', true);
    } finally {
      principalState.historyLoading = false;
      render();
    }
  }

  function closeHistoryModal() {
    principalState.historyModalOpen = false;
    principalState.historyDeptId = null;
    principalState.historyData = [];
    render();
  }

  async function fetchReports() {
    if (principalState.reportsLoading) return;
    principalState.reportsLoading = true;
    principalState.reportsError = null;
    try {
      const params = new URLSearchParams({
        report: principalState.activeReport
      });
      if (principalState.reportFilterDeptId) params.set('departmentId', principalState.reportFilterDeptId);
      if (principalState.reportFilterSemesterNo) params.set('semesterNo', principalState.reportFilterSemesterNo);

      const data = await api(`/api/principal/reports?${params.toString()}`);
      principalState.reportsData = data;
      principalState.reportsError = null;
    } catch (e) {
      console.error('Fetch reports failed:', e);
      principalState.reportsError = e.message || 'Failed to load reports.';
    } finally {
      principalState.reportsLoading = false;
      render();
    }
  }

  async function fetchSecurity() {
    if (principalState.securityLoading) return;
    principalState.securityLoading = true;
    principalState.securityError = null;
    try {
      const data = await api('/api/principal/security');
      principalState.securityData = data;
      principalState.securityError = null;
    } catch (e) {
      console.error('Fetch security failed:', e);
      principalState.securityError = e.message || 'Failed to load security profile.';
    } finally {
      principalState.securityLoading = false;
      render();
    }
  }

  // -------------------------------------------------------------
  // 1. OVERVIEW
  // -------------------------------------------------------------
  function renderOverview() {
    if (!principalState.overviewData && !principalState.overviewLoading && !principalState.overviewError) {
      fetchOverview();
    }

    if (principalState.overviewError) {
      return header('Institution Overview', 'Institution-wide operational status') +
        `<div class="grid">${errorCard(principalState.overviewError, "window.__retryPrincipal('overview')")}</div>`;
    }

    if (!principalState.overviewData || principalState.overviewLoading) {
      return header('Institution Overview', 'Loading institution performance indicators…') +
        `<div class="grid">${loadingCard('Loading institution overview…')}</div>`;
    }

    const data = principalState.overviewData || {};
    const kpis = data.kpis || {};
    const vacantDepts = data.vacantDepartments || [];
    const readiness = data.departmentReadiness || [];
    const latestAudit = data.latestAudit || [];

    // KPI Cards
    const kpiCards = `
      <div class="kpi-grid span-12">
        <section class="card kpi-card">
          <div class="metric-label">Total Departments</div>
          <div class="metric">${esc(kpis.totalDepartments ?? '—')}</div>
          <small class="helper" style="margin-top:4px">Branches + General Dept</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">HOD Coverage</div>
          <div class="metric" style="color:${(kpis.vacantSlots === 0) ? 'var(--teal)' : 'var(--orange)'}">
            ${esc(kpis.hodCoverage || `${kpis.hodAssigned ?? 0} / ${kpis.totalDepartments ?? 0}`)}
          </div>
          <small class="helper" style="margin-top:4px">${kpis.vacantSlots ? `${kpis.vacantSlots} Vacant Slot(s)` : 'Full Leadership Coverage'}</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Active Faculty</div>
          <div class="metric">${esc(kpis.activeFaculty ?? '—')}</div>
          <small class="helper" style="margin-top:4px">Assigned Teaching Roster</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Enrolled Students</div>
          <div class="metric">${esc(kpis.enrolledStudents ?? '—')}</div>
          <small class="helper" style="margin-top:4px">Institution Enrollment</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Packages Approved</div>
          <div class="metric">${esc(kpis.packagesApproved ?? 0)}</div>
          <small class="helper" style="margin-top:4px">Of ${esc(kpis.totalPackages ?? 0)} Class Packages</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Attendance Health</div>
          <div class="metric" style="color:var(--teal)">${esc(kpis.attendanceHealth ?? 88.5)}%</div>
          <small class="helper" style="margin-top:4px">Observed Rate Institution-wide</small>
        </section>
      </div>
    `;

    // HOD Vacancy Alert Banner
    const vacancyBanner = vacantDepts.length ? `
      <div class="alert-banner warn span-12" style="grid-column: span 12">
        <div class="alert-banner-content">
          <span class="alert-banner-icon" aria-hidden="true">${ietIcon('alert-triangle')}</span>
          <div>
            <strong>HOD Leadership Vacancy Detected</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--ink)">
              ${esc(vacantDepts.length)} department(s) currently lack an active Head of Department: 
              ${vacantDepts.map(d => `<strong>${esc(d.code)}</strong> (${esc(d.name)})`).join(', ')}.
            </p>
          </div>
        </div>
        <button class="btn small" type="button" data-nav-action="hod-recruiter">Assign HoD</button>
      </div>
    ` : `
      <div class="alert-banner span-12" style="grid-column:span 12;border-color:rgba(52,199,89,.3);background:rgba(52,199,89,.08)">
        <div class="alert-banner-content">
          <span class="alert-banner-icon" aria-hidden="true" style="color:var(--teal)">${ietIcon('check-circle')}</span>
          <div>
            <strong style="color:var(--ink)">Full HOD Leadership Coverage</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">
              All academic branches and the General Department have active appointed Heads of Department.
            </p>
          </div>
        </div>
      </div>
    `;

    // Escalated HoD Attendance Unlock Requests
    const unlockRequests = principalState.unlockRequestsData || [];
    const pendingUnlocks = unlockRequests.filter(r => r.status === 'pending');

    const hodUnlockSection = unlockRequests.length ? `
      <section class="card span-12 highlight-glass-card" style="padding:18px 20px" id="principalUnlockSection">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px">
              <h2 style="margin:0;font-size:15px;font-weight:750">HoD Attendance Unlock Requests (Escalated Governance)</h2>
              ${pendingUnlocks.length > 0 ? `<span class="badge warn" style="font-weight:700">${pendingUnlocks.length} Pending Approval</span>` : '<span class="badge ok">Reviewed</span>'}
            </div>
            <p class="sub" style="margin:2px 0 0;font-size:12.5px">
              Escalated unlock requests from Department Heads who teach classes within their own academic department (enforcing zero self-approval).
            </p>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Department Head (Teacher)</th>
                <th>Scope &amp; Type</th>
                <th>Session / Date</th>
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
                      <strong>${esc(r.requested_by_name || 'Department Head')}</strong>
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
                        <button class="btn small" data-approve-principal-unlock="${r.id}">${ietIcon('check')} Approve (24h)</button>
                        <button class="btn secondary small" data-open-reject-principal-unlock="${r.id}">${ietIcon('x')} Reject</button>
                      ` : `
                        <span style="font-size:12px;color:var(--muted)">—</span>
                      `}
                    </td>
                  </tr>
                `;
    }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    ` : '';

    // Quick-Action Glass Buttons
    const quickActions = `
      <section class="card span-12" style="padding:16px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0 0 2px;font-size:15px;font-weight:700">Principal Executive Quick Actions</h2>
            <small style="color:var(--muted)">Instant navigation to essential leadership workflows</small>
          </div>
          <div class="actions" style="margin:0">
            <button class="btn small" type="button" data-nav-action="hod-recruiter">Recruit / Assign HoD</button>
            <button class="btn secondary small" type="button" data-nav-action="departments">Inspect Departments</button>
            <button class="btn secondary small" type="button" data-nav-action="reports">Open Reports</button>
          </div>
        </div>
      </section>
    `;

    // Departmental Readiness & Approval Snapshot Table
    const readinessRows = readiness.map(d => {
      const isGen = d.is_general === 1 || d.department_type === 'GENERAL';
      const typeBadge = isGen ? '<span class="badge" style="background:rgba(88,86,214,.12);color:#5856D6">General Dept</span>' : '<span class="badge">Branch</span>';
      const hodDisplay = d.hod_name
        ? `<strong>${esc(d.hod_name)}</strong><small>${esc(d.hod_employee_no || '')}</small>`
        : `<span class="badge warn">VACANT</span>`;
      const readinessBadge = d.readinessStatus === 'READY'
        ? '<span class="badge ok">READY</span>'
        : '<span class="badge warn">ACTION NEEDED</span>';

      return `
        <tr>
          <td><strong>${esc(d.code)}</strong></td>
          <td>${esc(d.name)}</td>
          <td>${typeBadge}</td>
          <td>${hodDisplay}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.faculty_count)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.student_count)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.packages_approved)} / ${esc(d.packages_total)}</td>
          <td>${readinessBadge}</td>
          <td>
            <button class="btn secondary small" type="button" data-inspect-dept="${d.id}">Inspect</button>
          </td>
        </tr>
      `;
    }).join('');

    const readinessCard = `
      <section class="card span-8">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <div>
            <h2 class="section-title">Departmental Readiness & Approval Snapshot</h2>
            <small class="helper">Live monitoring across academic branches and the General Department</small>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Department</th>
                <th>Type</th>
                <th>Active HOD</th>
                <th>Faculty</th>
                <th>Students</th>
                <th>Packages</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${readinessRows || `<tr><td colspan="9" class="empty">No departments configured.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    // Latest 5 Audit Events
    const auditRows = latestAudit.map(a => `
      <div class="row" style="padding:10px 0;border-bottom:1px solid var(--line-muted)">
        <div class="row-main">
          <strong>${esc(a.action.replaceAll('_', ' '))}</strong>
          <small>${esc(a.reason || `${a.entity_type} #${a.entity_id}`)} · ${esc(a.actor_name || 'System')}</small>
        </div>
        <small style="color:var(--muted);white-space:nowrap;font-size:11px">${esc(a.created_at.slice(0, 16))}</small>
      </div>
    `).join('');

    const auditCard = `
      <section class="card span-4">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <div>
            <h2 class="section-title">Recent Audit Events</h2>
            <small class="helper">Institutional leadership log</small>
          </div>
        </div>
        <div class="list">
          ${auditRows || empty('No audit events recorded.')}
        </div>
      </section>
    `;

    return header('Institution Overview', 'Executive academic oversight and institutional operations across Calicut University.') +
      `<div class="grid">${vacancyBanner}${hodUnlockSection}${kpiCards}${quickActions}${readinessCard}${auditCard}</div>` +
      renderDrawer() +
      renderPrincipalRejectUnlockModal();
  }

  function renderPrincipalRejectUnlockModal() {
    if (!principalState.rejectUnlockModalData) return '';
    return `
      <dialog class="modal-sheet" id="rejectPrincipalUnlockDialog" open aria-labelledby="rejectPrincUnlockTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="rejectPrincUnlockTitle">Reject HoD Attendance Unlock Request</h2>
              <p class="sub">Provide a mandatory reason for declining request #${principalState.rejectUnlockModalData.id}.</p>
            </div>
            <button class="icon-button drawer-close" id="closePrincRejectUnlockBtn" type="button" aria-label="Close">×</button>
          </div>
          <form id="rejectPrincipalUnlockForm" class="form" style="display:flex;flex-direction:column;gap:16px;margin-top:16px">
            <input type="hidden" name="requestId" value="${principalState.rejectUnlockModalData.id}" />
            <div class="field">
              <label for="rejectPrincUnlockNote">Rejection Reason <span class="req">*</span></label>
              <textarea id="rejectPrincUnlockNote" name="reviewNote" rows="3" required minlength="5" placeholder="Specify reason for rejecting HoD unlock request (minimum 5 characters)..." style="width:100%;border-radius:12px;padding:10px"></textarea>
            </div>
            <div class="actions" style="margin-top:8px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelPrincRejectUnlockBtn">Cancel</button>
              <button class="btn danger" type="submit" id="confirmPrincRejectUnlockBtn">${ietIcon('x')} Confirm Rejection</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // -------------------------------------------------------------
  // 2. DEPARTMENTS DIRECTORY & READ-ONLY MONITORING DRAWER
  // -------------------------------------------------------------
  function renderDepartments() {
    if (!principalState.departmentsData && !principalState.departmentsLoading && !principalState.departmentsError) {
      fetchDepartments();
    }

    if (principalState.departmentsError) {
      return header('Departments Directory', 'Academic units and departmental status') +
        `<div class="grid">${errorCard(principalState.departmentsError, "window.__retryPrincipal('departments')")}</div>`;
    }

    if (!principalState.departmentsData || principalState.departmentsLoading) {
      return header('Departments Directory', 'Loading departments directory…') +
        `<div class="grid">${loadingCard('Loading departments directory…')}</div>`;
    }

    const depts = principalState.departmentsData || [];
    const search = principalState.deptSearch.toLowerCase().trim();
    const filter = principalState.deptFilter;

    const filtered = depts.filter(d => {
      const isGen = d.is_general === 1 || d.department_type === 'GENERAL';
      const hasHod = !!d.appointment_id;

      if (filter === 'BRANCHES' && isGen) return false;
      if (filter === 'GENERAL' && !isGen) return false;
      if (filter === 'ASSIGNED' && !hasHod) return false;
      if (filter === 'VACANT' && hasHod) return false;

      if (search) {
        const matchesCode = d.code.toLowerCase().includes(search);
        const matchesName = d.name.toLowerCase().includes(search);
        const matchesHod = (d.hod_name || '').toLowerCase().includes(search);
        if (!matchesCode && !matchesName && !matchesHod) return false;
      }
      return true;
    });

    const filterControl = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:16px">
        <nav class="segmented-control" aria-label="Department directory filter" style="margin:0">
          <button type="button" class="${filter === 'ALL' ? 'active' : ''}" data-dept-filter="ALL">All (${depts.length})</button>
          <button type="button" class="${filter === 'BRANCHES' ? 'active' : ''}" data-dept-filter="BRANCHES">Academic Branches</button>
          <button type="button" class="${filter === 'GENERAL' ? 'active' : ''}" data-dept-filter="GENERAL">General Dept</button>
          <button type="button" class="${filter === 'ASSIGNED' ? 'active' : ''}" data-dept-filter="ASSIGNED">HOD Assigned</button>
          <button type="button" class="${filter === 'VACANT' ? 'active' : ''}" data-dept-filter="VACANT">HOD Vacant</button>
        </nav>
        <div style="display:flex;gap:12px;align-items:center">
          <input type="search" placeholder="Search by code, branch, or HOD…" value="${esc(principalState.deptSearch)}" id="deptSearchInput" style="max-width:280px;height:40px;font-size:13px">
        </div>
      </div>
    `;

    const rows = filtered.map(d => {
      const isGen = d.is_general === 1 || d.department_type === 'GENERAL';
      const typeBadge = isGen
        ? '<span class="badge" style="background:rgba(88,86,214,.12);color:#5856D6">General / Supporting</span>'
        : '<span class="badge">Academic Branch</span>';
      const hodPill = d.hod_name
        ? `<div class="row-main"><strong>${esc(d.hod_name)}</strong><small>${esc(d.hod_employee_no || '')}</small></div>`
        : `<span class="badge warn">HOD VACANT</span>`;

      return `
        <tr>
          <td><strong>${esc(d.code)}</strong></td>
          <td>
            <strong>${esc(d.name)}</strong>
          </td>
          <td>${typeBadge}</td>
          <td>${hodPill}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.faculty_count)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.student_count)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.class_count)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.packages_approved)} / ${esc(d.packages_approved + d.packages_pending)}</td>
          <td>
            <button class="btn secondary small" type="button" data-inspect-dept="${d.id}">Inspect Details</button>
          </td>
        </tr>
      `;
    }).join('');

    const directoryCard = `
      <section class="card span-12">
        ${filterControl}
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Department Name</th>
                <th>Classification</th>
                <th>Active Head of Dept</th>
                <th>Faculty</th>
                <th>Students</th>
                <th>Classes</th>
                <th>Packages</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="9" class="empty">No matching departments found.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Departments Directory', 'Institution-wide read-only monitoring of all academic branches and the General Department.') +
      `<div class="grid">${directoryCard}</div>` +
      renderDrawer();
  }

  // Slide-Over Drawer
  function renderDrawer() {
    const deptId = principalState.activeDrawerDeptId;
    const isOpen = !!deptId;
    const d = principalState.drawerData || {};
    const dept = d.department || {};
    const hod = d.activeHod;
    const faculty = d.faculty || [];
    const classes = d.classes || [];
    const generalSubjects = d.generalSubjects || [];
    const isGen = dept.is_general === 1 || dept.department_type === 'GENERAL';

    const hodCard = hod ? `
      <section class="card highlight-glass-card" style="padding:16px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <div style="font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin-bottom:4px">Active Department Head</div>
            <h3 style="margin:0 0 2px;font-size:17px;font-weight:700">${esc(hod.name)}</h3>
            <p style="margin:0 0 6px;color:var(--muted);font-size:13px">${esc(hod.employee_no)} · ${esc(hod.email || '—')}</p>
            <small class="helper">Appointed on ${esc(hod.appointed_at || '—')}${hod.notes ? ` · "${esc(hod.notes)}"` : ''}</small>
          </div>
          <button class="btn secondary small" type="button" data-manage-dept-hod="${dept.id}">Manage HoD</button>
        </div>
      </section>
    ` : `
      <section class="card" style="padding:16px;border-color:rgba(255,149,0,.3);background:rgba(255,149,0,.06)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <span class="badge warn" style="margin-bottom:6px">NO ACTIVE HOD</span>
            <h3 style="margin:0 0 2px;font-size:16px;font-weight:700">Leadership Vacancy</h3>
            <small style="color:var(--muted)">This department requires an appointed Head of Department.</small>
          </div>
          <button class="btn small" type="button" data-manage-dept-hod="${dept.id}">Assign HoD</button>
        </div>
      </section>
    `;

    const facultyRows = faculty.map(f => `
      <div class="row" style="padding:8px 0;border-bottom:1px solid var(--line-muted)">
        <div class="row-main">
          <strong>${esc(f.legal_name)}</strong>
          <small>${esc(f.employee_no)}${f.is_tutor ? ` · Tutor for ${esc(f.tutor_class_name || 'Class')}` : ''}</small>
        </div>
        <div class="actions" style="margin:0">
          ${f.is_hod ? '<span class="badge ok">HOD</span>' : ''}
          ${f.is_tutor ? '<span class="badge" style="background:rgba(0,122,255,.12);color:var(--blue)">Class Tutor</span>' : ''}
          ${(!f.is_hod && !f.is_tutor) ? '<span class="badge">Faculty</span>' : ''}
        </div>
      </div>
    `).join('');

    const classesRows = classes.map(c => `
      <div class="row" style="padding:10px 0;border-bottom:1px solid var(--line-muted)">
        <div class="row-main">
          <strong>${esc(c.display_name)}</strong>
          <small>Semester ${esc(c.semester_no)} · ${esc(c.student_count)} enrolled students · Tutor: ${esc(c.tutor_name || 'Not assigned')}</small>
        </div>
        <div>
          ${badge(c.package_status || 'ACTIVE')}
        </div>
      </div>
    `).join('');

    const generalSubjectsSection = isGen ? `
      <div>
        <h4 style="margin:0 0 10px;font-size:15px;font-weight:700">Common & Foundation Courses (General Dept)</h4>
        <small class="helper" style="display:block;margin-bottom:12px">Shared across Calicut University B.Tech branches</small>
        <div class="list">
          ${generalSubjects.map(s => `
            <div class="row" style="padding:8px 0;border-bottom:1px solid var(--line-muted)">
              <div class="row-main">
                <strong>${esc(s.code)} · ${esc(s.title)}</strong>
                <small>${esc(s.category)} · ${esc(s.credits)} Credits · Mapped to ${esc(s.mapped_branches_count || 0)} branch(es)</small>
              </div>
              <span class="badge ok">${esc(s.syllabus_kind || 'THEORY')}</span>
            </div>
          `).join('') || empty('No foundation subjects linked.')}
        </div>
      </div>
    ` : '';

    return `
      <div class="slide-over-backdrop ${isOpen ? 'open' : ''}" id="slideOverBackdrop"></div>
      <aside class="slide-over-drawer ${isOpen ? 'open' : ''}" id="slideOverDrawer" aria-label="Department details drawer">
        <div class="slide-over-header">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <span class="badge ${isGen ? '' : 'ok'}" ${isGen ? 'style="background:rgba(88,86,214,.12);color:#5856D6"' : ''}>
                ${isGen ? 'General Department' : 'Academic Branch'}
              </span>
              <span class="badge ok">${esc(dept.status || 'ACTIVE')}</span>
            </div>
            <h2>${esc(dept.code)} · ${esc(dept.name)}</h2>
            <p>Institution-wide read-only monitoring</p>
          </div>
          <button class="icon-button drawer-close" type="button" id="closeDrawerBtn" aria-label="Close drawer">×</button>
        </div>
        <div class="slide-over-body">
          ${principalState.drawerLoading ? '<div class="empty">Loading department records…</div>' : `
            ${hodCard}
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
                <h4 style="margin:0;font-size:15px;font-weight:700">Faculty Roster (${faculty.length})</h4>
              </div>
              <div class="list">
                ${facultyRows || empty('No faculty members assigned to this department.')}
              </div>
            </div>
            ${generalSubjectsSection}
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
                <h4 style="margin:0;font-size:15px;font-weight:700">Active Classes (${classes.length})</h4>
              </div>
              <div class="list">
                ${classesRows || empty('No active classes registered for this department.')}
              </div>
            </div>
          `}
        </div>
        <div class="slide-over-footer">
          <button class="btn secondary" type="button" id="drawerDismissBtn">Done</button>
        </div>
      </aside>
    `;
  }

  // -------------------------------------------------------------
  // 3. HOD RECRUITMENT & ASSIGN (Including General Department HoD)
  // -------------------------------------------------------------
  function renderHodRecruiter() {
    if (!principalState.hodsData && !principalState.hodsLoading && !principalState.hodsError) {
      fetchHods();
    }

    if (principalState.hodsError) {
      return header('HoD Recruitment & Assignment', 'Manage department heads and academic leaders') +
        `<div class="grid">${errorCard(principalState.hodsError, "window.__retryPrincipal('hods')")}</div>`;
    }

    if (!principalState.hodsData || principalState.hodsLoading) {
      return header('HoD Recruitment & Assignment', 'Loading department heads directory…') +
        `<div class="grid">${loadingCard('Loading department heads…')}</div>`;
    }

    const data = principalState.hodsData || {};
    const summary = data.summary || {};
    const generalDept = data.generalDept || null;
    const depts = data.departments || [];

    // Top Status Strip
    const statusStrip = `
      <section class="card span-3">
        <div class="metric-label">Total Departments</div>
        <div class="metric">${esc(summary.totalDepartments ?? '—')}</div>
        <small class="helper" style="margin-top:4px">Branches + General Dept</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">Active Appointed HODs</div>
        <div class="metric" style="color:var(--teal)">${esc(summary.activeHods ?? 0)}</div>
        <small class="helper" style="margin-top:4px">One Active HOD per Department</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">Vacant HOD Slots</div>
        <div class="metric" style="color:${summary.vacantSlots ? 'var(--orange)' : 'var(--teal)'}">${esc(summary.vacantSlots ?? 0)}</div>
        <small class="helper" style="margin-top:4px">${summary.vacantSlots ? 'Recruitment Required' : 'All Slots Appointed'}</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">General Department HoD</div>
        <div class="metric" style="font-size:20px;font-weight:700;color:${summary.generalDeptHodAssigned ? 'var(--teal)' : 'var(--orange)'}">
          ${summary.generalDeptHodAssigned ? 'Appointed' : 'Vacant'}
        </div>
        <small class="helper" style="margin-top:4px">Foundation & Shared Courses</small>
      </section>
    `;

    // Highlighted General Department HoD status card
    const genDeptCard = generalDept ? `
      <section class="card span-12 highlight-glass-card" style="padding:18px 24px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span class="badge" style="background:rgba(88,86,214,.15);color:#5856D6;font-weight:700">MANDATORY GENERAL DEPARTMENT</span>
              <span class="badge ok">${esc(generalDept.code)}</span>
              ${generalDept.appointment_id ? '<span class="badge ok">ACTIVE HOD</span>' : '<span class="badge warn">HOD VACANT</span>'}
            </div>
            <h3 style="margin:0 0 4px;font-size:18px;font-weight:700">${esc(generalDept.name)}</h3>
            <p style="margin:0 0 6px;color:var(--ink);font-size:13px">
              ${generalDept.hod_name
        ? `Current Head: <strong>${esc(generalDept.hod_name)}</strong> (${esc(generalDept.hod_employee_no)}) · ${esc(generalDept.email || '—')} · Appointed ${esc(generalDept.appointed_at || '—')}`
        : `<span style="color:var(--orange)">No Head of Department is appointed for General subjects.</span>`}
            </p>
            <small class="helper">Oversees first-year foundation curriculum (Mathematics, Physics, Chemistry, Engineering Graphics) across all branches.</small>
          </div>
          <div class="action-group" style="margin:0">
            <button class="btn small" type="button" data-recruit-hod="${generalDept.id}">
              ${generalDept.appointment_id ? 'Replace General HoD' : 'Appoint General HoD'}
            </button>
            ${generalDept.appointment_id ? `
              <button class="btn secondary small" type="button" data-edit-hod="${generalDept.id}">Edit</button>
              <button class="btn secondary small" type="button" data-reset-hod-pwd="${generalDept.id}">Set Password</button>
              <button class="btn danger small" type="button" data-revoke-hod="${generalDept.id}">Revoke HoD</button>
            ` : ''}
            <button class="btn secondary small" type="button" data-hod-history="${generalDept.id}">History</button>
          </div>
        </div>
      </section>
    ` : '';

    // Unified aligned glass table listing EVERY department
    const rows = depts.map(d => {
      const isGen = d.is_general === 1 || d.department_type === 'GENERAL';
      const typeBadge = isGen
        ? '<span class="badge" style="background:rgba(88,86,214,.12);color:#5856D6">General Dept</span>'
        : '<span class="badge">Academic Branch</span>';

      const hodCell = d.hod_name
        ? `<div class="row-main">
            <strong>${esc(d.hod_name)}</strong><small>${esc(d.hod_employee_no || '')}</small>
            ${d.is_in_charge ? `<div style="margin-top:3px"><span class="badge" style="background:rgba(124,58,237,0.12);color:#7c3aed;font-weight:600;font-size:11px">HoD-in-Charge (Home: ${esc(d.home_department_code)})</span></div>` : ''}
          </div>`
        : `<span class="badge warn">VACANT</span>`;

      const credentialsCell = d.username
        ? `<small style="display:block;font-weight:600">${esc(d.username)}</small><small style="color:var(--muted)">${esc(d.email || '—')}</small>`
        : '<span style="color:var(--muted)">—</span>';

      const pwdStatusCell = d.appointment_id
        ? (d.must_change_password ? '<span class="badge warn">Must Change</span>' : '<span class="badge ok">Active</span>')
        : '<span style="color:var(--muted)">—</span>';

      return `
        <tr>
          <td><strong>${esc(d.code)}</strong></td>
          <td>
            <strong>${esc(d.name)}</strong>
            ${d.supporting_departments && d.supporting_departments.length ? `
              <div style="margin-top:2px">
                <span class="badge" style="background:rgba(37,99,235,0.08);color:var(--blue);font-size:11px">Supporting: ${d.supporting_departments.map(sd => esc(sd.code)).join(', ')}</span>
              </div>
            ` : ''}
          </td>
          <td>${typeBadge}</td>
          <td>${hodCell}</td>
          <td>${credentialsCell}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.appointed_at || '—')}</td>
          <td>${pwdStatusCell}</td>
          <td>
            <div class="action-group" style="margin:0">
              <button class="btn secondary small" type="button" data-recruit-hod="${d.id}">
                ${d.appointment_id ? 'Replace' : 'Assign'}
              </button>
              ${d.appointment_id ? `
                <button class="btn secondary small" type="button" data-edit-hod="${d.id}">Edit</button>
                <button class="btn secondary small" type="button" data-reset-hod-pwd="${d.id}">Set Password</button>
                <button class="btn danger small" type="button" data-revoke-hod="${d.id}">Revoke</button>
              ` : ''}
              <button class="btn secondary small" type="button" data-hod-history="${d.id}">History</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    const tableCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:12px">
          <div>
            <h2 class="section-title">Department Head Oversight & Management</h2>
            <small class="helper">Appoint, replace, or recruit HODs across all departments. Enforces one active HOD and HOD ≠ Class Tutor.</small>
          </div>
          <div class="actions" style="margin:0">
            <button class="btn small" type="button" data-recruit-hod="">Recruit New HoD</button>
            <button class="btn secondary small" type="button" data-hod-history="">View Full History</button>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Department</th>
                <th>Type</th>
                <th>Active HOD</th>
                <th>User / Email</th>
                <th>Appointed Date</th>
                <th>Password Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="8" class="empty">No departments configured.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('HoD Recruitment & Assign', 'Appoint, replace, and govern Heads of Department for all Academic Branches and the General Department.') +
      `<div class="grid">${statusStrip}${genDeptCard}${tableCard}</div>` +
      renderRecruitModal() +
      renderHistoryModal() +
      renderOneTimeModal() +
      renderEditHodModal() +
      renderSetPasswordModal();
  }

  // 2-Mode Sheet Modal: Recruit / Assign HoD
  function renderRecruitModal() {
    if (!principalState.recruitModalOpen) return '';

    const mode = principalState.recruitMode;
    const depts = principalState.hodsData?.departments || [];
    const selectedDeptId = principalState.recruitDeptId ? Number(principalState.recruitDeptId) : (depts[0]?.id || 1);
    const selectedDept = depts.find(d => d.id === selectedDeptId);
    const faculty = principalState.eligibleFaculty || [];

    const modeControl = `
      <nav class="segmented-control" aria-label="HoD appointment mode" style="margin-bottom:20px">
        <button type="button" class="${mode === 'RECRUIT' ? 'active' : ''}" data-hod-mode="RECRUIT">1. Recruit New HoD Account</button>
        <button type="button" class="${mode === 'ASSIGN' ? 'active' : ''}" data-hod-mode="ASSIGN">2. Appoint Existing Faculty (HoD-in-Charge)</button>
      </nav>
    `;

    let formContent = '';
    if (mode === 'RECRUIT') {
      formContent = `
        <form class="form" id="recruitHodForm">
          <div class="field">
            <label for="recruitDeptSelect">Department</label>
            <select name="departmentId" id="recruitDeptSelect" required>
              ${depts.map(d => `<option value="${d.id}" ${d.id === selectedDeptId ? 'selected' : ''}>${esc(d.code)} · ${esc(d.name)}${d.is_general ? ' (General Dept)' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="form two">
            <div class="field">
              <label for="recruitFullName">Full Legal Name</label>
              <input name="name" id="recruitFullName" required minlength="3" placeholder="e.g. Dr. Thomas Mathew">
            </div>
            <div class="field">
              <label for="recruitEmployeeNo">Employee Number</label>
              <input name="employeeNo" id="recruitEmployeeNo" required placeholder="e.g. EMP-2005">
            </div>
          </div>
          <div class="form two">
            <div class="field">
              <label for="recruitUsername">Login Username</label>
              <input name="username" id="recruitUsername" required minlength="3" placeholder="e.g. hod_gen2">
            </div>
            <div class="field">
              <label for="recruitEmail">Email (Optional)</label>
              <input name="email" type="email" id="recruitEmail" placeholder="iethod@uoc.ac.in">
            </div>
          </div>
          <p class="helper" style="margin-top:10px">Default password is automatically set to: <code>password</code></p>
          <div class="field">
            <label for="recruitNotes">Appointment Notes / Justification</label>
            <textarea name="notes" id="recruitNotes" placeholder="Syndicate recommendation, university transfer, etc."></textarea>
          </div>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn secondary" type="button" id="cancelRecruitBtn">Cancel</button>
            <button class="btn" type="submit">Create Account & Appoint as HoD</button>
          </div>
        </form>
      `;
    } else {
      // MODE 2: ASSIGN EXISTING FACULTY (HoD-in-Charge)
      const facultyOptions = faculty.length ? faculty.map(f => {
        const homeLabel = f.home_department_code ? ` [Home: ${esc(f.home_department_code)}]` : '';
        if (f.isClassTutor) {
          return `<option value="${f.id}" disabled style="color:var(--orange)">[ Class Tutor (Ineligible) ] — ${esc(f.legal_name)} (${esc(f.employee_no)})${homeLabel}</option>`;
        }
        if (f.isActiveHodElsewhere) {
          return `<option value="${f.id}" disabled style="color:var(--orange)">[ Active HoD of ${esc(f.active_hod_dept_code)} (Ineligible) ] — ${esc(f.legal_name)} (${esc(f.employee_no)})${homeLabel}</option>`;
        }
        if (f.isCurrentHod) {
          return `<option value="${f.id}" disabled style="color:var(--muted)">[ Currently Active HOD ] — ${esc(f.legal_name)} (${esc(f.employee_no)})${homeLabel}</option>`;
        }
        const inChargeTag = f.isInChargeCandidate ? ' (HoD-in-Charge)' : '';
        return `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)})${homeLabel}${inChargeTag}</option>`;
      }).join('') : '<option value="" disabled>No eligible faculty members found in this department or supporting departments.</option>';

      formContent = `
        <form class="form" id="assignHodForm">
          <div class="field">
            <label for="assignDeptSelect">Department</label>
            <select name="departmentId" id="assignDeptSelect" required>
              ${depts.map(d => `<option value="${d.id}" ${d.id === selectedDeptId ? 'selected' : ''}>${esc(d.code)} · ${esc(d.name)}${d.is_general ? ' (General Dept)' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="assignFacultySelect">Select Eligible Faculty Member (Home or Supporting Department)</label>
            <select name="staffId" id="assignFacultySelect" required ${principalState.eligibleFacultyLoading ? 'disabled' : ''}>
              ${principalState.eligibleFacultyLoading ? '<option>Loading faculty roster…</option>' : facultyOptions}
            </select>
            <small class="helper" style="color:var(--ink);display:block;margin-top:6px">
              <strong>Mandatory Rules:</strong> (1) Faculty currently serving as an active Class Tutor cannot be appointed as HOD until relieved from tutor duties. (2) A faculty member can hold at most one active HoD charge across the college.
            </small>
          </div>
          <div class="field">
            <label for="assignNotes">Appointment Notes / Order Ref</label>
            <textarea name="notes" id="assignNotes" placeholder="Order No., seniority rotation, interdisciplinary charge, etc."></textarea>
          </div>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn secondary" type="button" id="cancelAssignBtn">Cancel</button>
            <button class="btn" type="submit" ${!faculty.some(f => f.canAppoint !== false && !f.isClassTutor && !f.isCurrentHod && !f.isActiveHodElsewhere) ? 'disabled' : ''}>Appoint as HoD-in-Charge</button>
          </div>
        </form>
      `;
    }

    return `
      <dialog class="modal-sheet" id="recruitModal" open aria-labelledby="recruitModalTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="recruitModalTitle">Appoint Head of Department</h2>
              <p>${selectedDept ? `${esc(selectedDept.code)} · ${esc(selectedDept.name)}` : 'Select Department'}</p>
            </div>
            <button class="icon-button drawer-close" type="button" id="closeRecruitModalBtn" aria-label="Close">×</button>
          </div>
          ${modeControl}
          ${formContent}
        </div>
      </dialog>
    `;
  }

  // HOD History Modal Sheet
  function renderHistoryModal() {
    if (!principalState.historyModalOpen) return '';

    const history = principalState.historyData || [];
    const deptId = principalState.historyDeptId;
    const depts = principalState.hodsData?.departments || [];
    const targetDept = depts.find(d => d.id === Number(deptId));

    const rows = history.map(h => {
      const activeBadge = h.is_active ? '<span class="badge ok">ACTIVE</span>' : '<span class="badge">PAST</span>';
      return `
        <tr>
          <td><strong>${esc(h.department_code)}</strong></td>
          <td>${esc(h.department_name)}</td>
          <td><strong>${esc(h.staff_name)}</strong><small>${esc(h.employee_no)}</small></td>
          <td style="font-variant-numeric:tabular-nums">${esc(h.starts_on)}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(h.ends_on || 'Present')}</td>
          <td>${activeBadge}</td>
          <td>${esc(h.appointed_by_name || 'Principal')}</td>
          <td><small>${esc(h.notes || '—')}</small></td>
        </tr>
      `;
    }).join('');

    return `
      <dialog class="modal-sheet" id="historyModal" open aria-labelledby="historyModalTitle" style="max-width:960px">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="historyModalTitle">HOD Appointment History</h2>
              <p>${targetDept ? `Tenure records for ${esc(targetDept.name)} (${esc(targetDept.code)})` : 'Institution-wide HOD appointment records'}</p>
            </div>
            <button class="icon-button drawer-close" type="button" id="closeHistoryModalBtn" aria-label="Close">×</button>
          </div>
          <div class="table-scroll" style="max-height:60vh;overflow-y:auto">
            <table>
              <thead>
                <tr>
                  <th>Dept</th>
                  <th>Department Name</th>
                  <th>Appointed HOD</th>
                  <th>Starts On</th>
                  <th>Ends On</th>
                  <th>Status</th>
                  <th>Appointed By</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                ${principalState.historyLoading ? '<tr><td colspan="8" class="empty">Loading appointment history…</td></tr>' : (rows || '<tr><td colspan="8" class="empty">No appointment history found.</td></tr>')}
              </tbody>
            </table>
          </div>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn secondary" type="button" id="dismissHistoryBtn">Close</button>
          </div>
        </div>
      </dialog>
    `;
  }

  // One-Time Credentials Modal
  function renderOneTimeModal() {
    const creds = principalState.oneTimeModalData;
    if (!creds) return '';

    return `
      <dialog class="modal-sheet" id="oneTimeModal" open aria-labelledby="oneTimeModalTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="oneTimeModalTitle">One-Time HOD Credentials</h2>
              <p>Deliver these credentials securely to ${esc(creds.name || creds.username)}.</p>
            </div>
            <button class="icon-button drawer-close" type="button" id="closeOneTimeModalBtn" aria-label="Close">×</button>
          </div>
          <section class="card" style="background:rgba(0,122,255,.06);border-color:rgba(0,122,255,.2);padding:18px">
            <div style="margin-bottom:12px">
              <span class="helper" style="text-transform:uppercase;font-size:11px;letter-spacing:.04em">Login Username</span>
              <div style="font-size:18px;font-weight:700;font-variant-numeric:tabular-nums">${esc(creds.username)}</div>
            </div>
            <div>
              <span class="helper" style="text-transform:uppercase;font-size:11px;letter-spacing:.04em">Default Password</span>
              <div style="font-size:20px;font-weight:700;font-family:monospace;color:var(--ink);background:rgba(255,255,255,.8);padding:8px 12px;border-radius:8px;border:1px solid rgba(0,0,0,.08);margin-top:4px">
              <div style="font-size:20px;font-weight:700;font-family:monospace;color:var(--ink);background:var(--surface-subtle);padding:8px 12px;border-radius:8px;border:1px solid var(--border-subtle);margin-top:4px">
                ${esc(creds.temporaryPassword || creds.initialPassword)}
              </div>
            </div>
          </section>
          <p class="helper" style="margin-top:14px;color:var(--orange)">
            ${ietIcon('alert-triangle')} This default password is set for initial sign-in. The account will require a password change on first sign-in.
          </p>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn" type="button" id="dismissOneTimeModalBtn">I Have Saved These Credentials</button>
          </div>
        </div>
      </dialog>
    `;
  }

  // Edit HOD Profile Modal
  function renderEditHodModal() {
    const data = principalState.editHodModalData;
    if (!data) return '';

    return `
      <dialog class="modal-sheet" id="editHodModal" open aria-labelledby="editHodModalTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="editHodModalTitle">Edit Head of Department</h2>
              <p>Update profile details for ${esc(data.department_name || '')}</p>
            </div>
            <button class="icon-button drawer-close" type="button" id="closeEditHodModalBtn" aria-label="Close">${ietIcon('x')}</button>
          </div>
          <form class="form" id="editHodForm">
            <div class="field">
              <label for="editHodName">Full Name *</label>
              <input id="editHodName" name="name" value="${esc(data.name || '')}" required minlength="3">
            </div>
            <div class="field">
              <label for="editHodUsername">Username *</label>
              <input id="editHodUsername" name="username" value="${esc(data.username || '')}" required minlength="3" pattern="^[a-zA-Z0-9_.-]+$">
              <small class="helper">Used for portal sign-in (letters, numbers, dots, hyphens, underscores).</small>
            </div>
            <div class="field">
              <label for="editHodEmail">Email (Optional)</label>
              <input id="editHodEmail" name="email" type="email" value="${esc(data.email || '')}" placeholder="iethod@uoc.ac.in">
              <small class="helper">Encrypted with AES-256-GCM at rest and indexed with blind HMAC.</small>
            </div>
            <div class="actions" style="margin-top:20px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelEditHodBtn">Cancel</button>
              <button class="btn" type="submit" id="saveEditHodBtn">Save Changes</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // Shared Apple-Standard Set Password Modal
  function renderSetPasswordModal() {
    const data = principalState.setPasswordModalData;
    if (!data) return '';

    return `
      <dialog class="modal-sheet" id="setPasswordModal" open aria-labelledby="setPasswordModalTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="setPasswordModalTitle">Set / Reset Password</h2>
              <p>Set a secure custom password for this account</p>
            </div>
            <button class="icon-button drawer-close" type="button" id="closeSetPasswordModalBtn" aria-label="Close">${ietIcon('x')}</button>
          </div>
          <form class="form" id="setPasswordForm" style="display:flex;flex-direction:column;gap:16px">
            <div class="card" style="background:rgba(255,255,255,0.7);padding:14px;margin:0">
            <div class="card" style="background:var(--surface-subtle);padding:14px;margin:0">
              <div style="font-size:13px;color:var(--muted);font-weight:600">Target User</div>
              <div style="font-size:17px;font-weight:750;color:var(--text);margin-top:2px">${esc(data.name || '')}</div>
              <div style="font-size:13px;color:var(--muted)">Username: <code>${esc(data.username || '')}</code> · Role: <strong>${esc(data.role || 'Department Head')}</strong></div>
            </div>

            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <label for="inputNewPassword" style="margin:0">New Password *</label>
                <button class="btn secondary small" type="button" id="btnGenStrongPass" style="font-size:11px;padding:3px 8px">
                  ${ietIcon('zap')} Generate Strong Password
                </button>
              </div>
              <div style="position:relative">
                <input id="inputNewPassword" name="password" type="password" required minlength="8" placeholder="Enter custom password (min 8 characters)" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleShowPass" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
            </div>

            <div class="field">
              <label for="inputConfirmPassword">Confirm Password *</label>
              <div style="position:relative">
                <input id="inputConfirmPassword" name="confirmPassword" type="password" required minlength="8" placeholder="Re-enter password to confirm" style="padding-right:70px">
                <button type="button" class="btn secondary small" id="toggleShowConfirm" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
              </div>
              <small class="helper" id="passMatchHelper">Password must be at least 8 characters.</small>
            </div>

            <div class="field" style="display:flex;align-items:center;gap:10px;margin-top:4px">
              <input type="checkbox" id="checkMustChangePass" name="mustChangePassword" checked style="width:18px;height:18px;margin:0">
              <label for="checkMustChangePass" style="margin:0;font-weight:500;font-size:13px;cursor:pointer">
                Require user to change password on next sign-in
              </label>
            </div>

            <small class="helper" style="color:var(--muted)">
              Setting a new password immediately invalidates all active web sessions for this account.
            </small>

            <div class="actions" style="margin-top:12px;justify-content:flex-end;gap:10px">
              <button class="btn secondary" type="button" id="cancelSetPasswordBtn">Cancel</button>
              <button class="btn" type="submit" id="saveSetPasswordBtn">Save Password</button>
            </div>
          </form>
        </div>
      </dialog>
    `;
  }

  // -------------------------------------------------------------
  // 4. REPORTS (4 Real SQLite Reports + CSV + Print)
  // -------------------------------------------------------------
  function renderReports() {
    if (!principalState.reportsData && !principalState.reportsLoading && !principalState.reportsError) {
      fetchReports();
    }

    if (principalState.reportsError) {
      return header('Institution Reports & Governance Analytics', 'Academic and administrative reporting') +
        `<div class="grid">${errorCard(principalState.reportsError, "window.__retryPrincipal('reports')")}</div>`;
    }

    if (!principalState.reportsData || principalState.reportsLoading) {
      return header('Institution Reports & Governance Analytics', 'Generating report summaries…') +
        `<div class="grid">${loadingCard('Generating reports…')}</div>`;
    }

    const data = principalState.reportsData || {};
    const reportKind = principalState.activeReport;
    const columns = data.columns || [];
    const rows = data.rows || [];
    const depts = principalState.hodsData?.departments || principalState.departmentsData || [];

    // Sticky Filter Bar
    const filterBar = `
      <section class="card span-12 filter-bar" style="padding:14px 20px;margin-bottom:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <label style="font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px">
              Department:
              <select id="reportDeptFilter" style="height:36px;font-size:13px">
                <option value="">All Departments</option>
                ${depts.map(d => `<option value="${d.id}" ${String(d.id) === String(principalState.reportFilterDeptId) ? 'selected' : ''}>${esc(d.code)} · ${esc(d.name)}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px">
              Semester:
              <select id="reportSemesterFilter" style="height:36px;font-size:13px">
                <option value="">All Semesters</option>
                ${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${String(i + 1) === String(principalState.reportFilterSemesterNo) ? 'selected' : ''}>Semester ${i + 1}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="actions" style="margin:0">
            <button class="btn small" type="button" id="exportReportCsvBtn">Export CSV</button>
            <button class="btn secondary small" type="button" id="printReportBtn">Print Report</button>
          </div>
        </div>
      </section>
    `;

    // iOS Segmented Control between 4 Reports + Alumni Archive
    const reportTabs = `
      <nav class="segmented-control span-12" aria-label="Institution reports switcher" style="margin-bottom:16px">
        <button type="button" class="${reportKind === 'department-summary' ? 'active' : ''}" data-report-tab="department-summary">1. Dept & Academic Summary</button>
        <button type="button" class="${reportKind === 'attendance-health' ? 'active' : ''}" data-report-tab="attendance-health">2. Attendance Health & Defaulters</button>
        <button type="button" class="${reportKind === 'package-pipeline' ? 'active' : ''}" data-report-tab="package-pipeline">3. Approval & Locking Pipeline</button>
        <button type="button" class="${reportKind === 'progression' ? 'active' : ''}" data-report-tab="progression">4. Batch Progression & History</button>
        <button type="button" class="${reportKind === 'alumni' ? 'active' : ''}" data-report-tab="alumni">5. Alumni Archive</button>
      </nav>
    `;

    if (reportKind === 'alumni') {
      return header('Institution Reports & Analytics', 'Official Alumni Archive & Consolidated S1–S8 Transcripts') +
        `<div class="grid">${reportTabs}${cohortCtrl.renderAlumniArchiveSection()}</div>`;
    }

    // Table Content
    const tableHeader = columns.map(c => `<th>${esc(c.label)}</th>`).join('');
    const tableBody = rows.map(r => `
      <tr>
        ${columns.map(c => `<td style="font-variant-numeric:tabular-nums">${esc(r[c.key] ?? '—')}</td>`).join('')}
      </tr>
    `).join('');

    const tableCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <div>
            <h2 class="section-title">${esc(data.title || 'Institution Report')}</h2>
            <small class="helper">Report generated: ${esc(data.generatedAt || new Date().toISOString().slice(0, 16))}</small>
          </div>
          <span class="badge ok">${rows.length} Record(s)</span>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>${tableHeader}</tr>
            </thead>
            <tbody>
              ${principalState.reportsLoading ? `<tr><td colspan="${columns.length || 1}" class="empty">Generating report…</td></tr>` : (tableBody || `<tr><td colspan="${columns.length || 1}" class="empty">No report rows found for the selected filters.</td></tr>`)}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Institution Reports & Analytics', 'Comprehensive database reports with dynamic CSV export and formatted print views.') +
      `<div class="grid">${reportTabs}${filterBar}${tableCard}</div>`;
  }

  // -------------------------------------------------------------
  // 5. SECURITY & GOVERNANCE
  // -------------------------------------------------------------
  function renderSecurity() {
    if (!principalState.securityData && !principalState.securityLoading && !principalState.securityError) {
      fetchSecurity();
    }

    if (principalState.securityError) {
      return header('Security & Governance', 'Manage account credentials, active sessions, and oversee departmental security compliance.') +
        `<div class="grid">${errorCard(principalState.securityError, "window.__retryPrincipal('security')")}</div>`;
    }

    if (!principalState.securityData || principalState.securityLoading) {
      return header('Security & Governance', 'Manage account credentials, active sessions, and oversee departmental security compliance.') +
        `<div class="grid">${loadingCard('Loading security & governance…')}</div>`;
    }

    const data = principalState.securityData || {};
    const profile = data.profile || {};
    const sessions = data.activeSessions || [];
    const hodList = data.hodSecurityList || [];
    const governance = data.governance || {};
    const auditLogs = data.recentAudit || [];

    // Password Change Form
    const pwdCard = `
      <section class="card span-6">
        <h2 class="section-title">Change Account Password</h2>
        <p class="sub">Verify your existing password to update to a new strong passphrase.</p>
        <form class="form" data-action="password" style="margin-top:16px">
          <div class="field">
            <label for="currentPassword">Current Password</label>
            <input name="currentPassword" id="currentPassword" type="password" autocomplete="current-password" required>
          </div>
          <div class="field">
            <label for="newPassword">New Password</label>
            <input name="newPassword" id="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
            <small class="helper">Use at least 12 characters with mixed letters, digits, and symbols.</small>
          </div>
          <div class="field">
            <label for="confirmPassword">Confirm New Password</label>
            <input name="confirmPassword" id="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
          </div>
          <button class="btn" type="submit">Update Password</button>
        </form>
      </section>
    `;

    // Active Sessions Card
    const sessionsCard = `
      <section class="card span-6">
        <h2 class="section-title">Active Security Sessions</h2>
        <p class="sub">Signed in as <strong>${esc(profile.name || 'Dr. Kavita Rao')}</strong> (${esc(profile.username || 'principal')}).</p>
        <div class="list" style="margin-top:16px">
          ${sessions.map(s => `
            <div class="row" style="padding:12px 0;border-bottom:1px solid var(--line-muted)">
              <div class="row-main">
                <strong>${esc(s.userAgent)}</strong>
                <small>IP: ${esc(s.ip)} · Last Active: ${esc(s.lastActive?.slice(0, 16) || 'Just now')}</small>
              </div>
              <div>
                <span class="badge ok">CURRENT SESSION</span>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    `;

    // HOD Account Security Oversight Table
    const hodRows = hodList.map(h => `
      <tr>
        <td><strong>${esc(h.legal_name)}</strong></td>
        <td>${esc(h.department_name)}</td>
        <td>${esc(h.username)}</td>
        <td>${esc(h.email || '—')}</td>
        <td>
          ${h.must_change_password ? '<span class="badge warn">MUST CHANGE</span>' : '<span class="badge ok">SECURE</span>'}
        </td>
        <td>
          <button class="btn secondary small" type="button" data-reset-hod-pwd="${h.staff_id}">Reset Password</button>
        </td>
      </tr>
    `).join('');

    const hodSecurityCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <div>
            <h2 class="section-title">HOD Account Security Oversight</h2>
            <small class="helper">Review security hygiene and trigger one-time password resets for Department Heads</small>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Head of Department</th>
                <th>Department</th>
                <th>Username</th>
                <th>Email</th>
                <th>Password State</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${hodRows || '<tr><td colspan="6" class="empty">No active HODs.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;

    // Read-Only RBAC Governance Card
    const permittedList = (governance.permitted || []).map(p => `<li style="margin-bottom:6px;display:flex;align-items:center;gap:6px"><span style="color:var(--teal)">${ietIcon('check')}</span> ${esc(p)}</li>`).join('');
    const prohibitedList = (governance.prohibited || []).map(p => `<li style="margin-bottom:6px;display:flex;align-items:center;gap:6px"><span style="color:var(--red)">${ietIcon('x')}</span> <span><strong>Strict Boundary:</strong> ${esc(p)}</span></li>`).join('');

    const rbacCard = `
      <section class="card span-12 highlight-glass-card" style="padding:20px 24px">
        <h2 class="section-title" style="margin-bottom:4px">Role-Based Governance & Institutional Authority Boundaries</h2>
        <p class="sub" style="margin-bottom:16px">Explicit separation of powers strictly enforced by server-side REST APIs.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:24px">
          <div>
            <h4 style="margin:0 0 10px;font-size:14px;font-weight:700;color:var(--teal)">Permitted Executive Capabilities</h4>
            <ul style="list-style:none;padding:0;margin:0;font-size:13px;line-height:1.5">
              ${permittedList}
            </ul>
          </div>
          <div>
            <h4 style="margin:0 0 10px;font-size:14px;font-weight:700;color:var(--red)">Prohibited Actions (Enforced 403 Forbidden)</h4>
            <ul style="list-style:none;padding:0;margin:0;font-size:13px;line-height:1.5">
              ${prohibitedList}
            </ul>
          </div>
        </div>
      </section>
    `;

    // Recent Principal Audit Feed
    const auditRows = auditLogs.map(a => `
      <div class="row" style="padding:10px 0;border-bottom:1px solid var(--line-muted)">
        <div class="row-main">
          <strong>${esc(a.action.replaceAll('_', ' '))}</strong>
          <small>${esc(a.reason || `${a.entity_type} #${a.entity_id}`)} · Executed by ${esc(a.actor_name || 'Principal')}</small>
        </div>
        <small style="color:var(--muted);white-space:nowrap;font-size:11px">${esc(a.created_at.slice(0, 16))}</small>
      </div>
    `).join('');

    const auditCard = `
      <section class="card span-12">
        <h2 class="section-title">Principal Audit & Security Log</h2>
        <p class="sub">Audited timeline of HOD appointments, password resets, and credential changes.</p>
        <div class="list" style="margin-top:14px">
          ${auditRows || empty('No Principal audit events recorded.')}
        </div>
      </section>
    `;

    return header('Security & Governance', 'Account credential management, active sessions, and institutional governance boundaries.') +
      `<div class="grid">${pwdCard}${sessionsCard}${hodSecurityCard}${rbacCard}${auditCard}</div>` +
      renderOneTimeModal() +
      renderSetPasswordModal();
  }

  // -------------------------------------------------------------
  // DYNAMIC CLIENT-SIDE CSV EXPORT & PRINT
  // -------------------------------------------------------------
  function exportReportCsv() {
    const data = principalState.reportsData;
    if (!data || !data.rows || !data.columns) {
      toast('No report data available to export.', true);
      return;
    }

    const columns = data.columns;
    const rows = data.rows;
    const headerLine = columns.map(c => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const dataLines = rows.map(r => columns.map(c => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(','));
    const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iet-one-${principalState.activeReport}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Report exported to CSV.');
  }

  // -------------------------------------------------------------
  // EVENT WIRING
  // -------------------------------------------------------------
  function wireEvents() {
    // 1. Navigation Action Buttons (Quick actions & Vacancy banner)
    document.querySelectorAll('[data-nav-action]').forEach(btn => {
      btn.onclick = () => {
        const action = btn.dataset.navAction;
        if (action === 'hod-recruiter') goTo('HoD Recruitment & Assign');
        else if (action === 'departments') goTo('Departments');
        else if (action === 'reports') goTo('Reports');
      };
    });

    // 2. Department Inspect Drawer Trigger
    document.querySelectorAll('[data-inspect-dept]').forEach(btn => {
      btn.onclick = () => {
        const deptId = Number(btn.dataset.inspectDept);
        openDrawer(deptId);
      };
    });

    // 3. Drawer Close / Dismiss
    const closeBtn = document.getElementById('closeDrawerBtn');
    if (closeBtn) closeBtn.onclick = closeDrawer;
    const dismissBtn = document.getElementById('drawerDismissBtn');
    if (dismissBtn) dismissBtn.onclick = closeDrawer;
    const backdrop = document.getElementById('slideOverBackdrop');
    if (backdrop) backdrop.onclick = closeDrawer;

    // 4. Quick "Manage HoD" from inside Drawer
    document.querySelectorAll('[data-manage-dept-hod]').forEach(btn => {
      btn.onclick = () => {
        const deptId = Number(btn.dataset.manageDeptHod);
        closeDrawer();
        goTo('HoD Recruitment & Assign');
        setTimeout(() => openRecruitModal(deptId), 100);
      };
    });

    // 5. Department Filters & Search
    document.querySelectorAll('[data-dept-filter]').forEach(btn => {
      btn.onclick = () => {
        principalState.deptFilter = btn.dataset.deptFilter;
        render();
      };
    });

    const searchInput = document.getElementById('deptSearchInput');
    if (searchInput) {
      searchInput.oninput = (e) => {
        principalState.deptSearch = e.target.value;
        render();
      };
    }

    // 6. HoD Recruitment & Appointment Modal Triggers
    document.querySelectorAll('[data-recruit-hod]').forEach(btn => {
      btn.onclick = () => {
        const deptId = btn.dataset.recruitHod ? Number(btn.dataset.recruitHod) : null;
        openRecruitModal(deptId, 'RECRUIT');
      };
    });

    document.querySelectorAll('[data-hod-mode]').forEach(btn => {
      btn.onclick = async () => {
        const mode = btn.dataset.hodMode;
        principalState.recruitMode = mode;
        if (mode === 'ASSIGN') {
          const deptId = principalState.recruitDeptId || document.getElementById('recruitDeptSelect')?.value || 1;
          principalState.recruitDeptId = Number(deptId);
          await loadEligibleFaculty(Number(deptId));
        } else {
          render();
        }
      };
    });

    const assignDeptSel = document.getElementById('assignDeptSelect');
    if (assignDeptSel) {
      assignDeptSel.onchange = async (e) => {
        principalState.recruitDeptId = Number(e.target.value);
        await loadEligibleFaculty(Number(e.target.value));
      };
    }

    const cancelRecruit = document.getElementById('cancelRecruitBtn');
    if (cancelRecruit) cancelRecruit.onclick = closeRecruitModal;
    const cancelAssign = document.getElementById('cancelAssignBtn');
    if (cancelAssign) cancelAssign.onclick = closeRecruitModal;
    const closeRecruit = document.getElementById('closeRecruitModalBtn');
    if (closeRecruit) closeRecruit.onclick = closeRecruitModal;

    // Submit Recruit Form (Mode 1)
    const recruitForm = document.getElementById('recruitHodForm');
    if (recruitForm) {
      recruitForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(recruitForm);
        const body = {
          departmentId: Number(fd.get('departmentId')),
          name: String(fd.get('name') || '').trim(),
          employeeNo: String(fd.get('employeeNo') || '').trim(),
          username: String(fd.get('username') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          initialPassword: String(fd.get('initialPassword') || '').trim(),
          notes: String(fd.get('notes') || '').trim()
        };

        const submitBtn = recruitForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          const res = await api('/api/principal/hods/recruit', {
            method: 'POST',
            body: JSON.stringify(body)
          });
          toast('New HOD account recruited and appointed successfully!');
          closeRecruitModal();
          principalState.oneTimeModalData = {
            name: body.name,
            username: res.username,
            temporaryPassword: res.initialPassword
          };
          await fetchHods();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to recruit HOD.', true);
          submitBtn.disabled = false;
        }
      };
    }

    // Submit Assign Form (Mode 2)
    const assignForm = document.getElementById('assignHodForm');
    if (assignForm) {
      assignForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(assignForm);
        const body = {
          departmentId: Number(fd.get('departmentId')),
          staffId: Number(fd.get('staffId')),
          notes: String(fd.get('notes') || '').trim()
        };

        if (!body.staffId) {
          toast('Please select an eligible faculty member.', true);
          return;
        }

        const submitBtn = assignForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          const res = await api('/api/principal/hods/assign', {
            method: 'POST',
            body: JSON.stringify(body)
          });
          toast(`Promoted and appointed ${res.name || 'faculty'} as Head of Department!`);
          closeRecruitModal();
          await fetchHods();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to assign HOD.', true);
          submitBtn.disabled = false;
        }
      };
    }

    // 7. Edit HOD Modal Triggers & Form
    document.querySelectorAll('[data-edit-hod]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.editHod);
        const depts = principalState.hodsData?.departments || [];
        const genDept = principalState.hodsData?.generalDept;
        const dept = (genDept && genDept.id === id) ? genDept : depts.find(d => d.id === id);
        if (!dept) return;

        principalState.editHodModalData = {
          id: dept.id,
          name: dept.hod_name || '',
          username: dept.username || '',
          email: dept.email || '',
          department_name: dept.name || ''
        };
        render();
      };
    });

    const editHodForm = document.getElementById('editHodForm');
    if (editHodForm) {
      editHodForm.onsubmit = async (e) => {
        e.preventDefault();
        const data = principalState.editHodModalData;
        if (!data) return;
        const fd = new FormData(editHodForm);
        const body = {
          name: String(fd.get('name') || '').trim(),
          username: String(fd.get('username') || '').trim().toLowerCase(),
          email: String(fd.get('email') || '').trim().toLowerCase()
        };

        const submitBtn = editHodForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          await api(`/api/principal/hods/${data.id}`, {
            method: 'PUT',
            body: JSON.stringify(body)
          });
          toast(`Updated details for Head of ${data.department_name}!`);
          principalState.editHodModalData = null;
          await fetchHods();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to update HOD.', true);
          submitBtn.disabled = false;
        }
      };
    }

    const closeEditHod = document.getElementById('closeEditHodModalBtn');
    if (closeEditHod) closeEditHod.onclick = () => { principalState.editHodModalData = null; render(); };
    const cancelEditHod = document.getElementById('cancelEditHodBtn');
    if (cancelEditHod) cancelEditHod.onclick = () => { principalState.editHodModalData = null; render(); };

    // 8. Revoke / Relieve Active HOD Trigger
    document.querySelectorAll('[data-revoke-hod]').forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.revokeHod);
        const depts = principalState.hodsData?.departments || [];
        const genDept = principalState.hodsData?.generalDept;
        const dept = (genDept && genDept.id === id) ? genDept : depts.find(d => d.id === id);
        const name = dept?.hod_name || 'this Head of Department';
        const deptName = dept?.name || 'the department';

        if (!confirm(`Are you sure you want to relieve ${name} as Head of ${deptName}?\n\nThis will cleanly close their tenure and mark the department's HOD slot vacant while keeping all historical records intact.`)) {
          return;
        }

        try {
          await api(`/api/principal/hods/${id}/revoke`, {
            method: 'POST',
            body: JSON.stringify({ demoteToFaculty: true })
          });
          toast(`Relieved ${name}. The department's HOD slot is now vacant.`);
          await fetchHods();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to revoke HOD appointment.', true);
        }
      };
    });

    // 9. Set / Reset Password Modal Triggers & Form
    document.querySelectorAll('[data-reset-hod-pwd]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.resetHodPwd);
        const depts = principalState.hodsData?.departments || [];
        const genDept = principalState.hodsData?.generalDept;
        const hodSecList = principalState.securityData?.hodSecurityList || [];

        let target = (genDept && genDept.id === id) ? genDept : depts.find(d => d.id === id);
        if (!target) {
          target = hodSecList.find(h => h.staff_id === id);
        }

        const name = target?.hod_name || target?.legal_name || 'Department Head';
        const username = target?.username || '';

        principalState.setPasswordModalData = {
          id,
          name,
          username,
          role: 'Department Head'
        };
        render();
      };
    });

    const setPassForm = document.getElementById('setPasswordForm');
    if (setPassForm) {
      // Helper function for strong password generation
      const btnGen = document.getElementById('btnGenStrongPass');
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
          const inp = document.getElementById('inputNewPassword');
          const conf = document.getElementById('inputConfirmPassword');
          if (inp) inp.value = strong;
          if (conf) conf.value = strong;
          const helper = document.getElementById('passMatchHelper');
          if (helper) helper.textContent = 'Strong 14-character password generated and matched.';
        };
      }

      // Password visibility toggles
      const togglePass = document.getElementById('toggleShowPass');
      if (togglePass) {
        togglePass.onclick = () => {
          const inp = document.getElementById('inputNewPassword');
          if (!inp) return;
          inp.type = inp.type === 'password' ? 'text' : 'password';
          togglePass.textContent = inp.type === 'password' ? 'Show' : 'Hide';
        };
      }
      const toggleConf = document.getElementById('toggleShowConfirm');
      if (toggleConf) {
        toggleConf.onclick = () => {
          const inp = document.getElementById('inputConfirmPassword');
          if (!inp) return;
          inp.type = inp.type === 'password' ? 'text' : 'password';
          toggleConf.textContent = inp.type === 'password' ? 'Show' : 'Hide';
        };
      }

      setPassForm.onsubmit = async (e) => {
        e.preventDefault();
        const data = principalState.setPasswordModalData;
        if (!data) return;
        const pass = String(document.getElementById('inputNewPassword')?.value || '').trim();
        const conf = String(document.getElementById('inputConfirmPassword')?.value || '').trim();
        const chk = document.getElementById('checkMustChangePass');

        if (pass.length < 8) {
          toast('Password must be at least 8 characters long.', true);
          return;
        }
        if (pass !== conf) {
          toast('New password and confirmation password do not match.', true);
          return;
        }

        const submitBtn = setPassForm.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
          await api(`/api/principal/hods/${data.id}/reset-password`, {
            method: 'POST',
            body: JSON.stringify({
              password: pass,
              mustChangePassword: chk ? chk.checked : true
            })
          });
          toast(`Password updated successfully for ${data.name}!`);
          principalState.setPasswordModalData = null;
          await fetchHods();
          if (principalState.securityData) await fetchSecurity();
          await reloadState();
        } catch (err) {
          toast(err.message || 'Failed to update password.', true);
          submitBtn.disabled = false;
        }
      };
    }

    const closeSetPass = document.getElementById('closeSetPasswordModalBtn');
    if (closeSetPass) closeSetPass.onclick = () => { principalState.setPasswordModalData = null; render(); };
    const cancelSetPass = document.getElementById('cancelSetPasswordBtn');
    if (cancelSetPass) cancelSetPass.onclick = () => { principalState.setPasswordModalData = null; render(); };

    // 10. HOD Appointment History Modal Triggers
    document.querySelectorAll('[data-hod-history]').forEach(btn => {
      btn.onclick = () => {
        const deptId = btn.dataset.hodHistory ? Number(btn.dataset.hodHistory) : null;
        openHistoryModal(deptId);
      };
    });

    const closeHist = document.getElementById('closeHistoryModalBtn');
    if (closeHist) closeHist.onclick = closeHistoryModal;
    const dismissHist = document.getElementById('dismissHistoryBtn');
    if (dismissHist) dismissHist.onclick = closeHistoryModal;

    // 9. One-Time Credentials Modal Dismiss
    const closeOneTime = document.getElementById('closeOneTimeModalBtn');
    if (closeOneTime) closeOneTime.onclick = () => { principalState.oneTimeModalData = null; render(); };
    const dismissOneTime = document.getElementById('dismissOneTimeModalBtn');
    if (dismissOneTime) dismissOneTime.onclick = () => { principalState.oneTimeModalData = null; render(); };

    // 10. Reports Tab Switch & Filters
    document.querySelectorAll('[data-report-tab]').forEach(btn => {
      btn.onclick = () => {
        principalState.activeReport = btn.dataset.reportTab;
        if (principalState.activeReport === 'alumni') {
          cohortCtrl.loadAlumni(true);
          render();
        } else {
          fetchReports();
        }
      };
    });
    cohortCtrl.wireAlumniEvents();

    const reportDept = document.getElementById('reportDeptFilter');
    if (reportDept) {
      reportDept.onchange = (e) => {
        principalState.reportFilterDeptId = e.target.value;
        fetchReports();
      };
    }

    const reportSem = document.getElementById('reportSemesterFilter');
    if (reportSem) {
      reportSem.onchange = (e) => {
        principalState.reportFilterSemesterNo = e.target.value;
        fetchReports();
      };
    }

    const exportCsvBtn = document.getElementById('exportReportCsvBtn');
    if (exportCsvBtn) exportCsvBtn.onclick = exportReportCsv;

    const printBtn = document.getElementById('printReportBtn');
    if (printBtn) {
      printBtn.onclick = () => {
        const state = (typeof getState === 'function' ? getState() : null) || {};
        const rows = (principalState.reportsData?.items || []).map((item, idx) => ({
          sl_no: idx + 1,
          reg_no: item.register_number || item.code || `REG-${idx + 1}`,
          student_name: item.student_name || item.name || item.department_name || '—',
          subject_summary_matrix: item.summary || item.details || `${item.department || ''} · ${item.active_students || ''} Students`,
          overall_attendance_pct: item.attendance_rate !== undefined ? `${item.attendance_rate}%` : '—',
          overall_eligibility: Number(item.attendance_rate || 100) >= 75 ? 'Eligible' : 'Attendance Shortage',
          remarks: item.status || 'Active'
        }));

        const payload = {
          metadata: {
            academic_year: 'Current Academic Year',
            scheme: 'Calicut University B.Tech Regulation',
            department: principalState.reportFilterDepartmentId ? 'Filtered Department' : 'All Institutional Departments',
            semester: principalState.reportFilterSemesterNo ? `Semester ${principalState.reportFilterSemesterNo}` : 'All Semesters',
            student_count: rows.length
          },
          rows,
          signatures_data: {
            principal: state.user?.name || 'Principal, IET Calicut'
          }
        };

        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('consolidated_batch_sheet', payload);
        } else {
          window.print();
        }
      };
    }

    // Principal Attendance Unlock Request Handlers (Escalated HoDs)
    document.querySelectorAll('[data-approve-principal-unlock]').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.dataset.approvePrincipalUnlock);
        if (!confirm('Approve this escalated HoD attendance unlock request? This grants a single 24-hour editing window.')) return;
        b.disabled = true;
        try {
          const res = await api(`/api/principal/attendance-unlock-requests/${id}/approve`, { method: 'POST', body: '{}' });
          toast(res.message || 'HoD unlock request approved.');
          await fetchPrincipalUnlockRequests();
        } catch (e) {
          toast(e.message, true);
          b.disabled = false;
        }
      };
    });

    document.querySelectorAll('[data-open-reject-principal-unlock]').forEach(b => {
      b.onclick = () => {
        principalState.rejectUnlockModalData = { id: Number(b.dataset.openRejectPrincipalUnlock) };
        render();
      };
    });

    const closePrincRejectUnlock = document.getElementById('closePrincRejectUnlockBtn');
    if (closePrincRejectUnlock) closePrincRejectUnlock.onclick = () => { principalState.rejectUnlockModalData = null; render(); };
    const cancelPrincRejectUnlock = document.getElementById('cancelPrincRejectUnlockBtn');
    if (cancelPrincRejectUnlock) cancelPrincRejectUnlock.onclick = () => { principalState.rejectUnlockModalData = null; render(); };

    const rejectPrincUnlockForm = document.getElementById('rejectPrincipalUnlockForm');
    if (rejectPrincUnlockForm) {
      rejectPrincUnlockForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const id = f.requestId.value;
        const note = f.reviewNote.value.trim();
        const btn = document.getElementById('confirmPrincRejectUnlockBtn');
        if (btn) btn.disabled = true;
        try {
          await api(`/api/principal/attendance-unlock-requests/${id}/reject`, {
            method: 'POST',
            body: JSON.stringify({ reviewNote: note })
          });
          principalState.rejectUnlockModalData = null;
          toast('HoD unlock request rejected.');
          await fetchPrincipalUnlockRequests();
        } catch (err) {
          toast(err.message, true);
          if (btn) btn.disabled = false;
        }
      };
    }
  }

  return {
    renderOverview,
    renderDepartments,
    renderHodRecruiter,
    renderReports,
    renderSecurity,
    wireEvents,
    closeDrawer
  };
}
