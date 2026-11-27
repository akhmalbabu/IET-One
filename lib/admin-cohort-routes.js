// Modular Cohort Onboarding, Independent Transition, Admission Gates, and Alumni Archive Routes
const cohortLifecycle = require('./cohort-lifecycle');

module.exports = function attachCohortRoutes(app, ctx) {
  const { db, q, all, run, tx, audit, err, safeInt, auth, csrf, requireRole, roleDept } = ctx;

  function sendLifecycleError(res, e, fallback = 'Operation failed.') {
    return err(res, e?.message || fallback, e?.status || 400);
  }

  function requireAnyRole(...allowedRoles) {
    return (req, res, next) => {
      if (req.user?.roles?.some(r => allowedRoles.includes(r.role_code))) return next();
      return err(res, 'Insufficient role permission.', 403);
    };
  }

  function formatCohortsPayload(includeAllStatuses = false) {
    const onboardingState = cohortLifecycle.getOnboardingState(db);
    const academicYears = all(`
      SELECT ay.*,
             (SELECT COUNT(*) FROM admission_cohorts ac WHERE ac.current_academic_year_id = ay.id AND ac.status = 'active') as active_cohort_count,
             (SELECT id FROM admission_cohorts ac WHERE ac.entry_academic_year_id = ay.id AND ac.initial_semester = 1 AND ac.status != 'archived' LIMIT 1) as s1_entry_cohort_id
      FROM academic_years ay
      WHERE ay.institution_id = 1
      ORDER BY ay.is_current DESC, ay.code DESC, ay.id DESC
    `);

    const schemes = all("SELECT id, code, name, status FROM academic_schemes WHERE institution_id = 1 AND status = 'ACTIVE' ORDER BY code DESC, id ASC");
    const departments = all("SELECT id, code, name, is_general, department_type, status FROM departments WHERE institution_id = 1 AND status = 'ACTIVE' ORDER BY is_general ASC, code ASC");

    const cohorts = all(`
      SELECT ac.*,
             sch.code as scheme_code, sch.name as scheme_name,
             entry_ay.code as entry_academic_year_code,
             cur_ay.code as current_academic_year_code,
             cur_ay.admission_window_open as ay_admission_window_open,
             cur_ay.s1_admission_closed_at as ay_s1_closed_at,
             cur_ay.s3_lateral_closed_at as ay_s3_closed_at,
             (SELECT csr.id FROM cohort_semester_records csr WHERE csr.cohort_id = ac.id AND csr.semester_no = ac.current_semester LIMIT 1) as current_semester_record_id,
             (SELECT csr.status FROM cohort_semester_records csr WHERE csr.cohort_id = ac.id AND csr.semester_no = ac.current_semester LIMIT 1) as current_semester_status,
             (SELECT csr.term_type FROM cohort_semester_records csr WHERE csr.cohort_id = ac.id AND csr.semester_no = ac.current_semester LIMIT 1) as current_term_type,
             (SELECT COUNT(*) FROM academic_batches b WHERE b.cohort_id = ac.id AND b.status = 'ACTIVE') as active_branch_count,
             (SELECT COUNT(*) FROM student_profiles sp WHERE sp.cohort_id = ac.id AND sp.academic_status = 'active') as active_student_count,
             (SELECT COUNT(*) FROM student_profiles sp WHERE sp.cohort_id = ac.id AND sp.academic_status = 'graduated') as graduated_student_count
      FROM admission_cohorts ac
      JOIN academic_schemes sch ON sch.id = ac.scheme_id
      JOIN academic_years entry_ay ON entry_ay.id = ac.entry_academic_year_id
      JOIN academic_years cur_ay ON cur_ay.id = ac.current_academic_year_id
      WHERE ac.institution_id = 1 ${includeAllStatuses ? '' : "AND ac.status IN ('active', 'graduated')"}
      ORDER BY CASE WHEN ac.status = 'active' THEN 0 ELSE 1 END, ac.admission_year DESC
    `).map(c => {
      const termType = c.current_term_type || cohortLifecycle.cohortTermType(c.current_semester);
      const branchBatches = all(`
        SELECT b.id as batch_id, b.batch_code, b.section, b.current_semester, b.current_class_group_id, b.status,
               d.id as department_id, d.code as department_code, d.name as department_name,
               cg.display_name as class_name,
               (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id = b.current_class_group_id AND se.status = 'ACTIVE') as student_count,
               (SELECT cp.status FROM class_packages cp WHERE cp.class_group_id = b.current_class_group_id ORDER BY cp.revision_no DESC LIMIT 1) as package_status
        FROM academic_batches b
        JOIN departments d ON d.id = b.department_id
        LEFT JOIN class_groups cg ON cg.id = b.current_class_group_id
        WHERE b.cohort_id = ?
        ORDER BY d.code ASC, b.section ASC
      `, c.id);
      const semesterRecords = all(`
        SELECT csr.*, ay.code as academic_year_code
        FROM cohort_semester_records csr
        JOIN academic_years ay ON ay.id = csr.academic_year_id
        WHERE csr.cohort_id = ?
        ORDER BY csr.semester_no ASC
      `, c.id);

      const s1GateOpen = c.status === 'active' && c.current_semester === 1 && c.admission_window_open === 1 && !c.s1_admission_closed_at && c.ay_admission_window_open !== 0 && !c.ay_s1_closed_at;
      const s3GateOpen = c.status === 'active' && c.current_semester === 3 && c.admission_window_open === 1 && !c.s3_lateral_closed_at && c.ay_admission_window_open !== 0 && !c.ay_s3_closed_at;

      return {
        ...c,
        term_type: termType,
        can_transition_same_ay: c.status === 'active' && c.current_semester < 8 && termType === 'ODD',
        requires_new_ay: c.status === 'active' && c.current_semester < 8 && termType === 'EVEN',
        can_graduate: c.status === 'active' && c.current_semester === 8,
        s1_gate_open: s1GateOpen,
        s3_gate_open: s3GateOpen,
        branches: branchBatches,
        semester_history: semesterRecords
      };
    });

    const yearBackStudents = all(`
      SELECT sp.id as student_id, sp.register_number, sp.legal_name, sp.academic_status, sp.admission_cohort_year,
             ac.id as cohort_id, ac.cohort_code,
             d.id as department_id, d.code as department_code, d.name as department_name,
             (SELECT sse.from_semester_no FROM student_status_events sse WHERE sse.student_id = sp.id ORDER BY sse.id DESC LIMIT 1) as detained_semester_no,
             (SELECT sse.reason FROM student_status_events sse WHERE sse.student_id = sp.id ORDER BY sse.id DESC LIMIT 1) as last_reason
      FROM student_profiles sp
      LEFT JOIN admission_cohorts ac ON ac.id = sp.cohort_id
      LEFT JOIN student_program_enrollments spe ON spe.id = (SELECT id FROM student_program_enrollments WHERE student_id = sp.id ORDER BY id DESC LIMIT 1)
      LEFT JOIN programs p ON p.id = spe.program_id
      LEFT JOIN departments d ON d.id = p.department_id
      WHERE sp.institution_id = 1 AND sp.academic_status IN ('year_back', 'discontinued')
      ORDER BY sp.register_number ASC
    `);

    const activeS1Cohort = cohorts.find(c => c.status === 'active' && c.current_semester === 1) || null;
    const activeS3Cohort = cohorts.find(c => c.status === 'active' && c.current_semester === 3) || null;
    const currentAcademicYear = academicYears.find(a => a.is_current === 1) || academicYears[0] || null;

    return {
      onboardingState,
      currentAcademicYear,
      activeS1Cohort,
      activeS3Cohort,
      academicYears,
      schemes,
      departments,
      cohorts: cohorts.filter(c => c.status === 'active'),
      graduatedCohorts: cohorts.filter(c => c.status === 'graduated'),
      allCohorts: cohorts,
      yearBackStudents
    };
  }

  // 1. Cohort Control Board Overview
  app.get('/api/admin/cohorts', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      cohortLifecycle.syncCohortsFromExistingBatches(db);
      res.json(formatCohortsPayload());
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to load cohort lifecycle dashboard.');
    }
  });

  // 2. Day-1 Multi-Year Onboarding Setup
  app.post('/api/admin/onboarding/cohorts', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const cohortsInput = Array.isArray(req.body?.cohorts) ? req.body.cohorts : [];
      const completeAfter = Boolean(req.body?.completeOnboardingAfter || req.body?.completeAfter);
      const created = tx(() => {
        const list = cohortLifecycle.provisionMultiYearOnboarding(db, {
          cohorts: cohortsInput,
          actorUserId: req.user.id,
          completeOnboardingAfter: completeAfter
        });
        audit(req.user.id, 'DAY1_MULTI_YEAR_ONBOARDING', 'app_settings', 1,
          `Provisioned ${list.length} cohorts (${list.map(x => `${x.cohort.cohort_code}:S${x.cohort.current_semester}`).join(', ')})`,
          null, { count: list.length, completeAfter });
        return list;
      });
      res.status(201).json({ ok: true, created, board: formatCohortsPayload() });
    } catch (e) {
      sendLifecycleError(res, e, 'Multi-year onboarding failed.');
    }
  });

  // 3. Complete Initial Onboarding Lock
  app.post('/api/admin/onboarding/complete', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      tx(() => {
        run(`
          UPDATE app_settings
          SET initial_onboarding_completed = 1, completed_at = CURRENT_TIMESTAMP, completed_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = 1
        `, req.user.id);
        audit(req.user.id, 'INITIAL_ONBOARDING_COMPLETED', 'app_settings', 1, 'Locked Day-1 onboarding and activated annual S1/S3 admission gates.');
      });
      res.json({ ok: true, onboardingState: cohortLifecycle.getOnboardingState(db) });
    } catch (e) {
      sendLifecycleError(res, e);
    }
  });

  // 4. Create Single Entry Cohort (Strict max 1 S1 cohort per academic_year_id)
  app.post('/api/admin/cohorts', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const body = req.body || {};
      const schemeId = safeInt(body.schemeId);
      const initSem = safeInt(body.initialSemester || body.currentSemester || 1);
      const onboarded = cohortLifecycle.isOnboardingCompleted(db);
      if (onboarded && initSem !== 1) {
        return err(res, 'After initial onboarding is completed, new cohorts can only start at Semester 1 (S1).', 400);
      }

      const targetAy = body.academicYearId
        ? q("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1 AND status = 'ACTIVE'", safeInt(body.academicYearId))
        : (body.academicYearCode
            ? cohortLifecycle.resolveOrCreateAcademicYear(db, body.academicYearCode)
            : q("SELECT * FROM academic_years WHERE institution_id = 1 AND is_current = 1 LIMIT 1"));
      if (!targetAy) return err(res, 'Active academic year is required.', 400);

      const admYear = body.admissionYear
        ? Number(body.admissionYear)
        : cohortLifecycle.parseAdmissionYear(body.cohortCode || targetAy.code);

      const created = tx(() => {
        const resObj = cohortLifecycle.createCohortWithBranchBatches(db, {
          cohortCode: body.cohortCode ? String(body.cohortCode).trim() : undefined,
          label: body.label ? String(body.label).trim() : undefined,
          admissionYear: admYear,
          entryAcademicYearId: targetAy.id,
          currentAcademicYearId: targetAy.id,
          schemeId,
          initialSemester: initSem,
          currentSemester: initSem,
          section: String(body.section || 'A').trim().toUpperCase() || 'A',
          startDate: body.startDate || targetAy.starts_on,
          admissionWindowOpen: 1,
          actorUserId: req.user.id,
          departmentIds: Array.isArray(body.departmentIds) ? body.departmentIds : null
        });
        audit(req.user.id, 'COHORT_CREATED', 'admission_cohort', resObj.cohort.id, `Created cohort ${resObj.cohort.cohort_code} at S${initSem} under AY ${targetAy.code}`);
        return resObj;
      });
      res.status(201).json({ ok: true, ...created });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to create cohort.');
    }
  });

  // 5. Activate Current Academic Year
  app.post('/api/admin/academic-years/:id/activate', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const ay = id && q("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1 AND status = 'ACTIVE'", id);
    if (!ay) return err(res, 'Active academic year not found.', 404);
    tx(() => {
      run("UPDATE academic_years SET is_current = 0 WHERE institution_id = 1");
      run("UPDATE academic_years SET is_current = 1, admission_window_open = 1 WHERE id = ?", id);
      audit(req.user.id, 'ACADEMIC_YEAR_ACTIVATED', 'academic_year', id, `Activated ${ay.code} as current academic year.`);
    });
    res.json({ ok: true, id, code: ay.code });
  });

  // 6. Toggle Academic Year or Cohort S1/S3 Admission Gates
  app.post('/api/admin/academic-years/:id/admission-gate', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const ay = id && q("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1", id);
    if (!ay) return err(res, 'Academic year not found.', 404);

    const gate = String(req.body?.gate || 'window').toLowerCase(); // 's1' | 's3' | 'window'
    const open = Boolean(req.body?.open);

    try {
      tx(() => {
        if (gate === 's1') {
          if (open) {
            const s1Cohorts = all("SELECT id, cohort_code, current_semester FROM admission_cohorts WHERE entry_academic_year_id = ? AND status = 'active'", id);
            if (s1Cohorts.some(c => c.current_semester > 1)) {
              throw new Error('Cannot reopen S1 Fresh admissions once the cohort has moved past Semester 1.');
            }
            run("UPDATE academic_years SET s1_admission_closed_at = NULL WHERE id = ?", id);
            run("UPDATE admission_cohorts SET s1_admission_closed_at = NULL, admission_window_open = 1 WHERE current_academic_year_id = ? AND current_semester = 1", id);
          } else {
            run("UPDATE academic_years SET s1_admission_closed_at = CURRENT_TIMESTAMP WHERE id = ?", id);
            run("UPDATE admission_cohorts SET s1_admission_closed_at = CURRENT_TIMESTAMP WHERE current_academic_year_id = ? AND current_semester = 1", id);
          }
        } else if (gate === 's3') {
          if (open) {
            const s3Cohort = q("SELECT id, current_semester FROM admission_cohorts WHERE current_academic_year_id = ? AND current_semester = 3 AND status = 'active' LIMIT 1", id);
            const movedPast = q("SELECT id FROM admission_cohorts WHERE current_academic_year_id = ? AND current_semester > 3 AND status = 'active' AND s3_lateral_closed_at IS NOT NULL LIMIT 1", id);
            if (!s3Cohort && movedPast) {
              throw new Error('Cannot reopen S3 Lateral Entry admissions after the S3 cohort moved to Even semester S4.');
            }
            run("UPDATE academic_years SET s3_lateral_closed_at = NULL WHERE id = ?", id);
            run("UPDATE admission_cohorts SET s3_lateral_closed_at = NULL, admission_window_open = 1 WHERE current_academic_year_id = ? AND current_semester = 3", id);
          } else {
            run("UPDATE academic_years SET s3_lateral_closed_at = CURRENT_TIMESTAMP WHERE id = ?", id);
            run("UPDATE admission_cohorts SET s3_lateral_closed_at = CURRENT_TIMESTAMP WHERE current_academic_year_id = ? AND current_semester = 3", id);
          }
        } else {
          run("UPDATE academic_years SET admission_window_open = ? WHERE id = ?", open ? 1 : 0, id);
          run("UPDATE admission_cohorts SET admission_window_open = ? WHERE current_academic_year_id = ? AND status = 'active'", open ? 1 : 0, id);
        }
        audit(req.user.id, 'ADMISSION_GATE_UPDATED', 'academic_year', id, `${gate.toUpperCase()} gate set to ${open ? 'OPEN' : 'CLOSED'}`);
      });
      res.json({ ok: true, gate, open });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to update admission gate.');
    }
  });

  app.post('/api/admin/cohorts/:id/admission-gate', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const cohort = id && q("SELECT * FROM admission_cohorts WHERE id = ? AND institution_id = 1", id);
    if (!cohort) return err(res, 'Cohort not found.', 404);

    const gate = String(req.body?.gate || (cohort.current_semester === 3 ? 's3' : 's1')).toLowerCase();
    const open = Boolean(req.body?.open);
    try {
      tx(() => {
        if (gate === 's1') {
          if (open && cohort.current_semester !== 1) {
            throw new Error(`Cannot reopen S1 admission gate while cohort ${cohort.cohort_code} is in S${cohort.current_semester}.`);
          }
          run("UPDATE admission_cohorts SET s1_admission_closed_at = ?, admission_window_open = ? WHERE id = ?",
            open ? null : new Date().toISOString(), open ? 1 : cohort.admission_window_open, cohort.id);
          run("UPDATE academic_years SET s1_admission_closed_at = ? WHERE id = ?",
            open ? null : new Date().toISOString(), cohort.current_academic_year_id);
        } else if (gate === 's3') {
          if (open && cohort.current_semester !== 3) {
            throw new Error(`Cannot reopen S3 Lateral gate while cohort ${cohort.cohort_code} is in S${cohort.current_semester}.`);
          }
          run("UPDATE admission_cohorts SET s3_lateral_closed_at = ?, admission_window_open = ? WHERE id = ?",
            open ? null : new Date().toISOString(), open ? 1 : cohort.admission_window_open, cohort.id);
          run("UPDATE academic_years SET s3_lateral_closed_at = ? WHERE id = ?",
            open ? null : new Date().toISOString(), cohort.current_academic_year_id);
        } else {
          run("UPDATE admission_cohorts SET admission_window_open = ? WHERE id = ?", open ? 1 : 0, cohort.id);
        }
        audit(req.user.id, 'COHORT_ADMISSION_GATE_TOGGLED', 'admission_cohort', cohort.id, `${gate.toUpperCase()} gate ${open ? 'OPENED' : 'CLOSED'} for ${cohort.cohort_code}`);
      });
      res.json({ ok: true, cohortId: cohort.id, gate, open });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to update cohort admission gate.');
    }
  });

  // 7. Pre-Transition Readiness Check Modal Data
  app.get('/api/admin/cohorts/:id/readiness', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const data = id && cohortLifecycle.getCohortReadiness(db, id);
    if (!data) return err(res, 'Cohort not found.', 404);
    res.json(data);
  });

  // 8. Independent Cohort Semester Transition
  app.post('/api/admin/cohorts/:id/transition', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    if (!id) return err(res, 'Invalid cohort id.');
    try {
      const result = tx(() => {
        const out = cohortLifecycle.transitionCohort(db, {
          cohortId: id,
          targetAcademicYearId: safeInt(req.body?.targetAcademicYearId),
          nextStartDate: req.body?.nextStartDate ? String(req.body.nextStartDate).trim() : null,
          holdbackStudentIds: Array.isArray(req.body?.holdbackStudentIds) ? req.body.holdbackStudentIds : [],
          discontinuedStudentIds: Array.isArray(req.body?.discontinuedStudentIds) ? req.body.discontinuedStudentIds : [],
          reason: req.body?.reason,
          actorUserId: req.user.id
        });
        audit(req.user.id, 'COHORT_TRANSITIONED', 'admission_cohort', id,
          `Cohort ${out.cohortCode} transitioned S${out.fromSemester} -> S${out.toSemester} in AY ${out.targetAcademicYearCode}`,
          { semester: out.fromSemester }, out);
        return out;
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to transition cohort.');
    }
  });

  // 9. Staggered S8 Graduation & Alumni Archiving
  app.post('/api/admin/cohorts/:id/graduate', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    if (!id) return err(res, 'Invalid cohort id.');
    try {
      const result = tx(() => {
        const out = cohortLifecycle.graduateCohort(db, {
          cohortId: id,
          holdbackStudentIds: Array.isArray(req.body?.holdbackStudentIds) ? req.body.holdbackStudentIds : [],
          discontinuedStudentIds: Array.isArray(req.body?.discontinuedStudentIds) ? req.body.discontinuedStudentIds : [],
          reason: req.body?.reason,
          actorUserId: req.user.id
        });
        audit(req.user.id, 'COHORT_GRADUATED', 'admission_cohort', id,
          `Graduated cohort ${out.cohortCode} (${out.graduatedCount} alumni archived)`, null, out);
        return out;
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to graduate cohort.');
    }
  });

  // 10. Admin-Only Year-Back / Discontinued Re-Admission into Junior Cohort
  app.post('/api/admin/students/re-admission', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const studentId = safeInt(req.body?.studentId);
      const targetCohortId = safeInt(req.body?.targetCohortId);
      const targetDepartmentId = safeInt(req.body?.targetDepartmentId);
      const reason = String(req.body?.reason || '').trim();
      if (!studentId || !targetCohortId) return err(res, 'Select a student and an active junior cohort.');

      const result = tx(() => {
        const out = cohortLifecycle.reAdmitStudentToCohort(db, {
          studentId,
          targetCohortId,
          targetDepartmentId: targetDepartmentId || null,
          reason,
          actorUserId: req.user.id
        });
        audit(req.user.id, 'STUDENT_READMISSION_COMPLETED', 'student', studentId, reason, null, out);
        return out;
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to re-admit student.');
    }
  });

  // 11. Alumni Archive Directory (Admin, Principal, Branch-Scoped HoD)
  app.get('/api/archive/alumni', auth, requireAnyRole('INSTITUTION_ADMIN', 'PRINCIPAL', 'DEPARTMENT_HEAD'), (req, res) => {
    try {
      const isHodOnly = req.user.roles.some(r => r.role_code === 'DEPARTMENT_HEAD') &&
        !req.user.roles.some(r => r.role_code === 'INSTITUTION_ADMIN' || r.role_code === 'PRINCIPAL');
      const hodDeptId = isHodOnly ? roleDept(req.user.id) : null;
      const requestedDeptId = safeInt(req.query?.departmentId);
      const deptFilter = hodDeptId || requestedDeptId || null;

      const archive = cohortLifecycle.listAlumniArchive(db, {
        departmentId: deptFilter,
        schemeId: safeInt(req.query?.schemeId),
        graduationYear: safeInt(req.query?.graduationYear),
        cohortId: safeInt(req.query?.cohortId),
        search: String(req.query?.q || req.query?.search || '')
      });

      const schemes = all("SELECT id, code, name FROM academic_schemes WHERE institution_id = 1 ORDER BY code DESC");
      const departments = hodDeptId
        ? all("SELECT id, code, name FROM departments WHERE id = ?", hodDeptId)
        : all("SELECT id, code, name FROM departments WHERE institution_id = 1 AND is_general = 0 AND status = 'ACTIVE' ORDER BY code ASC");

      res.json({ ...archive, schemes, departments, scopedDepartmentId: hodDeptId });
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to load Alumni Archive.');
    }
  });

  // 12. Alumni S1-S8 Transcript Lookup
  app.get('/api/archive/alumni/:studentId/transcript', auth, requireAnyRole('INSTITUTION_ADMIN', 'PRINCIPAL', 'DEPARTMENT_HEAD'), (req, res) => {
    try {
      const studentId = safeInt(req.params.studentId);
      if (!studentId) return err(res, 'Invalid student id.');
      const isHodOnly = req.user.roles.some(r => r.role_code === 'DEPARTMENT_HEAD') &&
        !req.user.roles.some(r => r.role_code === 'INSTITUTION_ADMIN' || r.role_code === 'PRINCIPAL');
      const restrictDeptId = isHodOnly ? roleDept(req.user.id) : null;

      const data = cohortLifecycle.getAlumniStudentTranscript(db, studentId, restrictDeptId);
      if (!data) return err(res, 'Alumni transcript not found.', 404);
      res.json(data);
    } catch (e) {
      sendLifecycleError(res, e, 'Unable to load Alumni transcript.');
    }
  });
};
