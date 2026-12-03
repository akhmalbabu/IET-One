// Modular Bento Cohort Control Board, Day-1 Onboarding, Readiness Check, and Alumni Archive UI
// Zero emojis — strictly inline SVGs via ctx.ietIcon / window.ietIcon and Light/Dark CSS variables.

export function createCohortControl(ctx) {
  const { esc, api, toast, reloadState } = ctx;
  const ietIcon = ctx.ietIcon || window.ietIcon || (() => '');

  const cohortState = {
    viewMode: 'cohorts', // 'cohorts' | 'batches' | 'alumni'
    boardData: null,
    boardLoading: false,
    boardError: null,
    onboardingModalOpen: false,
    openAyModalOpen: false,
    createCohortModalOpen: false,
    readinessModal: null, // { cohortId, data, loading, mode: 'transition' | 'graduate' }
    reAdmitModalStudent: null,
    alumniData: null,
    alumniLoading: false,
    alumniFilters: { search: '', departmentId: '', schemeId: '', graduationYear: '', cohortId: '' },
    transcriptModal: null
  };

  async function loadBoard(force = false) {
    if (cohortState.boardLoading && !force) return;
    if (cohortState.boardData && !force) return;
    cohortState.boardLoading = true;
    cohortState.boardError = null;
    try {
      cohortState.boardData = await api('/api/admin/cohorts');
    } catch (e) {
      cohortState.boardError = e.message || 'Failed to load cohorts board.';
    } finally {
      cohortState.boardLoading = false;
      ctx.render();
    }
  }

  async function loadAlumni(force = false) {
    if (cohortState.alumniLoading && !force) return;
    if (cohortState.alumniData && !force) return;
    cohortState.alumniLoading = true;
    try {
      const f = cohortState.alumniFilters;
      const params = new URLSearchParams();
      if (f.search) params.set('q', f.search);
      if (f.departmentId) params.set('departmentId', f.departmentId);
      if (f.schemeId) params.set('schemeId', f.schemeId);
      if (f.graduationYear) params.set('graduationYear', f.graduationYear);
      if (f.cohortId) params.set('cohortId', f.cohortId);
      cohortState.alumniData = await api(`/api/archive/alumni?${params.toString()}`);
    } catch (e) {
      toast(e.message || 'Unable to load Alumni Archive.', true);
    } finally {
      cohortState.alumniLoading = false;
      ctx.render();
    }
  }

  async function openReadinessModal(cohortId, mode = 'transition') {
    cohortState.readinessModal = { cohortId, data: null, loading: true, mode };
    ctx.render();
    try {
      const data = await api(`/api/admin/cohorts/${cohortId}/readiness`);
      cohortState.readinessModal = { cohortId, data, loading: false, mode };
    } catch (e) {
      toast(e.message || 'Unable to fetch readiness check.', true);
      cohortState.readinessModal = null;
    }
    ctx.render();
  }

  async function openTranscriptModal(studentId) {
    cohortState.transcriptModal = { loading: true, data: null };
    ctx.render();
    try {
      const data = await api(`/api/archive/alumni/${studentId}/transcript`);
      cohortState.transcriptModal = { loading: false, data };
    } catch (e) {
      toast(e.message || 'Unable to load alumni transcript.', true);
      cohortState.transcriptModal = null;
    }
    ctx.render();
  }

  function renderOnboardingBanner(board) {
    const onboarded = Boolean(board?.onboardingState?.initial_onboarding_completed);
    if (onboarded) {
      return `
        <div class="alert-banner span-12" style="background:var(--surface-card);border:1px solid var(--border-subtle);margin-bottom:0">
          <div class="alert-banner-content">
            <span class="badge ok">${ietIcon('lock', 'iet-icon-xs')} Initial Onboarding Completed</span>
            <p class="sub" style="margin:0;font-size:13px">Strict annual admission gates active: only open S1 Fresh and S3 Lateral windows accept student admissions (plus Admin Year-Back Re-Admission).</p>
          </div>
          <span class="badge" style="font-size:11px">Governance Locked</span>
        </div>
      `;
    }
    return `
      <section class="card span-12" style="background:linear-gradient(135deg, rgba(0,122,255,0.08), rgba(52,199,89,0.08));border:1px solid rgba(0,122,255,0.22)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div style="max-width:680px">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <span class="badge warn">${ietIcon('zap', 'iet-icon-xs')} Day-1 Initial Setup Mode</span>
              <span class="badge">Multi-Year Cohort Initialization Unlocked</span>
            </div>
            <h2 class="section-title" style="margin:0">One-Time Multi-Year Onboarding Setup</h2>
            <p class="sub" style="margin:6px 0 0;font-size:13px">
              Provision all live B.Tech years at their current semesters (e.g., S1, S3, S5, S7 or S2, S4, S6, S8) with independent Master Schemes per batch. While Initial Onboarding is open, Class Tutors may onboard existing students into any cohort semester. Lock once initial college setup is finished.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button class="btn secondary" id="btnOpenDay1Onboarding" type="button">${ietIcon('layers')} Setup All 4 Live Cohorts</button>
            <button class="btn" id="btnCompleteDay1Onboarding" type="button">${ietIcon('lock')} Complete Initial Onboarding</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderAcademicYearHeaderCard(board) {
    const curAy = board?.currentAcademicYear;
    const allAys = board?.academicYears || [];
    const s1Cohort = board?.activeS1Cohort;
    const s3Cohort = board?.activeS3Cohort;
    const s1Open = Boolean(s1Cohort?.s1_gate_open);
    const s3Open = Boolean(s3Cohort?.s3_gate_open);

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <span class="badge ok">${ietIcon('calendar', 'iet-icon-xs')} Current Academic Year: ${esc(curAy?.code || 'Not Set')}</span>
              ${curAy && !curAy.s1_entry_cohort_id ? `<span class="badge warn">No S1 Entry Cohort Yet in ${esc(curAy.code)}</span>` : `<span class="badge">S1 Entry Cohort: ${esc(s1Cohort?.cohort_code || 'Created')}</span>`}
            </div>
            <h2 class="section-title" style="margin:0">Academic Cycle &amp; Annual Admission Gates</h2>
            <p class="sub" style="margin:4px 0 0;font-size:13px">Each cohort holds max 1 Odd + 1 Even semester inside one Academic Year. S1 and S3 gates auto-close on transition to Even semesters.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button class="btn secondary small" id="btnOpenNewAyModal" type="button">${ietIcon('plus')} Open Next Academic Year</button>
            <button class="btn small" id="btnOpenNewCohortModal" type="button" ${(curAy?.s1_entry_cohort_id && board?.onboardingState?.initial_onboarding_completed) ? 'title="Only 1 S1 entry cohort allowed per academic year"' : ''}>${ietIcon('plus')} New Entry Cohort</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:16px">
          <div style="padding:14px;border-radius:16px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <div style="font-size:12px;color:var(--text-muted);font-weight:600">First-Year Fresh Gate (S1)</div>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px">
                <span class="badge ${s1Open ? 'ok' : 'bad'}">${s1Open ? 'OPEN' : 'CLOSED'}</span>
                <small class="sub">${s1Cohort ? esc(s1Cohort.cohort_code) : 'No active S1 cohort'}</small>
              </div>
            </div>
            ${curAy ? `<button class="btn ${s1Open ? 'secondary' : ''} small" type="button" data-toggle-ay-gate="s1" data-ay-id="${curAy.id}" data-open="${s1Open ? '0' : '1'}" ${!s1Cohort ? 'disabled' : ''}>${s1Open ? 'Close Gate' : 'Re-open'}</button>` : ''}
          </div>

          <div style="padding:14px;border-radius:16px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <div style="font-size:12px;color:var(--text-muted);font-weight:600">Lateral Entry Gate (S3)</div>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px">
                <span class="badge ${s3Open ? 'ok' : 'bad'}">${s3Open ? 'OPEN' : 'CLOSED'}</span>
                <small class="sub">${s3Cohort ? esc(s3Cohort.cohort_code) : 'No active S3 cohort'}</small>
              </div>
            </div>
            ${curAy ? `<button class="btn ${s3Open ? 'secondary' : ''} small" type="button" data-toggle-ay-gate="s3" data-ay-id="${curAy.id}" data-open="${s3Open ? '0' : '1'}" ${!s3Cohort ? 'disabled' : ''}>${s3Open ? 'Close Gate' : 'Re-open'}</button>` : ''}
          </div>

          <div style="padding:14px;border-radius:16px;background:var(--surface-subtle);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px">
            <div style="width:100%">
              <label for="selectSwitchCurrentAy" style="font-size:12px;color:var(--text-muted);font-weight:600;display:block;margin-bottom:6px">Registered Academic Years</label>
              <div style="display:flex;gap:8px;align-items:center">
                <select id="selectSwitchCurrentAy" style="flex:1;min-height:34px;border-radius:10px;border:1px solid var(--input-border);background:var(--input-bg);padding:4px 10px;font-size:13px">
                  ${allAys.map(a => `<option value="${a.id}" ${a.is_current ? 'selected' : ''}>${esc(a.code)}${a.is_current ? ' (Current)' : ''}</option>`).join('')}
                </select>
                <button class="btn secondary small" id="btnActivateSelectedAy" type="button">Set Current</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderCohortCards(board) {
    const cohorts = board?.cohorts || [];
    if (!cohorts.length) {
      return `<section class="card span-12"><p class="empty">No active cohorts provisioned yet. Use Setup All 4 Live Cohorts or New Entry Cohort above.</p></section>`;
    }

    const cards = cohorts.map(c => {
      const semHistoryMap = new Map((c.semester_history || []).map(r => [r.semester_no, r]));
      const timeline = Array.from({ length: 8 }, (_, idx) => {
        const sNo = idx + 1;
        const rec = semHistoryMap.get(sNo);
        const isCurrent = sNo === c.current_semester;
        const isLocked = rec?.status === 'locked_archived';
        const pillStyle = isCurrent
          ? 'background:var(--pill-primary-bg);color:var(--pill-primary-text);font-weight:700;'
          : (isLocked
            ? 'background:rgba(52,199,89,0.14);color:var(--green-action);'
            : 'background:var(--surface-subtle);color:var(--text-muted);opacity:0.75;');
        return `<span title="${isLocked ? 'Archived & Locked' : (isCurrent ? 'Active Semester' : 'Upcoming')}" style="padding:3px 7px;border-radius:999px;font-size:11px;display:inline-flex;align-items:center;gap:3px;${pillStyle}">S${sNo}${isLocked ? ietIcon('lock', 'iet-icon-xs') : ''}</span>`;
      }).join('');

      const termColor = c.term_type === 'ODD' ? 'rgba(0,122,255,0.12);color:#0066CC' : 'rgba(88,86,214,0.12);color:#5856D6';
      let actionBtn = '';
      if (c.can_graduate) {
        actionBtn = `<button class="btn small" type="button" data-open-readiness="${c.id}" data-mode="graduate" style="background:var(--green-action);color:#fff">${ietIcon('award')} Graduate Cohort S8</button>`;
      } else if (c.can_transition_same_ay) {
        actionBtn = `<button class="btn small" type="button" data-open-readiness="${c.id}" data-mode="transition">${ietIcon('arrow-right')} Promote S${c.current_semester} &rarr; S${c.current_semester + 1} (Even)</button>`;
      } else if (c.requires_new_ay) {
        actionBtn = `<button class="btn secondary small" type="button" data-open-readiness="${c.id}" data-mode="transition">${ietIcon('calendar')} Move S${c.current_semester} &rarr; S${c.current_semester + 1} (Next AY)</button>`;
      }

      return `
        <article class="card span-6" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
          <div>
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <h3 style="margin:0;font-size:17px;font-weight:750">${esc(c.label)}</h3>
                  <span class="badge" style="background:var(--surface-subtle);font-size:11px">${esc(c.scheme_name || c.scheme_code)}</span>
                </div>
                <small class="sub" style="display:block;margin-top:4px">
                  Running in AY <strong>${esc(c.current_academic_year_code)}</strong> &middot; ${c.active_branch_count} Branches &middot; ${c.active_student_count} Active Students
                </small>
              </div>
              <span class="badge" style="background:${termColor};font-weight:750;font-size:12px">S${c.current_semester} &middot; ${esc(c.term_type)}</span>
            </div>

            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:12px">${timeline}</div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border-subtle)">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${c.current_semester === 1 ? `<span class="badge ${c.s1_gate_open ? 'ok' : 'bad'}" style="font-size:11px">S1 Gate: ${c.s1_gate_open ? 'Open' : 'Closed'}</span>` : ''}
              ${c.current_semester === 3 ? `<span class="badge ${c.s3_gate_open ? 'ok' : 'bad'}" style="font-size:11px">S3 Lateral: ${c.s3_gate_open ? 'Open' : 'Closed'}</span>` : ''}
              ${c.requires_new_ay ? `<span class="badge warn" style="font-size:11px">Requires New AY for S${c.current_semester + 1}</span>` : ''}
            </div>
            ${actionBtn}
          </div>
        </article>
      `;
    }).join('');

    return cards;
  }

  function renderYearBackSection(board) {
    const list = board?.yearBackStudents || [];
    if (!list.length) return '';
    return `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap">
          <div>
            <h2 class="section-title" style="margin:0">Detained / Year-Back Students (${list.length})</h2>
            <p class="sub" style="margin:4px 0 0;font-size:13px">Admin-only exception workflow to re-admit held-back students into an active junior cohort with an audited reason.</p>
          </div>
        </div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Student Name</th>
                <th>Branch</th>
                <th>Prior Cohort</th>
                <th>Status</th>
                <th>Reason</th>
                <th style="text-align:right">Action</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(s => `
                <tr>
                  <td style="font-weight:700">${esc(s.register_number)}</td>
                  <td>${esc(s.legal_name)}</td>
                  <td>${esc(s.department_code || '—')}</td>
                  <td>${esc(s.cohort_code || s.admission_cohort_year || '—')}</td>
                  <td><span class="badge ${s.academic_status === 'discontinued' ? 'bad' : 'warn'}">${esc(s.academic_status)}</span></td>
                  <td style="max-width:260px;font-size:12px;color:var(--text-secondary)">${esc(s.last_reason || '—')}</td>
                  <td style="text-align:right">
                    <button class="btn small" type="button" data-open-readmit="${s.student_id}">${ietIcon('refresh', 'iet-icon-xs')} Re-Admit to Junior Cohort</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderModals(board) {
    let html = '';
    const schemes = board?.schemes || [];
    const currentAy = board?.currentAcademicYear;
    const baseYear = Number((currentAy?.code || '2026').slice(0, 4));

    // 1. Day-1 Multi-Year Onboarding Modal
    if (cohortState.onboardingModalOpen) {
      const defaults = [
        { admYear: baseYear - 3, sem: 7, schemeId: schemes[schemes.length - 1]?.id || schemes[0]?.id },
        { admYear: baseYear - 2, sem: 5, schemeId: schemes[0]?.id },
        { admYear: baseYear - 1, sem: 3, schemeId: schemes[0]?.id },
        { admYear: baseYear, sem: 1, schemeId: schemes[0]?.id }
      ];
      html += `
        <dialog class="modal-sheet modal-lg" id="day1OnboardingModal" open aria-labelledby="day1Title">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="day1Title">Day-1 Multi-Year Onboarding</h2>
                <p>Configure all existing B.Tech cohorts, their starting semester today, and their Master Scheme.</p>
              </div>
              <button class="btn secondary" id="closeDay1ModalBtn" type="button">Close</button>
            </div>
            <form id="day1OnboardingForm" class="form" style="margin-top:16px">
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Include</th>
                      <th>Admission Year</th>
                      <th>Cohort Label</th>
                      <th>Current Running Semester</th>
                      <th>Master Scheme</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${defaults.map((row, idx) => `
                      <tr>
                        <td><input type="checkbox" name="includeRow_${idx}" checked></td>
                        <td><input type="number" name="admYear_${idx}" value="${row.admYear}" min="2015" max="2100" style="width:92px"></td>
                        <td><span class="badge">${row.admYear}–${String(row.admYear + 4).slice(-2)}</span></td>
                        <td>
                          <select name="sem_${idx}">
                            ${[1,2,3,4,5,6,7,8].map(n => `<option value="${n}" ${n === row.sem ? 'selected' : ''}>S${n} (${n % 2 === 1 ? 'Odd' : 'Even'})</option>`).join('')}
                          </select>
                        </td>
                        <td>
                          <select name="scheme_${idx}">
                            ${schemes.map(sc => `<option value="${sc.id}" ${sc.id === row.schemeId ? 'selected' : ''}>${esc(sc.name)} (${esc(sc.code)})</option>`).join('')}
                          </select>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
              <label style="display:flex;align-items:center;gap:8px;margin-top:12px;cursor:pointer">
                <input type="checkbox" id="day1CompleteAfter">
                <span style="font-size:13px">Immediately lock Initial Onboarding after provisioning</span>
              </label>
              <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px">
                <button class="btn secondary" type="button" id="cancelDay1ModalBtn">Cancel</button>
                <button class="btn" type="submit" id="submitDay1OnboardingBtn">Provision Selected Cohorts</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    // 2. Open Next Academic Year Modal
    if (cohortState.openAyModalOpen) {
      const nextStartYear = baseYear + 1;
      const suggestedCode = `${nextStartYear}-${String(nextStartYear + 1).slice(-2)}`;
      html += `
        <dialog class="modal-sheet modal-sm" id="openNewAyModal" open aria-labelledby="newAyTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="newAyTitle">Open Next Academic Year</h2>
                <p>Unlocks Even-to-Odd semester transitions and allows creating 1 new S1 entry cohort.</p>
              </div>
              <button class="btn secondary" id="closeNewAyModalBtn" type="button">Close</button>
            </div>
            <form id="openNewAyForm" class="form" style="margin-top:16px">
              <div class="field">
                <label for="newAyCode">Academic Year Code (YYYY-YY) *</label>
                <input id="newAyCode" name="code" required value="${suggestedCode}" pattern="\\d{4}-\\d{2}" placeholder="2027-28">
              </div>
              <div class="form two">
                <div class="field">
                  <label for="newAyStart">Starts On *</label>
                  <input id="newAyStart" name="startsOn" type="date" required value="${nextStartYear}-07-01">
                </div>
                <div class="field">
                  <label for="newAyEnd">Ends On *</label>
                  <input id="newAyEnd" name="endsOn" type="date" required value="${nextStartYear + 1}-06-30">
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
                <button class="btn secondary" type="button" id="cancelNewAyModalBtn">Cancel</button>
                <button class="btn" type="submit">Create &amp; Activate Academic Year</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    // 3. New Single Cohort Modal
    if (cohortState.createCohortModalOpen) {
      const ayList = board?.academicYears || [];
      html += `
        <dialog class="modal-sheet modal-sm" id="createCohortModal" open aria-labelledby="createCohortTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="createCohortTitle">New Entry Cohort</h2>
                <p>Provision all active Academic Branches for an Academic Year under a selected Master Scheme.</p>
              </div>
              <button class="btn secondary" id="closeCreateCohortBtn" type="button">Close</button>
            </div>
            <form id="createCohortForm" class="form" style="margin-top:16px">
              <div class="field">
                <label for="ccAySelect">Target Academic Year *</label>
                <select id="ccAySelect" name="academicYearId" required>
                  ${ayList.map(a => `<option value="${a.id}" ${a.is_current ? 'selected' : ''}>${esc(a.code)}${a.s1_entry_cohort_id ? ' (Has S1 Cohort)' : ''}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="ccSchemeSelect">Master Scheme *</label>
                <select id="ccSchemeSelect" name="schemeId" required>
                  ${schemes.map(sc => `<option value="${sc.id}">${esc(sc.name)} (${esc(sc.code)})</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="ccSection">Default Section</label>
                <input id="ccSection" name="section" value="A" maxlength="4" style="text-transform:uppercase">
              </div>
              <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
                <button class="btn secondary" type="button" id="cancelCreateCohortBtn">Cancel</button>
                <button class="btn" type="submit">Provision S1 Cohort</button>
              </div>
            </form>
          </div>
        </dialog>
      `;
    }

    // 4. Pre-Transition Readiness Check / S8 Graduation Modal
    if (cohortState.readinessModal) {
      const rm = cohortState.readinessModal;
      const d = rm.data;
      const isGrad = rm.mode === 'graduate';
      html += `
        <dialog class="modal-sheet modal-lg" id="cohortReadinessModal" open aria-labelledby="readinessTitle">
          <div class="modal-sheet-inner">
            <div class="sheet-header">
              <div>
                <h2 id="readinessTitle">${isGrad ? `Graduate B.Tech Cohort ${esc(d?.cohort?.cohort_code || '')}` : `Cohort Readiness &amp; Transition: ${esc(d?.cohort?.cohort_code || '')}`}</h2>
                <p>${d ? (isGrad ? 'Archives S8 and marks completing students as Alumni without affecting other cohorts.' : `Current: S${d.cohort.current_semester} (${d.currentTerm}) -> Target: S${d.nextSemester} (${d.nextTerm}). Closing S${d.cohort.current_semester} makes attendance & marks permanently immutable.`) : 'Inspecting branch packages and enrollment readiness...'}</p>
              </div>
              <button class="btn secondary" id="closeReadinessModalBtn" type="button">Close</button>
            </div>
            ${rm.loading || !d ? `<p class="sub" style="padding:24px;text-align:center">Checking department readiness...</p>` : `
              ${!d.allPackagesApproved ? `
                <div class="alert-banner" style="margin-top:12px;border-color:rgba(255,149,0,.35);background:rgba(255,149,0,.08)">
                  <div class="alert-banner-content">
                    <span class="badge warn">${d.nonLockedBranches} Branch(es) Pending Final Lock</span>
                    <p style="margin:2px 0 0;font-size:13px">Warning: Some branches have not finalized &amp; locked class packages yet. Transitioning now will permanently archive S${d.cohort.current_semester} records for this cohort.</p>
                  </div>
                </div>
              ` : `
                <div class="alert-banner" style="margin-top:12px;border-color:rgba(52,199,89,.35);background:rgba(52,199,89,.08)">
                  <div class="alert-banner-content">
                    <span class="badge ok">All Branches Finalized</span>
                    <p style="margin:2px 0 0;font-size:13px">Every branch class package is Approved &amp; Locked. Safe to proceed.</p>
                  </div>
                </div>
              `}

              <div class="table-scroll" style="max-height:200px;overflow-y:auto;margin-top:12px">
                <table>
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Batch</th>
                      <th>Tutor</th>
                      <th>Students</th>
                      <th>Class Package</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(d.branches || []).map(b => `
                      <tr>
                        <td><strong>${esc(b.department_code)}</strong></td>
                        <td>${esc(b.batch_code)}</td>
                        <td>${esc(b.tutor_name || 'Unassigned')}</td>
                        <td>${b.student_count}</td>
                        <td><span class="badge ${b.package_status === 'APPROVED' ? 'ok' : 'warn'}">${esc(b.package_status || 'DRAFT')}</span></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>

              <form id="cohortTransitionConfirmForm" class="form" style="margin-top:14px">
                ${!isGrad && d.needsNewAyForTransition ? `
                  <div class="field">
                    <label for="targetAySelect">Target Academic Year (Required for Even &rarr; Odd Transition) *</label>
                    ${(d.availableTargetAcademicYears || []).length ? `
                      <select id="targetAySelect" name="targetAcademicYearId" required>
                        ${d.availableTargetAcademicYears.map(ay => `<option value="${ay.id}">${esc(ay.code)} (${esc(ay.starts_on)} to ${esc(ay.ends_on)})</option>`).join('')}
                      </select>
                    ` : `<p class="badge bad">No newer Academic Year available yet. Close this dialog and click "Open Next Academic Year" first.</p>`}
                  </div>
                ` : ''}

                <details style="border:1px solid var(--border-subtle);border-radius:12px;padding:10px 14px;background:var(--surface-subtle)">
                  <summary style="cursor:pointer;font-weight:650;font-size:13px">Mark Exceptions: Year-Back (Detained) or Discontinued Students (${(d.students || []).length} enrolled)</summary>
                  <div style="max-height:180px;overflow-y:auto;margin-top:10px;display:flex;flex-direction:column;gap:6px">
                    ${(d.students || []).map(st => `
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border-subtle);font-size:12px">
                        <span><strong>${esc(st.register_number)}</strong> &middot; ${esc(st.legal_name)} (${esc(st.department_code)})</span>
                        <select name="studentException_${st.student_id}" style="min-height:28px;border-radius:8px;font-size:12px;border:1px solid var(--input-border);background:var(--input-bg)">
                          <option value="PROMOTE">${isGrad ? 'Graduate (Alumni)' : `Promote to S${d.nextSemester}`}</option>
                          <option value="YEAR_BACK">Hold Back (Year-Back)</option>
                          <option value="DISCONTINUED">Discontinued</option>
                        </select>
                      </div>
                    `).join('') || '<p class="sub">No active students in cohort.</p>'}
                  </div>
                </details>

                <div class="field" style="margin-top:10px">
                  <label for="transitionReason">Audit Note / Order Reference</label>
                  <input id="transitionReason" name="reason" placeholder="${isGrad ? 'Final S8 Graduation & Alumni Archival' : `End-semester closure & promotion to S${d.nextSemester}`}">
                </div>

                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
                  <button class="btn secondary" type="button" id="cancelReadinessModalBtn">Cancel</button>
                  <button class="btn" type="submit" id="confirmCohortTransitionBtn" ${(!isGrad && d.needsNewAyForTransition && !(d.availableTargetAcademicYears || []).length) ? 'disabled' : ''}>
                    ${isGrad ? `Confirm Graduation &amp; Archive Cohort ${esc(d.cohort.cohort_code)}` : `Confirm Archive S${d.cohort.current_semester} &amp; Open S${d.nextSemester}`}
                  </button>
                </div>
              </form>
            `}
          </div>
        </dialog>
      `;
    }

    // 5. Year-Back Re-Admission Modal
    if (cohortState.reAdmitModalStudent) {
      const st = (board?.yearBackStudents || []).find(x => x.student_id === cohortState.reAdmitModalStudent);
      const activeCohorts = board?.cohorts || [];
      if (st) {
        html += `
          <dialog class="modal-sheet modal-sm" id="reAdmitStudentModal" open aria-labelledby="reAdmitTitle">
            <div class="modal-sheet-inner">
              <div class="sheet-header">
                <div>
                  <h2 id="reAdmitTitle">Admin Re-Admission</h2>
                  <p>Map ${esc(st.legal_name)} (${esc(st.register_number)}) into an active junior cohort.</p>
                </div>
                <button class="btn secondary" id="closeReAdmitBtn" type="button">Close</button>
              </div>
              <form id="reAdmitStudentForm" class="form" style="margin-top:16px">
                <input type="hidden" name="studentId" value="${st.student_id}">
                <div class="field">
                  <label for="reAdmitTargetCohort">Target Active Junior Cohort *</label>
                  <select id="reAdmitTargetCohort" name="targetCohortId" required>
                    ${activeCohorts.map(c => `<option value="${c.id}">${esc(c.label)} &middot; Currently S${c.current_semester} (${esc(c.scheme_code)})</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="reAdmitReason">Mandatory Re-Admission Order / Reason *</label>
                  <textarea id="reAdmitReason" name="reason" minlength="4" required placeholder="Re-admitted under university year-back readmission memo #..."></textarea>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
                  <button class="btn secondary" type="button" id="cancelReAdmitBtn">Cancel</button>
                  <button class="btn" type="submit">Confirm Re-Admission</button>
                </div>
              </form>
            </div>
          </dialog>
        `;
      }
    }

    return html;
  }

  function renderTranscriptModal() {
    if (!cohortState.transcriptModal) return '';
    const tm = cohortState.transcriptModal;
    const d = tm.data;
    return `
      <dialog class="modal-sheet modal-lg" id="alumniTranscriptModal" open aria-labelledby="transcriptTitle">
        <div class="modal-sheet-inner">
          <div class="sheet-header">
            <div>
              <h2 id="transcriptTitle">Official S1–S8 Historical Record: ${d ? esc(d.student.legal_name) : 'Loading...'}</h2>
              <p>${d ? `${esc(d.student.register_number)} &middot; ${esc(d.student.department_name)} &middot; Cohort ${esc(d.student.cohort_code || '')}` : 'Retrieving immutable semester archives...'}</p>
            </div>
            <div style="display:flex;gap:8px">
              ${d ? `<button class="btn secondary small" id="btnPrintAlumniTranscript" type="button">${ietIcon('printer')} Print Transcript</button>` : ''}
              <button class="btn secondary" id="closeTranscriptModalBtn" type="button">Close</button>
            </div>
          </div>
          ${tm.loading || !d ? `<p class="sub" style="padding:24px;text-align:center">Loading semester records...</p>` : `
            <div style="display:flex;flex-direction:column;gap:14px;margin-top:14px;max-height:60vh;overflow-y:auto">
              ${(d.semesters || []).map(sem => `
                <section style="border:1px solid var(--border-subtle);border-radius:14px;padding:12px 14px;background:var(--surface-subtle)">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
                    <strong>Semester ${sem.semester_no} (${esc(sem.class_name)})</strong>
                    <div style="display:flex;gap:6px">
                      <span class="badge">${esc(sem.academic_year_code)} &middot; ${esc(sem.term_type || '')}</span>
                      <span class="badge ${sem.record_status === 'locked_archived' ? 'ok' : ''}">${sem.record_status === 'locked_archived' ? 'Locked & Archived' : esc(sem.enrollment_status)}</span>
                    </div>
                  </div>
                  <div class="table-scroll">
                    <table>
                      <thead>
                        <tr><th>Code</th><th>Subject</th><th>Credits</th><th>Att. %</th><th>Internal (/50)</th></tr>
                      </thead>
                      <tbody>
                        ${(sem.subjects || []).map(sub => `
                          <tr>
                            <td><code>${esc(sub.subject_code)}</code></td>
                            <td>${esc(sub.subject_title)}</td>
                            <td>${sub.credits}</td>
                            <td>${sub.attendance_percentage !== null && sub.attendance_percentage !== undefined ? `${sub.attendance_percentage}%` : '—'}</td>
                            <td><strong>${sub.final_internal_mark !== null && sub.final_internal_mark !== undefined ? sub.final_internal_mark : '—'}</strong></td>
                          </tr>
                        `).join('') || `<tr><td colspan="5" class="sub">No subject records logged in this semester.</td></tr>`}
                      </tbody>
                    </table>
                  </div>
                </section>
              `).join('') || '<p class="empty">No historical semesters recorded.</p>'}
            </div>
          `}
        </div>
      </dialog>
    `;
  }

  function renderAlumniArchiveSection(options = {}) {
    if (!cohortState.alumniData && !cohortState.alumniLoading) {
      loadAlumni();
    }
    const data = cohortState.alumniData;
    const hideDeptFilter = Boolean(options.hideDeptFilter || data?.scopedDepartmentId);

    if (!data && cohortState.alumniLoading) {
      return `<section class="card span-12"><p class="sub" style="padding:20px;text-align:center">Loading Alumni Archive...</p></section>`;
    }

    const students = data?.students || [];
    const graduatedCohorts = data?.graduatedCohorts || [];
    const departments = data?.departments || [];
    const schemes = data?.schemes || [];
    const f = cohortState.alumniFilters;

    return `
      <section class="card span-12">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <h2 class="section-title" style="margin:0">Graduated Cohorts &amp; Alumni Archive (${students.length})</h2>
            <p class="sub" style="margin:4px 0 0;font-size:13px">Permanently read-only institutional record of graduated batches and S1–S8 historical transcripts.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${graduatedCohorts.map(gc => `<span class="badge ok">${esc(gc.cohort_code)} &middot; ${gc.alumni_count} Alumni</span>`).join('')}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin-bottom:14px">
          <input type="search" id="alumniSearchInput" placeholder="Search Reg No or Name" value="${esc(f.search)}">
          ${!hideDeptFilter ? `
            <select id="alumniDeptSelect">
              <option value="">All Branches</option>
              ${departments.map(d => `<option value="${d.id}" ${String(f.departmentId) === String(d.id) ? 'selected' : ''}>${esc(d.name)} (${esc(d.code)})</option>`).join('')}
            </select>
          ` : ''}
          <select id="alumniSchemeSelect">
            <option value="">All Schemes</option>
            ${schemes.map(s => `<option value="${s.id}" ${String(f.schemeId) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
          <select id="alumniCohortSelect">
            <option value="">All Graduated Cohorts</option>
            ${graduatedCohorts.map(c => `<option value="${c.id}" ${String(f.cohortId) === String(c.id) ? 'selected' : ''}>${esc(c.label)} (${c.expected_graduation_year})</option>`).join('')}
          </select>
        </div>

        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Name</th>
                <th>Branch</th>
                <th>Cohort</th>
                <th>Scheme</th>
                <th>Graduation Year</th>
                <th>Status</th>
                <th style="text-align:right">Record</th>
              </tr>
            </thead>
            <tbody>
              ${students.map(s => `
                <tr>
                  <td style="font-weight:700">${esc(s.register_number)}</td>
                  <td>${esc(s.legal_name)}</td>
                  <td>${esc(s.department_code)}</td>
                  <td>${esc(s.cohort_code || s.admission_cohort_year || '—')}</td>
                  <td>${esc(s.scheme_code || '—')}</td>
                  <td>${esc(s.expected_graduation_year || '—')}</td>
                  <td><span class="badge ${s.academic_status === 'graduated' ? 'ok' : 'bad'}">${s.academic_status === 'graduated' ? 'Alumni' : esc(s.academic_status)}</span></td>
                  <td style="text-align:right">
                    <button class="btn secondary small" type="button" data-view-alumni-transcript="${s.student_id}">${ietIcon('file-text', 'iet-icon-xs')} View S1–S8 Transcript</button>
                  </td>
                </tr>
              `).join('') || `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">No graduated alumni records match the current filter.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
      ${renderTranscriptModal()}
    `;
  }

  function wireAlumniEvents() {
    const search = document.getElementById('alumniSearchInput');
    if (search) {
      search.onchange = () => {
        cohortState.alumniFilters.search = search.value;
        loadAlumni(true);
      };
    }
    const deptSel = document.getElementById('alumniDeptSelect');
    if (deptSel) {
      deptSel.onchange = () => {
        cohortState.alumniFilters.departmentId = deptSel.value;
        loadAlumni(true);
      };
    }
    const schSel = document.getElementById('alumniSchemeSelect');
    if (schSel) {
      schSel.onchange = () => {
        cohortState.alumniFilters.schemeId = schSel.value;
        loadAlumni(true);
      };
    }
    const cohSel = document.getElementById('alumniCohortSelect');
    if (cohSel) {
      cohSel.onchange = () => {
        cohortState.alumniFilters.cohortId = cohSel.value;
        loadAlumni(true);
      };
    }
    document.querySelectorAll('[data-view-alumni-transcript]').forEach(btn => {
      btn.onclick = () => openTranscriptModal(Number(btn.dataset.viewAlumniTranscript));
    });
    const closeT = document.getElementById('closeTranscriptModalBtn');
    if (closeT) closeT.onclick = () => { cohortState.transcriptModal = null; ctx.render(); };

    const printT = document.getElementById('btnPrintAlumniTranscript');
    if (printT) {
      printT.onclick = () => {
        const d = cohortState.transcriptModal?.data;
        if (!d) return;
        const rows = [];
        for (const sem of (d.semesters || [])) {
          for (const sub of (sem.subjects || [])) {
            rows.push({
              subject_code: `S${sem.semester_no}: ${sub.subject_code}`,
              subject_title: sub.subject_title,
              subject_type: sub.subject_type || 'Theory',
              credits: sub.credits,
              attendance_pct: sub.attendance_percentage !== null && sub.attendance_percentage !== undefined ? `${sub.attendance_percentage}%` : '—',
              internal_score_50: sub.final_internal_mark !== null && sub.final_internal_mark !== undefined ? `${sub.final_internal_mark} / 50` : '—',
              record_status: 'Archived'
            });
          }
        }
        if (window.IETPrintEngine?.openPrintPreview) {
          window.IETPrintEngine.openPrintPreview('student_record_card', {
            metadata: {
              student_name: d.student.legal_name,
              register_no: d.student.register_number,
              department: d.student.department_name,
              program: d.student.program_name || 'B.Tech Degree Programme',
              batch: d.student.cohort_code || '',
              semester: 'Consolidated S1–S8 Transcript',
              admission_year: d.student.admission_year || '',
              class_tutor: 'Institutional Archive'
            },
            rows,
            signatures_data: { tutor: 'Class Tutor', hod: 'Head of Department' }
          });
        } else {
          window.print();
        }
      };
    }
  }

  function wireCohortBoardEvents(onRefreshLegacyBatches) {
    document.querySelectorAll('[data-ay-view]').forEach(btn => {
      btn.onclick = () => {
        cohortState.viewMode = btn.dataset.ayView;
        if (cohortState.viewMode === 'cohorts') loadBoard(true);
        if (cohortState.viewMode === 'alumni') loadAlumni(true);
        ctx.render();
      };
    });

    const btnDay1 = document.getElementById('btnOpenDay1Onboarding');
    if (btnDay1) btnDay1.onclick = () => { cohortState.onboardingModalOpen = true; ctx.render(); };

    const closeDay1 = document.getElementById('closeDay1ModalBtn');
    const cancelDay1 = document.getElementById('cancelDay1ModalBtn');
    if (closeDay1) closeDay1.onclick = () => { cohortState.onboardingModalOpen = false; ctx.render(); };
    if (cancelDay1) cancelDay1.onclick = () => { cohortState.onboardingModalOpen = false; ctx.render(); };

    const day1Form = document.getElementById('day1OnboardingForm');
    if (day1Form) {
      day1Form.onsubmit = async e => {
        e.preventDefault();
        const cohorts = [];
        for (let i = 0; i < 4; i++) {
          const inc = day1Form.querySelector(`[name="includeRow_${i}"]`);
          if (inc && inc.checked) {
            cohorts.push({
              admissionYear: Number(day1Form.querySelector(`[name="admYear_${i}"]`).value),
              currentSemester: Number(day1Form.querySelector(`[name="sem_${i}"]`).value),
              schemeId: Number(day1Form.querySelector(`[name="scheme_${i}"]`).value)
            });
          }
        }
        const completeAfter = Boolean(document.getElementById('day1CompleteAfter')?.checked);
        try {
          await api('/api/admin/onboarding/cohorts', { method: 'POST', body: JSON.stringify({ cohorts, completeOnboardingAfter: completeAfter }) });
          cohortState.onboardingModalOpen = false;
          toast('Live institutional cohorts provisioned.');
          await loadBoard(true);
          if (onRefreshLegacyBatches) await onRefreshLegacyBatches(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const btnCompDay1 = document.getElementById('btnCompleteDay1Onboarding');
    if (btnCompDay1) {
      btnCompDay1.onclick = async () => {
        if (!confirm('Lock Day-1 onboarding? Direct admission into S2, S4, S5, S6, S7, S8 will be permanently disabled except via S1 Fresh, S3 Lateral, or Admin Re-Admission.')) return;
        try {
          await api('/api/admin/onboarding/complete', { method: 'POST', body: '{}' });
          toast('Initial onboarding locked. Annual admission gates active.');
          await loadBoard(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const btnOpenNewAy = document.getElementById('btnOpenNewAyModal');
    if (btnOpenNewAy) btnOpenNewAy.onclick = () => { cohortState.openAyModalOpen = true; ctx.render(); };
    const closeAy = document.getElementById('closeNewAyModalBtn');
    const cancelAy = document.getElementById('cancelNewAyModalBtn');
    if (closeAy) closeAy.onclick = () => { cohortState.openAyModalOpen = false; ctx.render(); };
    if (cancelAy) cancelAy.onclick = () => { cohortState.openAyModalOpen = false; ctx.render(); };

    const newAyForm = document.getElementById('openNewAyForm');
    if (newAyForm) {
      newAyForm.onsubmit = async e => {
        e.preventDefault();
        try {
          await api('/api/admin/academic-years', {
            method: 'POST',
            body: JSON.stringify({
              code: newAyForm.code.value.trim(),
              startsOn: newAyForm.startsOn.value,
              endsOn: newAyForm.endsOn.value,
              setAsCurrent: true
            })
          });
          cohortState.openAyModalOpen = false;
          toast('New Academic Year opened and activated.');
          await loadBoard(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const btnActAy = document.getElementById('btnActivateSelectedAy');
    if (btnActAy) {
      btnActAy.onclick = async () => {
        const id = Number(document.getElementById('selectSwitchCurrentAy')?.value);
        if (!id) return;
        try {
          await api(`/api/admin/academic-years/${id}/activate`, { method: 'POST', body: '{}' });
          toast('Current Academic Year updated.');
          await loadBoard(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    document.querySelectorAll('[data-toggle-ay-gate]').forEach(btn => {
      btn.onclick = async () => {
        const gate = btn.dataset.toggleAyGate;
        const ayId = btn.dataset.ayId;
        const open = btn.dataset.open === '1';
        try {
          await api(`/api/admin/academic-years/${ayId}/admission-gate`, {
            method: 'POST',
            body: JSON.stringify({ gate, open })
          });
          toast(`${gate.toUpperCase()} admission gate ${open ? 're-opened' : 'closed'}.`);
          await loadBoard(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });

    const btnOpenCC = document.getElementById('btnOpenNewCohortModal');
    if (btnOpenCC) btnOpenCC.onclick = () => { cohortState.createCohortModalOpen = true; ctx.render(); };
    const closeCC = document.getElementById('closeCreateCohortBtn');
    const cancelCC = document.getElementById('cancelCreateCohortBtn');
    if (closeCC) closeCC.onclick = () => { cohortState.createCohortModalOpen = false; ctx.render(); };
    if (cancelCC) cancelCC.onclick = () => { cohortState.createCohortModalOpen = false; ctx.render(); };

    const ccForm = document.getElementById('createCohortForm');
    if (ccForm) {
      ccForm.onsubmit = async e => {
        e.preventDefault();
        try {
          await api('/api/admin/cohorts', {
            method: 'POST',
            body: JSON.stringify({
              academicYearId: Number(ccForm.academicYearId.value),
              schemeId: Number(ccForm.schemeId.value),
              section: ccForm.section.value,
              initialSemester: 1
            })
          });
          cohortState.createCohortModalOpen = false;
          toast('New S1 entry cohort provisioned across active branches.');
          await loadBoard(true);
          if (onRefreshLegacyBatches) await onRefreshLegacyBatches(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    document.querySelectorAll('[data-open-readiness]').forEach(btn => {
      btn.onclick = () => openReadinessModal(Number(btn.dataset.openReadiness), btn.dataset.mode || 'transition');
    });

    const closeRm = document.getElementById('closeReadinessModalBtn');
    const cancelRm = document.getElementById('cancelReadinessModalBtn');
    if (closeRm) closeRm.onclick = () => { cohortState.readinessModal = null; ctx.render(); };
    if (cancelRm) cancelRm.onclick = () => { cohortState.readinessModal = null; ctx.render(); };

    const transForm = document.getElementById('cohortTransitionConfirmForm');
    if (transForm && cohortState.readinessModal) {
      transForm.onsubmit = async e => {
        e.preventDefault();
        const rm = cohortState.readinessModal;
        const holdbackStudentIds = [];
        const discontinuedStudentIds = [];
        transForm.querySelectorAll('select[name^="studentException_"]').forEach(sel => {
          const stId = Number(sel.name.replace('studentException_', ''));
          if (sel.value === 'YEAR_BACK') holdbackStudentIds.push(stId);
          if (sel.value === 'DISCONTINUED') discontinuedStudentIds.push(stId);
        });
        const targetAcademicYearId = transForm.targetAcademicYearId ? Number(transForm.targetAcademicYearId.value) : null;
        const reason = transForm.reason?.value || '';

        const btn = document.getElementById('confirmCohortTransitionBtn');
        if (btn) btn.disabled = true;
        try {
          if (rm.mode === 'graduate') {
            await api(`/api/admin/cohorts/${rm.cohortId}/graduate`, {
              method: 'POST',
              body: JSON.stringify({ holdbackStudentIds, discontinuedStudentIds, reason })
            });
            toast('Cohort graduated and alumni records archived.');
          } else {
            await api(`/api/admin/cohorts/${rm.cohortId}/transition`, {
              method: 'POST',
              body: JSON.stringify({ targetAcademicYearId, holdbackStudentIds, discontinuedStudentIds, reason })
            });
            toast('Cohort transitioned and prior semester archived immutably.');
          }
          cohortState.readinessModal = null;
          await loadBoard(true);
          if (cohortState.alumniData) await loadAlumni(true);
          if (onRefreshLegacyBatches) await onRefreshLegacyBatches(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
          if (btn) btn.disabled = false;
        }
      };
    }

    document.querySelectorAll('[data-open-readmit]').forEach(btn => {
      btn.onclick = () => {
        cohortState.reAdmitModalStudent = Number(btn.dataset.openReadmit);
        ctx.render();
      };
    });
    const closeRA = document.getElementById('closeReAdmitBtn');
    const cancelRA = document.getElementById('cancelReAdmitBtn');
    if (closeRA) closeRA.onclick = () => { cohortState.reAdmitModalStudent = null; ctx.render(); };
    if (cancelRA) cancelRA.onclick = () => { cohortState.reAdmitModalStudent = null; ctx.render(); };

    const raForm = document.getElementById('reAdmitStudentForm');
    if (raForm) {
      raForm.onsubmit = async e => {
        e.preventDefault();
        try {
          await api('/api/admin/students/re-admission', {
            method: 'POST',
            body: JSON.stringify({
              studentId: Number(raForm.studentId.value),
              targetCohortId: Number(raForm.targetCohortId.value),
              reason: raForm.reason.value
            })
          });
          cohortState.reAdmitModalStudent = null;
          toast('Student re-admitted to junior cohort and audited.');
          await loadBoard(true);
          if (onRefreshLegacyBatches) await onRefreshLegacyBatches(true);
          await reloadState();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    wireAlumniEvents();
  }

  return {
    cohortState,
    loadBoard,
    loadAlumni,
    renderOnboardingBanner,
    renderAcademicYearHeaderCard,
    renderCohortCards,
    renderYearBackSection,
    renderModals,
    renderAlumniArchiveSection,
    wireCohortBoardEvents,
    wireAlumniEvents
  };
}
