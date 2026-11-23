// IET One — Apple-Grade Admin Portal UI & Client Controller
// 8 Exact Sections: Overview, Principal Recruiter, Scheme Creation, Department Creation,
// Academic Setup, Accounts, Audit, Security.

export function createAdminPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo } = ctx;

  const adminState = {
    selectedSchemeId: null,
    selectedDepartmentId: null,
    selectedSemesterNo: 1,
    selectedTab: 'S1', // 'S1'..'S8' or 'MINORS'
    curriculumData: null,
    curriculumLoading: false,
    deptFilter: 'ALL', // 'ALL' | 'BRANCHES' | 'GENERAL'
    academicBatches: null,
    academicBatchesLoading: false,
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
    addSubjectMode: 'LINK' // 'LINK' | 'CREATE'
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
            <span style="color:var(--blue)">✦</span> Principal Recruiter
          </a>
          <a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="quick-btn">
            <span style="color:var(--blue)">◈</span> Scheme Creation
          </a>
          <a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="quick-btn">
            <span style="color:var(--blue)">▦</span> Department Creation
          </a>
          <a href="${pathFor('Academic Setup')}" data-nav="Academic Setup" class="quick-btn">
            <span style="color:var(--blue)">⌘</span> Academic Setup
          </a>
          <button type="button" class="quick-btn" id="btnQuickCreateStaff">
            <span style="color:var(--blue)">＋</span> Create Staff Account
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
            <span class="checklist-dot ${readiness.activeScheme ? 'done' : 'pending'}">${readiness.activeScheme ? '✓' : '!'}</span>
            <div>
              <strong>Active Master Scheme</strong>
              <small>University regulation configured (e.g. 2024 Scheme)</small>
            </div>
          </div>
          ${readiness.activeScheme ? '<span class="badge ok">Configured</span>' : `<a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="btn secondary small">Configure →</a>`}
        </div>

        <div class="checklist-item">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.departmentsReady ? 'done' : 'pending'}">${readiness.departmentsReady ? '✓' : '!'}</span>
            <div>
              <strong>Departments & General Dept</strong>
              <small>Academic branches & system-protected General Dept (${esc(genDept.code)})</small>
            </div>
          </div>
          ${readiness.departmentsReady ? '<span class="badge ok">Ready</span>' : `<a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="btn secondary small">Setup →</a>`}
        </div>

        <div class="checklist-item">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.curriculumMapped ? 'done' : 'pending'}">${readiness.curriculumMapped ? '✓' : '!'}</span>
            <div>
              <strong>Academic Setup & Curriculum</strong>
              <small>Subjects mapped to semesters without duplication</small>
            </div>
          </div>
          ${readiness.curriculumMapped ? '<span class="badge ok">Mapped</span>' : `<a href="${pathFor('Academic Setup')}" data-nav="Academic Setup" class="btn secondary small">Map →</a>`}
        </div>

        <div class="checklist-item" style="margin-bottom:0">
          <div class="checklist-left">
            <span class="checklist-dot ${readiness.principalAppointed ? 'done' : 'pending'}">${readiness.principalAppointed ? '✓' : '!'}</span>
            <div>
              <strong>College Principal Appointed</strong>
              <small>Executive leadership active for governance</small>
            </div>
          </div>
          ${readiness.principalAppointed ? '<span class="badge ok">Appointed</span>' : `<a href="${pathFor('Principal Recruiter')}" data-nav="Principal Recruiter" class="btn secondary small">Appoint →</a>`}
        </div>
      </section>
    `;

    const auditPreview = `
      <section class="card span-6">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <h2 class="section-title" style="margin:0">Latest Audit Activity</h2>
          <a href="${pathFor('Audit')}" data-nav="Audit" class="btn secondary small">View all in Audit →</a>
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
                    <td><strong>${esc(d.name)}</strong></td>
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
    if (adminState.academicBatchesLoading) return;
    if (adminState.academicBatches && !force) return;
    adminState.academicBatchesLoading = true;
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
      toast(e.message || 'Failed to load academic batches.', 'bad');
    } finally {
      adminState.academicBatchesLoading = false;
      ctx.render();
    }
  }

  function renderAcademicYear() {
    if (!adminState.academicBatches && !adminState.academicBatchesLoading) {
      loadAcademicBatches();
      return header('Academic Year', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
        `<div class="grid">${card('Academic Batches', empty('Loading academic year batches…'), 'span-12')}</div>`;
    }

    const data = adminState.academicBatches || {};
    const kpis = data.kpis || {};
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
          <span style="font-size:20px;line-height:1">ℹ️</span>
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

    return header('Academic Year', 'Department-Based First-Year Admission Cohorts & Batch Governance') +
      `<div class="grid">${kpiStrip}${infoBanner}${tableCard}</div>`;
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
              ${!schemes.length ? `<a href="${pathFor('Scheme Creation')}" data-nav="Scheme Creation" class="btn">◈ Configure Scheme First</a>` : ''}
              ${!branchDepts.length ? `<a href="${pathFor('Department Creation')}" data-nav="Department Creation" class="btn">▦ Create Academic Branch First</a>` : ''}
            </div>
          </section>
        </div>
      `;
    }

    // Default selection
    if (!adminState.selectedSchemeId || !schemes.some(x => x.id === adminState.selectedSchemeId)) {
      adminState.selectedSchemeId = schemes[0]?.id;
    }
    if (!adminState.selectedDepartmentId || !branchDepts.some(x => x.id === adminState.selectedDepartmentId)) {
      adminState.selectedDepartmentId = branchDepts[0]?.id;
    }

    if (!adminState.curriculumData && !adminState.curriculumLoading && adminState.selectedSchemeId && adminState.selectedDepartmentId) {
      setTimeout(() => loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo), 0);
    }

    const cur = adminState.curriculumData || {};
    const totals = cur.totals || { totalCredits: 0, totalHoursPerWeek: 0, subjectCount: 0 };
    const subjects = cur.subjects || [];
    const electiveSlots = cur.electiveSlots || [];
    const minorBaskets = cur.minorBaskets || [];
    const isElectiveSem = [6, 7, 8].includes(adminState.selectedSemesterNo);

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
            <label for="curriculumDeptSelect"><strong>Academic Branch (Student Departments only):</strong></label>
            <select id="curriculumDeptSelect" aria-label="Select Academic Branch">
              ${branchDepts.map(d => `<option value="${d.id}" ${d.id === adminState.selectedDepartmentId ? 'selected' : ''}>${esc(d.name)} (${esc(d.code)})</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="segmented-control" style="margin:0;width:100%">
          ${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `
            <a href="#" class="${adminState.selectedTab === `S${n}` ? 'active' : ''}" data-sem-tab="${n}">Semester ${n}</a>
          `).join('')}
          <a href="#" class="${adminState.selectedTab === 'MINORS' ? 'active' : ''}" data-sem-tab="MINORS">Minor Baskets</a>
        </div>
      </section>
    `;

    // Content based on tab
    let tabContent = '';

    if (adminState.selectedTab === 'MINORS') {
      // Minor Baskets Sub-tab
      tabContent = `
        <section class="card span-12">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
            <div>
              <h2 class="section-title" style="margin:0">Minor Baskets Offered to Other Branches</h2>
              <small class="helper">BTech Minor requirement: S4 Theory, S5 Theory, S6 Theory, and S7 Minor Project.</small>
            </div>
            <button class="btn" type="button" id="btnOpenCreateMinorBasketModal">＋ Create Minor Basket</button>
          </div>

          ${minorBaskets.length ? minorBaskets.map(b => `
            <div class="card" style="margin-bottom:16px;background:rgba(255,255,255,0.7)">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
                <div>
                  <h3 style="margin:0;font-size:17px;font-weight:740">${esc(b.name)} <code style="margin-left:6px;font-size:13px">${esc(b.basket_code)}</code></h3>
                  <small class="helper">Total Minor Credits: <strong>${esc(b.totalCredits || 0)} Credits</strong></small>
                </div>
                <div class="actions action-group">
                  <button class="btn secondary small" type="button" data-edit-basket="${b.id}">Edit Basket</button>
                  <button class="btn warn small" type="button" data-delete-basket="${b.id}">Revoke Basket</button>
                </div>
              </div>

              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Slot Requirement</th>
                      <th>Semester</th>
                      <th>Subject Code</th>
                      <th>Subject Title</th>
                      <th>L-T-P-C</th>
                      <th>Marks (Int / End)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${[
                      { kind: 'S4_THEORY', label: 'S4 Theory', sem: 4 },
                      { kind: 'S5_THEORY', label: 'S5 Theory', sem: 5 },
                      { kind: 'S6_THEORY', label: 'S6 Theory', sem: 6 },
                      { kind: 'S7_PROJECT', label: 'S7 Minor Project', sem: 7 }
                    ].map(slot => {
                      const mapped = (b.subjects || []).find(s => s.slot_kind === slot.kind);
                      return `
                        <tr>
                          <td><strong>${slot.label}</strong></td>
                          <td>S${slot.sem}</td>
                          <td>${mapped ? `<code>${esc(mapped.subject_code)}</code>` : '<span style="color:var(--muted)">Not mapped</span>'}</td>
                          <td>${mapped ? esc(mapped.subject_title) : '—'}</td>
                          <td>${mapped ? `${mapped.lecture_hours}-${mapped.tutorial_hours}-${mapped.practical_hours}-${mapped.credits}` : '—'}</td>
                          <td>${mapped ? `${mapped.internal_max_marks} / ${mapped.end_sem_max_marks}` : '—'}</td>
                          <td>
                            ${mapped ? `
                              <button class="btn danger small" type="button" data-unlink-minor="${b.id}" data-slot="${slot.kind}">Unmap</button>
                            ` : `
                              <button class="btn secondary small" type="button" data-map-minor="${b.id}" data-slot="${slot.kind}" data-sem="${slot.sem}">+ Map Subject</button>
                            `}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `).join('') : empty('No Minor Baskets configured for this department yet. Click "+ Create Minor Basket" to add one.')}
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

      const regularSubjectsTable = `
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
                    try { const j = JSON.parse(s.syllabus_json || '[]'); count = Array.isArray(j) ? j.length : (j.experiments?.length || 0); } catch {}
                    badgeText = `${count || 'Lab'} Experiments`;
                  } else {
                    badgeText = '5 Modules';
                  }

                  const isGen = s.handling_dept_is_general === 1 || s.handling_dept_code === genDept?.code;

                  return `
                    <tr>
                      <td><strong><code>${esc(s.subject_code)}</code></strong></td>
                      <td><strong>${esc(s.subject_title)}</strong></td>
                      <td><span class="badge">${esc(s.category)}</span></td>
                      <td>
                        ${isGen ? `<span class="badge ok">${esc(s.handling_dept_code)} · General</span>` : `<span class="badge">${esc(s.handling_dept_name)}</span>`}
                      </td>
                      <td><strong>${esc(s.lecture_hours)} - ${esc(s.tutorial_hours)} - ${esc(s.practical_hours)} - ${esc(s.credits)}</strong></td>
                      <td>${esc(s.internal_max_marks)} / ${esc(s.end_sem_max_marks)}</td>
                      <td>
                        <span class="badge clickable-badge" data-view-syllabus="${s.subject_id}">${badgeText}</span>
                      </td>
                      <td>
                        <div class="actions action-group">
                          <button class="btn secondary small" type="button" data-edit-subject="${s.subject_id}">Edit</button>
                          <button class="btn warn small" type="button" data-unlink-curriculum="${s.mapping_id}">Revoke</button>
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
  // 8. SECURITY
  // -------------------------------------------------------------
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
    showSheetModal('oneTimeCredsDialog', title, 'Temporary login credentials generated. Copy and share privately.', `
      <div class="card" style="background:rgba(255,255,255,0.9);margin:16px 0">
        <div style="margin-bottom:12px">
          <label style="font-size:12px;font-weight:700;color:var(--muted)">Username</label>
          <div style="font-size:18px;font-weight:700"><code>${esc(username)}</code></div>
        </div>
        <div style="margin-bottom:12px">
          <label style="font-size:12px;font-weight:700;color:var(--muted)">Temporary Password</label>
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
      adminState.curriculumData = await api(`/api/admin/curriculum?schemeId=${schemeId}&departmentId=${deptId}&semesterNo=${semNo}`);
    } catch (e) {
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

    // 5. Academic Year Actions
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
        if (!confirm('Unlink this subject from this semester curriculum? (The subject remains in the catalog)')) return;
        try {
          await api('/api/admin/curriculum/unlink', { method: 'POST', body: JSON.stringify({ mappingId: Number(btn.dataset.unlinkCurriculum) }) });
          toast('Subject unlinked.');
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

    // Minor basket actions
    document.querySelectorAll('[data-edit-basket]').forEach(btn => {
      btn.onclick = () => {
        const basketId = Number(btn.dataset.editBasket);
        openEditBasketModal(basketId);
      };
    });

    document.querySelectorAll('[data-delete-basket]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Revoke and delete this minor basket?')) return;
        try {
          await api(`/api/admin/curriculum/minor-baskets/${btn.dataset.deleteBasket}`, { method: 'DELETE' });
          toast('Minor basket revoked and deleted.');
          await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
        } catch (e) {
          toast(e.message, true);
        }
      };
    });

    document.querySelectorAll('[data-map-minor]').forEach(btn => {
      btn.onclick = () => {
        openMapMinorSubjectModal(Number(btn.dataset.mapMinor), btn.dataset.slot, Number(btn.dataset.sem));
      };
    });

    document.querySelectorAll('[data-unlink-minor]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await api(`/api/admin/curriculum/minor-baskets/${btn.dataset.unlinkMinor}/subjects/${btn.dataset.slot}`, { method: 'DELETE' });
          toast('Subject unmapped from basket.');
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

    // 8. Security Actions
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
              <label for="princEmail">Email Address</label>
              <input id="princEmail" name="email" type="email" placeholder="principal@iet.calicut.ac.in">
            </div>
            <div class="field">
              <label for="princEmp">Employee Number *</label>
              <input id="princEmp" name="employeeNo" required placeholder="EMP-PRIN-01">
            </div>
          </div>
          <div class="field">
            <label for="princPass">Initial Password (Optional — auto-generated if blank)</label>
            <input id="princPass" name="password" type="password" minlength="12" placeholder="Leave blank to auto-generate">
            <small class="helper">Must be at least 12 characters if specified.</small>
          </div>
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
        <button class="btn" type="submit" style="margin-top:8px">Create Department</button>
      </form>
    `;

    const dialog = showSheetModal('createDeptSheet', 'Create Department', 'Add an Academic Branch or General Supporting Department.', html);

    dialog.querySelector('#createDeptForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = Object.fromEntries(fd.entries());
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

    const html = `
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
            <input id="newSubCode" name="code" required maxlength="20" placeholder="EN24 101" style="text-transform:uppercase">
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
                <option value="${d.id}" ${(d.id === targetBranch?.id) ? 'selected' : ''}>
                  ${esc(d.name)} (${esc(d.code)})${d.is_general ? ' [General Dept]' : ''}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="field">
            <label for="newSubCat">Category *</label>
            <select id="newSubCat" name="category" required>
              <option value="BSC">BSC — Basic Science Course</option>
              <option value="ESC">ESC — Engineering Science Course</option>
              <option value="HSMC">HSMC — Humanities, Social Sciences & Management</option>
              <option value="PCC" selected>PCC — Professional Core Course</option>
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

  // Modal: Create Minor Basket
  function openCreateMinorBasketModal() {
    const cur = adminState.curriculumData || {};
    const targetBranch = cur.department;
    const targetScheme = cur.scheme;

    const html = `
      <form class="form" id="createMinorBasketForm">
        <div class="field">
          <label for="basketCode">Basket Code * (e.g. BASKET_A, BASKET_B)</label>
          <input id="basketCode" name="basketCode" required placeholder="BASKET_A" style="text-transform:uppercase">
        </div>
        <div class="field">
          <label for="basketName">Basket Title *</label>
          <input id="basketName" name="name" required placeholder="Computer Systems & Networks Minor">
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Create Minor Basket</button>
      </form>
    `;

    const dialog = showSheetModal('createMinorBasketSheet', 'Create Minor Basket', `Offer a Minor sequence to other branches from ${esc(targetBranch?.name)}.`, html);

    dialog.querySelector('#createMinorBasketForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        schemeId: targetScheme.id,
        departmentId: targetBranch.id,
        basketCode: fd.get('basketCode'),
        name: fd.get('name')
      };
      try {
        await api('/api/admin/curriculum/minor-baskets', { method: 'POST', body: JSON.stringify(body) });
        dialog.close();
        toast('Minor basket created.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Edit Minor Basket
  function openEditBasketModal(basketId) {
    const cur = adminState.curriculumData || {};
    const basket = (cur.minorBaskets || []).find(b => b.id === basketId);
    if (!basket) return;

    const html = `
      <form class="form" id="editMinorBasketForm">
        <div class="field">
          <label for="editBasketCode">Basket Code * (e.g. BASKET_A, BASKET_AI)</label>
          <input id="editBasketCode" name="basketCode" value="${esc(basket.basket_code)}" required placeholder="BASKET_A" style="text-transform:uppercase">
        </div>
        <div class="field">
          <label for="editBasketName">Basket Name *</label>
          <input id="editBasketName" name="name" value="${esc(basket.name)}" required placeholder="Artificial Intelligence and Data Science">
        </div>
        <button class="btn" type="submit" style="margin-top:8px">Save Basket Changes</button>
      </form>
    `;

    const dialog = showSheetModal('editMinorBasketSheet', `Edit Minor Basket ${esc(basket.basket_code)}`, 'Modify minor basket identifier and title.', html);

    dialog.querySelector('#editMinorBasketForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const body = {
        basketCode: fd.get('basketCode'),
        name: fd.get('name')
      };
      try {
        await api(`/api/admin/curriculum/minor-baskets/${basketId}`, { method: 'PUT', body: JSON.stringify(body) });
        dialog.close();
        toast('Minor basket updated.');
        await loadCurriculum(adminState.selectedSchemeId, adminState.selectedDepartmentId, adminState.selectedSemesterNo);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  // Modal: Map Subject to Minor Basket Slot
  function openMapMinorSubjectModal(basketId, slotKind, semNo) {
    const html = `
      <form class="form" id="mapMinorSubjectForm">
        <div class="field">
          <label for="minorSubSearch">Search Subject by Code or Title *</label>
          <input id="minorSubSearch" placeholder="Type subject code or name…" autocomplete="off" required>
        </div>
        <input type="hidden" id="minorSubId" name="subjectId">
        <div id="minorSelected" style="display:none;padding:8px 12px;background:var(--green-tint);border-radius:10px;font-size:13px;color:var(--green)"></div>
        <div id="minorDrop" class="list" style="max-height:180px;overflow-y:auto;display:none;border:1px solid var(--line-muted);border-radius:10px;padding:6px"></div>
        <button class="btn" type="submit" id="btnSubmitMinorMap" disabled style="margin-top:8px">Map Subject to ${esc(slotKind)}</button>
      </form>
    `;

    const dialog = showSheetModal('mapMinorSheet', `Map ${esc(slotKind)} (Semester ${semNo})`, 'Select a subject from the master catalog to map to this Minor requirement.', html);

    const searchIn = dialog.querySelector('#minorSubSearch');
    const drop = dialog.querySelector('#minorDrop');
    const selDisplay = dialog.querySelector('#minorSelected');
    const hiddenId = dialog.querySelector('#minorSubId');
    const submitBtn = dialog.querySelector('#btnSubmitMinorMap');

    searchIn.oninput = () => {
      const q = searchIn.value.trim();
      if (!q) { drop.style.display = 'none'; return; }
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

    dialog.querySelector('#mapMinorSubjectForm').onsubmit = async e => {
      e.preventDefault();
      const subId = Number(hiddenId.value);
      if (!subId) return toast('Select a subject.', true);
      try {
        await api(`/api/admin/curriculum/minor-baskets/${basketId}/subjects`, {
          method: 'POST',
          body: JSON.stringify({ slotKind, subjectId: subId })
        });
        dialog.close();
        toast('Subject mapped to minor basket.');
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
      } catch {}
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
            <label for="staffEmail">Email Address</label>
            <input id="staffEmail" name="email" type="email" placeholder="rajesh@iet.calicut.ac.in">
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
        <button class="btn" type="submit" style="margin-top:8px">Create Account & Generate Password</button>
      </form>
    `;

    const dialog = showSheetModal('createStaffSheet', 'Create Staff Account', 'Generates account with secure one-time credentials.', html);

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
            <label for="editAccEmail">Email Address</label>
            <input id="editAccEmail" name="email" type="email" value="${esc(u.email || '')}" placeholder="e.g. user@iet.calicut.ac.in">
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
          <div style="font-size:13px;color:var(--muted);font-weight:600">Target User</div>
          <div style="font-size:17px;font-weight:750;color:var(--text);margin-top:2px">${esc(name)}</div>
          <div style="font-size:13px;color:var(--muted)">Username: <code>${esc(username)}</code></div>
        </div>

        <div class="field">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <label for="inputNewPassword" style="margin:0">New Password *</label>
            <button class="btn secondary small" type="button" id="btnGenPassword" style="font-size:11px;padding:3px 8px">
              ⚡ Generate Strong Password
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
    renderSecurity,
    wireEvents,
    loadCurriculum,
    loadAcademicBatches
  };
}
