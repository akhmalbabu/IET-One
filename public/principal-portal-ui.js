// IET One — Apple-Grade Principal Portal UI & Client Controller
// 5 Exact Sections: Overview, Departments, HoD Recruitment & Assign, Reports, Security.

export function createPrincipalPortal(ctx) {
  const { esc, badge, card, metric, header, empty, api, toast, pathFor, getState, reloadState, goTo, render } = ctx;

  const principalState = {
    // Overview data
    overviewData: null,
    overviewLoading: false,

    // Departments Directory & Drawer
    departmentsData: null,
    departmentsLoading: false,
    deptSearch: '',
    deptFilter: 'ALL', // 'ALL' | 'BRANCHES' | 'GENERAL' | 'ASSIGNED' | 'VACANT'
    activeDrawerDeptId: null,
    drawerData: null,
    drawerLoading: false,

    // HoD Recruitment & Assign
    hodsData: null,
    hodsLoading: false,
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

    // Reports
    activeReport: 'department-summary', // 'department-summary' | 'attendance-health' | 'package-pipeline' | 'progression'
    reportFilterDeptId: '',
    reportFilterSemesterNo: '',
    reportsData: null,
    reportsLoading: false,

    // Security
    securityData: null,
    securityLoading: false
  };

  function S() { return getState(); }

  // -------------------------------------------------------------
  // DATA FETCHING HELPERS
  // -------------------------------------------------------------
  async function fetchOverview() {
    if (principalState.overviewLoading) return;
    principalState.overviewLoading = true;
    try {
      const data = await api('/api/principal/overview');
      principalState.overviewData = data;
      render();
    } catch (e) {
      console.error('Fetch overview failed:', e);
    } finally {
      principalState.overviewLoading = false;
    }
  }

  async function fetchDepartments() {
    if (principalState.departmentsLoading) return;
    principalState.departmentsLoading = true;
    try {
      const data = await api('/api/principal/departments');
      principalState.departmentsData = data.departments || [];
      render();
    } catch (e) {
      console.error('Fetch departments failed:', e);
    } finally {
      principalState.departmentsLoading = false;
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
      render();
    } catch (e) {
      toast(e.message || 'Failed to load department drawer.', true);
      closeDrawer();
    } finally {
      principalState.drawerLoading = false;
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
    try {
      const data = await api('/api/principal/hods');
      principalState.hodsData = data;
      render();
    } catch (e) {
      console.error('Fetch HODs failed:', e);
    } finally {
      principalState.hodsLoading = false;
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
      render();
    } catch (e) {
      console.error('Load eligible faculty failed:', e);
    } finally {
      principalState.eligibleFacultyLoading = false;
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
      render();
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
    try {
      const params = new URLSearchParams({
        report: principalState.activeReport
      });
      if (principalState.reportFilterDeptId) params.set('departmentId', principalState.reportFilterDeptId);
      if (principalState.reportFilterSemesterNo) params.set('semesterNo', principalState.reportFilterSemesterNo);

      const data = await api(`/api/principal/reports?${params.toString()}`);
      principalState.reportsData = data;
      render();
    } catch (e) {
      console.error('Fetch reports failed:', e);
    } finally {
      principalState.reportsLoading = false;
    }
  }

  async function fetchSecurity() {
    if (principalState.securityLoading) return;
    principalState.securityLoading = true;
    try {
      const data = await api('/api/principal/security');
      principalState.securityData = data;
      render();
    } catch (e) {
      console.error('Fetch security failed:', e);
    } finally {
      principalState.securityLoading = false;
    }
  }

  // -------------------------------------------------------------
  // 1. OVERVIEW
  // -------------------------------------------------------------
  function renderOverview() {
    if (!principalState.overviewData && !principalState.overviewLoading) {
      fetchOverview();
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
          <span class="alert-banner-icon" aria-hidden="true">⚠️</span>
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
          <span class="alert-banner-icon" aria-hidden="true" style="color:var(--teal)">✓</span>
          <div>
            <strong style="color:var(--ink)">Full HOD Leadership Coverage</strong>
            <p style="margin:2px 0 0;font-size:13px;color:var(--muted)">
              All academic branches and the General Department have active appointed Heads of Department.
            </p>
          </div>
        </div>
      </div>
    `;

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
          <strong>${esc(a.action.replaceAll('_',' '))}</strong>
          <small>${esc(a.reason || `${a.entity_type} #${a.entity_id}`)} · ${esc(a.actor_name || 'System')}</small>
        </div>
        <small style="color:var(--muted);white-space:nowrap;font-size:11px">${esc(a.created_at.slice(0,16))}</small>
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
      `<div class="grid">${vacancyBanner}${kpiCards}${quickActions}${readinessCard}${auditCard}</div>` +
      renderDrawer();
  }

  // -------------------------------------------------------------
  // 2. DEPARTMENTS DIRECTORY & READ-ONLY MONITORING DRAWER
  // -------------------------------------------------------------
  function renderDepartments() {
    if (!principalState.departmentsData && !principalState.departmentsLoading) {
      fetchDepartments();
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
            <p style="margin:0 0 6px;color:var(--muted);font-size:13px">${esc(hod.employee_no)} · ${esc(hod.email || hod.username)}</p>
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
    if (!principalState.hodsData && !principalState.hodsLoading) {
      fetchHods();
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
                ? `Current Head: <strong>${esc(generalDept.hod_name)}</strong> (${esc(generalDept.hod_employee_no)}) · ${esc(generalDept.email || generalDept.username)} · Appointed ${esc(generalDept.appointed_at || '—')}`
                : `<span style="color:var(--orange)">No Head of Department is appointed for General subjects.</span>`}
            </p>
            <small class="helper">Oversees first-year foundation curriculum (Mathematics, Physics, Chemistry, Engineering Graphics) across all branches.</small>
          </div>
          <div class="actions" style="margin:0">
            <button class="btn small" type="button" data-recruit-hod="${generalDept.id}">
              ${generalDept.appointment_id ? 'Replace General HoD' : 'Appoint General HoD'}
            </button>
            ${generalDept.appointment_id ? `<button class="btn secondary small" type="button" data-reset-hod-pwd="${generalDept.id}">Reset Password</button>` : ''}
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
        ? `<div class="row-main"><strong>${esc(d.hod_name)}</strong><small>${esc(d.hod_employee_no || '')}</small></div>`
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
          <td>${esc(d.name)}</td>
          <td>${typeBadge}</td>
          <td>${hodCell}</td>
          <td>${credentialsCell}</td>
          <td style="font-variant-numeric:tabular-nums">${esc(d.appointed_at || '—')}</td>
          <td>${pwdStatusCell}</td>
          <td>
            <div class="actions" style="margin:0">
              <button class="btn secondary small" type="button" data-recruit-hod="${d.id}">
                ${d.appointment_id ? 'Replace HoD' : 'Recruit & Assign'}
              </button>
              ${d.appointment_id ? `<button class="btn secondary small" type="button" data-reset-hod-pwd="${d.id}">Reset Pwd</button>` : ''}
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
      renderOneTimeModal();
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
        <button type="button" class="${mode === 'ASSIGN' ? 'active' : ''}" data-hod-mode="ASSIGN">2. Assign Existing Faculty</button>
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
              <label for="recruitEmail">Institutional Email</label>
              <input name="email" type="email" id="recruitEmail" required placeholder="e.g. hod_gen@ietcalicut.edu">
            </div>
          </div>
          <div class="field">
            <label for="recruitInitialPwd">Initial One-Time Password (Optional)</label>
            <input name="initialPassword" id="recruitInitialPwd" placeholder="Leave blank to auto-generate strong password">
            <small class="helper">Account will be flagged with must_change_password = 1 on first sign-in.</small>
          </div>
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
      // MODE 2: ASSIGN EXISTING FACULTY
      const facultyOptions = faculty.length ? faculty.map(f => {
        if (f.isClassTutor) {
          return `<option value="${f.id}" disabled style="color:var(--orange)">[ Currently Class Tutor (Ineligible) ] — ${esc(f.legal_name)} (${esc(f.employee_no)})</option>`;
        }
        if (f.isCurrentHod) {
          return `<option value="${f.id}" disabled style="color:var(--muted)">[ Currently Active HOD ] — ${esc(f.legal_name)} (${esc(f.employee_no)})</option>`;
        }
        return `<option value="${f.id}">${esc(f.legal_name)} (${esc(f.employee_no)})</option>`;
      }).join('') : '<option value="" disabled>No eligible faculty members found in this department.</option>';

      formContent = `
        <form class="form" id="assignHodForm">
          <div class="field">
            <label for="assignDeptSelect">Department</label>
            <select name="departmentId" id="assignDeptSelect" required>
              ${depts.map(d => `<option value="${d.id}" ${d.id === selectedDeptId ? 'selected' : ''}>${esc(d.code)} · ${esc(d.name)}${d.is_general ? ' (General Dept)' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="assignFacultySelect">Select Eligible Faculty Member</label>
            <select name="staffId" id="assignFacultySelect" required ${principalState.eligibleFacultyLoading ? 'disabled' : ''}>
              ${principalState.eligibleFacultyLoading ? '<option>Loading faculty roster…</option>' : facultyOptions}
            </select>
            <small class="helper" style="color:var(--ink);display:block;margin-top:6px">
              <strong>Mandatory Rule (Strict HOD ≠ Class Tutor):</strong> Faculty members currently serving as an active Class Tutor cannot be appointed as HOD until relieved from tutor duties.
            </small>
          </div>
          <div class="field">
            <label for="assignNotes">Appointment Notes / Order Ref</label>
            <textarea name="notes" id="assignNotes" placeholder="Order No., seniority rotation, etc."></textarea>
          </div>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn secondary" type="button" id="cancelAssignBtn">Cancel</button>
            <button class="btn" type="submit" ${!faculty.some(f => !f.isClassTutor && !f.isCurrentHod) ? 'disabled' : ''}>Promote & Appoint as HoD</button>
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
              <span class="helper" style="text-transform:uppercase;font-size:11px;letter-spacing:.04em">Temporary Password</span>
              <div style="font-size:20px;font-weight:700;font-family:monospace;color:var(--ink);background:rgba(255,255,255,.8);padding:8px 12px;border-radius:8px;border:1px solid rgba(0,0,0,.08);margin-top:4px">
                ${esc(creds.temporaryPassword || creds.initialPassword)}
              </div>
            </div>
          </section>
          <p class="helper" style="margin-top:14px;color:var(--orange)">
            ⚠️ This temporary password will only be displayed once. The account will require a password change on first sign-in.
          </p>
          <div class="actions" style="margin-top:20px;justify-content:flex-end">
            <button class="btn" type="button" id="dismissOneTimeModalBtn">I Have Saved These Credentials</button>
          </div>
        </div>
      </dialog>
    `;
  }

  // -------------------------------------------------------------
  // 4. REPORTS (4 Real SQLite Reports + CSV + Print)
  // -------------------------------------------------------------
  function renderReports() {
    if (!principalState.reportsData && !principalState.reportsLoading) {
      fetchReports();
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

    // iOS Segmented Control between 4 Reports
    const reportTabs = `
      <nav class="segmented-control span-12" aria-label="Institution reports switcher" style="margin-bottom:16px">
        <button type="button" class="${reportKind === 'department-summary' ? 'active' : ''}" data-report-tab="department-summary">1. Dept & Academic Summary</button>
        <button type="button" class="${reportKind === 'attendance-health' ? 'active' : ''}" data-report-tab="attendance-health">2. Attendance Health & Defaulters</button>
        <button type="button" class="${reportKind === 'package-pipeline' ? 'active' : ''}" data-report-tab="package-pipeline">3. Approval & Locking Pipeline</button>
        <button type="button" class="${reportKind === 'progression' ? 'active' : ''}" data-report-tab="progression">4. Batch Progression & History</button>
      </nav>
    `;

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
    if (!principalState.securityData && !principalState.securityLoading) {
      fetchSecurity();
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
    const permittedList = (governance.permitted || []).map(p => `<li style="margin-bottom:6px"><span style="color:var(--teal);margin-right:6px">✓</span> ${esc(p)}</li>`).join('');
    const prohibitedList = (governance.prohibited || []).map(p => `<li style="margin-bottom:6px"><span style="color:var(--red);margin-right:6px">✕</span> <strong>Strict Boundary:</strong> ${esc(p)}</li>`).join('');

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
          <strong>${esc(a.action.replaceAll('_',' '))}</strong>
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
      renderOneTimeModal();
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

    // 7. Reset HOD Password Trigger
    document.querySelectorAll('[data-reset-hod-pwd]').forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.resetHodPwd);
        if (!confirm('Generate a one-time temporary password for this HOD account?')) return;
        try {
          const res = await api(`/api/principal/hods/${id}/reset-password`, {
            method: 'POST',
            body: '{}'
          });
          toast('HOD password reset successfully.');
          principalState.oneTimeModalData = {
            name: res.name,
            username: res.username,
            temporaryPassword: res.temporaryPassword
          };
          render();
        } catch (e) {
          toast(e.message || 'Failed to reset password.', true);
        }
      };
    });

    // 8. HOD Appointment History Modal Triggers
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
        fetchReports();
      };
    });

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
    if (printBtn) printBtn.onclick = () => window.print();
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
