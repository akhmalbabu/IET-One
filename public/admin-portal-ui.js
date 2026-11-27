// IET One — Apple-Grade Admin Portal UI & Client Controller
// 8 Exact Sections: Overview, Principal Recruiter, Scheme Creation, Department Creation,
// Academic Setup, Accounts, Audit, Security.

import { createCohortControl } from './cohort-control-ui.js';

export function createAdminPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || ((n, cls) => '');
  const cohortCtrl = createCohortControl({ ...ctx, render: () => ctx.render() });
  const errorCard = ctx.errorCard || ((msg, retry) => `<div class="card error-card span-12"><div class="error-card-inner"><p class="sub error-msg">${esc(msg)}</p>${retry ? `<button class="btn secondary small error-retry-btn" onclick="${esc(retry)}">Retry</button>` : ''}</div></div>`);
  const loadingCard = ctx.loadingCard || ((msg) => `<div class="card loading-card span-12"><div class="loader-spinner"></div><p class="sub">${esc(msg || 'Loading…')}</p></div>`);

  const adminState = {
    selectedSchemeId: null,
    selectedDepartmentId: null,
    selectedSemesterNo: 1,
    selectedTab: 'S1', // 'S1'..'S8' or 'MINORS'
    curriculumData: null,
    curriculumLoading: false,
    curriculumError: null,
    deptFilter: 'ALL', // 'ALL' | 'BRANCHES' | 'GENERAL'
    academicBatches: null,
    academicBatchesLoading: false,
    academicBatchesError: null,
    batchesSchemeFilter: 'ALL',
    batchesDeptFilter: 'ALL',
    batchesStatusFilter: 'ALL',
    accountsRoleFilter: 'All',
    accountsStatusFilter: 'All',
    accountsSearch: '',
    auditRoleFilter: 'All',
    auditActionFilter: 'All',
    auditSearch: '',
    activeElectiveSlot: null,
    viewingAuditItem: null,
    viewingSyllabusItem: null,
    searchExistingQuery: '',
    existingSearchResults: [],
    addSubjectMode: 'LINK', // 'LINK' | 'CREATE'
    printSettings: null,
    printLoading: false,
    printError: null,
    selectedReportType: 'monthly_attendance_report',
    activeTemplateDraft: null,
    activeLetterheadDraft: null
  };

  window.__retryAdmin = function (section) {
    if (section === 'batches') {
      adminState.academicBatchesError = null;
      loadAcademicBatches(true);
    } else if (section === 'curriculum') {
      adminState.curriculumError = null;
      if (adminState.selectedSchemeId && adminState.selectedDepartmentId) {
        loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      }
    } else if (section === 'print') {
      adminState.printError = null;
      loadPrintTemplates(true);
    }
  };

  // Helper to get active state
  function S() { return getState(); }

  // -------------------------------------------------------------
  // 1. OVERVIEW
  // -------------------------------------------------------------
  function renderOverview() {
    const s = S();
    const ov = s.adminOverview || {};
    const kpis = ov.kpis || {};
    const readiness = ov.readiness || {};
    const latestAudit = ov.latestAudit || [];
    const genDept = s.generalDept || { code: 'EN', name: 'General Department' };

    const kpiCards = `
      <div class="kpi-grid span-12">
        <section class="card kpi-card">
          <div class="metric-label">Active Schemes</div>
          <div class="metric">${esc(kpis.activeSchemes ?? 0)}</div>
          <small class="helper" style="margin-top:4px">Degree regulations</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Academic Branches</div>
          <div class="metric">${esc(kpis.academicBranches ?? 0)}</div>
          <small class="helper" style="margin-top:4px">+ ${esc(genDept.code)} General Dept</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">College Principal</div>
          <div style="margin-top:8px;font-size:16px;font-weight:700;line-height:1.2;overflow-wrap:break-word;word-break:normal">
            ${kpis.activePrincipal ? esc(kpis.activePrincipal.name) : '<span style="color:var(--orange)">Not Appointed</span>'}
          </div>
          <div style="margin-top:6px">${kpis.activePrincipal ? '<span class="badge ok">ACTIVE</span>' : '<span class="badge warn">ACTION NEEDED</span>'}</div>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Staff Accounts</div>
          <div class="metric">${esc(kpis.totalStaff ?? 0)}</div>
          <small class="helper" style="margin-top:4px">Faculty & Admin</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Students</div>
          <div class="metric">${esc(kpis.totalStudents ?? 0)}</div>
          <small class="helper" style="margin-top:4px">Total Enrolled</small>
        </section>
        <section class="card kpi-card">
          <div class="metric-label">Audit Events</div>
          <div class="metric">${esc(kpis.recentAuditCount ?? 0)}</div>
          <small class="helper" style="margin-top:4px">Logged actions</small>
        </section>
      </div>
    `;

    const quickActions = `
      <section class="card span-12">
        <h2 class="section-title">Quick Actions</h2>
        <div class="quick-actions">
          <a href="${pathFor('Principal Recruiter')}" data-nav="Principal Recruiter" class="quick-btn">
            ${ietIcon('user-plus')} Principal Recruiter
          </a>
          <a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="quick-btn">
            ${ietIcon('layers')} Scheme Creation
          </a>
          <a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="quick-btn">
            ${ietIcon('building')} Department Creation
          </a>
          <a href="${pathFor('Academic Setup')}" data-nav="Academic Setup" class="quick-btn">
            ${ietIcon('book-open')} Academic Setup
          </a>
          <button type="button" class="quick-btn" id="btnQuickCreateStaff">
            ${ietIcon('plus')} Create Staff Account
          </button>
        </div>
      </section>
    `;

    const readinessChecklist = `
      <section class="card span-6">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <h2 class="section-title" style="margin:0">Institutional Setup Readiness</h2>
          ${readiness.allReady ? '<span class="badge ok">100% Operational</span>' : '<span class="badge warn">Setup In Progress</span>'}
        </div>
        <div class="checklist-item">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.activeScheme ? 'done' : 'pending'}">${readiness.activeScheme ? ietIcon('check') : '!'}</span>
            <div>
              <strong>Active Master Scheme</strong>
              <small>University regulation configured (e.g. 2024 Scheme)</small>
            </div>
          </div>
          ${readiness.activeScheme ? '<span class="badge ok">Configured</span>' : `<a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="btn secondary small">Configure ${ietIcon('arrow-right', 'iet-icon-xs')}</a>`}
        </div>

        <div class="checklist-item">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.departmentsReady ? 'done' : 'pending'}">${readiness.departmentsReady ? ietIcon('check') : '!'}</span>
            <div>
              <strong>Departments & General Dept</strong>
              <small>Academic branches & system-protected General Dept (${esc(genDept.code)})</small>
            </div>
          </div>
          ${readiness.departmentsReady ? '<span class="badge ok">Ready</span>' : `<a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="btn secondary small">Setup ${ietIcon('arrow-right', 'iet-icon-xs')}</a>`}
        </div>

        <div class="checklist-item">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.curriculumMapped ? 'done' : 'pending'}">${readiness.curriculumMapped ? ietIcon('check') : '!'}</span>
            <div>
              <strong>Academic Setup & Curriculum</strong>
              <small>Subjects mapped to semesters without duplication</small>
            </div>
          </div>
          ${readiness.curriculumMapped ? '<span class="badge ok">Mapped</span>' : `<a href="${pathFor('Academic Setup')}" data-nav="Academic Setup" class="btn secondary small">Map ${ietIcon('arrow-right', 'iet-icon-xs')}</a>`}
        </div>

        <div class="checklist-item" style="margin-bottom:0">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.principalAppointed ? 'done' : 'pending'}">${readiness.principalAppointed ? ietIcon('check') : '!'}</span>
            <div>
              <strong>College Principal Appointed</strong>
              <small>Executive leadership active for governance</small>
            </div>
          </div>
          ${readiness.principalAppointed ? '<span class="badge ok">Appointed</span>' : `<a href="${pathFor('Principal Recruiter')}" data-nav="Principal Recruiter" class="btn secondary small">Appoint ${ietIcon('arrow-right', 'iet-icon-xs')}</a>`}
        </div>
      </section>
    `;

    const auditPreview = `
      <section class="card span-6">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <h2 class="section-title" style="margin:0">Latest Audit Activity</h2>
          <a href="${pathFor('Audit')}" data-nav="Audit" class="btn secondary small">View all in Audit ${ietIcon('arrow-right', 'iet-icon-xs')}</a>
        </div>
        <div class="list">
          ${latestAudit.length ? latestAudit.map(a => `
            <div class="row" style="padding:10px 0">
              <div class="row-main">
                <div style="display:flex;align-items:center;gap:8px">
                  <strong>${esc(a.action.replaceAll('_', ' '))}</strong>
                  <span class="badge">${esc(a.actor_role || 'ADMIN')}</span>
                </div>
                <small>${esc(a.reason || a.entity_type + ' #' + a.entity_id)} · ${esc(a.actor_name || 'System')} · <span style="font-variant-numeric:tabular-nums">${esc(a.created_at)}</span></small>
              </div>
            </div>
          `).join('') : empty('No recent audit events.')}
        </div>
      </section>
    `;

    return header('Institutional Overview', 'Executive summary of degree schemes, academic branches, governance, and audit trails.') +
      `<div class="grid">${kpiCards}${quickActions}${readinessChecklist}${auditPreview}</div>`;
  }

  // -------------------------------------------------------------
  // 2. PRINCIPAL RECRUITER
  // -------------------------------------------------------------
  function renderPrincipal() {
    const s = S();
    const active = s.principalActive;
    const history = s.principalHistory || [];
    const staffList = (s.allAccounts || []).filter(u => (u.roles || '').includes('FACULTY') || (u.roles || '').includes('DEPARTMENT_HEAD'));

    const activeCard = active ? `
      <section class="card span-12" style="background:linear-gradient(135deg, rgba(255,255,255,0.85), rgba(240,245,255,0.7));border:1px solid rgba(0,122,255,0.2)">
      <section class="card span-12 highlight-glass-card">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
              <span class="badge ok">Active College Principal</span>
              <span class="badge" style="background:rgba(0,122,255,0.1);color:var(--blue)">Appointed ${esc(active.appointed_at || '—')}</span>
            </div>
            <h2 style="margin:4px 0 6px;font-size:24px;font-weight:760;letter-spacing:-.03em">${esc(active.name)}</h2>
            <div style="display:flex;gap:16px;color:var(--muted);font-size:13px;flex-wrap:wrap">
              <span><strong>Username:</strong> <code>${esc(active.username)}</code></span>
              <span><strong>Email:</strong> ${esc(active.email || '—')}</span>
              <span><strong>Employee No:</strong> ${esc(active.employee_no || '—')}</span>
              ${active.notes ? `<span><strong>Notes:</strong> ${esc(active.notes)}</span>` : ''}
            </div>
          </div>
          <div class="actions">
            <button class="btn secondary" type="button" id="btnResetPrincipalPass">Reset Password</button>
            <button class="btn" type="button" id="btnReplacePrincipal">Replace Principal</button>
            <button class="btn danger" type="button" id="btnDeactivatePrincipal">Relieve / Deactivate</button>
          </div>
        </div>
      </section>
    ` : `
      <section class="card span-12" style="text-align:center;padding:36px 20px">
        <h2 style="margin:0 0 8px;font-size:20px;font-weight:700">No Active College Principal Appointed</h2>
        <p class="sub" style="margin:0 auto 18px;max-width:540px">An active Principal is required to oversee institutional operations, approve department head appointments, and review institution reports.</p>
        <button class="btn" type="button" id="btnRecruitPrincipalFirst">Appoint / Recruit College Principal</button>
      </section>
    `;

    const historyCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
          <h2 class="section-title" style="margin:0">Appointment History</h2>
          <button class="btn secondary small" type="button" id="btnOpenRecruitModal">＋ Recruit / Appoint Principal</button>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Principal Name</th>
                <th>Username</th>
                <th>Employee No</th>
                <th>Appointed Date</th>
                <th>Relieved Date</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${history.length ? history.map(h => `
                <tr>
                  <td><strong>${esc(h.name)}</strong></td>
                  <td><code>${esc(h.username)}</code></td>
                  <td>${esc(h.employee_no || '—')}</td>
                  <td>${esc(h.appointed_at || '—')}</td>
                  <td>${esc(h.relieved_at || '—')}</td>
                  <td>${badge(h.status)}</td>
                  <td><small>${esc(h.notes || '—')}</small></td>
                </tr>
              `).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--muted)">No prior appointment history.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Principal Recruiter', 'Dedicated workspace to recruit, appoint, replace, or relieve the College Principal. Changes are cryptographically audited.') +
      `<div class="grid">${activeCard}${historyCard}</div>`;
  }

  // -------------------------------------------------------------
  // 3. SCHEME CREATION
  // -------------------------------------------------------------
  function renderSchemes() {
    const s = S();
    const schemes = s.academicSchemes || [];

    const schemesList = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">Master University Schemes</h2>
            <small class="helper">Step 1 — Master Scheme Setup. Old schemes are retained for transcripts and cannot be deleted.</small>
          </div>
          <button class="btn" type="button" id="btnOpenCreateSchemeModal">＋ Create Scheme</button>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Scheme Code</th>
                <th>Scheme Name</th>
                <th>Semesters</th>
                <th>Max Duration</th>
                <th>Total Credits</th>
                <th>Activity Points (Reg / Lat)</th>
                <th>Activity Credits</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${schemes.length ? schemes.map(sc => `
                <tr>
                  <td><strong><code>${esc(sc.code)}</code></strong></td>
                  <td>${esc(sc.name)}</td>
                  <td>${esc(sc.total_semesters)} Sems</td>
                  <td>${esc(sc.max_duration_years)} Years</td>
                  <td><strong>${esc(sc.total_credits)} Credits</strong></td>
                  <td>${esc(sc.activity_points_regular)} / ${esc(sc.activity_points_lateral)} pts</td>
                  <td>${esc(sc.activity_credits)} Credit</td>
                  <td>${badge(sc.status)}</td>
                  <td>
                    <div class="actions action-group">
                      <button class="btn secondary small" type="button" data-edit-scheme="${sc.id}">Edit</button>
                      <button class="btn ${sc.status === 'ACTIVE' ? 'warn' : 'secondary'} small" type="button" data-revoke-scheme="${sc.id}" data-status="${sc.status}">
                        ${sc.status === 'ACTIVE' ? 'Revoke' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="9" style="text-align:center;color:var(--muted)">No academic schemes created yet. Click "+ Create Scheme" to start.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Scheme Creation', 'Configure university degree regulations, semester durations, graduation credits, and activity point thresholds.') +
      `<div class="grid">${schemesList}</div>`;
  }

  // -------------------------------------------------------------
  // 4. DEPARTMENT CREATION
  // -------------------------------------------------------------
  function renderDepartments() {
    const s = S();
    const allDepts = s.departments || [];
    const genDept = s.generalDept || allDepts.find(d => d.is_general === 1 || d.code === 'EN');

    let filtered = allDepts;
    if (adminState.deptFilter === 'BRANCHES') {
      filtered = allDepts.filter(d => d.department_type === 'ACADEMIC_BRANCH' || (d.is_general !== 1 && d.code !== genDept?.code));
    } else if (adminState.deptFilter === 'GENERAL') {
      filtered = allDepts.filter(d => d.department_type === 'GENERAL' || d.is_general === 1 || d.code === genDept?.code);
    }

    const branchesCount = allDepts.filter(d => d.department_type === 'ACADEMIC_BRANCH' || (d.is_general !== 1 && d.code !== genDept?.code)).length;
    const generalCount = allDepts.filter(d => d.department_type === 'GENERAL' || d.is_general === 1 || d.code === genDept?.code).length;

    const deptsCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div class="segmented-control" style="margin:0">
            <a href="#" class="${adminState.deptFilter === 'ALL' ? 'active' : ''}" data-dept-filter="ALL">All (${allDepts.length})</a>
            <a href="#" class="${adminState.deptFilter === 'BRANCHES' ? 'active' : ''}" data-dept-filter="BRANCHES">Academic Branches (${branchesCount})</a>
            <a href="#" class="${adminState.deptFilter === 'GENERAL' ? 'active' : ''}" data-dept-filter="GENERAL">General / Supporting (${generalCount})</a>
          </div>
          <button class="btn" type="button" id="btnOpenCreateDeptModal">＋ Add Department</button>
        </div>

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Department Code</th>
                <th>Department Name</th>
                <th>Department Type</th>
                <th>System Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(d => {
      const isGen = d.is_general === 1 || d.department_type === 'GENERAL' || d.code === genDept?.code;
      return `
                  <tr>
                    <td><strong><code>${esc(d.code)}</code></strong></td>
                    <td>
                      <strong>${esc(d.name)}</strong>
                      ${d.supporting_departments && d.supporting_departments.length ? `
                        <div style="margin-top:4px">
                          <span class="badge" style="background:rgba(37,99,235,0.08);color:var(--blue);font-size:11px">Supporting: ${d.supporting_departments.map(sd => esc(sd.code)).join(', ')}</span>
                        </div>
                      ` : ''}
                    </td>
                    <td>
                      ${isGen ? '<span class="badge ok">General / Supporting</span>' : '<span class="badge">Academic Branch (S1–S8)</span>'}
                    </td>
                    <td>
                      ${badge(d.status)}
                      ${isGen ? '<span class="badge ok" style="margin-left:6px">System Protected</span>' : ''}
                    </td>
                    <td>
                      <div class="actions action-group">
                        <button class="btn secondary small" type="button" data-edit-dept="${d.id}">Edit</button>
                        ${isGen ? `
                          <button class="btn secondary small" type="button" disabled title="General Department is system-protected and cannot be deactivated" style="opacity:0.5;cursor:not-allowed">Protected</button>
                        ` : `
                          <button class="btn ${d.status === 'ACTIVE' ? 'warn' : 'secondary'} small" type="button" data-revoke-dept="${d.id}" data-status="${d.status}">
                            ${d.status === 'ACTIVE' ? 'Revoke' : 'Reactivate'}
                          </button>
                        `}
                      </div>
                    </td>
                  </tr>
                `;
    }).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--muted)">No departments found in this category.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Department Creation', 'Step 2 — Master Department Setup. Define Academic Branches that admit students, and the system-protected General Department for common courses.') +
      `<div class="grid">${deptsCard}</div>`;
  }

  // -------------------------------------------------------------
  // 5. ACADEMIC YEAR (Department-Based First-Year Generation & Governance)
  // -------------------------------------------------------------
  async function loadAcademicBatches(force = false) {
    if (adminState.academicBatchesLoading && !force) return;
    if (adminState.academicBatches && !force) return;
    adminState.academicBatchesLoading = true;
    adminState.academicBatchesError = null;
    try {
      let url = '/api/admin/academic-years/batches?';
      const params = [];
      if (adminState.batchesSchemeFilter && adminState.batchesSchemeFilter !== 'ALL') params.push(`schemeId=${adminState.batchesSchemeFilter}`);
      if (adminState.batchesDeptFilter && adminState.batchesDeptFilter !== 'ALL') params.push(`departmentId=${adminState.batchesDeptFilter}`);
      if (adminState.batchesStatusFilter && adminState.batchesStatusFilter !== 'ALL') params.push(`status=${adminState.batchesStatusFilter}`);
      url += params.join('&');
      const res = await api(url);
      adminState.academicBatches = res;
    } catch (e) {
      adminState.academicBatchesError = e.message || 'Failed to load academic batches.';
      toast(adminState.academicBatchesError, 'bad');
    } finally {
      adminState.academicBatchesLoading = false;
      ctx.render();
    }
  }

  function renderAcademicYear() {
    const viewMode = cohortCtrl.cohortState.viewMode || 'cohorts';
    const modeSwitcher = `
      <section class="card span-12" style="padding:12px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div class="segmented-control" role="tablist">
            <button type="button" class="${viewMode === 'cohorts' ? 'active' : ''}" data-ay-view="cohorts">${ietIcon('layers', 'iet-icon-xs')} Cohorts &amp; Gates</button>
            <button type="button" class="${viewMode === 'batches' ? 'active' : ''}" data-ay-view="batches">${ietIcon('grid', 'iet-icon-xs')} Department Batch Directory</button>
            <button type="button" class="${viewMode === 'alumni' ? 'active' : ''}" data-ay-view="alumni">${ietIcon('graduation-cap', 'iet-icon-xs')} Alumni Archive</button>
          </div>
          <small class="sub">Independent staggered cohort lifecycles &amp; immutable semester locks</small>
        </div>
      </section>
    `;

    if (viewMode === 'cohorts') {
      if (!cohortCtrl.cohortState.boardData && !cohortCtrl.cohortState.boardLoading && !cohortCtrl.cohortState.boardError) {
        cohortCtrl.loadBoard();
      }
      if (cohortCtrl.cohortState.boardError) {
        return header('Academic Years & Cohorts', 'Manage Day-1 onboarding, independent staggered Odd/Even progression, and annual S1/S3 admission gates.') +
          `<div class="grid">${modeSwitcher}${errorCard(cohortCtrl.cohortState.boardError, "window.__retryAdmin('batches')")}</div>`;
      }
      if (!cohortCtrl.cohortState.boardData || cohortCtrl.cohortState.boardLoading) {
        return header('Academic Years & Cohorts', 'Manage Day-1 onboarding, independent staggered Odd/Even progression, and annual S1/S3 admission gates.') +
          `<div class="grid">${modeSwitcher}${loadingCard('Loading cohorts lifecycle control board…')}</div>`;
      }
      const board = cohortCtrl.cohortState.boardData;
      return header('Academic Years & Cohorts', 'Manage Day-1 onboarding, independent staggered Odd/Even progression, and annual S1/S3 admission gates.') +
        `<div class="grid">
          ${modeSwitcher}
          ${cohortCtrl.renderOnboardingBanner(board)}
          ${cohortCtrl.renderAcademicYearHeaderCard(board)}
          ${cohortCtrl.renderCohortCards(board)}
          ${cohortCtrl.renderYearBackSection(board)}
        </div>
        ${cohortCtrl.renderModals(board)}`;
    }

    if (viewMode === 'alumni') {
      return header('Academic Years & Cohorts', 'Official Alumni Archive & Consolidated S1–S8 Historical Records') +
        `<div class="grid">${modeSwitcher}${cohortCtrl.renderAlumniArchiveSection()}</div>`;
    }

    if (adminState.academicBatchesError) {
      return header('Academic Years & Cohorts', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
        `<div class="grid">${modeSwitcher}${errorCard(adminState.academicBatchesError, "window.__retryAdmin('batches')")}</div>`;
    }

    if (!adminState.academicBatches && !adminState.academicBatchesLoading) {
      loadAcademicBatches();
      return header('Academic Years & Cohorts', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
        `<div class="grid">${modeSwitcher}${loadingCard('Loading academic year batches…')}</div>`;
    }

    if (!adminState.academicBatches || adminState.academicBatchesLoading) {
      return header('Academic Years & Cohorts', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
        `<div class="grid">${modeSwitcher}${loadingCard('Loading academic year batches…')}</div>`;
    }

    const data = adminState.academicBatches || {};
    const kpis = data.kpis || {};
    const _ayModeSwitcher = modeSwitcher;
    const allBatches = data.items || [];
    const depts = data.departments || [];
    const schemes = data.schemes || [];

    const kpiStrip = `
      <section class="card span-3">
        <div class="metric-label">Active Academic Batches</div>
        <div class="metric" style="font-variant-numeric:tabular-nums">${kpis.totalBatches ?? allBatches.filter(b => b.status === 'ACTIVE').length}</div>
        <small class="helper">Cohorts progressing across S1–S8</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">S1 Admission Cohorts</div>
        <div class="metric" style="font-variant-numeric:tabular-nums">${kpis.s1Batches ?? allBatches.filter(b => b.current_semester === 1 && b.status === 'ACTIVE').length}</div>
        <small class="helper">First-year intake batches</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">Academic Branches Covered</div>
        <div class="metric" style="font-variant-numeric:tabular-nums">${kpis.activeBranchesCovered ?? new Set(allBatches.filter(b => b.status === 'ACTIVE').map(b => b.department_id)).size} / ${depts.length}</div>
        <small class="helper">Branches with active admissions</small>
      </section>
      <section class="card span-3">
        <div class="metric-label">Graduated Cohorts</div>
        <div class="metric" style="font-variant-numeric:tabular-nums">${kpis.graduatedBatches ?? allBatches.filter(b => b.status === 'GRADUATED').length}</div>
        <small class="helper">Successfully completed S8</small>
      </section>
    `;

    const infoBanner = `
      <section class="card span-12" style="background:rgba(0,113,227,0.04);border-color:rgba(0,113,227,0.2)">
        <div style="display:flex;align-items:flex-start;gap:12px">
          ${ietIcon('info', 'iet-icon-lg')}
          <div>
            <strong style="color:var(--primary);font-size:14px">First-Year Batch Generation & Semester Upgradation Architecture</strong>
            <p style="margin:4px 0 0;font-size:13px;line-height:1.5;color:var(--text-secondary)">
              Admin initializes new cohorts strictly at <strong>Semester 1 (S1)</strong> for <strong>Academic Branch</strong> departments under the active scheme.
              The <strong>General Department (EN)</strong> does not admit first-year cohorts directly and is excluded.
              Once generated, Head of Department assigns a Class Tutor, and the assigned Tutor admits students and drives semester-by-semester advancement (S1 → S2 → ... → S8 → Graduated) under HoD Progression review.
              All semester upgradations are reflected here live.
            </p>
          </div>
        </div>
      </section>
    `;

    const tableCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:16px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:6px">
              <label for="filterBatchScheme" style="font-size:12px;font-weight:600;color:var(--muted)">Scheme:</label>
              <select id="filterBatchScheme" style="padding:6px 10px;font-size:13px;border-radius:8px">
                <option value="ALL" ${adminState.batchesSchemeFilter === 'ALL' ? 'selected' : ''}>All Schemes</option>
                ${schemes.map(s => `<option value="${s.id}" ${String(adminState.batchesSchemeFilter) === String(s.id) ? 'selected' : ''}>${esc(s.code)} · ${esc(s.name)}</option>`).join('')}
              </select>
            </div>

            <div style="display:flex;align-items:center;gap:6px">
              <label for="filterBatchDept" style="font-size:12px;font-weight:600;color:var(--muted)">Branch:</label>
              <select id="filterBatchDept" style="padding:6px 10px;font-size:13px;border-radius:8px">
                <option value="ALL" ${adminState.batchesDeptFilter === 'ALL' ? 'selected' : ''}>All Academic Branches</option>
                ${depts.map(d => `<option value="${d.id}" ${String(adminState.batchesDeptFilter) === String(d.id) ? 'selected' : ''}>${esc(d.code)} · ${esc(d.name)}</option>`).join('')}
              </select>
            </div>

            <div style="display:flex;align-items:center;gap:6px">
              <label for="filterBatchStatus" style="font-size:12px;font-weight:600;color:var(--muted)">Status:</label>
              <select id="filterBatchStatus" style="padding:6px 10px;font-size:13px;border-radius:8px">
                <option value="ALL" ${adminState.batchesStatusFilter === 'ALL' ? 'selected' : ''}>All Statuses</option>
                <option value="ACTIVE" ${adminState.batchesStatusFilter === 'ACTIVE' ? 'selected' : ''}>Active</option>
                <option value="GRADUATED" ${adminState.batchesStatusFilter === 'GRADUATED' ? 'selected' : ''}>Graduated</option>
                <option value="INACTIVE" ${adminState.batchesStatusFilter === 'INACTIVE' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          </div>

          <button class="btn" type="button" id="btnOpenGenerateBatchModal" style="display:flex;align-items:center;gap:6px">
            <span>＋</span> Generate Academic Year (S1)
          </button>
        </div>

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Academic Year</th>
                <th>Batch Code &amp; Name</th>
                <th>Academic Branch</th>
                <th>Scheme</th>
                <th>Current Semester</th>
                <th>Assigned Tutor</th>
                <th>Students</th>
                <th>Status</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${allBatches.length ? allBatches.map(b => {
      const isS1 = b.current_semester === 1;
      const isGrad = b.status === 'GRADUATED' || b.current_semester >= 8;
      return `
                  <tr>
                    <td>
                      <strong style="font-variant-numeric:tabular-nums">${esc(b.admission_academic_year)}</strong>
                      <small style="display:block;color:var(--muted)">Sec ${esc(b.section)} · Started S1</small>
                    </td>
                    <td>
                      <strong><code>${esc(b.batch_code)}</code></strong>
                      <small style="display:block;color:var(--muted)">${esc(b.batch_name)}</small>
                    </td>
                    <td>
                      <strong>${esc(b.department_code)}</strong>
                      <small style="display:block;color:var(--muted)">${esc(b.department_name)}</small>
                    </td>
                    <td>
                      <span>${esc(b.scheme_code || b.scheme_name)}</span>
                    </td>
                    <td>
                      <div style="display:flex;flex-direction:column;gap:3px">
                        ${isS1 ? `
                          <span class="badge ok" style="font-weight:700">S1 (First-Year)</span>
                        ` : isGrad ? `
                          <span class="badge" style="background:#5856d6;color:#fff;font-weight:700">Graduated (S8 Completed)</span>
                        ` : `
                          <span class="badge" style="background:var(--primary);color:#fff;font-weight:700">S${b.current_semester} (Upgraded)</span>
                        `}
                        <small class="helper" style="font-size:11px">
                          ${isS1 ? 'Initial Admission' : 'Upgraded via Tutor Progression'}
                        </small>
                      </div>
                    </td>
                    <td>
                      ${b.tutor_name ? `
                        <strong>${esc(b.tutor_name)}</strong>
                        <small style="display:block;color:var(--muted)">${esc(b.tutor_employee_no || 'Tutor')}</small>
                      ` : `
                        <span class="badge warn" style="font-size:11px">Pending HoD Assign</span>
                      `}
                    </td>
                    <td style="font-variant-numeric:tabular-nums">
                      <strong>${b.student_count || 0}</strong>
                      <small style="display:block;color:var(--muted)">active enrolled</small>
                    </td>
                    <td>
                      ${badge(b.status)}
                    </td>
                    <td style="text-align:right">
                      <div class="actions action-group" style="justify-content:flex-end">
                        <button class="btn secondary small" type="button" data-edit-batch="${b.id}">Edit</button>
                        ${b.status === 'ACTIVE' ? `
                          <button class="btn warn small" type="button" data-revoke-batch="${b.id}">Revoke</button>
                        ` : `
                          <button class="btn secondary small" type="button" data-reactivate-batch="${b.id}">Reactivate</button>
                        `}
                      </div>
                    </td>
                  </tr>
                `;
    }).join('') : `
                <tr>
                  <td colspan="9" style="text-align:center;padding:32px 16px;color:var(--muted)">
                    <p style="margin:0 0 12px;font-size:14px">No academic year batches found matching the selected filters.</p>
                    <button class="btn small" type="button" id="btnOpenGenerateBatchEmpty">＋ Generate First-Year Academic Year (S1)</button>
                  </td>
                </tr>
              `}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Academic Years & Cohorts', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
      `<div class="grid">${_ayModeSwitcher}${kpiStrip}${infoBanner}${tableCard}</div>`;
  }

  // -------------------------------------------------------------
  // 6. ACADEMIC SETUP & CURRICULUM WORKSPACE
  // -------------------------------------------------------------
  function renderAcademicSetup() {
    const s = S();
    const schemes = (s.academicSchemes || []).filter(sc => sc.status === 'ACTIVE');
    const genDept = s.generalDept || (s.departments || []).find(d => d.is_general === 1 || d.code === 'EN');
    const branchDepts = (s.departments || []).filter(d => (d.department_type === 'ACADEMIC_BRANCH' || (d.is_general !== 1 && d.code !== genDept?.code)) && d.status === 'ACTIVE');

    if (!schemes.length || !branchDepts.length) {
      return header('Academic Setup', 'Unified Curriculum Workspace') + `
        <div class="grid">
          <section class="card span-12" style="text-align:center;padding:48px 24px">
            <h2 style="margin:0 0 10px;font-size:22px;font-weight:760">Institutional Prerequisites Required</h2>
            <p class="sub" style="margin:0 auto 20px;max-width:540px">
              Before setting up curriculum subjects, you must configure at least one active Master Scheme and one active Academic Branch.
            </p>
            <div class="actions" style="justify-content:center">
              ${!schemes.length ? `<a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="btn">${ietIcon('layers')} Configure Scheme First</a>` : ''}
              ${!branchDepts.length ? `<a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="btn">${ietIcon('building')} Create Academic Branch First</a>` : ''}
            </div>
          </section>
        </div>
      `;
    }

    // Default selection
    if (!adminState.selectedSchemeId || !schemes.some(x => x.id === adminState.selectedSchemeId)) {
      adminState.selectedSchemeId = schemes[0]?.id;
    }
    const allValidDeptIds = [...branchDepts.map(d => d.id), ...(genDept ? [genDept.id] : [])];
    if (!adminState.selectedDepartmentId || !allValidDeptIds.includes(adminState.selectedDepartmentId)) {
      adminState.selectedDepartmentId = branchDepts[0]?.id;
    }

    if (!adminState.curriculumError && !adminState.curriculumData && !adminState.curriculumLoading && adminState.selectedSchemeId && adminState.selectedDepartmentId) {
      setTimeout(() => loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo), 0);
    }

    const cur = adminState.curriculumData || {};
    const totals = cur.totals || { totalCredits: 0, totalHoursPerWeek: 0, subjectCount: 0 };
    const subjects = cur.subjects || [];
    const electiveSlots = cur.electiveSlots || [];
    const minorBaskets = cur.minorBaskets || [];
    const isViewingGenDept = cur.isGeneralDepartment || (genDept && adminState.selectedDepartmentId === genDept.id);
    const isElectiveSem = !isViewingGenDept && [6, 7, 8].includes(adminState.selectedSemesterNo);

    // Sticky Top Glass Selection Bar
    const topBar = `
      <section class="curriculum-bar span-12">
        <div class="curriculum-bar-row">
          <div class="field" style="flex:1 1 300px">
            <label for="curriculumSchemeSelect"><strong>Master Scheme:</strong></label>
            <select id="curriculumSchemeSelect" aria-label="Select Master Scheme">
              ${schemes.map(sc => `<option value="${sc.id}" ${sc.id === adminState.selectedSchemeId ? 'selected' : ''}>${esc(sc.name)} (${esc(sc.code)})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1 1 300px">
            <label for="curriculumDeptSelect"><strong>Curriculum Department:</strong></label>
            <select id="curriculumDeptSelect" aria-label="Select Curriculum Department">
              ${genDept ? `
                <optgroup label="Shared Across All Academic Branches">
                  <option value="${genDept.id}" ${genDept.id === adminState.selectedDepartmentId ? 'selected' : ''}>${esc(genDept.name)} (${esc(genDept.code)}) · Shared Common All Branches</option>
                </optgroup>
              ` : ''}
              <optgroup label="Academic Branches">
                ${branchDepts.map(d => `<option value="${d.id}" ${d.id === adminState.selectedDepartmentId ? 'selected' : ''}>${esc(d.name)} (${esc(d.code)})</option>`).join('')}
              </optgroup>
            </select>
          </div>
        </div>

        <div class="segmented-control" style="margin:0;width:100%">
          ${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `
            <a href="#" class="${adminState.selectedTab === `S${n}` ? 'active' : ''}" data-sem-tab="${n}">Semester ${n}</a>
          `).join('')}
          ${!isViewingGenDept ? `<a href="#" class="${adminState.selectedTab === 'MINORS' ? 'active' : ''}" data-sem-tab="MINORS">Minor Programme</a>` : ''}
        </div>
      </section>
    `;

    // Content based on tab
    let tabContent = '';

    if (adminState.curriculumError) {
      tabContent = errorCard(adminState.curriculumError, "window.__retryAdmin('curriculum')");
    } else if (adminState.curriculumLoading && !adminState.curriculumData) {
      tabContent = loadingCard('Loading curriculum matrix…');
    } else if (adminState.selectedTab === 'MINORS') {
      // Unified Dynamic Optional Minor Programme Tracks Sub-tab
      const excludedDepts = cur.minorExcludedDepts || [];
      const excludedNote = excludedDepts.length
        ? excludedDepts.map(ed => `${ed.code}`).join(', ')
        : esc(cur.department?.code || '');
      tabContent = `
        <section class="card span-12">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
            <div>
              <h2 class="section-title" style="margin:0">Optional B.Tech Minor Programme Tracks</h2>
              <small class="helper">Configure dynamic Start–End Semesters (S1–S8) &amp; weekly extra-hours caps (1–6 hrs/wk). Synced live with Offering HoD. Excluded domains: <strong>${esc(excludedNote)}</strong>.</small>
            </div>
            <button class="btn" type="button" id="btnOpenCreateMinorBasketModal">${ietIcon('plus')} Create Minor Track</button>
          </div>

          ${minorBaskets.length ? minorBaskets.map(b => {
        const startSem = Number(b.start_semester || 4);
        const endSem = Number(b.end_semester || 7);
        const semList = [];
        for (let sNo = startSem; sNo <= endSem; sNo++) semList.push(sNo);
        return `
            <div class="card highlight-glass-card" style="margin-bottom:16px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <h3 style="margin:0;font-size:17px;font-weight:740">${esc(b.title || b.name)}</h3>
                    <code style="font-size:12.5px">${esc(b.track_code || b.basket_code)}</code>
                    <span class="badge ok">Range: S${startSem}–S${endSem}</span>
                    <span class="badge">Cap: ${b.weekly_max_hours || 3} hrs/wk</span>
                    ${b.is_active === 0 ? '<span class="badge warn">Inactive</span>' : ''}
                  </div>
                  <small class="helper">
                    Total Minor Credits: <strong>${esc(b.totalCredits || 0)} Credits</strong>
                    · ${(b.subjects || []).length} / ${semList.length} Semesters Configured
                    · Active Enrolled: <strong>${b.active_students_count || 0}</strong>
                  </small>
                </div>
                <div class="actions action-group">
                  <button class="btn secondary small" type="button" data-edit-basket="${b.id}">${ietIcon('edit')} Edit Track</button>
                  <button class="btn warn small" type="button" data-delete-basket="${b.id}">${ietIcon('trash')} Revoke Track</button>
                </div>
              </div>

              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Semester</th>
                      <th>Subject Code &amp; Title</th>
                      <th>Type &amp; Credits</th>
                      <th>Assigned Faculty</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${semList.map(semNo => {
          const mapped = (b.subjects || []).find(s => Number(s.semester || s.semester_no) === semNo);
          return `
                        <tr>
                          <td><span class="badge" style="font-weight:700">S${semNo}</span></td>
                          <td>
                            ${mapped
              ? `<code>${esc(mapped.subject_code)}</code> <strong>${esc(mapped.subject_title || mapped.title)}</strong>`
              : '<span style="color:var(--muted)">Not configured</span>'}
                          </td>
                          <td>
                            ${mapped
              ? `<span style="text-transform:capitalize">${esc(mapped.subject_type || 'theory')}</span> · ${mapped.credits} Credits`
              : '—'}
                          </td>
                          <td>${mapped && mapped.faculty_name ? esc(mapped.faculty_name) : '<span style="color:var(--muted)">Unassigned</span>'}</td>
                          <td>${mapped ? '<span class="badge ok">Configured</span>' : '<span class="badge">Open Slot</span>'}</td>
                          <td>
                            ${mapped ? `
                              <div class="action-group" style="margin:0">
                                <button class="btn secondary small" type="button" data-map-minor="${b.id}" data-sem="${semNo}">${ietIcon('edit')} Edit</button>
                                <button class="btn danger small" type="button" data-unlink-minor="${b.id}" data-sem="${semNo}">Remove</button>
                              </div>
                            ` : `
                              <button class="btn secondary small" type="button" data-map-minor="${b.id}" data-sem="${semNo}">${ietIcon('plus')} Configure Subject</button>
                            `}
                          </td>
                        </tr>
                      `;
        }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `;
      }).join('') : empty('No Optional Minor Programme tracks configured for this branch yet. Click "Create Minor Track" to add one.')}
        </section>
      `;
    } else {
      // S1 to S8 Semester View
      const semNo = adminState.selectedSemesterNo;

      const summaryStrip = `
        <div class="summary-strip span-12">
          <div class="summary-item">
            <span class="summary-label">Total Credits</span>
            <span class="summary-val">${esc(totals.totalCredits)} <span style="font-size:13px;font-weight:600;color:var(--muted)">Credits</span></span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Total Hours / Week</span>
            <span class="summary-val">${esc(totals.totalHoursPerWeek)} <span style="font-size:13px;font-weight:600;color:var(--muted)">hrs/wk (L+T+P)</span></span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Subject Count</span>
            <span class="summary-val">${esc(totals.subjectCount)} <span style="font-size:13px;font-weight:600;color:var(--muted)">Courses</span></span>
          </div>
          <div style="margin-left:auto;display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn" type="button" id="btnOpenAddSubjectModal">＋ Add Subject</button>
            ${isElectiveSem ? `<button class="btn secondary" type="button" id="btnOpenAddElectiveSlotModal">＋ Add Elective Slot</button>` : ''}
          </div>
        </div>
      `;

      const genBanner = isViewingGenDept ? `
        <div class="card span-12" style="background:rgba(0,113,227,0.05);border:1px solid rgba(0,113,227,0.2);margin-bottom:14px">
          <div style="display:flex;align-items:flex-start;gap:10px">
            ${ietIcon('globe', 'iet-icon-lg')}
            <div>
              <strong style="color:var(--primary);font-size:14px">Universal General Department (${esc(genDept?.code || 'EN')}) Curriculum (Semester ${semNo})</strong>
              <p style="margin:4px 0 0;font-size:13px;line-height:1.45;color:var(--text-secondary)">
                Courses configured here apply automatically across <strong>all Academic Branches</strong> under ${esc(cur.scheme?.name || 'this scheme')}. Each Academic Branch HoD can independently allot General Department faculty to teach their branch's batches.
              </p>
            </div>
          </div>
        </div>
      ` : '';

      const regularSubjectsTable = `
        ${genBanner}
        <section class="card span-12">
          <h2 class="section-title">Curriculum Subjects (Semester ${semNo})</h2>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Subject Code</th>
                  <th>Subject Title</th>
                  <th>Category</th>
                  <th>Handling Department</th>
                  <th>L - T - P - C</th>
                  <th>Marks (Int / End)</th>
                  <th>Syllabus</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${subjects.length ? subjects.map(s => {
        let badgeText = 'View Syllabus';
        if (s.syllabus_kind === 'LAB') {
          let count = 0;
          try { const j = JSON.parse(s.syllabus_json || '[]'); count = Array.isArray(j) ? j.length : (j.experiments?.length || 0); } catch { }
          badgeText = `${count || 'Lab'} Experiments`;
        } else {
          badgeText = '5 Modules';
        }

        const isGen = s.handling_dept_is_general === 1 || s.handling_dept_code === genDept?.code || s.is_common_all_branches === 1 || s.is_shared === 1;

        return `
                    <tr>
                      <td><strong><code>${esc(s.subject_code)}</code></strong></td>
                      <td><strong>${esc(s.subject_title)}</strong></td>
                      <td><span class="badge">${esc(s.category)}</span></td>
                      <td>
                        ${(s.is_common_all_branches || isGen) ? `<span class="badge ok" title="Universal curriculum course shared across all Academic Branches">${esc(s.handling_dept_code || 'EN')} · Common All Branches</span>` : `<span class="badge">${esc(s.handling_dept_name)}</span>`}
                      </td>
                      <td><strong>${esc(s.lecture_hours)} - ${esc(s.tutorial_hours)} - ${esc(s.practical_hours)} - ${esc(s.credits)}</strong></td>
                      <td>${esc(s.internal_max_marks)} / ${esc(s.end_sem_max_marks)}</td>
                      <td>
                        <span class="badge clickable-badge" data-view-syllabus="${s.subject_id}">${badgeText}</span>
                      </td>
                      <td>
                        <div class="actions action-group">
                          <button class="btn secondary small" type="button" data-edit-subject="${s.subject_id}">Edit</button>
                          <button class="btn warn small" type="button" data-unlink-curriculum="${s.mapping_id}" data-subject-id="${s.subject_id}" data-is-shared="${s.is_common_all_branches ? 'true' : 'false'}">Revoke</button>
                        </div>
                      </td>
                    </tr>
                  `;
      }).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--muted)">No regular subjects mapped to S${semNo} yet. Click "+ Add Subject" to link an existing subject or create a new one.</td></tr>`}
              </tbody>
            </table>
          </div>
        </section>
      `;

      let electiveSection = '';
      if (isElectiveSem) {
        electiveSection = `
          <section class="card span-12" style="margin-top:16px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap">
              <div>
                <h2 class="section-title" style="margin:0">Professional & Open Electives (Semester ${semNo})</h2>
                <small class="helper">Each elective slot is counted ONCE in credits and weekly hours regardless of the number of options.</small>
              </div>
              <button class="btn secondary small" type="button" id="btnOpenAddElectiveSlotModal2">＋ Add Elective Slot</button>
            </div>

            ${electiveSlots.length ? electiveSlots.map(slot => `
              <div class="card" style="margin-bottom:14px;background:rgba(255,255,255,0.72)">
              <div class="card" style="margin-bottom:14px;background:var(--surface-subtle)">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
                  <div>
                    <h3 style="margin:0;font-size:16px;font-weight:740">
                      <code>${esc(slot.slot_code)}</code> — ${esc(slot.title)}
                      <span class="badge ok" style="margin-left:8px">${esc(slot.credits)} Credits (Single Counted)</span>
                    </h3>
                    <small class="helper">${esc(slot.category)} · L-T-P: ${slot.lecture_hours}-${slot.tutorial_hours}-${slot.practical_hours} · Marks: ${slot.internal_max_marks}/${slot.end_sem_max_marks}</small>
                  </div>
                  <div class="actions action-group">
                    <button class="btn secondary small" type="button" data-edit-slot="${slot.id}">Edit Slot</button>
                    <button class="btn small" type="button" data-manage-slot="${slot.id}">
                      Manage Options (${(slot.options || []).length} / 6)
                    </button>
                    <button class="btn warn small" type="button" data-delete-slot="${slot.id}">Revoke Slot</button>
                  </div>
                </div>

                ${(slot.options || []).length ? `
                  <div class="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Option</th>
                          <th>Subject Code</th>
                          <th>Subject Title</th>
                          <th>Handling Dept</th>
                          <th>Syllabus</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${(slot.options || []).map(opt => `
                          <tr>
                            <td><strong>Option (${esc(opt.option_letter)})</strong></td>
                            <td><code>${esc(opt.subject_code)}</code></td>
                            <td>${esc(opt.subject_title)}</td>
                            <td>${esc(opt.handling_dept_name)}</td>
                            <td><span class="badge clickable-badge" data-view-syllabus="${opt.subject_id}">View Syllabus</span></td>
                            <td>
                              <button class="btn danger small" type="button" data-remove-slot-option="${slot.id}" data-letter="${opt.option_letter}">Remove</button>
                            </td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                ` : `<p class="helper" style="margin:8px 0 0">No subjects linked as options for this slot yet. Click "Manage Options" to link options A through F.</p>`}
              </div>
            `).join('') : empty(`No elective slots created for Semester ${semNo} yet.`)}
          </section>
        `;
      }

      tabContent = `${summaryStrip}${regularSubjectsTable}${electiveSection}`;
    }

    return header('Academic Setup', 'Unified Curriculum Workspace. Connect Schemes, Departments, Semesters, Common & Branch Subjects, Electives, and Minor Baskets.') +
      `<div class="grid">${topBar}${tabContent}</div>`;
  }

  // -------------------------------------------------------------
  // 6. ACCOUNTS
  // -------------------------------------------------------------
  function renderAccounts() {
    const s = S();
    const accounts = s.allAccounts || [];

    let filtered = accounts;
    if (adminState.accountsRoleFilter !== 'All') {
      const rf = {
        Admin: 'INSTITUTION_ADMIN',
        Principal: 'PRINCIPAL',
        HOD: 'DEPARTMENT_HEAD',
        Tutor: 'CLASS_TUTOR',
        Faculty: 'FACULTY',
        Student: 'STUDENT'
      }[adminState.accountsRoleFilter] || adminState.accountsRoleFilter;
      filtered = filtered.filter(u => (u.roles || '').includes(rf));
    }
    if (adminState.accountsStatusFilter !== 'All') {
      filtered = filtered.filter(u => u.status === adminState.accountsStatusFilter.toUpperCase());
    }
    if (adminState.accountsSearch) {
      const q = adminState.accountsSearch.toLowerCase();
      filtered = filtered.filter(u =>
        (u.display_name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.employee_no || '').toLowerCase().includes(q) ||
        (u.register_number || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    }

    const rolesList = ['All', 'Admin', 'Principal', 'HOD', 'Tutor', 'Faculty', 'Student'];
    const statusList = ['All', 'Active', 'Inactive'];

    const accountsTable = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <div class="segmented-control" style="margin:0">
              ${rolesList.map(r => `
                <a href="#" class="${adminState.accountsRoleFilter === r ? 'active' : ''}" data-acc-role="${r}">${r}</a>
              `).join('')}
            </div>
            <div class="segmented-control" style="margin:0">
              ${statusList.map(st => `
                <a href="#" class="${adminState.accountsStatusFilter === st ? 'active' : ''}" data-acc-status="${st}">${st}</a>
              `).join('')}
            </div>
          </div>
          <div style="display:flex;gap:10px;align-items:center">
            <input type="search" id="accountsSearchInput" placeholder="Search accounts…" value="${esc(adminState.accountsSearch)}" style="width:200px;min-height:40px;padding:8px 12px">
            <button class="btn" type="button" id="btnOpenCreateStaffModal">＋ Create Staff Account</button>
          </div>
        </div>

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>User / Name</th>
                <th>Username</th>
                <th>ID / Roll No</th>
                <th>Department</th>
                <th>Assigned Roles</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(u => {
      const isSelf = u.id === s.user?.id;
      const isAdmin = (u.roles || '').includes('INSTITUTION_ADMIN');
      return `
                  <tr>
                    <td><strong>${esc(u.display_name)}</strong></td>
                    <td><code>${esc(u.username || '—')}</code></td>
                    <td>${esc(u.employee_no || u.register_number || '—')}</td>
                    <td>${esc(u.department_name || '—')}</td>
                    <td>${esc(u.roles || 'No role')}</td>
                    <td>${badge(u.status)}</td>
                    <td>
                      <div class="actions action-group">
                        <button class="btn secondary small" type="button" data-edit-user="${u.id}">Edit</button>
                        <button class="btn secondary small" type="button" data-set-user-pass="${u.id}">Set Password</button>
                        ${isSelf ? `
                          <span class="helper" style="font-size:11px">You</span>
                        ` : `
                          <button class="btn ${u.status === 'ACTIVE' ? 'warn' : 'secondary'} small" type="button" data-entity-status="user" data-id="${u.id}" data-next-status="${u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'}">
                            ${u.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                          </button>
                        `}
                      </div>
                    </td>
                  </tr>
                `;
    }).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--muted)">No accounts match the current filter.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Accounts Directory', 'Searchable institutional staff and student directory. Temporary passwords are generated and displayed securely.') +
      `<div class="grid">${accountsTable}</div>`;
  }

  // -------------------------------------------------------------
  // 7. AUDIT
  // -------------------------------------------------------------
  function renderAudit() {
    const s = S();
    const items = adminState.auditItems || s.audit || [];

    let filtered = items;
    if (adminState.auditRoleFilter !== 'All') {
      const rf = {
        Admin: 'INSTITUTION_ADMIN',
        Principal: 'PRINCIPAL',
        HOD: 'DEPARTMENT_HEAD',
        Tutor: 'CLASS_TUTOR',
        Faculty: 'FACULTY',
        Student: 'STUDENT'
      }[adminState.auditRoleFilter] || adminState.auditRoleFilter;
      filtered = filtered.filter(a => a.actor_role === rf);
    }
    if (adminState.auditActionFilter !== 'All') {
      filtered = filtered.filter(a => a.action === adminState.auditActionFilter);
    }
    if (adminState.auditSearch) {
      const q = adminState.auditSearch.toLowerCase();
      filtered = filtered.filter(a =>
        (a.action || '').toLowerCase().includes(q) ||
        (a.entity_type || '').toLowerCase().includes(q) ||
        (a.reason || '').toLowerCase().includes(q) ||
        (a.actor_name || '').toLowerCase().includes(q)
      );
    }

    const auditTable = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <div class="segmented-control" style="margin:0">
              ${['All', 'Admin', 'Principal', 'HOD', 'Tutor', 'Faculty'].map(r => `
                <a href="#" class="${adminState.auditRoleFilter === r ? 'active' : ''}" data-audit-role="${r}">${r}</a>
              `).join('')}
            </div>
          </div>
          <div style="display:flex;gap:10px;align-items:center">
            <input type="search" id="auditSearchInput" placeholder="Filter audit log…" value="${esc(adminState.auditSearch)}" style="width:220px;min-height:40px;padding:8px 12px">
          </div>
        </div>

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target Entity</th>
                <th>Reason / Summary</th>
                <th>Context</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(a => `
                <tr>
                  <td><span style="font-variant-numeric:tabular-nums">${esc(a.created_at)}</span></td>
                  <td>
                    <strong>${esc(a.actor_name || 'System')}</strong>
                    <br><small class="helper">${esc(a.actor_role || 'ADMIN')}</small>
                  </td>
                  <td><span class="badge">${esc(a.action.replaceAll('_', ' '))}</span></td>
                  <td><code>${esc(a.entity_type)} #${esc(a.entity_id)}</code></td>
                  <td>${esc(a.reason || '—')}</td>
                  <td>
                    <button class="btn secondary small" type="button" data-view-audit-context="${a.id}">View Details</button>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--muted)">No audit events matched the filter.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    return header('Institutional Audit Log', 'Search and review all institutional structural modifications, appointments, and security events.') +
      `<div class="grid">${auditTable}</div>`;
  }

  // -------------------------------------------------------------
  // 8. PRINT TEMPLATES
  // -------------------------------------------------------------
  function escapeHtmlAttr(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const SAMPLE_REPORT_DATA = {
    monthly_attendance_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        faculty: 'Dr. K. S. Radhakrishnan',
        month: 'Nov 2026',
        print_date: '25 Nov 2026'
      },
      working_dates: [
        '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-10',
        '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-17', '2026-11-18',
        '2026-11-19', '2026-11-20', '2026-11-24'
      ],
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', '2026-11-03': '6/6', '2026-11-04': '6/6', '2026-11-05': '6/6', '2026-11-06': '5/6', '2026-11-10': '6/6', '2026-11-11': '6/6', '2026-11-12': '6/6', '2026-11-13': '6/6', '2026-11-17': '5/6', '2026-11-18': '6/6', '2026-11-19': '6/6', '2026-11-20': '6/6', '2026-11-24': '6/6', monthly_total_hours: 78, attended_hours: 76, monthly_pct: '97.4%' },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', '2026-11-03': '6/6', '2026-11-04': '5/6', '2026-11-05': '6/6', '2026-11-06': '6/6', '2026-11-10': '6/6', '2026-11-11': '5/6', '2026-11-12': '6/6', '2026-11-13': '6/6', '2026-11-17': '6/6', '2026-11-18': '6/6', '2026-11-19': '5/6', '2026-11-20': '6/6', '2026-11-24': '6/6', monthly_total_hours: 78, attended_hours: 75, monthly_pct: '96.2%' },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', '2026-11-03': '5/6', '2026-11-04': '4/6', '2026-11-05': '5/6', '2026-11-06': '5/6', '2026-11-10': '4/6', '2026-11-11': '5/6', '2026-11-12': '5/6', '2026-11-13': '4/6', '2026-11-17': '5/6', '2026-11-18': '4/6', '2026-11-19': '5/6', '2026-11-20': '5/6', '2026-11-24': '4/6', monthly_total_hours: 78, attended_hours: 60, monthly_pct: '76.9%' },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', '2026-11-03': '4/6', '2026-11-04': '5/6', '2026-11-05': '4/6', '2026-11-06': '4/6', '2026-11-10': '5/6', '2026-11-11': '4/6', '2026-11-12': '3/6', '2026-11-13': '4/6', '2026-11-17': '5/6', '2026-11-18': '4/6', '2026-11-19': '4/6', '2026-11-20': '5/6', '2026-11-24': '4/6', monthly_total_hours: 78, attended_hours: 55, monthly_pct: '70.5%' },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', '2026-11-03': '3/6', '2026-11-04': '3/6', '2026-11-05': '4/6', '2026-11-06': '2/6', '2026-11-10': '3/6', '2026-11-11': '4/6', '2026-11-12': '3/6', '2026-11-13': '3/6', '2026-11-17': '4/6', '2026-11-18': '3/6', '2026-11-19': '3/6', '2026-11-20': '4/6', '2026-11-24': '3/6', monthly_total_hours: 78, attended_hours: 42, monthly_pct: '53.8%' }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    semester_attendance_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        class_tutor: 'Prof. Mary Joseph',
        date_range: '01 Jul 2026 – 25 Nov 2026',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', semester_total_hours: 420, attended_hours: 395, attendance_pct: '94.0%', eligibility_status: 'Eligible' },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', semester_total_hours: 420, attended_hours: 382, attendance_pct: '91.0%', eligibility_status: 'Eligible' },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', semester_total_hours: 420, attended_hours: 325, attendance_pct: '77.4%', eligibility_status: 'Eligible' },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', semester_total_hours: 420, attended_hours: 298, attendance_pct: '71.0%', eligibility_status: 'Condonation Required' },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', semester_total_hours: 420, attended_hours: 252, attendance_pct: '60.0%', eligibility_status: 'Detained' }
      ],
      signatures_data: {
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed',
        principal: 'Dr. Ranjith C.'
      }
    },
    subject_attendance_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        faculty: 'Dr. K. S. Radhakrishnan',
        print_date: '25 Nov 2026'
      },
      working_dates: ['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12', '2026-11-17', '2026-11-19', '2026-11-24'],
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', '2026-11-03': '2/2', '2026-11-05': '2/2', '2026-11-10': '2/2', '2026-11-12': '2/2', '2026-11-17': '2/2', '2026-11-19': '2/2', '2026-11-24': '2/2', subject_total_hours: 56, attended_hours: 53, subject_pct: '94.6%' },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', '2026-11-03': '2/2', '2026-11-05': '2/2', '2026-11-10': '1/2', '2026-11-12': '2/2', '2026-11-17': '2/2', '2026-11-19': '2/2', '2026-11-24': '2/2', subject_total_hours: 56, attended_hours: 51, subject_pct: '91.1%' },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', '2026-11-03': '1/2', '2026-11-05': '2/2', '2026-11-10': '1/2', '2026-11-12': '2/2', '2026-11-17': '1/2', '2026-11-19': '2/2', '2026-11-24': '1/2', subject_total_hours: 56, attended_hours: 43, subject_pct: '76.8%' },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', '2026-11-03': '1/2', '2026-11-05': '1/2', '2026-11-10': '2/2', '2026-11-12': '1/2', '2026-11-17': '1/2', '2026-11-19': '1/2', '2026-11-24': '2/2', subject_total_hours: 56, attended_hours: 39, subject_pct: '69.6%' },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', '2026-11-03': '1/2', '2026-11-05': '1/2', '2026-11-10': '1/2', '2026-11-12': '0/2', '2026-11-17': '1/2', '2026-11-19': '1/2', '2026-11-24': '1/2', subject_total_hours: 56, attended_hours: 33, subject_pct: '58.9%' }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    assignment_marks_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        faculty: 'Dr. K. S. Radhakrishnan',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', assignment_1: 14.5, assignment_2: 14.0, final_assignment_mark: 14.3 },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', assignment_1: 14.0, assignment_2: 14.0, final_assignment_mark: 14.0 },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', assignment_1: 12.0, assignment_2: 12.5, final_assignment_mark: 12.3 },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', assignment_1: 13.0, assignment_2: 12.5, final_assignment_mark: 12.8 },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', assignment_1: 10.5, assignment_2: 11.0, final_assignment_mark: 10.8 }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    series_exam_marks_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        faculty: 'Dr. K. S. Radhakrishnan',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', series_1: 46, series_2: 48, series_3: 42, final_series_exam_mark: 28.2 },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', series_1: 44, series_2: 45, series_3: 40, final_series_exam_mark: 26.7 },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', series_1: 38, series_2: 36, series_3: 35, final_series_exam_mark: 22.2 },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', series_1: 39, series_2: 41, series_3: 37, final_series_exam_mark: 24.0 },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', series_1: 30, series_2: 28, series_3: 32, final_series_exam_mark: 18.6 }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    internal_marks_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        subject_type: 'THEORY',
        faculty: 'Dr. K. S. Radhakrishnan',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', final_assignment_mark: 14.3, final_series_exam_mark: 28.2, regularity_mark: 5.0, final_internal_mark: 47.5 },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', final_assignment_mark: 14.0, final_series_exam_mark: 26.7, regularity_mark: 4.5, final_internal_mark: 45.2 },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', final_assignment_mark: 12.3, final_series_exam_mark: 22.2, regularity_mark: 4.0, final_internal_mark: 38.5 },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', final_assignment_mark: 12.8, final_series_exam_mark: 24.0, regularity_mark: 3.5, final_internal_mark: 40.3 },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', final_assignment_mark: 10.8, final_series_exam_mark: 18.6, regularity_mark: 3.0, final_internal_mark: 32.4 }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    student_record_card: {
      metadata: {
        student_name: 'Aaditya Menon',
        register_no: 'INA23CS001',
        department: 'Computer Science & Engineering',
        program: 'B.Tech in Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        admission_year: '2024',
        class_tutor: 'Prof. Mary Joseph',
        print_date: '25 Nov 2026'
      },
      rows: [
        { subject_code: 'CS201', subject_title: 'Data Structures & Algorithms', subject_type: 'Theory', credits: 4.0, attendance_pct: '93.8%', internal_score_50: '47.5 / 50', record_status: 'Approved' },
        { subject_code: 'CS202', subject_title: 'Computer Organization & Architecture', subject_type: 'Theory', credits: 4.0, attendance_pct: '91.2%', internal_score_50: '46.0 / 50', record_status: 'Approved' },
        { subject_code: 'CS203', subject_title: 'Object Oriented Programming with Java', subject_type: 'Theory', credits: 3.0, attendance_pct: '96.0%', internal_score_50: '49.0 / 50', record_status: 'Approved' },
        { subject_code: 'CS231', subject_title: 'Data Structures Laboratory', subject_type: 'Lab', credits: 1.5, attendance_pct: '100.0%', internal_score_50: '48.5 / 50', record_status: 'Approved' },
        { subject_code: 'CS232', subject_title: 'Java Programming Laboratory', subject_type: 'Lab', credits: 1.5, attendance_pct: '95.5%', internal_score_50: '47.0 / 50', record_status: 'Approved' }
      ],
      signatures_data: {
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    attendance_report: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        subject: 'CS201 · Data Structures & Algorithms',
        faculty: 'Dr. K. S. Radhakrishnan',
        date_range: '01 Jul 2026 – 25 Nov 2026',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', total_hours: 48, attended_hours: 45, attendance_pct: '93.8%', eligibility_status: 'Eligible', remarks: 'Good Regularity' },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', total_hours: 48, attended_hours: 42, attendance_pct: '87.5%', eligibility_status: 'Eligible', remarks: 'Regular' },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', total_hours: 48, attended_hours: 37, attendance_pct: '77.1%', eligibility_status: 'Eligible', remarks: 'Marginal' },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', total_hours: 48, attended_hours: 34, attendance_pct: '70.8%', eligibility_status: 'Condonation Required', remarks: 'Medical Leave' },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', total_hours: 48, attended_hours: 29, attendance_pct: '60.4%', eligibility_status: 'Detained', remarks: 'Shortage of Att.' }
      ],
      signatures_data: {
        faculty: 'Dr. K. S. Radhakrishnan',
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed'
      }
    },
    consolidated_batch_sheet: {
      metadata: {
        academic_year: '2026–2027',
        scheme: '2024 Scheme',
        department: 'Computer Science & Engineering',
        batch: '2024–2028',
        semester: 'Semester 4',
        class_tutor: 'Prof. Mary Joseph',
        student_count: 5,
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23CS001', student_name: 'Aaditya Menon', subject_summary_matrix: 'CS201: 94% / 48 | CS202: 91% / 46 | CS203: 96% / 49', overall_attendance_pct: '93.7%', overall_eligibility: 'Eligible', remarks: 'Distinction' },
        { sl_no: 2, reg_no: 'INA23CS002', student_name: 'Fathima Zahra', subject_summary_matrix: 'CS201: 88% / 45 | CS202: 86% / 44 | CS203: 90% / 47', overall_attendance_pct: '88.0%', overall_eligibility: 'Eligible', remarks: 'First Class' },
        { sl_no: 3, reg_no: 'INA23CS003', student_name: 'Rahul Varma', subject_summary_matrix: 'CS201: 77% / 38 | CS202: 76% / 39 | CS203: 79% / 40', overall_attendance_pct: '77.3%', overall_eligibility: 'Eligible', remarks: 'Satisfactory' },
        { sl_no: 4, reg_no: 'INA23CS004', student_name: 'Sneha Susan Paul', subject_summary_matrix: 'CS201: 71% / 41 | CS202: 73% / 40 | CS203: 72% / 39', overall_attendance_pct: '72.0%', overall_eligibility: 'Condonation Required', remarks: 'Medical Exemption' },
        { sl_no: 5, reg_no: 'INA23CS005', student_name: 'Vishnu Prasad', subject_summary_matrix: 'CS201: 60% / 32 | CS202: 63% / 30 | CS203: 61% / 31', overall_attendance_pct: '61.3%', overall_eligibility: 'Detained', remarks: 'Shortage of Att.' }
      ],
      signatures_data: {
        tutor: 'Prof. Mary Joseph',
        hod: 'Dr. C. P. Muhammed',
        principal: 'Dr. Ranjith C.'
      }
    },
    minor_programme_report: {
      metadata: {
        academic_year: '2026–2027',
        programme_badge: 'B.Tech Minor Programme',
        minor_track: 'Artificial Intelligence & Machine Learning',
        offering_department: 'Computer Science & Engineering',
        semester_range: 'S4 – S7',
        subject: 'CSM401 · Foundations of Machine Learning',
        faculty: 'Dr. Thomas George',
        print_date: '25 Nov 2026'
      },
      rows: [
        { sl_no: 1, reg_no: 'INA23EC012', student_name: 'Anand Krishna', home_department: 'ECE', minor_track: 'AI & ML', minor_semester: 'S4', extra_hours: 36, minor_attendance_pct: '94.4%', minor_internal_50: 46.5, exam_gate_status: 'Permitted' },
        { sl_no: 2, reg_no: 'INA23ME005', student_name: 'Deepak V. S.', home_department: 'ME', minor_track: 'AI & ML', minor_semester: 'S4', extra_hours: 34, minor_attendance_pct: '88.9%', minor_internal_50: 43.0, exam_gate_status: 'Permitted' },
        { sl_no: 3, reg_no: 'INA23EE018', student_name: 'Gopika Nair', home_department: 'EEE', minor_track: 'AI & ML', minor_semester: 'S4', extra_hours: 32, minor_attendance_pct: '83.3%', minor_internal_50: 41.5, exam_gate_status: 'Permitted' },
        { sl_no: 4, reg_no: 'INA23IT009', student_name: 'Kavya Ramesh', home_department: 'IT', minor_track: 'AI & ML', minor_semester: 'S4', extra_hours: 28, minor_attendance_pct: '72.2%', minor_internal_50: 36.0, exam_gate_status: 'Attendance Shortage' },
        { sl_no: 5, reg_no: 'INA23EC021', student_name: 'Siddharth M.', home_department: 'ECE', minor_track: 'AI & ML', minor_semester: 'S4', extra_hours: 35, minor_attendance_pct: '91.7%', minor_internal_50: 45.0, exam_gate_status: 'Permitted' }
      ],
      signatures_data: {
        faculty: 'Dr. Thomas George',
        hod: 'Dr. C. P. Muhammed'
      }
    }
  };

  async function loadPrintTemplates(force = false) {
    if (adminState.printLoading) return;
    if (adminState.printSettings && !force) return;
    adminState.printLoading = true;
    adminState.printError = null;
    try {
      const res = await api('/api/admin/print-templates');
      adminState.printSettings = res;
      adminState.activeLetterheadDraft = JSON.parse(JSON.stringify(res.letterhead));
      syncActiveTemplateDraft();
    } catch (e) {
      adminState.printError = e.message;
    } finally {
      adminState.printLoading = false;
      ctx.render();
    }
  }

  function syncActiveTemplateDraft() {
    if (!adminState.printSettings) return;
    const t = (adminState.printSettings.templates || []).find(x => x.report_type === adminState.selectedReportType);
    if (t) {
      adminState.activeTemplateDraft = JSON.parse(JSON.stringify(t));
    }
  }

  function renderPrintTemplates() {
    if (!adminState.printSettings && !adminState.printLoading && !adminState.printError) {
      setTimeout(() => loadPrintTemplates(), 10);
      return header('A4 Print Templates & Global Letterhead', 'Configure official institutional letterhead and customize the single default A4 template per report type with forced white-paper ink-friendly output.') +
        '<div class="grid">' + loadingCard('Loading print template configurations…') + '</div>';
    }

    if (adminState.printLoading) {
      return header('A4 Print Templates & Global Letterhead', 'Configure official institutional letterhead and customize the single default A4 template per report type with forced white-paper ink-friendly output.') +
        '<div class="grid">' + loadingCard('Loading print template configurations…') + '</div>';
    }

    if (adminState.printError) {
      return header('A4 Print Templates & Global Letterhead', 'Configure official institutional letterhead and customize the single default A4 template per report type with forced white-paper ink-friendly output.') +
        '<div class="grid">' + errorCard(adminState.printError, '__retryAdmin("print")') + '</div>';
    }

    const { letterhead, registries } = adminState.printSettings;
    const lhDraft = adminState.activeLetterheadDraft || letterhead || {};
    const tplDraft = adminState.activeTemplateDraft || {};
    const reportType = adminState.selectedReportType || 'monthly_attendance_report';
    const reg = (registries && registries[reportType]) || {};

    const reportPillTabs = [
      { id: 'monthly_attendance_report', name: 'Monthly Attendance' },
      { id: 'semester_attendance_report', name: 'Semester Attendance' },
      { id: 'subject_attendance_report', name: 'Subject Attendance' },
      { id: 'assignment_marks_report', name: 'Assignment Marks' },
      { id: 'series_exam_marks_report', name: 'Series Exam Marks' },
      { id: 'internal_marks_report', name: 'Final Internal Marks' },
      { id: 'student_record_card', name: 'Student Record Card' }
    ];

    // Section A: Letterhead & Page Margins Card
    const letterheadCard = `
      <section class="card span-12 highlight-glass-card" style="padding:22px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">${ietIcon('printer')} Global Institutional Letterhead &amp; Page Setup</h2>
            <small class="helper">Official institutional header, watermark, typography, margins, and outline frame applied globally across all printed A4 reports.</small>
          </div>
          <button class="btn primary small" type="button" id="btnSaveLetterhead">
            ${ietIcon('check')} Save Letterhead &amp; Page Setup
          </button>
        </div>

        <div class="form two">
          <div class="field full">
            <label for="lhInstitutionName">Institution Name <span style="color:#ef4444">*</span></label>
            <input id="lhInstitutionName" type="text" value="${esc(lhDraft.institution_name || '')}" maxlength="160" required placeholder="Institute of Engineering and Technology, University of Calicut">
          </div>

          <div class="field">
            <label for="lhSubtitle">Subtitle / Tagline (Optional)</label>
            <input id="lhSubtitle" type="text" value="${esc(lhDraft.subtitle || '')}" maxlength="160" placeholder="Academic &amp; Institutional Record">
          </div>

          <div class="field">
            <label for="lhAddressLine">Address &amp; Contact Line (Optional)</label>
            <input id="lhAddressLine" type="text" value="${esc(lhDraft.address_line || '')}" maxlength="250" placeholder="Calicut University P.O., Malappuram, Kerala 673635 | Ph: 0494-2400223">
          </div>

          <!-- Logo Upload Box -->
          <div class="field">
            <label>Official Institutional Seal / Logo</label>
            <div style="display:flex;align-items:center;gap:14px;margin-top:6px;flex-wrap:wrap">
              <div style="width:64px;height:64px;border:1px dashed var(--border-subtle);border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--surface-subtle);overflow:hidden">
                ${lhDraft.logo_data_url ? `<img src="${lhDraft.logo_data_url}" alt="Seal" style="max-width:100%;max-height:100%;object-fit:contain" id="lhLogoPreview">` : `<span style="font-size:11px;color:var(--text-muted);text-align:center" id="lhLogoPlaceholder">No Logo</span>`}
              </div>
              <div style="display:flex;flex-direction:column;gap:6px">
                <label class="btn secondary small" style="cursor:pointer;margin:0">
                  ${ietIcon('edit')} Choose Image (PNG/JPEG/WebP &le; 500KB)
                  <input type="file" id="lhLogoFileInput" accept="image/png,image/jpeg,image/webp" style="display:none">
                </label>
                ${lhDraft.logo_data_url ? `<button class="btn secondary small danger" type="button" id="lhRemoveLogoBtn" style="color:#ef4444">${ietIcon('trash')} Remove Logo</button>` : ''}
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:pointer">
              <input type="checkbox" id="lhShowLogo" ${lhDraft.show_logo ? 'checked' : ''}>
              <span>Display Institutional Seal on printed letterhead</span>
            </label>
          </div>

          <!-- Watermark -->
          <div class="field">
            <label for="lhWatermarkText">Diagonal Watermark Text</label>
            <input id="lhWatermarkText" type="text" value="${esc(lhDraft.watermark_text || '')}" maxlength="100" placeholder="IET ONE — OFFICIAL RECORD">
            <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:pointer">
              <input type="checkbox" id="lhShowWatermark" ${lhDraft.show_watermark ? 'checked' : ''}>
              <span>Enable semi-transparent diagonal watermark on print pages</span>
            </label>
          </div>

          <!-- Typography Base Font Size -->
          <div class="field">
            <label for="lhFontSize">Document Base Font Size</label>
            <select id="lhFontSize">
              <option value="8" ${lhDraft.font_size_pt === 8 ? 'selected' : ''}>8 pt (Compact density)</option>
              <option value="9" ${lhDraft.font_size_pt === 9 ? 'selected' : ''}>9 pt (Standard dense)</option>
              <option value="10" ${lhDraft.font_size_pt === 10 ? 'selected' : ''}>10 pt (Default institutional)</option>
              <option value="11" ${lhDraft.font_size_pt === 11 ? 'selected' : ''}>11 pt (Medium readable)</option>
              <option value="12" ${lhDraft.font_size_pt === 12 ? 'selected' : ''}>12 pt (Large high-contrast)</option>
              <option value="13" ${lhDraft.font_size_pt === 13 ? 'selected' : ''}>13 pt (Maximum)</option>
            </select>
            <small class="helper">Allowed: 8 to 13 pt.</small>
          </div>

          <!-- Page Margins Section -->
          <div class="field full" style="border-top:1px solid var(--border-subtle);padding-top:16px;margin-top:8px">
            <label style="font-weight:700">A4 Page Margins (Outer White Paper Margin)</label>
            <small class="helper" style="display:block;margin-bottom:10px">Controls outer white paper margins on all 4 edges (5 to 30 mm). ZERO edge-to-edge bleed.</small>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:12px">
              <div>
                <label for="lhUniformMargin" style="font-size:12px">Uniform Margin (mm)</label>
                <input id="lhUniformMargin" type="number" min="5" max="30" value="${esc(lhDraft.page_margin_mm || 12)}">
              </div>
              <div>
                <label for="lhMarginTop" style="font-size:12px">Top Margin (mm)</label>
                <input id="lhMarginTop" type="number" min="5" max="30" value="${esc(lhDraft.margin_top_mm ?? lhDraft.page_margin_mm ?? 12)}">
              </div>
              <div>
                <label for="lhMarginRight" style="font-size:12px">Right Margin (mm)</label>
                <input id="lhMarginRight" type="number" min="5" max="30" value="${esc(lhDraft.margin_right_mm ?? lhDraft.page_margin_mm ?? 12)}">
              </div>
              <div>
                <label for="lhMarginBottom" style="font-size:12px">Bottom Margin (mm)</label>
                <input id="lhMarginBottom" type="number" min="5" max="30" value="${esc(lhDraft.margin_bottom_mm ?? lhDraft.page_margin_mm ?? 12)}">
              </div>
              <div>
                <label for="lhMarginLeft" style="font-size:12px">Left Margin (mm)</label>
                <input id="lhMarginLeft" type="number" min="5" max="30" value="${esc(lhDraft.margin_left_mm ?? lhDraft.page_margin_mm ?? 12)}">
              </div>
            </div>
          </div>

          <!-- Multi-Page Outline Border Section -->
          <div class="field full" style="border-top:1px solid var(--border-subtle);padding-top:16px;margin-top:8px">
            <label style="font-weight:700">Multi-Page Outline Border (Frame) &amp; Inner Padding</label>
            <small class="helper" style="display:block;margin-bottom:10px">Renders a crisp outline frame around every printed page right inside the paper margins.</small>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(160px, 1fr));gap:12px">
              <div style="display:flex;align-items:center;gap:8px;padding-top:20px">
                <input type="checkbox" id="lhShowOutlineBorder" ${lhDraft.show_outline_border ? 'checked' : ''}>
                <label for="lhShowOutlineBorder" style="cursor:pointer;font-size:13px;margin:0">Show Outline Border Frame</label>
              </div>
              <div>
                <label for="lhOutlineBorderStyle" style="font-size:12px">Border Style</label>
                <select id="lhOutlineBorderStyle">
                  <option value="solid" ${lhDraft.outline_border_style === 'solid' ? 'selected' : ''}>Solid line</option>
                  <option value="double" ${lhDraft.outline_border_style === 'double' ? 'selected' : ''}>Double line</option>
                </select>
              </div>
              <div>
                <label for="lhOutlineBorderWidth" style="font-size:12px">Border Thickness</label>
                <select id="lhOutlineBorderWidth">
                  <option value="0.8" ${lhDraft.outline_border_width_px === 0.8 ? 'selected' : ''}>0.8 px (Fine)</option>
                  <option value="1" ${lhDraft.outline_border_width_px === 1 ? 'selected' : ''}>1.0 px (Standard)</option>
                  <option value="1.2" ${lhDraft.outline_border_width_px === 1.2 ? 'selected' : ''}>1.2 px (Default)</option>
                  <option value="1.5" ${lhDraft.outline_border_width_px === 1.5 ? 'selected' : ''}>1.5 px (Medium)</option>
                  <option value="2" ${lhDraft.outline_border_width_px === 2 ? 'selected' : ''}>2.0 px (Bold)</option>
                  <option value="2.5" ${lhDraft.outline_border_width_px === 2.5 ? 'selected' : ''}>2.5 px (Thick)</option>
                  <option value="3" ${lhDraft.outline_border_width_px === 3 ? 'selected' : ''}>3.0 px (Heavy)</option>
                </select>
              </div>
              <div>
                <label for="lhOutlineInnerPadding" style="font-size:12px">Inner Frame Padding (mm)</label>
                <input id="lhOutlineInnerPadding" type="number" min="3" max="15" value="${esc(lhDraft.outline_inner_padding_mm ?? 6)}">
                <small class="helper">Allowed: 3 to 15 mm.</small>
              </div>
            </div>
          </div>

          <div class="field">
            <label for="lhFooterNote">Footer Authority Note</label>
            <input id="lhFooterNote" type="text" value="${esc(lhDraft.footer_note || '')}" maxlength="160" placeholder="Generated via IET One Academic Portal">
          </div>

          <div class="field" style="display:flex;align-items:center;padding-top:24px">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
              <input type="checkbox" id="lhShowPageNumbers" ${lhDraft.show_page_numbers ? 'checked' : ''}>
              <span>Show official footer document note &amp; page indicators</span>
            </label>
          </div>
        </div>
      </section>
    `;

    // Section B: Report Template Builder
    const availableMeta = reg.available_metadata || [];
    const enabledMetaSet = new Set(tplDraft.metadata_fields || []);

    const metaCheckboxes = availableMeta.map(m => `
      <label class="meta-checkbox-item">
        <input type="checkbox" data-meta-key="${m.key}" ${enabledMetaSet.has(m.key) ? 'checked' : ''}>
        <span>${esc(m.label)}</span>
      </label>
    `).join('');

    const columnsList = (tplDraft.columns || []).map((col, idx, arr) => `
      <div class="col-reorder-item ${col.enabled ? '' : 'disabled'}" data-col-index="${idx}">
        <div class="col-reorder-left">
          <input type="checkbox" data-col-enable="${idx}" ${col.enabled ? 'checked' : ''} title="Include in printed report">
          <input type="text" data-col-label="${idx}" value="${esc(col.label)}" style="flex:1;max-width:260px;padding:4px 8px;font-size:13px" required placeholder="Header Label">
          <span class="badge" style="font-size:10px;opacity:0.75;font-family:monospace">${esc(col.key)}</span>
        </div>
        <div class="col-reorder-actions">
          <button class="btn-icon-tiny" type="button" data-col-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move Up">
            ${ietIcon('arrow-up')}
          </button>
          <button class="btn-icon-tiny" type="button" data-col-down="${idx}" ${idx === arr.length - 1 ? 'disabled' : ''} title="Move Down">
            ${ietIcon('arrow-down')}
          </button>
        </div>
      </div>
    `).join('');

    const signaturesList = (tplDraft.signatures || []).map((sig, idx) => `
      <div class="sig-config-item" data-sig-index="${idx}">
        <input type="checkbox" data-sig-enable="${idx}" ${sig.enabled ? 'checked' : ''}>
        <input type="text" data-sig-label="${idx}" value="${esc(sig.label)}" required placeholder="Signature Title (e.g. Subject Faculty)">
        <span class="badge" style="font-size:10px;opacity:0.75;font-family:monospace">${esc(sig.key)}</span>
      </div>
    `).join('');

    // Extra Display Options block depending on report type
    let displayOptionsBlock = '';
    if (reportType === 'monthly_attendance_report' || reportType === 'subject_attendance_report') {
      const curFmt = tplDraft.display_options?.daily_cell_format || 'attended_of_total';
      displayOptionsBlock = `
        <div class="field" style="border-top:1px solid var(--border-subtle);padding-top:12px;margin-top:8px">
          <label for="tplDailyCellFormat" style="font-weight:600">Daily Working Attendance Cell Format</label>
          <select id="tplDailyCellFormat">
            <option value="attended_of_total" ${curFmt === 'attended_of_total' ? 'selected' : ''}>Attended / Conducted Hours (e.g. 5/6)</option>
            <option value="period_numbers" ${curFmt === 'period_numbers' ? 'selected' : ''}>Attended Period Numbers (e.g. 1,2,3,5,6)</option>
            <option value="pa_sequence" ${curFmt === 'pa_sequence' ? 'selected' : ''}>Present / Absent Sequence (e.g. P P P A P P)</option>
          </select>
          <small class="helper">Admin-configurable formatting for each working date cell in printed report.</small>
        </div>
      `;
    } else if (reportType === 'assignment_marks_report') {
      const showHdr = tplDraft.display_options?.show_max_marks_in_header !== false;
      displayOptionsBlock = `
        <div class="field" style="border-top:1px solid var(--border-subtle);padding-top:12px;margin-top:8px">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" id="tplShowMaxMarksHeader" ${showHdr ? 'checked' : ''}>
            <span>Show maximum marks (/15) in assignment column headers</span>
          </label>
        </div>
      `;
    } else if (reportType === 'series_exam_marks_report') {
      const hlBest = tplDraft.display_options?.highlight_best_two !== false;
      displayOptionsBlock = `
        <div class="field" style="border-top:1px solid var(--border-subtle);padding-top:12px;margin-top:8px">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" id="tplHighlightBestTwo" ${hlBest ? 'checked' : ''}>
            <span>Highlight Best 2 of 3 Series Examination scores in printed report</span>
          </label>
        </div>
      `;
    }

    // Generate HTML for Live Scaled Preview
    let previewHtml = '';
    if (window.IETPrintEngine?.generatePrintHtml) {
      try {
        const sample = SAMPLE_REPORT_DATA[reportType] || { metadata: {}, rows: [] };
        previewHtml = window.IETPrintEngine.generatePrintHtml(lhDraft, tplDraft, sample);
      } catch (err) {
        previewHtml = `<div style="padding:30px;color:red">Preview generation error: ${esc(err.message)}</div>`;
      }
    }

    const reportCard = `
      <section class="card span-12" style="padding:22px">
        <!-- Subtab Navigation for 7 Reports -->
        <div class="print-report-nav" role="tablist">
          ${reportPillTabs.map(p => `
            <button class="seg-btn ${reportType === p.id ? 'active' : ''}" type="button" data-print-report-type="${p.id}">
              ${esc(p.name)}
            </button>
          `).join('')}
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">${esc(reg.name || reportType)} — Default A4 Template</h2>
            <small class="helper">${esc(reg.description || 'Institutional report configuration')} · Strictly 1 default template for both Regular &amp; Minor.</small>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button class="btn primary small" type="button" id="btnSaveReportTemplate">
              ${ietIcon('check')} Save Template
            </button>
            <button class="btn secondary small" type="button" id="btnResetReportTemplate">
              ${ietIcon('refresh')} Reset to System Default
            </button>
            <button class="btn secondary small" type="button" id="btnTestPrintPreview">
              ${ietIcon('printer')} Test Print PDF
            </button>
          </div>
        </div>

        <!-- Two Column Editor + Live Scaled Preview -->
        <div class="print-templates-grid">
          <!-- Left Column: Template Configuration Controls -->
          <div style="display:flex;flex-direction:column;gap:16px">
            <div class="field">
              <label for="tplReportHeading">Official Printed Report Title <span style="color:#ef4444">*</span></label>
              <input id="tplReportHeading" type="text" value="${esc(tplDraft.report_heading || '')}" maxlength="120" required placeholder="STATEMENT OF ATTENDANCE">
            </div>

            <div class="form two" style="margin:0">
              <div class="field">
                <label for="tplPageOrientation">Page Layout Orientation</label>
                <select id="tplPageOrientation">
                  <option value="portrait" ${tplDraft.page_orientation === 'portrait' ? 'selected' : ''}>Portrait (Vertical A4)</option>
                  <option value="landscape" ${tplDraft.page_orientation === 'landscape' ? 'selected' : ''}>Landscape (Horizontal A4)</option>
                </select>
              </div>

              <div class="field" style="display:flex;align-items:center;padding-top:20px">
                <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
                  <input type="checkbox" id="tplShowProvisional" ${tplDraft.show_provisional_banner ? 'checked' : ''}>
                  <span>Show Provisional / Final Status Badge</span>
                </label>
              </div>
            </div>

            ${displayOptionsBlock}

            <!-- Top Metadata Fields -->
            <div class="field">
              <label>Top Metadata Fields on Letterhead</label>
              <small class="helper">Select which institutional header parameters appear in the metadata grid above the data table.</small>
              <div class="meta-checkbox-grid">
                ${metaCheckboxes}
              </div>
            </div>

            <!-- Data Table Columns -->
            <div class="field">
              <label>Data Table Columns (Reorder &amp; Custom Labels)</label>
              <small class="helper">Use &uarr; and &darr; to arrange column sequence. Uncheck to exclude any column from print output.</small>
              <div class="col-reorder-list">
                ${columnsList}
              </div>
            </div>

            <!-- Signatures Block -->
            <div class="field">
              <label>Authorized Signatures Block</label>
              <small class="helper">Configure which institutional signatories appear at the bottom of this report.</small>
              <div style="margin-top:8px">
                ${signaturesList}
              </div>
            </div>
          </div>

          <!-- Right Column: Live Scaled A4 Preview Sheet -->
          <div style="display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <strong style="font-size:13px;color:var(--text-secondary)">1:1 Live Scaled A4 Preview (${esc(tplDraft.page_orientation || 'portrait')})</strong>
              <small class="helper">Live rendered via IET One Print Engine</small>
            </div>
            <div class="iet-a4-sheet-container ${tplDraft.page_orientation || 'portrait'}" style="width:100%;min-height:680px;height:720px;box-shadow:0 8px 24px rgba(0,0,0,0.08);background:#fff">
              <iframe id="adminLivePreviewFrame" class="iet-a4-preview-frame" sandbox="allow-same-origin" srcdoc="${escapeHtmlAttr(previewHtml)}" style="width:100%;height:100%;min-height:680px"></iframe>
            </div>
          </div>
        </div>
      </section>
    `;

    return header('A4 Print Templates & Global Letterhead', 'Configure official institutional letterhead and customize the single default A4 template per report type with forced white-paper ink-friendly output.') +
      `<div class="grid">${letterheadCard}${reportCard}</div>`;
  }

  function renderSecurity() {
    const s = S();
    const secStatus = s.securityStatus || {};
    const sessions = secStatus.sessions || [];
    const policies = secStatus.authPolicies || {
      passwordPolicy: 'Minimum 12 characters, scrypt key derivation with per-user salt',
      rateLimiting: '12 failed attempts per 15-minute sliding window',
      cookieSecurity: 'HttpOnly, SameSite=Strict, Path=/',
      csrfProtection: 'Active per-session cryptographic x-csrf-token verification',
      sessionLifetime: '8-hour hard limit with immediate server revocation support'
    };
    const rbacMatrix = secStatus.rbacMatrix || [];

    const sessionsCard = `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">Active Web Sessions</h2>
            <small class="helper">Monitor signed-in accounts across browsers and devices.</small>
          </div>
          <button class="btn danger small" type="button" id="btnRevokeAllOtherSessions">Revoke All Other Sessions</button>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Username</th>
                <th>Role</th>
                <th>Created At</th>
                <th>Last Seen</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${sessions.length ? sessions.map(sess => `
                <tr>
                  <td><strong>${esc(sess.name)}</strong></td>
                  <td><code>${esc(sess.username)}</code></td>
                  <td>${esc(sess.roles || 'Staff')}</td>
                  <td><span style="font-variant-numeric:tabular-nums">${esc(sess.created_at)}</span></td>
                  <td><span style="font-variant-numeric:tabular-nums">${esc(sess.last_seen_at || sess.created_at)}</span></td>
                  <td>
                    ${sess.isCurrent ? '<span class="badge ok">Current Session</span>' : '<span class="badge">Active</span>'}
                  </td>
                  <td>
                    ${sess.isCurrent ? '<span class="helper">This device</span>' : `
                      <button class="btn secondary small" type="button" data-revoke-session="${sess.id}">Revoke</button>
                    `}
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--muted)">Session tracking active.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const rbacCard = `
      <section class="card span-12">
        <h2 class="section-title">Institutional RBAC Governance Matrix</h2>
        <p class="sub">Notice that Institutional Admin has strictly ZERO write access to classroom marks and attendance.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Role</th>
                <th>Scope of Authority</th>
                <th>Marks Write Access</th>
                <th>Attendance Write Access</th>
                <th>Governance Boundary</th>
              </tr>
            </thead>
            <tbody>
              ${rbacMatrix.map(r => `
                <tr style="${r.role === 'Institutional Admin' ? 'background:rgba(0,122,255,0.04)' : ''}">
                  <td><strong>${esc(r.role)}</strong></td>
                  <td>${esc(r.scope)}</td>
                  <td>
                    ${r.marksWrite.includes('PROHIBITED') ? `<span class="badge bad">${esc(r.marksWrite)}</span>` : `<span class="badge">${esc(r.marksWrite)}</span>`}
                  </td>
                  <td>
                    ${r.attendanceWrite.includes('PROHIBITED') ? `<span class="badge bad">${esc(r.attendanceWrite)}</span>` : `<span class="badge">${esc(r.attendanceWrite)}</span>`}
                  </td>
                  <td><small>${esc(r.notes)}</small></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const policiesCard = `
      <section class="card span-6">
        <h2 class="section-title">Enforced Credential Policies</h2>
        <div class="list">
          <div class="row">
            <div class="row-main">
              <strong>Password Security</strong>
              <small>${esc(policies.passwordPolicy)}</small>
            </div>
            <span class="badge ok">Enforced</span>
          </div>
          <div class="row">
            <div class="row-main">
              <strong>Rate Limiting</strong>
              <small>${esc(policies.rateLimiting)}</small>
            </div>
            <span class="badge ok">Active</span>
          </div>
          <div class="row">
            <div class="row-main">
              <strong>Cookie Security</strong>
              <small>${esc(policies.cookieSecurity)}</small>
            </div>
            <span class="badge ok">Strict</span>
          </div>
          <div class="row">
            <div class="row-main">
              <strong>CSRF Protection</strong>
              <small>${esc(policies.csrfProtection)}</small>
            </div>
            <span class="badge ok">Active</span>
          </div>
          <div class="row">
            <div class="row-main">
              <strong>Session Lifetime</strong>
              <small>${esc(policies.sessionLifetime)}</small>
            </div>
            <span class="badge ok">8h Limit</span>
          </div>
        </div>
      </section>
    `;

    const changePasswordCard = `
      <section class="card span-6">
        <h2 class="section-title">Change Your Password</h2>
        <form class="form" id="adminPasswordForm">
          <div class="field">
            <label for="adminCurrentPass">Current Password</label>
            <input id="adminCurrentPass" name="currentPassword" type="password" autocomplete="current-password" required>
          </div>
          <div class="field">
            <label for="adminNewPass">New Password</label>
            <input id="adminNewPass" name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
            <small class="helper">Minimum 12 characters.</small>
          </div>
          <div class="field">
            <label for="adminConfirmPass">Confirm New Password</label>
            <input id="adminConfirmPass" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required>
          </div>
          <button class="btn" type="submit">Update Password</button>
        </form>
      </section>
    `;

    return header('Security & Governance', 'Active session governance, credential policy verification, and RBAC boundary enforcement.') +
      `<div class="grid">${sessionsCard}${rbacCard}${policiesCard}${changePasswordCard}</div>`;
  }

  // -------------------------------------------------------------
  // DIALOG / SHEET HELPERS
  // -------------------------------------------------------------
  function showSheetModal(id, title, subtitle, contentHtml) {
    document.getElementById(id)?.remove();
    const dialog = document.createElement('dialog');
    dialog.className = 'modal-sheet';
    dialog.id = id;
    dialog.innerHTML = `
      <div class="modal-sheet-inner">
        <div class="sheet-header">
          <div>
            <h2>${esc(title)}</h2>
            ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
          </div>
          <button class="btn secondary" type="button" data-close-sheet>Close</button>
        </div>
        ${contentHtml}
      </div>
    `;
    document.body.append(dialog);
    dialog.querySelector('[data-close-sheet]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      dialog.remove();
    }, { once: true });
    dialog.addEventListener('click', e => {
      if (e.target === dialog) dialog.close();
    });
    document.body.classList.add('modal-open');
    dialog.showModal();
    return dialog;
  }

  function showOneTimeCredsModal(title, username, tempPassword) {
    showSheetModal('oneTimeCredsDialog', title, 'Login credentials generated. Copy and share privately.', `
      <div class="card" style="background:rgba(255,255,255,0.9);margin:16px 0">
      <div class="card" style="background:var(--surface-subtle);margin:16px 0">
        <div style="margin-bottom:12px">
          <label style="font-size:12px;font-weight:700;color:var(--muted)">Username</label>
          <div style="font-size:18px;font-weight:700"><code>${esc(username)}</code></div>
        </div>
        <div style="margin-bottom:12px">
          <label style="font-size:12px;font-weight:700;color:var(--muted)">Default Password</label>
          <div style="font-size:20px;font-weight:800;color:var(--blue);letter-spacing:1px"><code>${esc(tempPassword)}</code></div>
        </div>
        <small class="helper">The user will be required to change this password on initial sign in.</small>
      </div>
      <button class="btn" type="button" onclick="this.closest('dialog').close()">Done</button>
    `);
  }

  // Asynchronously fetch curriculum for active scheme & dept
  async function loadCurriculum(schemeId, deptId, semNo) {
    if (!schemeId || !deptId || !semNo) return;
    try {
      adminState.curriculumLoading = true;
      adminState.curriculumError = null;
      adminState.curriculumData = await api(`/api/admin/curriculum?schemeId=${schemeId}&departmentId=${deptId}&semesterNo=${semNo}`);
    } catch (e) {
      adminState.curriculumError = e.message;
      toast(e.message, true);
    } finally {
      adminState.curriculumLoading = false;
      ctx.render();
    }
  }

  // -------------------------------------------------------------
  // EVENT WIRING & INTERACTION DISPATCHER
  // -------------------------------------------------------------
  function wireEvents() {
    // 1. Overview Quick Actions
    document.getElementById('btnQuickCreateStaff')?.addEventListener('click', openCreateStaffModal);

    // 2. Principal Recruiter Actions
    document.getElementById('btnOpenRecruitModal')?.addEventListener('click', openRecruitPrincipalModal);
    document.getElementById('btnReplacePrincipal')?.addEventListener('click', openRecruitPrincipalModal);
    document.getElementById('btnRecruitPrincipalFirst')?.addEventListener('click', openRecruitPrincipalModal);

    document.getElementById('btnResetPrincipalPass')?.addEventListener('click', () => {
      const active = S().principalActive;
      if (!active) return;
      openSetPasswordModal({ isPrincipal: true, name: active.name, username: active.username });
    });

    document.getElementById('btnDeactivatePrincipal')?.addEventListener('click', async () => {
      if (!confirm('Are you sure you want to relieve and deactivate the active College Principal?')) return;
      try {
        await api('/api/admin/principal/deactivate', { method: 'POST', body: '{}' });
        toast('Principal relieved successfully.');
        await reloadState();
      } catch (e) {
        toast(e.message, true);
      }
    });

    // 3. Scheme Creation Actions
    document.getElementById('btnOpenCreateSchemeModal')?.addEventListener('click', openCreateSchemeModal);

    document.querySelectorAll('[data-edit-scheme]').forEach(btn => {
      btn.onclick = () => openEditSchemeModal(Number(btn.dataset.editScheme));
    });

    document.querySelectorAll('[data-revoke-scheme]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.revokeScheme;
        const currentStatus = btn.dataset.status;
        const nextStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        if (currentStatus === 'ACTIVE') {
          if (!confirm('Revoking this scheme will set its status to INACTIVE. Existing curricula, batches, and student records will be preserved. Proceed?')) return;
        }
        try {
          await api(`/api/admin/academic-schemes/${id}/status`, { method: 'POST', body: JSON.stringify({ status: nextStatus }) });
          toast(`Scheme ${nextStatus === 'ACTIVE' ? 'activated' : 'revoked'}.`);
          await reloadState();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-toggle-scheme]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.toggleScheme;
        const status = btn.dataset.status;
        try {
          await api(`/api/admin/academic-schemes/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) });
          toast(`Scheme status updated to ${status}.`);
          await reloadState();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // 4. Department Creation Actions
    document.getElementById('btnOpenCreateDeptModal')?.addEventListener('click', openCreateDeptModal);

    document.querySelectorAll('[data-edit-dept]').forEach(btn => {
      btn.onclick = () => openEditDeptModal(Number(btn.dataset.editDept));
    });

    document.querySelectorAll('[data-revoke-dept]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.revokeDept;
        const currentStatus = btn.dataset.status;
        const nextStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        if (currentStatus === 'ACTIVE') {
          if (!confirm('Revoking this department will set its status to INACTIVE. Existing curricula and historical student records remain intact. Proceed?')) return;
        }
        try {
          await api(`/api/admin/departments/${id}/status`, { method: 'POST', body: JSON.stringify({ status: nextStatus }) });
          toast(`Department ${nextStatus === 'ACTIVE' ? 'activated' : 'revoked'}.`);
          await reloadState();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-dept-filter]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        adminState.deptFilter = a.dataset.deptFilter;
        ctx.render();
      };
    });

    // 5. Academic Year & Cohort Control Actions
    cohortCtrl.wireCohortBoardEvents(loadAcademicBatches);
    document.getElementById('btnOpenGenerateBatchModal')?.addEventListener('click', openGenerateBatchModal);
    document.getElementById('btnOpenGenerateBatchEmpty')?.addEventListener('click', openGenerateBatchModal);

    const filterBatchScheme = document.getElementById('filterBatchScheme');
    if (filterBatchScheme) {
      filterBatchScheme.onchange = () => {
        adminState.batchesSchemeFilter = filterBatchScheme.value;
        loadAcademicBatches(true);
      };
    }

    const filterBatchDept = document.getElementById('filterBatchDept');
    if (filterBatchDept) {
      filterBatchDept.onchange = () => {
        adminState.batchesDeptFilter = filterBatchDept.value;
        loadAcademicBatches(true);
      };
    }

    const filterBatchStatus = document.getElementById('filterBatchStatus');
    if (filterBatchStatus) {
      filterBatchStatus.onchange = () => {
        adminState.batchesStatusFilter = filterBatchStatus.value;
        loadAcademicBatches(true);
      };
    }

    document.querySelectorAll('[data-edit-batch]').forEach(btn => {
      btn.onclick = () => openEditBatchModal(Number(btn.dataset.editBatch));
    });

    document.querySelectorAll('[data-revoke-batch]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.revokeBatch;
        if (!confirm('Revoking this academic batch will set its status to INACTIVE, safely preserving all student enrollments, attendance, and grades. Proceed?')) return;
        try {
          await api(`/api/admin/academic-years/batches/${id}/revoke`, { method: 'POST', body: '{}' });
          toast('Academic batch revoked (marked INACTIVE).');
          await loadAcademicBatches(true);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-reactivate-batch]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.reactivateBatch;
        try {
          await api(`/api/admin/academic-years/batches/${id}/status`, { method: 'POST', body: JSON.stringify({ status: 'ACTIVE' }) });
          toast('Academic batch reactivated.');
          await loadAcademicBatches(true);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // 6. Academic Setup Actions
    const schemeSel = document.getElementById('curriculumSchemeSelect');
    const deptSel = document.getElementById('curriculumDeptSelect');

    if (schemeSel) {
      schemeSel.onchange = () => {
        adminState.selectedSchemeId = Number(schemeSel.value);
        loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      };
    }
    if (deptSel) {
      deptSel.onchange = () => {
        adminState.selectedDepartmentId = Number(deptSel.value);
        loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      };
    }

    document.querySelectorAll('[data-sem-tab]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        const tab = a.dataset.semTab;
        if (tab === 'MINORS') {
          adminState.selectedTab = 'MINORS';
          loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } else {
          adminState.selectedTab = `S${tab}`;
          adminState.selectedSemesterNo = Number(tab);
          loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        }
      };
    });

    document.getElementById('btnOpenAddSubjectModal')?.addEventListener('click', openAddSubjectModal);
    document.getElementById('btnOpenAddElectiveSlotModal')?.addEventListener('click', openAddElectiveSlotModal);
    document.getElementById('btnOpenAddElectiveSlotModal2')?.addEventListener('click', openAddElectiveSlotModal);
    document.getElementById('btnOpenCreateMinorBasketModal')?.addEventListener('click', openCreateMinorBasketModal);

    // Unlink curriculum regular subject
    document.querySelectorAll('[data-unlink-curriculum]').forEach(btn => {
      btn.onclick = async () => {
        const isShared = btn.dataset.isShared === 'true';
        const msg = isShared
          ? 'Revoke this shared General Department (EN) subject from this semester? (It will be removed across all branches for this semester)'
          : 'Unlink this subject from this semester curriculum? (The subject remains in the catalog)';
        if (!confirm(msg)) return;
        try {
          await api('/api/admin/curriculum/unlink', {
            method: 'POST',
            body: JSON.stringify({
              mappingId: Number(btn.dataset.unlinkCurriculum),
              subjectId: Number(btn.dataset.subjectId),
              schemeId: adminState.selectedSchemeId,
              departmentId: adminState.selectedDepartmentId,
              semesterNo: adminState.selectedSemesterNo
            })
          });
          toast(isShared ? 'Shared subject revoked from semester.' : 'Subject unlinked.');
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // View syllabus badge
    document.querySelectorAll('[data-view-syllabus]').forEach(badgeEl => {
      badgeEl.onclick = async () => {
        const id = Number(badgeEl.dataset.viewSyllabus);
        openViewSyllabusModal(id);
      };
    });

    // Edit subject details
    document.querySelectorAll('[data-edit-subject]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.editSubject);
        openEditSubjectModal(id);
      };
    });

    // Elective slot options & deletion
    document.querySelectorAll('[data-edit-slot]').forEach(btn => {
      btn.onclick = () => {
        const slotId = Number(btn.dataset.editSlot);
        openEditSlotModal(slotId);
      };
    });

    document.querySelectorAll('[data-manage-slot]').forEach(btn => {
      btn.onclick = () => {
        const slotId = Number(btn.dataset.manageSlot);
        openManageElectiveOptionsModal(slotId);
      };
    });

    document.querySelectorAll('[data-delete-slot]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Revoke and delete this elective slot and all its configured options?')) return;
        try {
          await api(`/api/admin/curriculum/elective-slots/${btn.dataset.deleteSlot}`, { method: 'DELETE' });
          toast('Elective slot revoked and deleted.');
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-remove-slot-option]').forEach(btn => {
      btn.onclick = async () => {
        const slotId = btn.dataset.removeSlotOption;
        const letter = btn.dataset.letter;
        try {
          await api(`/api/admin/curriculum/elective-slots/${slotId}/options/${letter}`, { method: 'DELETE' });
          toast(`Option (${letter}) removed.`);
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // Minor track actions
    document.querySelectorAll('[data-edit-basket]').forEach(btn => {
      btn.onclick = () => {
        const basketId = Number(btn.dataset.editBasket);
        openEditBasketModal(basketId);
      };
    });

    document.querySelectorAll('[data-delete-basket]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Revoke and delete this Minor Programme track?')) return;
        try {
          await api(`/api/admin/curriculum/minor-baskets/${btn.dataset.deleteBasket}`, { method: 'DELETE' });
          toast('Minor Programme track revoked and deleted.');
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-map-minor]').forEach(btn => {
      btn.onclick = () => {
        openMapMinorSubjectModal(Number(btn.dataset.mapMinor), Number(btn.dataset.sem));
      };
    });

    document.querySelectorAll('[data-unlink-minor]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await api(`/api/admin/curriculum/minor-baskets/${btn.dataset.unlinkMinor}/subjects/${btn.dataset.sem}`, { method: 'DELETE' });
          toast('Subject removed from Minor track.');
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    // 6. Accounts Directory Actions
    document.getElementById('btnOpenCreateStaffModal')?.addEventListener('click', openCreateStaffModal);

    document.querySelectorAll('[data-acc-role]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        adminState.accountsRoleFilter = a.dataset.accRole;
        ctx.render();
      };
    });

    document.querySelectorAll('[data-acc-status]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        adminState.accountsStatusFilter = a.dataset.accStatus;
        ctx.render();
      };
    });

    const accSearch = document.getElementById('accountsSearchInput');
    if (accSearch) {
      accSearch.oninput = () => {
        adminState.accountsSearch = accSearch.value;
        ctx.render();
      };
    }

    document.querySelectorAll('[data-edit-user]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.editUser);
        openEditAccountModal(id);
      };
    });

    document.querySelectorAll('[data-set-user-pass]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.setUserPass);
        const u = (S().allAccounts || []).find(x => x.id === id);
        if (!u) return;
        openSetPasswordModal({ userId: id, name: u.display_name, username: u.username });
      };
    });

    document.querySelectorAll('[data-reset-user-pass]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.resetUserPass);
        const u = (S().allAccounts || []).find(x => x.id === id);
        if (!u) return;
        openSetPasswordModal({ userId: id, name: u.display_name, username: u.username });
      };
    });

    // 7. Audit Log Actions
    document.querySelectorAll('[data-audit-role]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        adminState.auditRoleFilter = a.dataset.auditRole;
        ctx.render();
      };
    });

    const auditSearch = document.getElementById('auditSearchInput');
    if (auditSearch) {
      auditSearch.oninput = () => {
        adminState.auditSearch = auditSearch.value;
        ctx.render();
      };
    }

    document.querySelectorAll('[data-view-audit-context]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.viewAuditContext);
        openAuditContextModal(id);
      };
    });

    // 8. Print Templates Actions
    document.querySelectorAll('[data-print-report-type]').forEach(btn => {
      btn.onclick = () => {
        syncDomToDrafts();
        adminState.selectedReportType = btn.dataset.printReportType;
        syncActiveTemplateDraft();
        ctx.render();
      };
    });

    function syncDomToDrafts() {
      // Sync Letterhead from DOM
      const lhName = document.getElementById('lhInstitutionName');
      if (lhName && adminState.activeLetterheadDraft) {
        adminState.activeLetterheadDraft.institution_name = lhName.value.trim();
        adminState.activeLetterheadDraft.subtitle = document.getElementById('lhSubtitle')?.value.trim() || '';
        adminState.activeLetterheadDraft.address_line = document.getElementById('lhAddressLine')?.value.trim() || '';
        adminState.activeLetterheadDraft.show_logo = document.getElementById('lhShowLogo')?.checked ? 1 : 0;
        adminState.activeLetterheadDraft.watermark_text = document.getElementById('lhWatermarkText')?.value.trim() || '';
        adminState.activeLetterheadDraft.show_watermark = document.getElementById('lhShowWatermark')?.checked ? 1 : 0;
        adminState.activeLetterheadDraft.font_size_pt = Number(document.getElementById('lhFontSize')?.value || 10);
        adminState.activeLetterheadDraft.page_margin_mm = Number(document.getElementById('lhUniformMargin')?.value || 12);
        adminState.activeLetterheadDraft.margin_top_mm = Number(document.getElementById('lhMarginTop')?.value || adminState.activeLetterheadDraft.page_margin_mm);
        adminState.activeLetterheadDraft.margin_right_mm = Number(document.getElementById('lhMarginRight')?.value || adminState.activeLetterheadDraft.page_margin_mm);
        adminState.activeLetterheadDraft.margin_bottom_mm = Number(document.getElementById('lhMarginBottom')?.value || adminState.activeLetterheadDraft.page_margin_mm);
        adminState.activeLetterheadDraft.margin_left_mm = Number(document.getElementById('lhMarginLeft')?.value || adminState.activeLetterheadDraft.page_margin_mm);
        adminState.activeLetterheadDraft.show_outline_border = document.getElementById('lhShowOutlineBorder')?.checked ? 1 : 0;
        adminState.activeLetterheadDraft.outline_border_style = document.getElementById('lhOutlineBorderStyle')?.value || 'solid';
        adminState.activeLetterheadDraft.outline_border_width_px = Number(document.getElementById('lhOutlineBorderWidth')?.value || 1.2);
        adminState.activeLetterheadDraft.outline_inner_padding_mm = Number(document.getElementById('lhOutlineInnerPadding')?.value || 6);
        adminState.activeLetterheadDraft.footer_note = document.getElementById('lhFooterNote')?.value.trim() || '';
        adminState.activeLetterheadDraft.show_page_numbers = document.getElementById('lhShowPageNumbers')?.checked ? 1 : 0;
      }

      // Sync Template from DOM
      const headingEl = document.getElementById('tplReportHeading');
      if (headingEl && adminState.activeTemplateDraft) {
        adminState.activeTemplateDraft.report_heading = headingEl.value.trim();
        adminState.activeTemplateDraft.page_orientation = document.getElementById('tplPageOrientation')?.value || 'portrait';
        adminState.activeTemplateDraft.show_provisional_banner = document.getElementById('tplShowProvisional')?.checked ? 1 : 0;

        const checkedMetas = [];
        document.querySelectorAll('[data-meta-key]').forEach(cb => {
          if (cb.checked) checkedMetas.push(cb.dataset.metaKey);
        });
        adminState.activeTemplateDraft.metadata_fields = checkedMetas;

        // Sync display options
        if (!adminState.activeTemplateDraft.display_options) adminState.activeTemplateDraft.display_options = {};
        const cellFmt = document.getElementById('tplDailyCellFormat');
        if (cellFmt) adminState.activeTemplateDraft.display_options.daily_cell_format = cellFmt.value;
        const maxHdr = document.getElementById('tplShowMaxMarksHeader');
        if (maxHdr) adminState.activeTemplateDraft.display_options.show_max_marks_in_header = maxHdr.checked;
        const bestTwo = document.getElementById('tplHighlightBestTwo');
        if (bestTwo) adminState.activeTemplateDraft.display_options.highlight_best_two = bestTwo.checked;

        // Sync column labels & enabled states
        if (Array.isArray(adminState.activeTemplateDraft.columns)) {
          adminState.activeTemplateDraft.columns.forEach((col, idx) => {
            const cb = document.querySelector(`[data-col-enable="${idx}"]`);
            const lblInput = document.querySelector(`[data-col-label="${idx}"]`);
            if (cb) col.enabled = cb.checked;
            if (lblInput) col.label = lblInput.value.trim();
          });
        }

        // Sync signature labels & enabled states
        if (Array.isArray(adminState.activeTemplateDraft.signatures)) {
          adminState.activeTemplateDraft.signatures.forEach((sig, idx) => {
            const cb = document.querySelector(`[data-sig-enable="${idx}"]`);
            const lblInput = document.querySelector(`[data-sig-label="${idx}"]`);
            if (cb) sig.enabled = cb.checked;
            if (lblInput) sig.label = lblInput.value.trim();
          });
        }
      }
    }

    function updateLivePreview() {
      syncDomToDrafts();
      const previewFrame = document.getElementById('adminLivePreviewFrame');
      if (previewFrame && window.IETPrintEngine?.generatePrintHtml) {
        const sample = SAMPLE_REPORT_DATA[adminState.selectedReportType] || { metadata: {}, rows: [] };
        const html = window.IETPrintEngine.generatePrintHtml(adminState.activeLetterheadDraft, adminState.activeTemplateDraft, sample);
        previewFrame.srcdoc = html;
      }
    }

    // Attach real-time input listeners to update live preview instantly
    [
      'lhInstitutionName', 'lhSubtitle', 'lhAddressLine', 'lhWatermarkText', 'lhShowLogo', 'lhShowWatermark',
      'lhFontSize', 'lhUniformMargin', 'lhMarginTop', 'lhMarginRight', 'lhMarginBottom', 'lhMarginLeft',
      'lhShowOutlineBorder', 'lhOutlineBorderStyle', 'lhOutlineBorderWidth', 'lhOutlineInnerPadding',
      'lhFooterNote', 'lhShowPageNumbers', 'tplReportHeading', 'tplPageOrientation', 'tplShowProvisional',
      'tplDailyCellFormat', 'tplShowMaxMarksHeader', 'tplHighlightBestTwo'
    ].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updateLivePreview);
        el.addEventListener('change', updateLivePreview);
      }
    });

    // When uniform margin changes, sync all four individual sides
    const uniformInput = document.getElementById('lhUniformMargin');
    if (uniformInput) {
      uniformInput.addEventListener('input', () => {
        const v = uniformInput.value;
        ['lhMarginTop', 'lhMarginRight', 'lhMarginBottom', 'lhMarginLeft'].forEach(id => {
          const s = document.getElementById(id);
          if (s) s.value = v;
        });
        updateLivePreview();
      });
    }

    document.querySelectorAll('[data-meta-key], [data-col-enable], [data-col-label], [data-sig-enable], [data-sig-label]').forEach(el => {
      el.addEventListener('input', updateLivePreview);
      el.addEventListener('change', updateLivePreview);
    });

    // Save Letterhead
    const btnSaveLh = document.getElementById('btnSaveLetterhead');
    if (btnSaveLh) {
      btnSaveLh.onclick = async () => {
        syncDomToDrafts();
        btnSaveLh.disabled = true;
        try {
          const body = {
            institution_name: adminState.activeLetterheadDraft.institution_name,
            subtitle: adminState.activeLetterheadDraft.subtitle,
            address_line: adminState.activeLetterheadDraft.address_line,
            logo_data_url: adminState.activeLetterheadDraft.logo_data_url,
            show_logo: adminState.activeLetterheadDraft.show_logo,
            watermark_text: adminState.activeLetterheadDraft.watermark_text,
            show_watermark: adminState.activeLetterheadDraft.show_watermark,
            font_size_pt: adminState.activeLetterheadDraft.font_size_pt,
            page_margin_mm: adminState.activeLetterheadDraft.page_margin_mm,
            margin_top_mm: adminState.activeLetterheadDraft.margin_top_mm,
            margin_right_mm: adminState.activeLetterheadDraft.margin_right_mm,
            margin_bottom_mm: adminState.activeLetterheadDraft.margin_bottom_mm,
            margin_left_mm: adminState.activeLetterheadDraft.margin_left_mm,
            show_outline_border: adminState.activeLetterheadDraft.show_outline_border,
            outline_border_style: adminState.activeLetterheadDraft.outline_border_style,
            outline_border_width_px: adminState.activeLetterheadDraft.outline_border_width_px,
            outline_inner_padding_mm: adminState.activeLetterheadDraft.outline_inner_padding_mm,
            footer_note: adminState.activeLetterheadDraft.footer_note,
            show_page_numbers: adminState.activeLetterheadDraft.show_page_numbers
          };
          const res = await api('/api/admin/print-templates/letterhead', {
            method: 'PUT',
            body: JSON.stringify(body)
          });
          adminState.printSettings.letterhead = res.letterhead;
          adminState.activeLetterheadDraft = JSON.parse(JSON.stringify(res.letterhead));
          window.IETPrintEngine?.clearPrintTemplateCache?.();
          toast('Letterhead and page setup updated successfully.');
          ctx.render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          btnSaveLh.disabled = false;
        }
      };
    }

    // Logo Upload & Remove
    const logoInput = document.getElementById('lhLogoFileInput');
    if (logoInput) {
      logoInput.onchange = e => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 512000) {
          return toast('Logo image file must not exceed 500 KB.', true);
        }
        const reader = new FileReader();
        reader.onload = evt => {
          syncDomToDrafts();
          adminState.activeLetterheadDraft.logo_data_url = evt.target.result;
          adminState.activeLetterheadDraft.show_logo = 1;
          ctx.render();
        };
        reader.readAsDataURL(file);
      };
    }

    const removeLogoBtn = document.getElementById('lhRemoveLogoBtn');
    if (removeLogoBtn) {
      removeLogoBtn.onclick = () => {
        syncDomToDrafts();
        adminState.activeLetterheadDraft.logo_data_url = null;
        ctx.render();
      };
    }

    // Column Reordering & Actions
    document.querySelectorAll('[data-col-up]').forEach(btn => {
      btn.onclick = () => {
        syncDomToDrafts();
        const idx = Number(btn.dataset.colUp);
        if (idx > 0 && adminState.activeTemplateDraft?.columns) {
          const cols = adminState.activeTemplateDraft.columns;
          const temp = cols[idx];
          cols[idx] = cols[idx - 1];
          cols[idx - 1] = temp;
          ctx.render();
        }
      };
    });

    document.querySelectorAll('[data-col-down]').forEach(btn => {
      btn.onclick = () => {
        syncDomToDrafts();
        const idx = Number(btn.dataset.colDown);
        if (adminState.activeTemplateDraft?.columns && idx < adminState.activeTemplateDraft.columns.length - 1) {
          const cols = adminState.activeTemplateDraft.columns;
          const temp = cols[idx];
          cols[idx] = cols[idx + 1];
          cols[idx + 1] = temp;
          ctx.render();
        }
      };
    });

    // Save Template
    const btnSaveTpl = document.getElementById('btnSaveReportTemplate');
    if (btnSaveTpl) {
      btnSaveTpl.onclick = async () => {
        syncDomToDrafts();
        const tpl = adminState.activeTemplateDraft;
        if (!tpl) return;

        const enabledCols = (tpl.columns || []).filter(c => c.enabled);
        if (enabledCols.length === 0) {
          return toast('At least one column must be enabled for this report.', true);
        }

        btnSaveTpl.disabled = true;
        try {
          const body = {
            report_heading: tpl.report_heading,
            page_orientation: tpl.page_orientation,
            metadata_fields: tpl.metadata_fields,
            columns: tpl.columns,
            signatures: tpl.signatures,
            display_options: tpl.display_options || {},
            show_provisional_banner: tpl.show_provisional_banner
          };
          const res = await api(`/api/admin/print-templates/${adminState.selectedReportType}`, {
            method: 'PUT',
            body: JSON.stringify(body)
          });
          const existingIdx = (adminState.printSettings.templates || []).findIndex(x => x.report_type === adminState.selectedReportType);
          if (existingIdx !== -1) {
            adminState.printSettings.templates[existingIdx] = res.template;
          }
          adminState.activeTemplateDraft = JSON.parse(JSON.stringify(res.template));
          window.IETPrintEngine?.clearPrintTemplateCache?.();
          toast('Report template saved successfully.');
          ctx.render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          btnSaveTpl.disabled = false;
        }
      };
    }

    // Reset Template
    const btnResetTpl = document.getElementById('btnResetReportTemplate');
    if (btnResetTpl) {
      btnResetTpl.onclick = async () => {
        if (!confirm(`Reset template for "${adminState.selectedReportType}" to the official institutional default?`)) return;
        btnResetTpl.disabled = true;
        try {
          const res = await api(`/api/admin/print-templates/${adminState.selectedReportType}/reset`, {
            method: 'POST',
            body: '{}'
          });
          const existingIdx = (adminState.printSettings.templates || []).findIndex(x => x.report_type === adminState.selectedReportType);
          if (existingIdx !== -1) {
            adminState.printSettings.templates[existingIdx] = res.template;
          }
          adminState.activeTemplateDraft = JSON.parse(JSON.stringify(res.template));
          window.IETPrintEngine?.clearPrintTemplateCache?.();
          toast('Report template reset to system default.');
          ctx.render();
        } catch (e) {
          toast(e.message, true);
        } finally {
          btnResetTpl.disabled = false;
        }
      };
    }

    // Test Print Preview Button
    const btnTestPreview = document.getElementById('btnTestPrintPreview');
    if (btnTestPreview) {
      btnTestPreview.onclick = () => {
        syncDomToDrafts();
        const sample = SAMPLE_REPORT_DATA[adminState.selectedReportType] || { metadata: {}, rows: [] };
        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview(adminState.selectedReportType, sample);
        } else {
          toast('Print engine is loading…', true);
        }
      };
    }

    // Orientation change listener for live preview update
    const selOrientation = document.getElementById('tplPageOrientation');
    if (selOrientation) {
      selOrientation.onchange = () => {
        if (adminState.activeTemplateDraft) {
          adminState.activeTemplateDraft.page_orientation = selOrientation.value;
          updateLivePreview();
        }
      };
    }
    // 9. Security Actions
    document.querySelectorAll('[data-revoke-session]').forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.revokeSession);
        if (!confirm('Revoke this session immediately? The user will be signed out.')) return;
        try {
          await api(`/api/admin/security/sessions/${id}/revoke`, { method: 'POST', body: '{}' });
          toast('Session revoked.');
          await reloadState();
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.getElementById('btnRevokeAllOtherSessions')?.addEventListener('click', async () => {
      if (!confirm('Revoke all other active sessions across the institution? Only your current session will remain active.')) return;
      try {
        await api('/api/admin/security/sessions/revoke-all', { method: 'POST', body: '{}' });
        toast('All other sessions revoked.');
        await reloadState();
      } catch (e) {
        toast(e.message, true);
      }
    });

    const passForm = document.getElementById('adminPasswordForm');
    if (passForm) {
      passForm.onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(passForm);
        const cur = fd.get('currentPassword'), nw = fd.get('newPassword'), conf = fd.get('confirmPassword');
        if (nw !== conf) return toast('New password and confirmation do not match.', true);
        try {
          await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword: cur, newPassword: nw }) });
          toast('Password changed successfully.');
          passForm.reset();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }
  }

  // -------------------------------------------------------------
  // MODAL SHEETS IMPLEMENTATION
  // -------------------------------------------------------------

  // Modal: Recruit / Appoint Principal
  function openRecruitPrincipalModal() {
    const s = S();
    const staffList = (s.allAccounts || []).filter(u => (u.roles || '').includes('FACULTY') || (u.roles || '').includes('DEPARTMENT_HEAD'));

    const html = `
      <form class="form" id="appointPrincipalForm">
        <div class="segmented-control" style="margin-bottom:12px">
          <a href="#" class="active" id="tabRecruitNew">Recruit New Principal</a>
          <a href="#" id="tabAppointExisting">Appoint Existing Staff</a>
        </div>

        <input type="hidden" name="recruitType" id="recruitTypeVal" value="NEW">

        <div id="recruitNewFields">
          <div class="form two">
            <div class="field">
              <label for="princName">Full Legal Name *</label>
              <input id="princName" name="name" required minlength="3" placeholder="Dr. Sarah Johnson">
            </div>
            <div class="field">
              <label for="princUser">Username *</label>
              <input id="princUser" name="username" required minlength="3" autocomplete="off" placeholder="principal_sarah">
            </div>
          </div>
          <div class="form two">
            <div class="field">
              <label for="princEmail">Email (Optional)</label>
              <input id="princEmail" name="email" type="email" placeholder="ietprincipal@uoc.ac.in">
            </div>
            <div class="field">
              <label for="princEmp">Employee Number *</label>
              <input id="princEmp" name="employeeNo" required placeholder="EMP-PRIN-01">
            </div>
          </div>
          <p class="helper" style="margin-top:10px">Default password is automatically set to: <code>password</code></p>
        </div>

        <div id="appointExistingFields" style="display:none">
          <div class="field">
            <label for="princExistingUser">Select Active Staff Member *</label>
            <select id="princExistingUser" name="existingUserId">
              ${staffList.map(st => `<option value="${st.id}">${esc(st.display_name)} (${esc(st.username || 'user')} · ${esc(st.department_name || 'Staff')})</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="princNotes">Appointment Notes / Reference</label>
          <input id="princNotes" name="notes" placeholder="Order No. GA/2026/89 appointed via Syndicate Selection">
        </div>

        <button class="btn" type="submit" style="margin-top:8px">Confirm Principal Appointment</button>
      </form>
    `;

    const dialog = showSheetModal('recruitPrincipalSheet', 'Appoint College Principal', 'Executive appointment relieves any existing Principal and grants institution-wide governance.', html);

    const tabNew = dialog.querySelector('#tabRecruitNew');
    const tabExt = dialog.querySelector('#tabAppointExisting');
    const rType = dialog.querySelector('#recruitTypeVal');
    const newF = dialog.querySelector('#recruitNewFields');
    const extF = dialog.querySelector('#appointExistingFields');
    const nameIn = dialog.querySelector('#princName');
    const userIn = dialog.querySelector('#princUser');
    const empIn = dialog.querySelector('#princEmp');

    tabNew.onclick = e => {
      e.preventDefault();
      tabNew.classList.add('active');
      tabExt.classList.remove('active');
      rType.value = 'NEW';
      newF.style.display = 'block';
      extF.style.display = 'none';
      nameIn.required = true;
      userIn.required = true;
      empIn.required = true;
    };

    tabExt.onclick = e => {
      e.preventDefault();
      tabExt.classList.add('active');
      tabNew.classList.remove('active');
      rType.value = 'EXISTING';
      newF.style.display = 'none';
      extF.style.display = 'block';
      nameIn.required = false;
      userIn.required = false;
      empIn.required = false;
    };

    dialog.querySelector('#appointPrincipalForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = Object.fromEntries(fd.entries());
      try {
        const res = await api('/api/admin/principal/appoint', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        if (res.oneTime) {
          showOneTimeCredsModal('Principal Recruited Successfully', res.username, res.temporaryPassword);
        } else {
          toast('Principal appointed successfully.');
        }
        await reloadState();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Create Scheme
  function openCreateSchemeModal() {
    const html = `
      <form class="form" id="createSchemeForm">
        <div class="form two">
          <div class="field">
            <label for="scCode">Scheme Code * (e.g. 2024 or SCHEME-2024)</label>
            <input id="scCode" name="code" required maxlength="20" placeholder="2024" pattern="^[A-Za-z0-9-_ ]{2,20}$">
          </div>
          <div class="field">
            <label for="scName">Scheme Name *</label>
            <input id="scName" name="name" required minlength="3" placeholder="2024 Scheme B.Tech">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="scSem">Total Semesters</label>
            <input id="scSem" name="totalSemesters" type="number" min="1" max="16" value="8" required>
          </div>
          <div class="field">
            <label for="scDur">Max Duration (Years)</label>
            <input id="scDur" name="maxDurationYears" type="number" min="1" max="12" value="6" required>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="scCred">Total Academic Credits</label>
            <input id="scCred" name="totalCredits" type="number" min="1" max="500" step="0.5" value="173" required>
          </div>
          <div class="field">
            <label for="scActCred">Activity Credits</label>
            <input id="scActCred" name="activityCredits" type="number" min="0" max="10" step="0.5" value="1" required>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="scRegPts">Activity Points (Regular)</label>
            <input id="scRegPts" name="activityPointsRegular" type="number" min="0" max="500" value="100" required>
          </div>
          <div class="field">
            <label for="scLatPts">Activity Points (Lateral Entry)</label>
            <input id="scLatPts" name="activityPointsLateral" type="number" min="0" max="500" value="75" required>
          </div>
        </div>
        <div class="field">
          <label for="scStatus">Initial Status</label>
          <select id="scStatus" name="status">
            <option value="ACTIVE" selected>ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Create Master Scheme</button>
      </form>
    `;

    const dialog = showSheetModal('createSchemeSheet', 'Create Master Academic Scheme', 'Define degree duration, graduation credit totals, and activity point requirements.', html);

    dialog.querySelector('#createSchemeForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = Object.fromEntries(fd.entries());
      try {
        await api('/api/admin/academic-schemes', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Scheme created successfully.');
        await reloadState();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Create Department
  function openCreateDeptModal() {
    const s = S();
    const hasGen = (s.departments || []).some(d => d.is_general === 1 || d.department_type === 'GENERAL' || d.code === 'EN');
    const academicBranches = (s.departments || []).filter(d => (d.department_type === 'ACADEMIC_BRANCH' || d.is_general === 0) && d.code !== 'EN' && d.status === 'ACTIVE');

    const html = `
      <form class="form" id="createDeptForm">
        <div class="field">
          <label for="deptName">Department Name *</label>
          <input id="deptName" name="name" required minlength="2" maxlength="120" placeholder="Information Technology">
        </div>
        <div class="field">
          <label for="deptCode">Department Code * (e.g. IT, CS, ME)</label>
          <input id="deptCode" name="code" required minlength="2" maxlength="20" placeholder="IT" style="text-transform:uppercase">
        </div>
        <div class="field">
          <label>Department Type *</label>
          <div style="display:grid;gap:8px;margin-top:4px">
            <label class="helper" style="display:flex;align-items:center;gap:8px;cursor:pointer">
              <input type="radio" name="departmentType" value="ACADEMIC_BRANCH" checked>
              <span><strong>Academic Branch:</strong> Student-admitting branch with S1–S8 semesters (e.g. CS, EC, ME).</span>
            </label>
            <label class="helper" style="display:flex;align-items:center;gap:8px;cursor:pointer;${hasGen ? 'opacity:0.5;pointer-events:none' : ''}">
              <input type="radio" name="departmentType" value="GENERAL" ${hasGen ? 'disabled' : ''}>
              <span><strong>General / Supporting:</strong> Non-student department whose faculty teach foundation subjects (${hasGen ? 'Already configured as EN' : 'Only one supported'}).</span>
            </label>
          </div>
        </div>
        <div class="field" id="supportingDeptGroup">
          <label>Supporting Departments (Optional for Interdisciplinary Branches)</label>
          <p class="helper">Select parent branches if this is a combined programme (e.g. ECS links EC and CS to allot faculty and tutors from both).</p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">
            ${academicBranches.length ? academicBranches.map(b => `
              <label class="tag-checkbox" style="display:inline-flex;align-items:center;gap:6px;background:var(--card-subtle);padding:6px 12px;border-radius:16px;border:1px solid var(--border);cursor:pointer;font-size:13px">
                <input type="checkbox" name="supportingDeptId" value="${b.id}">
                <span><strong>${esc(b.code)}</strong> — ${esc(b.name)}</span>
              </label>
            `).join('') : '<span class="helper">No other active branches available to link.</span>'}
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Create Department</button>
      </form>
    `;

    const dialog = showSheetModal('createDeptSheet', 'Create Department', 'Add an Academic Branch or General Supporting Department.', html);

    dialog.querySelector('#createDeptForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = Object.fromEntries(fd.entries());
      const selectedSupporting = Array.from(dialog.querySelectorAll('input[name="supportingDeptId"]:checked')).map(cb => Number(cb.value));
      if (body.departmentType === 'ACADEMIC_BRANCH' && selectedSupporting.length) {
        body.supportingDepartmentIds = selectedSupporting;
      }
      delete body.supportingDeptId;
      try {
        await api('/api/admin/departments', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Department created successfully.');
        await reloadState();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Edit Academic Scheme
  function openEditSchemeModal(schemeId) {
    const s = S();
    const sc = (s.academicSchemes || []).find(x => x.id === schemeId);
    if (!sc) return;

    const html = `
      <form class="form" id="formEditScheme" style="display:flex;flex-direction:column;gap:14px">
        <div class="form two">
          <div class="field">
            <label for="editSchemeCode">Scheme Code *</label>
            <input id="editSchemeCode" name="code" value="${esc(sc.code)}" required placeholder="e.g. 2024 or SCHEME-2024">
            <small class="helper">Alphanumeric identifier used across university regulations.</small>
          </div>
          <div class="field">
            <label for="editSchemeName">Scheme Name *</label>
            <input id="editSchemeName" name="name" value="${esc(sc.name)}" required placeholder="e.g. BTech 2024 Regulations">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editSchemeSemesters">Total Semesters</label>
            <input id="editSchemeSemesters" name="totalSemesters" type="number" min="1" max="16" value="${sc.total_semesters || 8}" required>
          </div>
          <div class="field">
            <label for="editSchemeDuration">Max Duration (Years)</label>
            <input id="editSchemeDuration" name="maxDurationYears" type="number" min="1" max="12" value="${sc.max_duration_years || 6}" required>
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editSchemeCredits">Total Credits Required for Degree</label>
            <input id="editSchemeCredits" name="totalCredits" type="number" min="1" max="500" step="0.5" value="${sc.total_credits || 173}" required>
          </div>
          <div class="field">
            <label for="editSchemeStatus">Lifecycle Status</label>
            <select id="editSchemeStatus" name="status">
              <option value="ACTIVE" ${sc.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
              <option value="INACTIVE" ${sc.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option>
            </select>
          </div>
        </div>

        <div class="form two" style="grid-template-columns:repeat(3,1fr);gap:10px">
          <div class="field">
            <label for="editSchemeActReg">Activity Points (Regular)</label>
            <input id="editSchemeActReg" name="activityPointsRegular" type="number" min="0" max="500" value="${sc.activity_points_regular || 100}">
          </div>
          <div class="field">
            <label for="editSchemeActLat">Activity Points (Lateral)</label>
            <input id="editSchemeActLat" name="activityPointsLateral" type="number" min="0" max="500" value="${sc.activity_points_lateral || 75}">
          </div>
          <div class="field">
            <label for="editSchemeActCredits">Activity Credits</label>
            <input id="editSchemeActCredits" name="activityCredits" type="number" min="0" max="10" value="${sc.activity_credits || 1}">
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:12px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitEditScheme">Save Scheme Changes</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('editSchemeSheet', `Edit Scheme ${esc(sc.code)}`, 'Modify scheme regulation parameters, duration, or active status.', html);
    dialog.querySelector('#formEditScheme').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        code: fd.get('code'),
        name: fd.get('name'),
        totalSemesters: Number(fd.get('totalSemesters')),
        maxDurationYears: Number(fd.get('maxDurationYears')),
        totalCredits: Number(fd.get('totalCredits')),
        activityPointsRegular: Number(fd.get('activityPointsRegular')),
        activityPointsLateral: Number(fd.get('activityPointsLateral')),
        activityCredits: Number(fd.get('activityCredits')),
        status: fd.get('status')
      };
      const btn = dialog.querySelector('#btnSubmitEditScheme');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      try {
        await api(`/api/admin/academic-schemes/${schemeId}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Scheme updated successfully.');
        dialog.close();
        await reloadState();
      } catch (err) {
        toast(err.message, true);
        if (btn) { btn.disabled = false; btn.textContent = 'Save Scheme Changes'; }
      }
    };
  }

  // Modal: Edit Department
  function openEditDeptModal(deptId) {
    const s = S();
    const d = (s.departments || []).find(x => x.id === deptId);
    if (!d) return;

    const isGen = d.is_general === 1 || d.department_type === 'GENERAL' || d.code === 'EN';
    const otherBranches = (s.departments || []).filter(x => x.id !== deptId && (x.department_type === 'ACADEMIC_BRANCH' || x.is_general === 0) && x.code !== 'EN' && x.status === 'ACTIVE');
    const linkedSupportingIds = d.supporting_department_ids || (d.supporting_departments || []).map(x => x.id);

    const html = `
      <form class="form" id="formEditDept" style="display:flex;flex-direction:column;gap:14px">
        <div class="form two">
          <div class="field">
            <label for="editDeptCode">Department Code *</label>
            <input id="editDeptCode" name="code" value="${esc(d.code)}" required placeholder="e.g. CS, EC, ME">
          </div>
          <div class="field">
            <label for="editDeptName">Department Name *</label>
            <input id="editDeptName" name="name" value="${esc(d.name)}" required placeholder="e.g. Computer Science and Engineering">
          </div>
        </div>

        <div class="field">
          <label for="editDeptType">Department Classification</label>
          <select id="editDeptType" name="departmentType" ${isGen ? 'disabled' : ''}>
            <option value="ACADEMIC_BRANCH" ${!isGen ? 'selected' : ''}>Academic Branch (Admits students, S1–S8 classes)</option>
            <option value="GENERAL" ${isGen ? 'selected' : ''}>General / Supporting (Common 1st-year & humanities courses)</option>
          </select>
          ${isGen ? '<small class="helper" style="color:var(--blue)">The General Supporting Department is system-protected and classification cannot be changed.</small>' : ''}
        </div>

        ${!isGen ? `
          <div class="field" id="editSupportingDeptGroup">
            <label>Supporting Departments (Optional for Interdisciplinary Branches)</label>
            <p class="helper">Select parent branches if this combined branch draws faculty or tutors from other departments (e.g. EC and CS for ECS).</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">
              ${otherBranches.length ? otherBranches.map(b => {
      const checked = linkedSupportingIds.includes(b.id) ? 'checked' : '';
      return `
                  <label class="tag-checkbox" style="display:inline-flex;align-items:center;gap:6px;background:var(--card-subtle);padding:6px 12px;border-radius:16px;border:1px solid var(--border);cursor:pointer;font-size:13px">
                    <input type="checkbox" name="editSupportingDeptId" value="${b.id}" ${checked}>
                    <span><strong>${esc(b.code)}</strong> — ${esc(b.name)}</span>
                  </label>
                `;
    }).join('') : '<span class="helper">No other active branches available to link.</span>'}
            </div>
          </div>
        ` : ''}

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:12px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitEditDept">Save Department Changes</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('editDeptSheet', `Edit Department ${esc(d.code)}`, 'Update department name, code, or academic branch designation.', html);
    dialog.querySelector('#formEditDept').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        code: fd.get('code'),
        name: fd.get('name'),
        departmentType: isGen ? 'GENERAL' : fd.get('departmentType')
      };
      if (!isGen) {
        payload.supportingDepartmentIds = Array.from(dialog.querySelectorAll('input[name="editSupportingDeptId"]:checked')).map(cb => Number(cb.value));
      }
      const btn = dialog.querySelector('#btnSubmitEditDept');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      try {
        await api(`/api/admin/departments/${deptId}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Department updated successfully.');
        dialog.close();
        await reloadState();
      } catch (err) {
        toast(err.message, true);
        if (btn) { btn.disabled = false; btn.textContent = 'Save Department Changes'; }
      }
    };
  }

  // Modal: Generate First-Year Academic Year (S1)
  function openGenerateBatchModal() {
    const data = adminState.academicBatches || {};
    const schemes = data.schemes || [];
    const depts = data.departments || [];
    const currentYear = new Date().getFullYear();
    const defaultAy = `${currentYear}–${currentYear + 1}`;

    const html = `
      <form id="formGenerateBatch" class="form" style="display:flex;flex-direction:column;gap:16px">
        <div class="field">
          <label>Academic Scheme <span style="color:var(--bad)">*</span></label>
          <select name="schemeId" required>
            ${schemes.map(s => `<option value="${s.id}">${esc(s.code)} · ${esc(s.name)}</option>`).join('')}
          </select>
        </div>

        <div style="background:var(--bg-subtle, rgba(0,0,0,0.03));border:1px solid var(--line-muted);border-radius:12px;padding:12px 14px">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:600">
            <input type="checkbox" id="checkForAllBranches" name="forAllBranches" value="true">
            <span>Generate S1 Batches for All Academic Branches in Bulk</span>
          </label>
          <small class="helper" style="display:block;margin-top:4px">
            Simultaneously creates S1 admission cohorts across all 6 Academic Branches (${depts.map(d => d.code).join(', ')}). Excludes General Department (EN).
          </small>
        </div>

        <div class="field" id="singleBranchField">
          <label>Academic Branch Department <span style="color:var(--bad)">*</span></label>
          <select name="departmentId" id="selectBranchDept" required>
            ${depts.map(d => `<option value="${d.id}">${esc(d.code)} · ${esc(d.name)}</option>`).join('')}
          </select>
          <small class="helper">
            Note: General Department (EN) does not admit first-year cohorts and is strictly excluded.
          </small>
        </div>

        <div class="form two">
          <div class="field">
            <label>Admission Academic Year <span style="color:var(--bad)">*</span></label>
            <input name="admissionAcademicYear" value="${defaultAy}" required pattern="^\\d{4}[-–]\\d{2,4}$" placeholder="2026–2027">
            <small class="helper">Format: YYYY–YYYY (e.g. 2026–2027)</small>
          </div>
          <div class="field">
            <label>Section Code <span style="color:var(--bad)">*</span></label>
            <input name="section" value="A" maxlength="4" required placeholder="A">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label>Starting Semester (System Policy Locked)</label>
            <input value="Semester 1 (S1 — First-Year Admission)" disabled readonly style="background:var(--bg-subtle, rgba(0,0,0,0.05));cursor:not-allowed">
            <input type="hidden" name="startingSemester" value="1">
            <small class="helper">Admin initializes S1 admission cohorts only. Subsequent semesters are advanced by Class Tutor.</small>
          </div>
          <div class="field">
            <label>Session Start Date</label>
            <input name="startDate" type="date" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>

        <div class="form two" id="customBatchDetails">
          <div class="field">
            <label>Batch Code (Optional override)</label>
            <input name="batchCode" placeholder="Auto-generated: e.g. CS-2026">
          </div>
          <div class="field">
            <label>Batch Name (Optional override)</label>
            <input name="batchName" placeholder="Auto-generated: e.g. CS 2026 Batch">
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:12px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitGenerateBatch">Generate S1 Academic Year Batch</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('generateBatchSheet', 'Generate First-Year Academic Year (S1)', 'Initialize an admission cohort under an Active Scheme for Academic Branches.', html);

    const checkBulk = dialog.querySelector('#checkForAllBranches');
    const singleField = dialog.querySelector('#singleBranchField');
    const customDetails = dialog.querySelector('#customBatchDetails');
    const deptSelect = dialog.querySelector('#selectBranchDept');

    checkBulk?.addEventListener('change', () => {
      if (checkBulk.checked) {
        singleField.style.display = 'none';
        customDetails.style.display = 'none';
        deptSelect.removeAttribute('required');
      } else {
        singleField.style.display = 'block';
        customDetails.style.display = 'grid';
        deptSelect.setAttribute('required', 'required');
      }
    });

    dialog.querySelector('#formGenerateBatch')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        schemeId: Number(fd.get('schemeId')),
        admissionAcademicYear: fd.get('admissionAcademicYear'),
        section: fd.get('section'),
        startingSemester: 1,
        startDate: fd.get('startDate'),
        forAllBranches: Boolean(checkBulk?.checked)
      };
      if (!checkBulk?.checked) {
        payload.departmentId = Number(fd.get('departmentId'));
        if (fd.get('batchCode')) payload.batchCode = fd.get('batchCode');
        if (fd.get('batchName')) payload.batchName = fd.get('batchName');
      }

      const submitBtn = dialog.querySelector('#btnSubmitGenerateBatch');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Generating...';
      }

      try {
        const res = await api('/api/admin/academic-years/batches', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        dialog.close();
        toast(res.bulk ? `Generated S1 cohorts for ${res.count} Academic Branches!` : `Batch ${res.batchCode} generated successfully!`, 'ok');
        await loadAcademicBatches(true);
      } catch (err) {
        toast(err.message || 'Failed to generate academic batch.', 'bad');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Generate S1 Academic Year Batch';
        }
      }
    });
  }

  // Modal: Edit Academic Batch
  function openEditBatchModal(batchId) {
    const data = adminState.academicBatches || {};
    const b = (data.items || []).find(x => x.id === batchId);
    if (!b) return;

    const html = `
      <form id="formEditBatch" class="form" style="display:flex;flex-direction:column;gap:16px">
        <div class="form two">
          <div class="field">
            <label for="editBatchCode">Batch / Cohort Code *</label>
            <input id="editBatchCode" name="batchCode" value="${esc(b.batch_code)}" required placeholder="e.g. 2024-28-CS-A">
          </div>
          <div class="field">
            <label>Academic Branch</label>
            <input value="${esc(b.department_code)} · ${esc(b.department_name)}" disabled readonly style="background:var(--bg-subtle, rgba(0,0,0,0.05));cursor:not-allowed">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editBatchAy">Admission Academic Year *</label>
            <input id="editBatchAy" name="admissionAcademicYear" value="${esc(b.admission_academic_year)}" required placeholder="YYYY-YY (e.g. 2024-25)">
          </div>
          <div class="field">
            <label for="editBatchSec">Section / Division *</label>
            <input id="editBatchSec" name="section" value="${esc(b.section)}" required placeholder="e.g. A, B, C" maxlength="4">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label>Current Semester (Strictly Read-Only)</label>
            <input value="Semester ${b.current_semester} (S${b.current_semester})" disabled readonly style="background:var(--bg-subtle, rgba(0,0,0,0.05));cursor:not-allowed;font-weight:700">
            <small class="helper">Semester advancement is strictly managed by the Class Tutor in Progression under HoD review.</small>
          </div>
          <div class="field">
            <label for="editBatchName">Batch Name *</label>
            <input id="editBatchName" name="batchName" value="${esc(b.batch_name)}" required minlength="3">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editBatchStartDate">Session Start Date</label>
            <input id="editBatchStartDate" name="startDate" type="date" value="${b.start_date || ''}">
          </div>
          <div class="field">
            <label for="editBatchStatus">Lifecycle Status</label>
            <select id="editBatchStatus" name="status">
              <option value="ACTIVE" ${b.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
              <option value="GRADUATED" ${b.status === 'GRADUATED' ? 'selected' : ''}>GRADUATED</option>
              <option value="INACTIVE" ${b.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option>
            </select>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:12px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitEditBatch">Save Batch Changes</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('editBatchSheet', `Edit Batch ${esc(b.batch_code)}`, 'Update batch code, academic year, section, session dates, or lifecycle status.', html);

    dialog.querySelector('#formEditBatch')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        batchCode: fd.get('batchCode'),
        admissionAcademicYear: fd.get('admissionAcademicYear'),
        section: fd.get('section'),
        batchName: fd.get('batchName'),
        startDate: fd.get('startDate'),
        status: fd.get('status')
      };

      const submitBtn = dialog.querySelector('#btnSubmitEditBatch');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }

      try {
        await api(`/api/admin/academic-years/batches/${b.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        dialog.close();
        toast(`Batch ${payload.batchCode || b.batch_code} updated successfully.`, 'ok');
        await loadAcademicBatches(true);
      } catch (err) {
        toast(err.message || 'Failed to update batch.', 'bad');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Batch Changes';
        }
      }
    });
  }

  // Modal: Add Subject to Semester (Zero Duplication Workspace)
  function openAddSubjectModal() {
    const s = S();
    const cur = adminState.curriculumData || {};
    const genDept = s.generalDept || (s.departments || []).find(d => d.is_general === 1 || d.code === 'EN');
    const allDepts = s.departments || [];
    const targetBranch = cur.department || allDepts.find(d => d.id === adminState.selectedDepartmentId);
    const targetScheme = cur.scheme || (s.academicSchemes || []).find(x => x.id === adminState.selectedSchemeId);
    const semNo = adminState.selectedSemesterNo;

    const isViewingGen = targetBranch?.id === genDept?.id || targetBranch?.is_general === 1;

    const html = `
      ${isViewingGen ? `
        <div class="card span-12" style="background:rgba(0,113,227,0.06);border:1px solid rgba(0,113,227,0.2);margin-bottom:14px;padding:12px 14px">
          <small class="sub"><strong>Universal Shared General Subject:</strong> Any subject linked or created under General Department (${esc(genDept?.code || 'EN')}) will apply automatically across <strong>all Academic Branches</strong> for Semester ${semNo}.</small>
        </div>
      ` : ''}

      <div class="segmented-control" style="margin-bottom:16px;width:100%">
        <a href="#" class="active" id="tabAddSubLink">Link Existing Subject (Zero Duplication)</a>
        <a href="#" id="tabAddSubCreate">Create New Subject</a>
      </div>

      <!-- MODE 1: LINK EXISTING SUBJECT -->
      <div id="modeLinkExisting">
        <div class="field" style="margin-bottom:14px">
          <label for="linkSearchInput">Search Master Catalog by Code or Title:</label>
          <input type="search" id="linkSearchInput" placeholder="Type EN24, CS24, Mathematics, etc…" autocomplete="off">
          <small class="helper">Search common subjects created once and link them to ${esc(targetBranch?.name)} S${semNo}.</small>
        </div>
        <div id="linkSearchResults" class="list" style="max-height:360px;overflow-y:auto;border:1px solid var(--line-muted);border-radius:12px;padding:8px">
          <p class="helper" style="padding:16px;text-align:center">Start typing to search available subjects…</p>
        </div>
      </div>

      <!-- MODE 2: CREATE NEW SUBJECT -->
      <form class="form" id="createSubjectForm" style="display:none">
        <div class="form two">
          <div class="field">
            <label for="newSubCode">Subject Code * (e.g. EN24 101, CS24 302)</label>
            <input id="newSubCode" name="code" required maxlength="20" placeholder="${isViewingGen ? 'EN24 101' : 'CS24 302'}" style="text-transform:uppercase">
            <div id="autoDeptIndicator" style="display:none;margin-top:4px">
              <span class="badge ok" style="font-size:11px">Auto-matched via ${esc(genDept?.code || 'EN')} prefix → General Dept</span>
            </div>
          </div>
          <div class="field">
            <label for="newSubTitle">Subject Title *</label>
            <input id="newSubTitle" name="name" required minlength="3" maxlength="160" placeholder="Calculus & Linear Algebra">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="newSubDept">Handling Department (Staff Dept) *</label>
            <select id="newSubDept" name="departmentId" required>
              ${allDepts.map(d => `
                <option value="${d.id}" ${(isViewingGen ? d.id === genDept?.id : d.id === targetBranch?.id) ? 'selected' : ''}>
                  ${esc(d.name)} (${esc(d.code)})${d.is_general ? ' [General Dept]' : ''}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="field">
            <label for="newSubCat">Category *</label>
            <select id="newSubCat" name="category" required>
              <option value="BSC" ${isViewingGen ? 'selected' : ''}>BSC — Basic Science Course</option>
              <option value="ESC">ESC — Engineering Science Course</option>
              <option value="HSMC">HSMC — Humanities, Social Sciences & Management</option>
              <option value="PCC" ${!isViewingGen ? 'selected' : ''}>PCC — Professional Core Course</option>
              <option value="PEC">PEC — Professional Elective Course</option>
              <option value="OEC">OEC — Open Elective Course</option>
              <option value="LAB">LAB — Laboratory / Practical Course</option>
              <option value="PROJ">PROJ — Project Work / Internship</option>
              <option value="MC">MC — Mandatory Non-Credit Course</option>
            </select>
          </div>
        </div>

        <!-- L - T - P - C -->
        <div style="background:rgba(255,255,255,0.7);padding:14px;border:1px solid var(--line-muted);border-radius:12px">
        <div style="background:var(--surface-subtle);padding:14px;border:1px solid var(--border-subtle);border-radius:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <label style="font-weight:700;font-size:12px">L - T - P - C Credit Structure</label>
            <span id="weeklyHoursPreview" class="badge">Weekly Hours: 3 hrs/wk</span>
          </div>
          <div class="form two" style="grid-template-columns:repeat(4,1fr);gap:8px">
            <div class="field">
              <label for="newSubL">Lecture (L)</label>
              <input id="newSubL" name="lectureHours" type="number" min="0" max="10" value="3" required>
            </div>
            <div class="field">
              <label for="newSubT">Tutorial (T)</label>
              <input id="newSubT" name="tutorialHours" type="number" min="0" max="10" value="0" required>
            </div>
            <div class="field">
              <label for="newSubP">Practical (P)</label>
              <input id="newSubP" name="practicalHours" type="number" min="0" max="10" value="0" required>
            </div>
            <div class="field">
              <label for="newSubC">Credits (C)</label>
              <input id="newSubC" name="credits" type="number" min="0" max="30" step="0.5" value="3" required>
            </div>
          </div>
        </div>

        <!-- Marks & Presets -->
        <div style="background:rgba(255,255,255,0.7);padding:14px;border:1px solid var(--line-muted);border-radius:12px">
        <div style="background:var(--surface-subtle);padding:14px;border:1px solid var(--border-subtle);border-radius:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <label style="font-weight:700;font-size:12px">Evaluation Marks</label>
            <div class="actions" style="gap:4px">
              <button class="btn secondary small" type="button" id="presetTheoryLab">Theory/Lab (50/100)</button>
              <button class="btn secondary small" type="button" id="presetProject">Project (100/0)</button>
              <button class="btn secondary small" type="button" id="presetViva">Viva (0/100)</button>
            </div>
          </div>
          <div class="form two">
            <div class="field">
              <label for="newSubInt">Internal Max Marks</label>
              <input id="newSubInt" name="internalMaxMarks" type="number" min="0" max="200" value="50" required>
            </div>
            <div class="field">
              <label for="newSubEnd">End-Sem Max Marks</label>
              <input id="newSubEnd" name="endSemMaxMarks" type="number" min="0" max="200" value="100" required>
            </div>
          </div>
        </div>

        <!-- Adaptive Syllabus Editor -->
        <div style="background:rgba(255,255,255,0.7);padding:14px;border:1px solid var(--line-muted);border-radius:12px">
        <div style="background:var(--surface-subtle);padding:14px;border:1px solid var(--border-subtle);border-radius:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
            <label style="font-weight:700;font-size:12px">Syllabus Details</label>
            <div class="segmented-control" style="margin:0">
              <a href="#" class="active" id="sylTabTheory">5 Modules (Theory)</a>
              <a href="#" id="sylTabLab">List of Experiments (Lab)</a>
            </div>
          </div>

          <div id="theorySyllabusEditor">
            ${[1, 2, 3, 4, 5].map(m => `
              <div class="module-row">
                <div class="module-header">Module ${m}</div>
                <div class="field" style="margin-bottom:6px">
                  <input name="modTitle${m}" placeholder="Module ${m} Title (e.g. Linear Algebra & Matrices)">
                </div>
                <div class="field">
                  <textarea name="modContent${m}" rows="2" placeholder="Key topics and contents for Module ${m}…"></textarea>
                </div>
              </div>
            `).join('')}
          </div>

          <div id="labSyllabusEditor" style="display:none">
            <div id="experimentsList">
              <div class="module-row exp-item">
                <div class="module-header">Experiment 1</div>
                <div class="field" style="margin-bottom:6px">
                  <input class="exp-title" placeholder="Experiment title (e.g. Study of Logic Gates)">
                </div>
                <div class="field">
                  <textarea class="exp-desc" rows="2" placeholder="Objective, apparatus, and expected procedure…"></textarea>
                </div>
              </div>
            </div>
            <button class="btn secondary small" type="button" id="btnAddExperiment" style="margin-top:8px">＋ Add Experiment</button>
          </div>
        </div>

        <button class="btn" type="submit" style="margin-top:8px">Create & Link Subject to S${semNo}</button>
      </form>
    `;

    const dialog = showSheetModal('addSubjectSheet', `Add Subject to S${semNo} (${esc(targetBranch?.name)})`, 'Link an already-created subject from the shared catalog, or create a new subject.', html);

    const tabLink = dialog.querySelector('#tabAddSubLink');
    const tabCreate = dialog.querySelector('#tabAddSubCreate');
    const modeLink = dialog.querySelector('#modeLinkExisting');
    const modeCreate = dialog.querySelector('#createSubjectForm');

    tabLink.onclick = e => {
      e.preventDefault();
      tabLink.classList.add('active');
      tabCreate.classList.remove('active');
      modeLink.style.display = 'block';
      modeCreate.style.display = 'none';
    };

    tabCreate.onclick = e => {
      e.preventDefault();
      tabCreate.classList.add('active');
      tabLink.classList.remove('active');
      modeLink.style.display = 'none';
      modeCreate.style.display = 'block';
    };

    // Live search for linking existing subjects
    const searchIn = dialog.querySelector('#linkSearchInput');
    const resultsContainer = dialog.querySelector('#linkSearchResults');

    let searchTimer = null;
    searchIn.oninput = () => {
      clearTimeout(searchTimer);
      const query = searchIn.value.trim();
      if (!query) {
        resultsContainer.innerHTML = '<p class="helper" style="padding:16px;text-align:center">Start typing to search available subjects…</p>';
        return;
      }
      searchTimer = setTimeout(async () => {
        try {
          const res = await api(`/api/admin/subjects/search?q=${encodeURIComponent(query)}`);
          const items = res.subjects || [];
          if (!items.length) {
            resultsContainer.innerHTML = '<p class="helper" style="padding:16px;text-align:center">No subjects found matching that query.</p>';
            return;
          }
          resultsContainer.innerHTML = items.map(sub => `
            <div class="row" style="padding:8px 6px">
              <div class="row-main">
                <div style="display:flex;align-items:center;gap:8px">
                  <strong><code>${esc(sub.code)}</code></strong>
                  <span>${esc(sub.title)}</span>
                  <span class="badge">${esc(sub.category || 'PCC')}</span>
                  ${sub.handling_dept_is_general ? `<span class="badge ok">${esc(sub.handling_dept_code)} · General</span>` : `<span class="badge">${esc(sub.handling_dept_name)}</span>`}
                </div>
                <small>${esc(sub.credits)} Credits · L-T-P: ${sub.lecture_hours}-${sub.tutorial_hours}-${sub.practical_hours} · Marks: ${sub.internal_max_marks}/${sub.end_sem_max_marks}</small>
              </div>
              <button class="btn small" type="button" data-do-link="${sub.id}">Link to S${semNo}</button>
            </div>
          `).join('');

          resultsContainer.querySelectorAll('[data-do-link]').forEach(btn => {
            btn.onclick = async () => {
              const subjectId = Number(btn.dataset.doLink);
              try {
                await api('/api/admin/curriculum/link', {
                  method: 'POST',
                  body: JSON.stringify({
                    schemeId: targetScheme.id,
                    departmentId: targetBranch.id,
                    semesterNo: semNo,
                    subjectId
                  })
                });
                dialog.close();
                toast('Subject linked to curriculum.');
                await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
              } catch (err) {
                toast(err.message, true);
              }
            };
          });
        } catch (e) {
          resultsContainer.innerHTML = `<p class="helper error" style="padding:16px;text-align:center">${esc(e.message)}</p>`;
        }
      }, 200);
    };

    // Auto-department matching via EN / General Dept prefix
    const codeIn = dialog.querySelector('#newSubCode');
    const deptDropdown = dialog.querySelector('#newSubDept');
    const autoBadge = dialog.querySelector('#autoDeptIndicator');
    const genCode = (genDept?.code || 'EN').toUpperCase();

    codeIn.oninput = () => {
      const entered = codeIn.value.trim().toUpperCase();
      if (entered.startsWith(genCode)) {
        if (genDept) {
          deptDropdown.value = String(genDept.id);
          autoBadge.style.display = 'block';
        }
      } else {
        autoBadge.style.display = 'none';
      }
    };

    // Category change toggles LAB syllabus
    const catSel = dialog.querySelector('#newSubCat');
    const sylTabTh = dialog.querySelector('#sylTabTheory');
    const sylTabLb = dialog.querySelector('#sylTabLab');
    const thEditor = dialog.querySelector('#theorySyllabusEditor');
    const lbEditor = dialog.querySelector('#labSyllabusEditor');
    let syllabusKind = 'THEORY';

    catSel.onchange = () => {
      if (catSel.value === 'LAB') {
        syllabusKind = 'LAB';
        sylTabLb.classList.add('active');
        sylTabTh.classList.remove('active');
        thEditor.style.display = 'none';
        lbEditor.style.display = 'block';
      }
    };

    sylTabTh.onclick = e => {
      e.preventDefault();
      syllabusKind = 'THEORY';
      sylTabTh.classList.add('active');
      sylTabLb.classList.remove('active');
      thEditor.style.display = 'block';
      lbEditor.style.display = 'none';
    };

    sylTabLb.onclick = e => {
      e.preventDefault();
      syllabusKind = 'LAB';
      sylTabLb.classList.add('active');
      sylTabTh.classList.remove('active');
      thEditor.style.display = 'none';
      lbEditor.style.display = 'block';
    };

    // Live weekly hours calculation
    const lIn = dialog.querySelector('#newSubL');
    const tIn = dialog.querySelector('#newSubT');
    const pIn = dialog.querySelector('#newSubP');
    const hrsBadge = dialog.querySelector('#weeklyHoursPreview');

    const updateHours = () => {
      const l = Number(lIn.value) || 0;
      const t = Number(tIn.value) || 0;
      const p = Number(pIn.value) || 0;
      hrsBadge.textContent = `Weekly Hours: ${l + t + p} hrs/wk`;
    };
    lIn.oninput = updateHours;
    tIn.oninput = updateHours;
    pIn.oninput = updateHours;

    // Presets
    const intIn = dialog.querySelector('#newSubInt');
    const endIn = dialog.querySelector('#newSubEnd');
    dialog.querySelector('#presetTheoryLab').onclick = () => { intIn.value = '50'; endIn.value = '100'; };
    dialog.querySelector('#presetProject').onclick = () => { intIn.value = '100'; endIn.value = '0'; };
    dialog.querySelector('#presetViva').onclick = () => { intIn.value = '0'; endIn.value = '100'; };

    // Add Experiment button in lab editor
    const expList = dialog.querySelector('#experimentsList');
    dialog.querySelector('#btnAddExperiment').onclick = () => {
      const num = expList.querySelectorAll('.exp-item').length + 1;
      const item = document.createElement('div');
      item.className = 'module-row exp-item';
      item.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
          <div class="module-header">Experiment ${num}</div>
          <button class="btn danger small" type="button" style="padding:2px 8px;font-size:11px" onclick="this.closest('.exp-item').remove()">Remove</button>
        </div>
        <div class="field" style="margin-bottom:6px">
          <input class="exp-title" placeholder="Experiment title…">
        </div>
        <div class="field">
          <textarea class="exp-desc" rows="2" placeholder="Objective, apparatus, procedure…"></textarea>
        </div>
      `;
      expList.append(item);
    };

    // Create & Link Form Submission
    modeCreate.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(modeCreate);

      let syllabusPayload = null;
      if (syllabusKind === 'LAB') {
        const exps = [];
        expList.querySelectorAll('.exp-item').forEach((row, idx) => {
          const t = row.querySelector('.exp-title').value.trim();
          const d = row.querySelector('.exp-desc').value.trim();
          if (t) exps.push({ no: idx + 1, title: t, description: d });
        });
        syllabusPayload = { kind: 'LAB', experiments: exps };
      } else {
        const mods = [];
        for (let i = 1; i <= 5; i++) {
          mods.push({
            moduleNo: i,
            title: fd.get(`modTitle${i}`) || `Module ${i}`,
            content: fd.get(`modContent${i}`) || ''
          });
        }
        syllabusPayload = { kind: 'THEORY', modules: mods };
      }

      const body = {
        code: fd.get('code'),
        title: fd.get('name'),
        departmentId: Number(fd.get('departmentId')),
        category: fd.get('category'),
        lectureHours: Number(fd.get('lectureHours')),
        tutorialHours: Number(fd.get('tutorialHours')),
        practicalHours: Number(fd.get('practicalHours')),
        credits: Number(fd.get('credits')),
        internalMaxMarks: Number(fd.get('internalMaxMarks')),
        endSemMaxMarks: Number(fd.get('endSemMaxMarks')),
        syllabusKind,
        syllabus: syllabusPayload,
        schemeId: targetScheme.id,
        branchDepartmentId: targetBranch.id,
        semesterNo: semNo
      };

      try {
        await api('/api/admin/curriculum/subject', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Subject created and linked to semester.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Add Elective Slot (S6, S7, S8)
  function openAddElectiveSlotModal() {
    const semNo = adminState.selectedSemesterNo;
    const cur = adminState.curriculumData || {};
    const targetBranch = cur.department;
    const targetScheme = cur.scheme;

    const html = `
      <form class="form" id="createElectiveSlotForm">
        <div class="form two">
          <div class="field">
            <label for="slotCode">Slot Code * (e.g. PEC I, PEC II, OEC I)</label>
            <input id="slotCode" name="slotCode" required placeholder="PEC I" style="text-transform:uppercase">
          </div>
          <div class="field">
            <label for="slotTitle">Slot Title *</label>
            <input id="slotTitle" name="title" required placeholder="Professional Elective I">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="slotCat">Category *</label>
            <select id="slotCat" name="category" required>
              <option value="PEC" selected>PEC — Professional Elective</option>
              <option value="OEC">OEC — Open Elective</option>
            </select>
          </div>
          <div class="field">
            <label for="slotCred">Credits (C) * (Counted once in semester total)</label>
            <input id="slotCred" name="credits" type="number" min="0" max="10" step="0.5" value="3" required>
          </div>
        </div>
        <div class="form two" style="grid-template-columns:repeat(3,1fr);gap:8px">
          <div class="field">
            <label for="slotL">Lecture (L)</label>
            <input id="slotL" name="lectureHours" type="number" min="0" max="10" value="3" required>
          </div>
          <div class="field">
            <label for="slotT">Tutorial (T)</label>
            <input id="slotT" name="tutorialHours" type="number" min="0" max="10" value="0" required>
          </div>
          <div class="field">
            <label for="slotP">Practical (P)</label>
            <input id="slotP" name="practicalHours" type="number" min="0" max="10" value="0" required>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="slotInt">Internal Max Marks</label>
            <input id="slotInt" name="internalMaxMarks" type="number" min="0" max="100" value="50" required>
          </div>
          <div class="field">
            <label for="slotEnd">End-Sem Max Marks</label>
            <input id="slotEnd" name="endSemMaxMarks" type="number" min="0" max="100" value="100" required>
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Create Elective Slot in S${semNo}</button>
      </form>
    `;

    const dialog = showSheetModal('addElectiveSlotSheet', `Add Elective Slot (Semester ${semNo})`, 'Define a basket slot. Specific subject choices (A through F) are linked inside the slot.', html);

    dialog.querySelector('#createElectiveSlotForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        schemeId: targetScheme.id,
        departmentId: targetBranch.id,
        semesterNo: semNo,
        slotCode: fd.get('slotCode'),
        title: fd.get('title'),
        category: fd.get('category'),
        credits: Number(fd.get('credits')),
        lectureHours: Number(fd.get('lectureHours')),
        tutorialHours: Number(fd.get('tutorialHours')),
        practicalHours: Number(fd.get('practicalHours')),
        internalMaxMarks: Number(fd.get('internalMaxMarks')),
        endSemMaxMarks: Number(fd.get('endSemMaxMarks'))
      };
      try {
        await api('/api/admin/curriculum/elective-slots', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Elective slot created.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Edit Elective Slot
  function openEditSlotModal(slotId) {
    const cur = adminState.curriculumData || {};
    const slot = (cur.electiveSlots || []).find(es => es.id === slotId);
    if (!slot) return;

    const html = `
      <form class="form" id="editElectiveSlotForm">
        <div class="form two">
          <div class="field">
            <label for="editSlotCode">Slot Code * (e.g. PEC I, PEC II, OEC I)</label>
            <input id="editSlotCode" name="slotCode" value="${esc(slot.slot_code)}" required placeholder="PEC I" style="text-transform:uppercase">
          </div>
          <div class="field">
            <label for="editSlotTitle">Slot Title *</label>
            <input id="editSlotTitle" name="title" value="${esc(slot.title)}" required placeholder="Professional Elective I">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editSlotCat">Category *</label>
            <select id="editSlotCat" name="category" required>
              <option value="PEC" ${slot.category === 'PEC' ? 'selected' : ''}>PEC — Professional Elective</option>
              <option value="OEC" ${slot.category === 'OEC' ? 'selected' : ''}>OEC — Open Elective</option>
            </select>
          </div>
          <div class="field">
            <label for="editSlotCred">Credits (C) * (Counted once in semester total)</label>
            <input id="editSlotCred" name="credits" type="number" min="0" max="10" step="0.5" value="${slot.credits}" required>
          </div>
        </div>
        <div class="form two" style="grid-template-columns:repeat(3,1fr);gap:8px">
          <div class="field">
            <label for="editSlotL">Lecture (L)</label>
            <input id="editSlotL" name="lectureHours" type="number" min="0" max="10" value="${slot.lecture_hours}" required>
          </div>
          <div class="field">
            <label for="editSlotT">Tutorial (T)</label>
            <input id="editSlotT" name="tutorialHours" type="number" min="0" max="10" value="${slot.tutorial_hours}" required>
          </div>
          <div class="field">
            <label for="editSlotP">Practical (P)</label>
            <input id="editSlotP" name="practicalHours" type="number" min="0" max="10" value="${slot.practical_hours}" required>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editSlotInt">Internal Max Marks</label>
            <input id="editSlotInt" name="internalMaxMarks" type="number" min="0" max="100" value="${slot.internal_max_marks}" required>
          </div>
          <div class="field">
            <label for="editSlotEnd">End-Sem Max Marks</label>
            <input id="editSlotEnd" name="endSemMaxMarks" type="number" min="0" max="100" value="${slot.end_sem_max_marks}" required>
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Save Slot Changes</button>
      </form>
    `;

    const dialog = showSheetModal('editElectiveSlotSheet', `Edit Elective Slot ${esc(slot.slot_code)}`, 'Modify slot title, category, credit weight, and contact hours.', html);

    dialog.querySelector('#editElectiveSlotForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        slotCode: fd.get('slotCode'),
        title: fd.get('title'),
        category: fd.get('category'),
        credits: Number(fd.get('credits')),
        lectureHours: Number(fd.get('lectureHours')),
        tutorialHours: Number(fd.get('tutorialHours')),
        practicalHours: Number(fd.get('practicalHours')),
        internalMaxMarks: Number(fd.get('internalMaxMarks')),
        endSemMaxMarks: Number(fd.get('endSemMaxMarks'))
      };
      try {
        await api(`/api/admin/curriculum/elective-slots/${slotId}`, { method: 'PUT', body: JSON.stringify(body) });
        dialog.close();
        toast('Elective slot updated.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Manage Elective Options (A through F)
  function openManageElectiveOptionsModal(slotId) {
    const cur = adminState.curriculumData || {};
    const slot = (cur.electiveSlots || []).find(es => es.id === slotId);
    if (!slot) return;

    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const usedLetters = (slot.options || []).map(o => o.option_letter);
    const availableLetters = letters.filter(l => !usedLetters.includes(l));

    const html = `
      <div style="margin-bottom:16px">
        <h3 style="margin:0 0 6px">${esc(slot.slot_code)} — ${esc(slot.title)}</h3>
        <small class="helper">${slot.credits} Credits · L-T-P: ${slot.lecture_hours}-${slot.tutorial_hours}-${slot.practical_hours}</small>
      </div>

      <div class="card" style="margin-bottom:16px;background:rgba(255,255,255,0.7)">
      <div class="card" style="margin-bottom:16px;background:var(--surface-subtle)">
        <h4 style="margin:0 0 10px;font-size:14px">Link Option Subject to Slot</h4>
        ${availableLetters.length ? `
          <form class="form" id="linkOptionForm">
            <div class="form two">
              <div class="field">
                <label for="optLetter">Option Letter *</label>
                <select id="optLetter" name="optionLetter" required>
                  ${availableLetters.map(l => `<option value="${l}">Option (${l})</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="optSearch">Search Subject by Code or Title *</label>
                <input id="optSearch" placeholder="Type code (e.g. CS24 601)…" autocomplete="off" required>
              </div>
            </div>
            <input type="hidden" name="subjectId" id="optSubjectId">
            <div id="optSelectedDisplay" style="display:none;padding:8px 12px;background:var(--green-tint);border-radius:10px;font-size:13px;color:var(--green)"></div>
            <div id="optSearchDrop" class="list" style="max-height:160px;overflow-y:auto;display:none;border:1px solid var(--line-muted);border-radius:10px;padding:6px"></div>
            <button class="btn" type="submit" id="btnSubmitOption" disabled style="margin-top:6px">Link Option Subject</button>
          </form>
        ` : `<p class="helper">All 6 option slots (A through F) are fully linked.</p>`}
      </div>

      <h4 style="margin:16px 0 8px;font-size:14px">Configured Option Subjects (${(slot.options || []).length} / 6)</h4>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Option</th>
              <th>Subject Code</th>
              <th>Subject Title</th>
              <th>Dept</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${(slot.options || []).length ? (slot.options || []).map(opt => `
              <tr>
                <td><strong>Option (${esc(opt.option_letter)})</strong></td>
                <td><code>${esc(opt.subject_code)}</code></td>
                <td>${esc(opt.subject_title)}</td>
                <td>${esc(opt.handling_dept_name)}</td>
                <td>
                  <button class="btn danger small" type="button" data-del-opt-inner="${opt.option_letter}">Remove</button>
                </td>
              </tr>
            `).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--muted)">No options linked yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    const dialog = showSheetModal('manageElectiveOptionsSheet', 'Manage Elective Options', `Link choices A through F for ${esc(slot.slot_code)}.`, html);

    // Live search inside modal
    const searchIn = dialog.querySelector('#optSearch');
    const drop = dialog.querySelector('#optSearchDrop');
    const selDisplay = dialog.querySelector('#optSelectedDisplay');
    const hiddenId = dialog.querySelector('#optSubjectId');
    const submitBtn = dialog.querySelector('#btnSubmitOption');

    if (searchIn) {
      searchIn.oninput = () => {
        const q = searchIn.value.trim();
        if (q.length < 1) { drop.style.display = 'none'; return; }
        clearTimeout(searchTimer);
        searchTimer = setTimeout(async () => {
          try {
            const res = await api(`/api/admin/subjects/search?q=${encodeURIComponent(q)}`);
            const subs = res.subjects || [];
            if (!subs.length) {
              drop.innerHTML = '<small class="helper" style="padding:6px">No subjects found.</small>';
              drop.style.display = 'block';
              return;
            }
            drop.innerHTML = subs.map(s => `
              <div class="row" style="padding:6px;cursor:pointer" data-pick-sub="${s.id}" data-name="${esc(s.code)} · ${esc(s.title)}">
                <div class="row-main">
                  <strong><code>${esc(s.code)}</code> ${esc(s.title)}</strong>
                  <small>${esc(s.handling_dept_name)} · ${s.credits} Credits</small>
                </div>
              </div>
            `).join('');
            drop.style.display = 'block';

            drop.querySelectorAll('[data-pick-sub]').forEach(row => {
              row.onclick = () => {
                hiddenId.value = row.dataset.pickSub;
                selDisplay.textContent = `Selected: ${row.dataset.name}`;
                selDisplay.style.display = 'block';
                drop.style.display = 'none';
                searchIn.value = row.dataset.name;
                submitBtn.disabled = false;
              };
            });
          } catch (e) {
            toast(e.message, true);
          }
        }, 180);
      };

      dialog.querySelector('#linkOptionForm').onsubmit = async e => {
        e.preventDefault();
        const letter = dialog.querySelector('#optLetter').value;
        const subId = Number(hiddenId.value);
        if (!subId) return toast('Please select a subject from search.', true);
        try {
          await api(`/api/admin/curriculum/elective-slots/${slotId}/options`, {
            method: 'POST',
            body: JSON.stringify({ optionLetter: letter, subjectId: subId })
          });
          dialog.close();
          toast(`Option (${letter}) linked.`);
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    dialog.querySelectorAll('[data-del-opt-inner]').forEach(btn => {
      btn.onclick = async () => {
        const letter = btn.dataset.delOptInner;
        try {
          await api(`/api/admin/curriculum/elective-slots/${slotId}/options/${letter}`, { method: 'DELETE' });
          dialog.close();
          toast(`Option (${letter}) removed.`);
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
  }

  // Modal: Create Unified Dynamic Minor Track
  function openCreateMinorBasketModal() {
    const cur = adminState.curriculumData || {};
    const targetBranch = cur.department;
    const targetScheme = cur.scheme;

    const html = `
      <form class="form" id="createMinorBasketForm">
        <div class="field">
          <label for="basketCode">Track Code * (e.g. MINOR-CS, MINOR-PT)</label>
          <input id="basketCode" name="trackCode" required placeholder="MINOR-CS" style="text-transform:uppercase">
        </div>
        <div class="field">
          <label for="basketName">Track Title *</label>
          <input id="basketName" name="title" required placeholder="Computer Systems &amp; Networks Minor">
        </div>
        <div class="form two">
          <div class="field">
            <label for="basketStartSem">Start Semester *</label>
            <select id="basketStartSem" name="startSemester" required>
              ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === 4 ? 'selected' : ''}>Semester S${s}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="basketEndSem">End Semester *</label>
            <select id="basketEndSem" name="endSemester" required>
              ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === 7 ? 'selected' : ''}>Semester S${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="basketWeeklyCap">Weekly Max Extra Hours (Outside Regular Timetable) *</label>
          <input id="basketWeeklyCap" name="weeklyMaxHours" type="number" min="1" max="6" value="3" required>
          <small class="helper">Default: 3 hrs/wk (configurable 1–6). Kept completely separate from 09:30 AM – 04:30 PM regular classes.</small>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Create Minor Track</button>
      </form>
    `;

    const dialog = showSheetModal('createMinorBasketSheet', 'Create Optional Minor Track', `Configure dynamic semester sequence from ${esc(targetBranch?.name)} to external branches.`, html);

    const startSel = dialog.querySelector('#basketStartSem');
    const endSel = dialog.querySelector('#basketEndSem');
    startSel.onchange = () => {
      if (Number(endSel.value) < Number(startSel.value)) {
        endSel.value = startSel.value;
      }
    };

    dialog.querySelector('#createMinorBasketForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        schemeId: targetScheme.id,
        departmentId: targetBranch.id,
        trackCode: fd.get('trackCode'),
        title: fd.get('title'),
        startSemester: Number(fd.get('startSemester')),
        endSemester: Number(fd.get('endSemester')),
        weeklyMaxHours: Number(fd.get('weeklyMaxHours'))
      };
      try {
        await api('/api/admin/curriculum/minor-baskets', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Minor Track created.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Edit Unified Dynamic Minor Track
  function openEditBasketModal(basketId) {
    const cur = adminState.curriculumData || {};
    const basket = (cur.minorBaskets || []).find(b => b.id === basketId);
    if (!basket) return;

    const curStart = Number(basket.start_semester || 4);
    const curEnd = Number(basket.end_semester || 7);

    const html = `
      <form class="form" id="editMinorBasketForm">
        <div class="field">
          <label for="editBasketCode">Track Code *</label>
          <input id="editBasketCode" name="trackCode" value="${esc(basket.track_code || basket.basket_code)}" required style="text-transform:uppercase">
        </div>
        <div class="field">
          <label for="editBasketName">Track Title *</label>
          <input id="editBasketName" name="title" value="${esc(basket.title || basket.name)}" required>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editBasketStartSem">Start Semester *</label>
            <select id="editBasketStartSem" name="startSemester" required>
              ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === curStart ? 'selected' : ''}>Semester S${s}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="editBasketEndSem">End Semester *</label>
            <select id="editBasketEndSem" name="endSemester" required>
              ${[1, 2, 3, 4, 5, 6, 7, 8].map(s => `<option value="${s}" ${s === curEnd ? 'selected' : ''}>Semester S${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editBasketWeeklyCap">Weekly Max Extra Hours *</label>
            <input id="editBasketWeeklyCap" name="weeklyMaxHours" type="number" min="1" max="6" value="${basket.weekly_max_hours || 3}" required>
          </div>
          <div class="field">
            <label for="editBasketActive">Track Status</label>
            <select id="editBasketActive" name="isActive">
              <option value="1" ${basket.is_active !== 0 ? 'selected' : ''}>Active</option>
              <option value="0" ${basket.is_active === 0 ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Save Track Changes</button>
      </form>
    `;

    const dialog = showSheetModal('editMinorBasketSheet', `Edit Minor Track ${esc(basket.track_code || basket.basket_code)}`, 'Modify dynamic Minor track metadata, semester range, and weekly hours cap.', html);

    dialog.querySelector('#editMinorBasketForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        trackCode: fd.get('trackCode'),
        title: fd.get('title'),
        startSemester: Number(fd.get('startSemester')),
        endSemester: Number(fd.get('endSemester')),
        weeklyMaxHours: Number(fd.get('weeklyMaxHours')),
        isActive: Number(fd.get('isActive')) === 1
      };
      try {
        await api(`/api/admin/curriculum/minor-baskets/${basketId}`, { method: 'PUT', body: JSON.stringify(body) });
        dialog.close();
        toast('Minor Track updated.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Configure / Map Subject in Minor Track Semester
  function openMapMinorSubjectModal(trackId, semNo) {
    const cur = adminState.curriculumData || {};
    const basket = (cur.minorBaskets || []).find(b => b.id === trackId);
    const existing = basket ? (basket.subjects || []).find(s => Number(s.semester || s.semester_no) === Number(semNo)) : null;
    const eligibleFaculty = cur.eligibleMinorFaculty || [];

    const html = `
      <form class="form" id="mapMinorSubjectForm">
        <div class="field">
          <label for="minorSubSearch">Quick Pick from Subject Catalog (Optional)</label>
          <input id="minorSubSearch" placeholder="Search subject code or title to autofill…" autocomplete="off">
        </div>
        <input type="hidden" id="minorSubId" name="catalogSubjectId" value="${existing?.catalog_subject_id || ''}">
        <div id="minorDrop" class="list" style="max-height:150px;overflow-y:auto;display:none;border:1px solid var(--line-muted);border-radius:10px;padding:6px"></div>

        <div class="form two">
          <div class="field">
            <label for="minorSubCode">Subject Code *</label>
            <input id="minorSubCode" name="subjectCode" required value="${esc(existing?.subject_code || '')}" placeholder="e.g. CSM${semNo}01" style="text-transform:uppercase">
          </div>
          <div class="field">
            <label for="minorSubTitle">Subject Title *</label>
            <input id="minorSubTitle" name="title" required value="${esc(existing?.subject_title || existing?.title || '')}" placeholder="e.g. Applied Machine Learning">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="minorSubType">Subject Type *</label>
            <select id="minorSubType" name="subjectType">
              <option value="theory" ${(existing?.subject_type || 'theory') === 'theory' ? 'selected' : ''}>Theory</option>
              <option value="lab" ${existing?.subject_type === 'lab' ? 'selected' : ''}>Lab / Practical</option>
              <option value="project" ${existing?.subject_type === 'project' ? 'selected' : ''}>Minor Project / Capstone</option>
            </select>
          </div>
          <div class="field">
            <label for="minorSubCredits">Credits *</label>
            <input id="minorSubCredits" name="credits" type="number" min="1" max="8" value="${existing?.credits || 4}" required>
          </div>
        </div>

        <div class="field">
          <label for="minorSubFaculty">Assigned Offering Faculty (Optional)</label>
          <select id="minorSubFaculty" name="facultyId">
            <option value="">-- Leave Unassigned --</option>
            ${eligibleFaculty.map(f => `<option value="${f.staff_id}" ${existing?.faculty_id === f.user_id ? 'selected' : ''}>${esc(f.legal_name)} (${esc(f.employee_no)}) · ${esc(f.department_code)}</option>`).join('')}
          </select>
        </div>

        <button class="btn" type="submit" id="btnSubmitMinorMap" style="margin-top:8px">Save S${semNo} Minor Subject</button>
      </form>
    `;

    const dialog = showSheetModal('mapMinorSheet', `Configure Minor Subject · Semester S${semNo}`, `Configure subject details for ${esc(basket?.title || 'Minor Track')} (Semester S${semNo}).`, html);

    const searchIn = dialog.querySelector('#minorSubSearch');
    const drop = dialog.querySelector('#minorDrop');
    const hiddenId = dialog.querySelector('#minorSubId');
    const codeIn = dialog.querySelector('#minorSubCode');
    const titleIn = dialog.querySelector('#minorSubTitle');
    const typeSel = dialog.querySelector('#minorSubType');
    const creditsIn = dialog.querySelector('#minorSubCredits');

    searchIn.oninput = () => {
      const q = searchIn.value.trim();
      if (!q) { drop.style.display = 'none'; return; }
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        try {
          const res = await api(`/api/admin/subjects/search?q=${encodeURIComponent(q)}`);
          const subs = res.subjects || [];
          if (!subs.length) {
            drop.innerHTML = '<small class="helper" style="padding:6px">No catalog subjects matched; enter fields manually below.</small>';
            drop.style.display = 'block';
            return;
          }
          drop.innerHTML = subs.map(s => `
            <div class="row" style="padding:6px;cursor:pointer"
                 data-pick-sub="${s.id}"
                 data-code="${esc(s.code)}"
                 data-title="${esc(s.title)}"
                 data-credits="${s.credits || 4}"
                 data-cat="${esc(s.category || '')}"
                 data-kind="${esc(s.syllabus_kind || '')}">
              <div class="row-main">
                <strong><code>${esc(s.code)}</code> ${esc(s.title)}</strong>
                <small>${esc(s.handling_dept_name)} · ${s.credits} Credits</small>
              </div>
            </div>
          `).join('');
          drop.style.display = 'block';

          drop.querySelectorAll('[data-pick-sub]').forEach(row => {
            row.onclick = () => {
              hiddenId.value = row.dataset.pickSub;
              codeIn.value = row.dataset.code;
              titleIn.value = row.dataset.title;
              creditsIn.value = Math.min(8, Math.max(1, Math.round(Number(row.dataset.credits) || 4)));
              const isProj = ['PROJ', 'PROJECT'].includes(row.dataset.cat.toUpperCase()) || row.dataset.title.toLowerCase().includes('project');
              typeSel.value = isProj ? 'project' : (row.dataset.kind.toUpperCase() === 'LAB' ? 'lab' : 'theory');
              drop.style.display = 'none';
              searchIn.value = `${row.dataset.code} · ${row.dataset.title}`;
            };
          });
        } catch (e) {
          toast(e.message, true);
        }
      }, 180);
    };

    dialog.querySelector('#mapMinorSubjectForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      try {
        await api(`/api/admin/curriculum/minor-baskets/${trackId}/subjects`, {
          method: 'POST',
          body: JSON.stringify({
            semester: semNo,
            catalogSubjectId: hiddenId.value ? Number(hiddenId.value) : null,
            subjectCode: fd.get('subjectCode'),
            title: fd.get('title'),
            subjectType: fd.get('subjectType'),
            credits: Number(fd.get('credits')),
            facultyId: fd.get('facultyId') ? Number(fd.get('facultyId')) : null
          })
        });
        dialog.close();
        toast(`Saved Minor subject for S${semNo}.`);
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: View Syllabus
  async function openViewSyllabusModal(subjectId) {
    const s = S();
    const cur = adminState.curriculumData || {};
    let sub = (cur.subjects || []).find(x => x.subject_id === subjectId);
    if (!sub) {
      for (const slot of cur.electiveSlots || []) {
        sub = (slot.options || []).find(o => o.subject_id === subjectId);
        if (sub) break;
      }
    }
    if (!sub) {
      try {
        const res = await api(`/api/admin/subjects/search?q=${subjectId}`);
        sub = (res.subjects || []).find(x => x.id === subjectId);
      } catch { }
    }
    if (!sub) return toast('Subject details not found.', true);

    let parsed = null;
    try {
      parsed = JSON.parse(sub.syllabus_json || '{}');
    } catch {
      parsed = {};
    }

    const isLab = sub.syllabus_kind === 'LAB' || parsed.kind === 'LAB';
    let bodyHtml = '';

    if (isLab) {
      const exps = Array.isArray(parsed) ? parsed : (parsed.experiments || []);
      bodyHtml = `
        <div style="margin-bottom:14px">
          <span class="badge ok">Laboratory / Practical Syllabus</span>
          <span class="badge" style="margin-left:6px">${exps.length} Experiments Configured</span>
        </div>
        <div class="list">
          ${exps.length ? exps.map(exp => `
            <div class="module-row">
              <div class="module-header">Experiment ${exp.no || '•'}: ${esc(exp.title || 'Untitled')}</div>
              <p style="margin:4px 0 0;font-size:13px;line-height:1.45;color:var(--ink)">${esc(exp.description || 'No detailed instructions provided.')}</p>
            </div>
          `).join('') : '<p class="helper">No experiments defined in syllabus.</p>'}
        </div>
      `;
    } else {
      const mods = Array.isArray(parsed) ? parsed : (parsed.modules || []);
      bodyHtml = `
        <div style="margin-bottom:14px">
          <span class="badge">Theory Syllabus (5 Modules)</span>
        </div>
        <div class="list">
          ${mods.length ? mods.map(m => `
            <div class="module-row">
              <div class="module-header">Module ${m.moduleNo || m.no || '•'}: ${esc(m.title || 'Untitled')}</div>
              <p style="margin:4px 0 0;font-size:13px;line-height:1.45;color:var(--ink);white-space:pre-wrap">${esc(m.content || 'Content not specified.')}</p>
            </div>
          `).join('') : '<p class="helper">No modules defined in syllabus.</p>'}
        </div>
      `;
    }

    showSheetModal('viewSyllabusSheet', `${esc(sub.subject_code || sub.code)} — ${esc(sub.subject_title || sub.title)}`, `Handling Dept: ${esc(sub.handling_dept_name || 'Department')} · Credits: ${sub.credits}`, bodyHtml);
  }

  // Modal: Edit Subject Details
  async function openEditSubjectModal(subjectId) {
    const s = S();
    const allDepts = s.departments || [];
    const cur = adminState.curriculumData || {};
    let sub = (cur.subjects || []).find(x => x.subject_id === subjectId);
    if (!sub) return;

    const html = `
      <form class="form" id="editSubjectForm">
        <div class="form two">
          <div class="field">
            <label for="editSubCode">Subject Code *</label>
            <input id="editSubCode" name="code" value="${esc(sub.subject_code)}" required>
          </div>
          <div class="field">
            <label for="editSubTitle">Subject Title *</label>
            <input id="editSubTitle" name="title" value="${esc(sub.subject_title)}" required minlength="3">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editSubDept">Handling Department</label>
            <select id="editSubDept" name="departmentId" required>
              ${allDepts.map(d => `<option value="${d.id}" ${d.id === sub.handling_dept_id ? 'selected' : ''}>${esc(d.name)} (${esc(d.code)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="editSubCat">Category</label>
            <select id="editSubCat" name="category" required>
              ${['BSC', 'ESC', 'HSMC', 'PCC', 'PEC', 'OEC', 'LAB', 'PROJ', 'MC'].map(c => `
                <option value="${c}" ${c === sub.category ? 'selected' : ''}>${c}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form two" style="grid-template-columns:repeat(4,1fr);gap:8px">
          <div class="field">
            <label for="editSubL">L</label>
            <input id="editSubL" name="lectureHours" type="number" min="0" max="10" value="${sub.lecture_hours}" required>
          </div>
          <div class="field">
            <label for="editSubT">T</label>
            <input id="editSubT" name="tutorialHours" type="number" min="0" max="10" value="${sub.tutorial_hours}" required>
          </div>
          <div class="field">
            <label for="editSubP">P</label>
            <input id="editSubP" name="practicalHours" type="number" min="0" max="10" value="${sub.practical_hours}" required>
          </div>
          <div class="field">
            <label for="editSubC">C</label>
            <input id="editSubC" name="credits" type="number" min="0" max="30" step="0.5" value="${sub.credits}" required>
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="editSubInt">Internal Max Marks</label>
            <input id="editSubInt" name="internalMaxMarks" type="number" min="0" max="100" value="${sub.internal_max_marks}" required>
          </div>
          <div class="field">
            <label for="editSubEnd">End-Sem Max Marks</label>
            <input id="editSubEnd" name="endSemMaxMarks" type="number" min="0" max="100" value="${sub.end_sem_max_marks}" required>
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Save Subject Details</button>
      </form>
    `;

    const dialog = showSheetModal('editSubjectSheet', `Edit ${esc(sub.subject_code)}`, 'Update catalog title, handling department, or credit configuration.', html);

    dialog.querySelector('#editSubjectForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        code: fd.get('code'),
        title: fd.get('title'),
        departmentId: Number(fd.get('departmentId')),
        category: fd.get('category'),
        lectureHours: Number(fd.get('lectureHours')),
        tutorialHours: Number(fd.get('tutorialHours')),
        practicalHours: Number(fd.get('practicalHours')),
        credits: Number(fd.get('credits')),
        internalMaxMarks: Number(fd.get('internalMaxMarks')),
        endSemMaxMarks: Number(fd.get('endSemMaxMarks'))
      };
      try {
        await api(`/api/admin/subjects/${subjectId}`, { method: 'PUT', body: JSON.stringify(body) });
        dialog.close();
        toast('Subject updated.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Create Staff Account
  function openCreateStaffModal() {
    const s = S();
    const allDepts = s.departments || [];

    const html = `
      <form class="form" id="createStaffForm">
        <div class="form two">
          <div class="field">
            <label for="staffName">Full Legal Name *</label>
            <input id="staffName" name="name" required minlength="3" placeholder="Prof. Rajesh K">
          </div>
          <div class="field">
            <label for="staffUser">Username *</label>
            <input id="staffUser" name="username" required minlength="3" autocomplete="off" placeholder="rajesh_cs">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="staffEmp">Employee Number *</label>
            <input id="staffEmp" name="employeeNo" required placeholder="EMP-204">
          </div>
          <div class="field">
            <label for="staffEmail">Email (Optional)</label>
            <input id="staffEmail" name="email" type="email" placeholder="ietfaculty@uoc.ac.in">
          </div>
        </div>
        <div class="form two">
          <div class="field">
            <label for="staffDept">Department Membership *</label>
            <select id="staffDept" name="departmentId" required>
              ${allDepts.map(d => `<option value="${d.id}">${esc(d.name)} (${esc(d.code)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="staffRole">Initial Role *</label>
            <select id="staffRole" name="role" required>
              <option value="FACULTY" selected>Faculty</option>
              <option value="CLASS_TUTOR">Class Tutor</option>
              <option value="DEPARTMENT_HEAD">Department Head (HOD)</option>
              <option value="PRINCIPAL">Principal</option>
              <option value="INSTITUTION_ADMIN">Institution Administrator</option>
            </select>
          </div>
        </div>
        <p class="helper" style="margin-top:10px">Default password is automatically set to: <code>password</code></p>
        <button class="btn" type="submit" style="margin-top:8px">Create Account</button>
      </form>
    `;

    const dialog = showSheetModal('createStaffSheet', 'Create Staff Account', 'Generates account with default password.', html);

    dialog.querySelector('#createStaffForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        name: fd.get('name'),
        username: fd.get('username'),
        employeeNo: fd.get('employeeNo'),
        email: fd.get('email'),
        departmentId: Number(fd.get('departmentId')),
        role: fd.get('role')
      };
      try {
        const res = await api('/api/admin/users', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        if (res.oneTime) {
          showOneTimeCredsModal('Staff Account Created', res.username, res.temporaryPassword);
        } else {
          toast('Staff account created.');
        }
        await reloadState();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Edit User Account
  function openEditAccountModal(userId) {
    const s = S();
    const u = (s.allAccounts || []).find(x => x.id === userId);
    if (!u) return;

    const isSelf = u.id === s.user?.id;
    const allDepts = s.departments || [];
    const rolesList = [
      { code: 'INSTITUTION_ADMIN', label: 'Institutional Admin' },
      { code: 'PRINCIPAL', label: 'College Principal' },
      { code: 'DEPARTMENT_HEAD', label: 'Department Head (HoD)' },
      { code: 'CLASS_TUTOR', label: 'Class Tutor' },
      { code: 'FACULTY', label: 'Faculty' },
      { code: 'STUDENT', label: 'Student' }
    ];

    const currentRole = (u.roles || '').split(',')[0]?.trim() || 'FACULTY';

    const html = `
      <form class="form" id="formEditAccount" style="display:flex;flex-direction:column;gap:14px">
        <div class="form two">
          <div class="field">
            <label for="editAccName">Full Name *</label>
            <input id="editAccName" name="displayName" value="${esc(u.display_name)}" required minlength="3">
          </div>
          <div class="field">
            <label for="editAccUsername">Username *</label>
            <input id="editAccUsername" name="username" value="${esc(u.username || '')}" required minlength="3" placeholder="e.g. john_doe">
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editAccEmail">Email (Optional)</label>
            <input id="editAccEmail" name="email" type="email" value="${esc(u.email || '')}" placeholder="user@uoc.ac.in">
            <small class="helper">Encrypted in SQLite with AES-256-GCM + blind index.</small>
          </div>
          <div class="field">
            <label for="editAccRole">Assigned Role</label>
            <select id="editAccRole" name="role" ${isSelf ? 'disabled' : ''}>
              ${rolesList.map(r => `
                <option value="${r.code}" ${currentRole === r.code ? 'selected' : ''}>${r.label}</option>
              `).join('')}
            </select>
            ${isSelf ? '<small class="helper" style="color:var(--blue)">Cannot change role of current signed-in administrator.</small>' : ''}
          </div>
        </div>

        <div class="form two">
          <div class="field">
            <label for="editAccDept">Department (Staff / Faculty)</label>
            <select id="editAccDept" name="departmentId">
              <option value="">None / Not Applicable</option>
              ${allDepts.map(d => `
                <option value="${d.id}" ${u.department_name === d.name ? 'selected' : ''}>${esc(d.name)} (${esc(d.code)})</option>
              `).join('')}
            </select>
          </div>
          <div class="field">
            <label for="editAccStatus">Account Status</label>
            <select id="editAccStatus" name="status" ${isSelf ? 'disabled' : ''}>
              <option value="ACTIVE" ${u.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
              <option value="DISABLED" ${u.status === 'DISABLED' ? 'selected' : ''}>DISABLED / INACTIVE</option>
            </select>
            ${isSelf ? '<small class="helper" style="color:var(--blue)">Cannot disable your own active account session.</small>' : ''}
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:12px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitEditAccount">Save Account Changes</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('editAccountSheet', `Edit Account — ${esc(u.display_name)}`, 'Update user profile, credentials, role permissions, or department mapping.', html);
    dialog.querySelector('#formEditAccount').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        displayName: fd.get('displayName'),
        username: fd.get('username'),
        email: fd.get('email') || undefined,
        role: isSelf ? 'INSTITUTION_ADMIN' : fd.get('role'),
        departmentId: fd.get('departmentId') ? Number(fd.get('departmentId')) : undefined,
        status: isSelf ? 'ACTIVE' : fd.get('status')
      };
      const btn = dialog.querySelector('#btnSubmitEditAccount');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      try {
        await api(`/api/admin/users/${userId}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Account updated successfully.');
        dialog.close();
        await reloadState();
      } catch (err) {
        toast(err.message, true);
        if (btn) { btn.disabled = false; btn.textContent = 'Save Account Changes'; }
      }
    };
  }

  // Modal: Set Custom Manual Password
  function openSetPasswordModal({ userId, name, username, isPrincipal = false }) {
    function generateStrongPassword() {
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
      return pass.split('').sort(() => 0.5 - Math.random()).join('');
    }

    const html = `
      <form class="form" id="formSetPassword" style="display:flex;flex-direction:column;gap:16px">
        <div class="card" style="background:rgba(255,255,255,0.7);padding:14px;margin:0">
        <div class="card" style="background:var(--surface-subtle);padding:14px;margin:0">
          <div style="font-size:13px;color:var(--muted);font-weight:600">Target User</div>
          <div style="font-size:17px;font-weight:750;color:var(--text);margin-top:2px">${esc(name)}</div>
          <div style="font-size:13px;color:var(--muted)">Username: <code>${esc(username)}</code></div>
        </div>

        <div class="field">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <label for="inputNewPassword" style="margin:0">New Password *</label>
            <button class="btn secondary small" type="button" id="btnGenPassword" style="font-size:11px;padding:3px 8px">
              ${ietIcon('zap')} Generate Strong Password
            </button>
          </div>
          <div style="position:relative">
            <input id="inputNewPassword" name="password" type="password" required minlength="8" placeholder="Enter custom password (min 8 characters)" style="padding-right:70px">
            <button type="button" class="btn secondary small" id="togglePassVisibility" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
          </div>
        </div>

        <div class="field">
          <label for="inputConfirmPassword">Confirm Password *</label>
          <div style="position:relative">
            <input id="inputConfirmPassword" name="confirmPassword" type="password" required minlength="8" placeholder="Re-enter password to confirm" style="padding-right:70px">
            <button type="button" class="btn secondary small" id="toggleConfirmVisibility" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:11px;padding:3px 8px;min-height:28px">Show</button>
          </div>
          <small class="helper" id="passMatchHelper">Password must be at least 8 characters.</small>
        </div>

        <div class="field" style="display:flex;align-items:center;gap:10px;margin-top:4px">
          <input type="checkbox" id="checkMustChange" name="mustChangePassword" checked style="width:18px;height:18px;margin:0">
          <label for="checkMustChange" style="margin:0;font-weight:500;font-size:13px;cursor:pointer">
            Require user to change password on next sign-in
          </label>
        </div>

        <small class="helper" style="color:var(--muted)">
          Setting a new password immediately invalidates all active web sessions for this account.
        </small>

        <div style="display:flex;justify-content:flex-end;gap:12px;margin-top:8px">
          <button class="btn secondary" type="button" data-close-sheet>Cancel</button>
          <button class="btn" type="submit" id="btnSubmitSetPassword">Set &amp; Apply Password</button>
        </div>
      </form>
    `;

    const dialog = showSheetModal('setPasswordSheet', `Set Custom Password`, `Update authentication credentials for ${esc(name)}.`, html);

    const passInput = dialog.querySelector('#inputNewPassword');
    const confirmInput = dialog.querySelector('#inputConfirmPassword');
    const togglePass = dialog.querySelector('#togglePassVisibility');
    const toggleConfirm = dialog.querySelector('#toggleConfirmVisibility');
    const btnGen = dialog.querySelector('#btnGenPassword');
    const matchHelper = dialog.querySelector('#passMatchHelper');

    togglePass.onclick = () => {
      const isPass = passInput.type === 'password';
      passInput.type = isPass ? 'text' : 'password';
      togglePass.textContent = isPass ? 'Hide' : 'Show';
    };

    toggleConfirm.onclick = () => {
      const isPass = confirmInput.type === 'password';
      confirmInput.type = isPass ? 'text' : 'password';
      toggleConfirm.textContent = isPass ? 'Hide' : 'Show';
    };

    btnGen.onclick = () => {
      const generated = generateStrongPassword();
      passInput.value = generated;
      confirmInput.value = generated;
      passInput.type = 'text';
      confirmInput.type = 'text';
      togglePass.textContent = 'Hide';
      toggleConfirm.textContent = 'Hide';
      matchHelper.textContent = 'Strong password generated and applied to both fields.';
      matchHelper.style.color = 'var(--blue)';
    };

    dialog.querySelector('#formSetPassword').onsubmit = async (e) => {
      e.preventDefault();
      const p1 = passInput.value.trim();
      const p2 = confirmInput.value.trim();

      if (p1.length < 8) {
        toast('Password must be at least 8 characters long.', true);
        return;
      }
      if (p1 !== p2) {
        toast('Passwords do not match. Please verify both inputs.', true);
        matchHelper.textContent = 'Passwords do not match.';
        matchHelper.style.color = 'var(--danger, #ff3b30)';
        return;
      }

      const mustChange = dialog.querySelector('#checkMustChange').checked;
      const submitBtn = dialog.querySelector('#btnSubmitSetPassword');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }

      const url = isPrincipal ? '/api/admin/principal/reset-password' : `/api/admin/users/${userId}/reset-password`;

      try {
        const res = await api(url, {
          method: 'POST',
          body: JSON.stringify({ password: p1, mustChangePassword: mustChange })
        });
        dialog.close();
        toast('Password successfully set and active sessions revoked.');
        showOneTimeCredsModal(`Password Updated for ${name}`, username, p1);
      } catch (err) {
        toast(err.message, true);
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Set & Apply Password';
        }
      }
    };
  }

  // Modal: Audit Context / Diff Viewer
  function openAuditContextModal(auditId) {
    const s = S();
    const items = adminState.auditItems || s.audit || [];
    const event = items.find(a => a.id === auditId);
    if (!event) return;

    let beforeFmt = '—';
    let afterFmt = '—';
    try {
      if (event.before_json) beforeFmt = JSON.stringify(JSON.parse(event.before_json), null, 2);
    } catch { beforeFmt = event.before_json; }
    try {
      if (event.after_json) afterFmt = JSON.stringify(JSON.parse(event.after_json), null, 2);
    } catch { afterFmt = event.after_json; }

    const html = `
      <div style="margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
          <span class="badge">${esc(event.action)}</span>
          <code>${esc(event.entity_type)} #${esc(event.entity_id)}</code>
        </div>
        <p style="margin:4px 0 6px"><strong>Actor:</strong> ${esc(event.actor_name || 'System')} (${esc(event.actor_role || 'ADMIN')})</p>
        <p style="margin:0 0 6px"><strong>Timestamp:</strong> <span style="font-variant-numeric:tabular-nums">${esc(event.created_at)}</span></p>
        <p style="margin:0 0 6px"><strong>Reason:</strong> ${esc(event.reason || 'None provided')}</p>
      </div>

      <div class="form two">
        <div>
          <label style="font-weight:700;font-size:12px;color:var(--muted)">State Before Action</label>
          <div class="diff-box">${esc(beforeFmt)}</div>
        </div>
        <div>
          <label style="font-weight:700;font-size:12px;color:var(--muted)">State After Action</label>
          <div class="diff-box">${esc(afterFmt)}</div>
        </div>
      </div>
    `;

    showSheetModal('auditContextSheet', `Audit Event #${auditId}`, `Full context for ${esc(event.action)}`, html);
  }

  return {
    renderOverview,
    renderPrincipal,
    renderSchemes,
    renderDepartments,
    renderAcademicYear,
    renderAcademicSetup,
    renderAccounts,
    renderAudit,
    renderPrintTemplates,
    renderSecurity,
    wireEvents,
    loadCurriculum,
    loadAcademicBatches
  };
}
