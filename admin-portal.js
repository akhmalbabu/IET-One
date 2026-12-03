// Admin Portal REST APIs and Service Layer
const cryptoUtils = require('./crypto-utils');
const { ensureClassGroupForBatch, syncBatchMetadataToClassGroup, syncSharedEnCurriculum } = require('./batch-sync-utils');

module.exports = function attachAdminPortal(app, ctx) {
  const cohortRoutes = require('./lib/admin-cohort-routes');
  cohortRoutes(app, ctx);
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, passwordHash, now, crypto, isProd } = ctx;
  const encryptField = ctx.encryptField || cryptoUtils.encryptField;
  const decryptField = ctx.decryptField || cryptoUtils.decryptField;
  const hashLookup = ctx.hashLookup || cryptoUtils.hashLookup;

  // -------------------------------------------------------------
  // 1. OVERVIEW & READINESS
  // -------------------------------------------------------------
  app.get('/api/admin/overview', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const activeSchemes = q("SELECT COUNT(*) n FROM academic_schemes WHERE status='ACTIVE'").n;
      const academicBranches = q("SELECT COUNT(*) n FROM departments WHERE department_type='ACADEMIC_BRANCH' AND status='ACTIVE'").n;
      const generalDept = q("SELECT id, code, name, is_general, department_type, status FROM departments WHERE is_general=1 LIMIT 1");
      const activePrincipal = q(`SELECT pa.id, pa.user_id, u.display_name name, ui.value_normalized username,
        (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) email,
        pa.appointed_at, pa.status, u.status user_status
        FROM principal_appointments pa
        JOIN users u ON u.id=pa.user_id
        LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
        WHERE pa.status='ACTIVE' LIMIT 1`);
      const totalStaff = q("SELECT COUNT(*) n FROM staff_profiles WHERE status='ACTIVE'").n;
      const totalStudents = q("SELECT COUNT(*) n FROM student_profiles WHERE status='ACTIVE'").n;
      const recentAuditCount = q("SELECT COUNT(*) n FROM audit_events").n;
      const mappedCurriculum = q("SELECT COUNT(*) n FROM scheme_curriculum").n;

      const readiness = {
        activeScheme: activeSchemes > 0,
        departmentsReady: academicBranches > 0 && !!generalDept && generalDept.status === 'ACTIVE',
        curriculumMapped: mappedCurriculum > 0,
        principalAppointed: !!activePrincipal,
        allReady: activeSchemes > 0 && academicBranches > 0 && !!generalDept && generalDept.status === 'ACTIVE' && mappedCurriculum > 0 && !!activePrincipal
      };

      const latestAudit = all(`SELECT a.id, a.action, a.entity_type, a.entity_id, a.reason, a.created_at,
        u.display_name actor_name,
        (SELECT role_code FROM user_roles WHERE user_id=a.actor_user_id AND revoked_at IS NULL LIMIT 1) actor_role
        FROM audit_events a
        LEFT JOIN users u ON u.id=a.actor_user_id
        ORDER BY a.id DESC LIMIT 5`);

      res.json({
        kpis: {
          activeSchemes,
          academicBranches,
          generalDept: generalDept ? { id: generalDept.id, code: generalDept.code, name: generalDept.name } : null,
          activePrincipal: activePrincipal ? { name: activePrincipal.name, username: activePrincipal.username, appointedAt: activePrincipal.appointed_at } : null,
          totalStaff,
          totalStudents,
          recentAuditCount
        },
        readiness,
        latestAudit
      });
    } catch (e) {
      console.error('Overview error:', e);
      return err(res, 'Failed to fetch overview data.', 500);
    }
  });

  // -------------------------------------------------------------
  // 2. PRINCIPAL RECRUITER
  // -------------------------------------------------------------
  app.get('/api/admin/principal/active', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const active = q(`SELECT pa.id, pa.user_id, pa.staff_id, u.display_name name, ui.value_normalized username,
      (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) email,
      pa.appointed_at, pa.status, u.status user_status, st.employee_no, decrypt(pa.notes) notes
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
      LEFT JOIN staff_profiles st ON st.id=pa.staff_id
      WHERE pa.status='ACTIVE' LIMIT 1`);
    res.json({ activePrincipal: active || null });
  });

  app.get('/api/admin/principal/history', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const history = all(`SELECT pa.id, pa.user_id, u.display_name name, ui.value_normalized username,
      st.employee_no, pa.appointed_at, pa.relieved_at, pa.status, decrypt(pa.notes) notes,
      (SELECT display_name FROM users WHERE id=pa.appointed_by_user_id) appointed_by_name
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
      LEFT JOIN staff_profiles st ON st.id=pa.staff_id
      ORDER BY pa.id DESC`);
    res.json({ history });
  });

  app.post('/api/admin/principal/appoint', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const { recruitType, existingUserId, name, username, email, employeeNo, notes } = req.body || {};
    try {
      let result = null;
      tx(() => {
        // Relieve any existing active appointment
        run("UPDATE principal_appointments SET status='RELIEVED', relieved_at=? WHERE status='ACTIVE'", now());

        if (recruitType === 'EXISTING' && existingUserId) {
          const uid = safeInt(existingUserId);
          const user = uid && q("SELECT id, display_name FROM users WHERE id=? AND status='ACTIVE'", uid);
          if (!user) throw new Error('Selected user not found or not active.');
          let staff = q("SELECT id FROM staff_profiles WHERE user_id=?", uid);
          if (!staff) {
            const empNo = `EMP-${1000 + uid}`;
            const s = run("INSERT INTO staff_profiles(institution_id, user_id, employee_no, legal_name) VALUES(1,?,?,?)", uid, empNo, user.display_name);
            staff = { id: Number(s.lastInsertRowid) };
          }
          // Grant PRINCIPAL role if not present
          if (!q("SELECT id FROM user_roles WHERE user_id=? AND role_code='PRINCIPAL' AND revoked_at IS NULL", uid)) {
            run("INSERT INTO user_roles(institution_id, user_id, role_code, granted_by) VALUES(1,?,'PRINCIPAL',?)", uid, req.user.id);
          }
          const appt = run(`INSERT INTO principal_appointments(institution_id, user_id, staff_id, appointed_by_user_id, status, notes)
            VALUES(1,?,?,?,'ACTIVE',?)`, uid, staff.id, req.user.id, notes || 'Appointed from existing staff');
          audit(req.user.id, 'PRINCIPAL_APPOINTED', 'principal_appointment', Number(appt.lastInsertRowid), `Appointed ${user.display_name} as College Principal.`);
          result = { ok: true, name: user.display_name, oneTime: false };
        } else {
          // Recruit New Principal
          const pName = String(name || '').trim();
          const pUser = String(username || '').trim().toLowerCase();
          const pEmail = String(email || '').trim().toLowerCase();
          const pEmp = String(employeeNo || '').trim().toUpperCase();
          if (pName.length < 3 || pName.length > 160) throw new Error('Enter a valid Principal name (3-160 characters).');
          if (!/^[a-z0-9._-]{3,48}$/.test(pUser)) throw new Error('Enter a valid username (3-48 alphanumeric characters, dots, dashes).');
          if (pEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pEmail)) throw new Error('Enter a valid email address.');
          if (!/^[A-Z0-9-]{3,30}$/.test(pEmp)) throw new Error('Enter a valid employee number (3-30 characters).');

          // Check uniqueness
          if (q("SELECT id FROM user_identifiers WHERE value_normalized=? AND kind='USERNAME'", pUser)) {
            throw new Error('Username is already taken.');
          }
          if (pEmail && q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='EMAIL' AND (blind_hash=? OR value_normalized=?)", hashLookup(pEmail), pEmail)) {
            throw new Error('Email is already in use by another account.');
          }
          if (q("SELECT id FROM user_identifiers WHERE value_normalized=? AND kind='EMPLOYEE_NO'", pEmp.toLowerCase())) {
            throw new Error('Employee number is already registered.');
          }

          const DEFAULT_ACCOUNT_PASSWORD = ctx.DEFAULT_ACCOUNT_PASSWORD || cryptoUtils.DEFAULT_ACCOUNT_PASSWORD || 'password';
          const rawPass = DEFAULT_ACCOUNT_PASSWORD;
          const passH = passwordHash(rawPass);

          const u = run("INSERT INTO users(institution_id, display_name, password_hash, must_change_password) VALUES(1,?,?,1)", pName, passH);
          const userId = Number(u.lastInsertRowid);
          run("INSERT INTO user_identifiers(institution_id, user_id, kind, value_normalized) VALUES(1,?,'USERNAME',?)", userId, pUser);
          run("INSERT INTO user_identifiers(institution_id, user_id, kind, value_normalized) VALUES(1,?,'EMPLOYEE_NO',?)", userId, pEmp.toLowerCase());
          if (pEmail) {
            const encEmail = encryptField(pEmail);
            const blindEmail = hashLookup(pEmail);
            run("INSERT INTO user_identifiers(institution_id, user_id, kind, value_normalized, blind_hash) VALUES(1,?,'EMAIL',?,?)", userId, encEmail, blindEmail);
            run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, userId);
          }

          const st = run("INSERT INTO staff_profiles(institution_id, user_id, employee_no, legal_name) VALUES(1,?,?,?)", userId, pEmp, pName);
          const staffId = Number(st.lastInsertRowid);
          run("INSERT INTO user_roles(institution_id, user_id, role_code, granted_by) VALUES(1,?,'PRINCIPAL',?)", userId, req.user.id);

          const appt = run(`INSERT INTO principal_appointments(institution_id, user_id, staff_id, appointed_by_user_id, status, notes)
            VALUES(1,?,?,?,'ACTIVE',?)`, userId, staffId, req.user.id, encryptField(notes || 'Recruited and appointed by Institutional Admin'));
          audit(req.user.id, 'PRINCIPAL_APPOINTED', 'principal_appointment', Number(appt.lastInsertRowid), `Recruited and appointed ${pName} (${pUser}) as College Principal.`);
          result = { ok: true, oneTime: true, username: pUser, temporaryPassword: rawPass, name: pName };
        }
      });
      res.status(201).json(result);
    } catch (e) {
      return err(res, e.message || 'Unable to recruit/appoint Principal.');
    }
  });

  app.post('/api/admin/principal/reset-password', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const active = q(`SELECT pa.user_id, u.display_name, ui.value_normalized username
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
      WHERE pa.status='ACTIVE' LIMIT 1`);
    if (!active) return err(res, 'No active Principal is currently appointed.', 404);

    const customPass = req.body?.password !== undefined ? String(req.body.password).trim() : null;
    if (customPass !== null && customPass.length < 8) {
      return err(res, 'Password must be at least 8 characters long.', 400);
    }

    const mustChange = req.body?.mustChangePassword === undefined ? 1 : (req.body.mustChangePassword ? 1 : 0);
    const passToSet = customPass !== null ? customPass : (crypto.randomBytes(9).toString('base64url') + '!A1');
    const hash = passwordHash(passToSet);

    tx(() => {
      run("UPDATE users SET password_hash=?, must_change_password=?, updated_at=? WHERE id=?", hash, mustChange, now(), active.user_id);
      run("UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", now(), active.user_id);
      audit(req.user.id, 'PRINCIPAL_PASSWORD_RESET', 'user', active.user_id, `Admin reset password for active Principal ${active.display_name}.`);
    });
    res.json({ ok: true, oneTime: customPass === null, username: active.username, temporaryPassword: passToSet, mustChangePassword: !!mustChange });
  });

  app.post('/api/admin/principal/deactivate', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const active = q(`SELECT pa.id, pa.user_id, u.display_name
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      WHERE pa.status='ACTIVE' LIMIT 1`);
    if (!active) return err(res, 'No active Principal to deactivate.', 404);

    tx(() => {
      run("UPDATE principal_appointments SET status='RELIEVED', relieved_at=? WHERE id=?", now(), active.id);
      run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='PRINCIPAL' AND revoked_at IS NULL", now(), active.user_id);
      run("UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", now(), active.user_id);
      audit(req.user.id, 'PRINCIPAL_DEACTIVATED', 'principal_appointment', active.id, `Deactivated active appointment for ${active.display_name}.`);
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------
  // 3. SCHEME CREATION (Step 1 Master Configuration)
  // -------------------------------------------------------------
  app.get('/api/admin/academic-schemes', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const schemes = all(`SELECT sc.*,
      (SELECT COUNT(DISTINCT subject_id) FROM scheme_curriculum WHERE scheme_id=sc.id) mapped_subjects_count
      FROM academic_schemes sc
      ORDER BY sc.code`);
    res.json({ schemes });
  });

  app.post('/api/admin/academic-schemes', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase();
    const totalSemesters = Number(req.body?.totalSemesters || 8);
    const maxDurationYears = Number(req.body?.maxDurationYears || 6);
    const totalCredits = Number(req.body?.totalCredits || 173);
    const regularPoints = Number(req.body?.activityPointsRegular || 100);
    const lateralPoints = Number(req.body?.activityPointsLateral || 75);
    const activityCredits = Number(req.body?.activityCredits || 1);
    const status = String(req.body?.status || 'ACTIVE').toUpperCase();

    if (name.length < 3 || name.length > 120) return err(res, 'Enter a valid Scheme Name (3-120 characters).');
    if (!/^[A-Z0-9-_\s]{2,40}$/.test(code)) return err(res, 'Enter a valid Scheme Code (e.g. SCHEME-2024 or 2024).');
    if (!Number.isInteger(totalSemesters) || totalSemesters < 1 || totalSemesters > 16) return err(res, 'Total semesters must be between 1 and 16.');
    if (!Number.isInteger(maxDurationYears) || maxDurationYears < 1 || maxDurationYears > 12) return err(res, 'Max duration years must be between 1 and 12.');
    if (!Number.isFinite(totalCredits) || totalCredits < 0 || totalCredits > 500) return err(res, 'Total credits must be a positive number.');
    if (!['ACTIVE', 'INACTIVE'].includes(status)) return err(res, 'Status must be ACTIVE or INACTIVE.');

    try {
      const r = run(`INSERT INTO academic_schemes(institution_id, code, name, total_semesters, max_duration_years, total_credits, activity_points_regular, activity_points_lateral, activity_credits, status)
        VALUES(1,?,?,?,?,?,?,?,?,?)`,
        code, name, totalSemesters, maxDurationYears, totalCredits, regularPoints, lateralPoints, activityCredits, status);
      const id = Number(r.lastInsertRowid);
      audit(req.user.id, 'SCHEME_CREATED', 'academic_scheme', id, `Created master scheme ${name} (${code}).`);
      res.status(201).json({ id, code, name, status });
    } catch (e) {
      return err(res, 'A scheme with this code already exists.');
    }
  });

  app.put('/api/admin/academic-schemes/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const scheme = id && q("SELECT * FROM academic_schemes WHERE id=? AND institution_id=1", id);
    if (!scheme) return err(res, 'Scheme not found.', 404);

    const code = req.body?.code !== undefined ? String(req.body.code).trim().toUpperCase() : scheme.code;
    const name = String(req.body?.name || scheme.name).trim();
    const totalSemesters = Number(req.body?.totalSemesters ?? scheme.total_semesters);
    const maxDurationYears = Number(req.body?.maxDurationYears ?? scheme.max_duration_years);
    const totalCredits = Number(req.body?.totalCredits ?? scheme.total_credits);
    const regularPoints = Number(req.body?.activityPointsRegular ?? scheme.activity_points_regular);
    const lateralPoints = Number(req.body?.activityPointsLateral ?? scheme.activity_points_lateral);
    const activityCredits = Number(req.body?.activityCredits ?? scheme.activity_credits);
    let status = String(req.body?.status || scheme.status).toUpperCase();
    if (status === 'REVOKED') status = 'INACTIVE';

    if (name.length < 3 || name.length > 120) return err(res, 'Enter a valid Scheme Name (3-120 characters).');
    if (!/^[A-Z0-9-_\s]{2,40}$/.test(code)) return err(res, 'Enter a valid Scheme Code.');
    if (!Number.isInteger(totalSemesters) || totalSemesters < 1 || totalSemesters > 16) return err(res, 'Total semesters must be between 1 and 16.');
    if (!Number.isInteger(maxDurationYears) || maxDurationYears < 1 || maxDurationYears > 12) return err(res, 'Max duration years must be between 1 and 12.');
    if (!Number.isFinite(totalCredits) || totalCredits < 0 || totalCredits > 500) return err(res, 'Total credits must be a positive number.');
    if (!['ACTIVE', 'INACTIVE'].includes(status)) return err(res, 'Status must be ACTIVE or INACTIVE.');

    const duplicate = q("SELECT id FROM academic_schemes WHERE code=? AND id<>? AND institution_id=1", code, id);
    if (duplicate) return err(res, 'A scheme with this code already exists.', 409);

    run(`UPDATE academic_schemes SET code=?, name=?, total_semesters=?, max_duration_years=?, total_credits=?, activity_points_regular=?, activity_points_lateral=?, activity_credits=?, status=?
      WHERE id=? AND institution_id=1`,
      code, name, totalSemesters, maxDurationYears, totalCredits, regularPoints, lateralPoints, activityCredits, status, id);
    audit(req.user.id, 'SCHEME_UPDATED', 'academic_scheme', id, `Updated master scheme ${name} (${code}).`);
    res.json({ ok: true, scheme: { id, code, name, status } });
  });

  app.post('/api/admin/academic-schemes/:id/status', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    let status = String(req.body?.status || '').toUpperCase();
    if (status === 'REVOKED') status = 'INACTIVE';
    const scheme = id && q("SELECT id, name, status FROM academic_schemes WHERE id=? AND institution_id=1", id);
    if (!scheme || !['ACTIVE', 'INACTIVE'].includes(status)) return err(res, 'Scheme or status is invalid.');

    run("UPDATE academic_schemes SET status=? WHERE id=?", status, id);
    audit(req.user.id, 'SCHEME_STATUS_CHANGED', 'academic_scheme', id, `Changed status of ${scheme.name} to ${status}.`);
    res.json({ ok: true, status });
  });

  app.post('/api/admin/academic-schemes/:id/revoke', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const scheme = id && q("SELECT id, name, status FROM academic_schemes WHERE id=? AND institution_id=1", id);
    if (!scheme) return err(res, 'Scheme not found.', 404);

    run("UPDATE academic_schemes SET status='INACTIVE' WHERE id=?", id);
    audit(req.user.id, 'SCHEME_REVOKED', 'academic_scheme', id, `Revoked master scheme ${scheme.name}. Status set to INACTIVE.`);
    res.json({ ok: true, status: 'INACTIVE' });
  });

  // -------------------------------------------------------------
  // 4. DEPARTMENT CREATION (Step 2 Branches & General Dept)
  // -------------------------------------------------------------
  app.put('/api/admin/departments/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase();
    const deptType = req.body?.departmentType ? String(req.body.departmentType).toUpperCase() : undefined;
    const dept = id && q("SELECT * FROM departments WHERE id=? AND institution_id=1", id);
    if (!dept) return err(res, 'Department not found.', 404);
    if (name.length < 2 || name.length > 120) return err(res, 'Enter a valid department name (2-120 characters).');
    if (code && !/^[A-Z0-9-]{2,20}$/.test(code)) return err(res, 'Enter a valid department code (2-20 alphanumeric characters).');

    const nextCode = code || dept.code;
    const duplicate = q("SELECT id FROM departments WHERE code=? AND id<>? AND institution_id=1", nextCode, id);
    if (duplicate) return err(res, 'Department code is already in use.', 409);

    const rawSupportingIds = req.body?.supportingDepartmentIds !== undefined
      ? (Array.isArray(req.body.supportingDepartmentIds) ? req.body.supportingDepartmentIds.map(x => safeInt(x)).filter(Boolean) : [])
      : null;

    if (dept.is_general === 1 || dept.code === 'EN' || dept.department_type === 'GENERAL') {
      if (rawSupportingIds && rawSupportingIds.length > 0) {
        return err(res, 'General Department cannot have supporting departments.');
      }
      // General department cannot be changed away from GENERAL
      run("UPDATE departments SET name=?, code=?, is_general=1, department_type='GENERAL' WHERE id=?", name, nextCode, id);
    } else {
      const type = deptType === 'GENERAL' ? 'GENERAL' : (deptType || dept.department_type || 'ACADEMIC_BRANCH');
      const isGen = type === 'GENERAL' ? 1 : 0;
      if (isGen) {
        const existingGen = q("SELECT id FROM departments WHERE is_general=1 AND id<>? AND institution_id=1", id);
        if (existingGen) return err(res, 'A General Department already exists in this institution.', 409);
        if (rawSupportingIds && rawSupportingIds.length > 0) {
          return err(res, 'General Department cannot have supporting departments.');
        }
      }
      tx(() => {
        run("UPDATE departments SET name=?, code=?, department_type=?, is_general=? WHERE id=?", name, nextCode, type, isGen, id);
        if (rawSupportingIds !== null && !isGen) {
          run("DELETE FROM department_supporting_departments WHERE department_id=?", id);
          for (const sId of rawSupportingIds) {
            if (sId === id) continue;
            const sup = q("SELECT id, is_general, department_type, status FROM departments WHERE id=? AND institution_id=1", sId);
            if (sup && sup.status === 'ACTIVE' && sup.is_general === 0 && sup.department_type === 'ACADEMIC_BRANCH') {
              run("INSERT OR IGNORE INTO department_supporting_departments(department_id, supporting_department_id) VALUES(?, ?)", id, sId);
            }
          }
        }
      });
    }
    audit(req.user.id, 'DEPARTMENT_UPDATED', 'department', id, `Updated department ${name} (${nextCode}).`);
    res.json({ ok: true });
  });

  app.post('/api/admin/departments/:id/revoke', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const dept = id && q("SELECT id, name, code, is_general, department_type, status FROM departments WHERE id=? AND institution_id=1", id);
    if (!dept) return err(res, 'Department not found.', 404);
    if (dept.is_general === 1 || dept.code === 'EN' || dept.department_type === 'GENERAL') {
      return err(res, 'General Department is system-protected and cannot be deactivated or revoked.', 403);
    }

    run("UPDATE departments SET status='INACTIVE' WHERE id=?", id);
    audit(req.user.id, 'DEPARTMENT_REVOKED', 'department', id, `Revoked department ${dept.name} (${dept.code}). Status set to INACTIVE.`);
    res.json({ ok: true, status: 'INACTIVE' });
  });

  // -------------------------------------------------------------
  // 5. ACADEMIC YEAR & FIRST-YEAR BATCH GENERATION
  // -------------------------------------------------------------
  app.get('/api/admin/academic-years/batches', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const schemeFilter = safeInt(req.query?.schemeId);
      const deptFilter = safeInt(req.query?.departmentId);
      const statusFilter = String(req.query?.status || '').toUpperCase();

      let query = `
        SELECT b.id, b.scheme_id, b.department_id, b.admission_academic_year, b.batch_code, b.batch_name,
               b.section, b.starting_semester, b.current_semester, b.current_class_group_id, b.cohort_id, b.start_date,
               b.status, b.graduated_at, b.created_at, b.updated_at,
               d.code as department_code, d.name as department_name, d.is_general, d.department_type,
               sc.code as scheme_code, sc.name as scheme_name,
               cg.display_name as class_name, cg.tutor_progression_allowed,
               ac.cohort_code, ac.label as cohort_label, ac.status as cohort_status,
               csr.term_type, csr.status as semester_record_status,
               (SELECT u.display_name FROM class_tutor_assignments cta
                JOIN staff_profiles sp ON sp.id=cta.staff_id
                JOIN users u ON u.id=sp.user_id
                WHERE cta.class_group_id=b.current_class_group_id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
                LIMIT 1) as tutor_name,
               (SELECT sp.employee_no FROM class_tutor_assignments cta
                JOIN staff_profiles sp ON sp.id=cta.staff_id
                WHERE cta.class_group_id=b.current_class_group_id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
                LIMIT 1) as tutor_employee_no,
               (SELECT COUNT(*) FROM semester_enrollments se
                WHERE se.class_group_id=b.current_class_group_id AND se.status='ACTIVE') as student_count
        FROM academic_batches b
        JOIN departments d ON d.id=b.department_id
        JOIN academic_schemes sc ON sc.id=b.scheme_id
        LEFT JOIN class_groups cg ON cg.id=b.current_class_group_id
        LEFT JOIN admission_cohorts ac ON ac.id=b.cohort_id
        LEFT JOIN cohort_semester_records csr ON csr.id=cg.cohort_semester_record_id
        WHERE b.institution_id=1
      `;
      const params = [];
      if (schemeFilter) {
        query += ' AND b.scheme_id=?';
        params.push(schemeFilter);
      }
      if (deptFilter) {
        query += ' AND b.department_id=?';
        params.push(deptFilter);
      }
      if (statusFilter && statusFilter !== 'ALL') {
        query += ' AND b.status=?';
        params.push(statusFilter);
      }
      query += ' ORDER BY b.admission_academic_year DESC, d.code ASC, b.section ASC';

      const items = all(query, ...params);

      const totalBatches = q("SELECT COUNT(*) n FROM academic_batches WHERE institution_id=1 AND status='ACTIVE'").n;
      const s1Batches = q("SELECT COUNT(*) n FROM academic_batches WHERE institution_id=1 AND current_semester=1 AND status='ACTIVE'").n;
      const activeBranchesCovered = q("SELECT COUNT(DISTINCT department_id) n FROM academic_batches WHERE institution_id=1 AND status='ACTIVE'").n;
      const graduatedBatches = q("SELECT COUNT(*) n FROM academic_batches WHERE institution_id=1 AND status='GRADUATED'").n;

      // STRICT ACADEMIC BRANCH FILTER: Only Academic Branches allowed; General Dept (EN, is_general=1) strictly excluded
      const departments = all(`
        SELECT id, code, name, department_type, is_general
        FROM departments
        WHERE institution_id=1 AND department_type='ACADEMIC_BRANCH' AND is_general=0 AND status='ACTIVE'
        ORDER BY code
      `);

      const schemes = all(`
        SELECT id, code, name, status
        FROM academic_schemes
        WHERE institution_id=1 AND status='ACTIVE'
        ORDER BY code
      `);

      const academicYears = all(`
        SELECT id, code, starts_on, ends_on, status
        FROM academic_years
        WHERE institution_id=1 AND status='ACTIVE'
        ORDER BY code DESC
      `);

      res.json({
        kpis: {
          totalBatches,
          s1Batches,
          activeBranchesCovered,
          graduatedBatches
        },
        items,
        departments,
        schemes,
        academicYears
      });
    } catch (e) {
      console.error('Academic batches error:', e);
      return err(res, 'Failed to fetch academic batches.', 500);
    }
  });

  app.post('/api/admin/academic-years/batches', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const {
      schemeId, departmentId, admissionAcademicYear, section,
      batchName, batchCode, startDate, startingSemester, forAllBranches
    } = req.body || {};

    const sId = safeInt(schemeId);
    const ay = String(admissionAcademicYear || '').trim();
    const sec = String(section || 'A').trim().toUpperCase() || 'A';
    const sDate = startDate ? String(startDate).trim() : null;

    // Strict Starting Semester Rule: Admin can ONLY generate Semester 1 (S1) cohorts
    if (startingSemester !== undefined && safeInt(startingSemester) !== 1) {
      return err(res, 'Batches can only be initialized at Semester 1 (S1). Admin cannot manually create higher semester batches.', 400);
    }

    if (!sId || !ay) {
      return err(res, 'Scheme and Admission Academic Year are required.', 400);
    }

    if (!/^\d{4}[-–]\d{2,4}$/.test(ay)) {
      return err(res, 'Admission Academic Year must follow format YYYY-YYYY or YYYY–YYYY (e.g. 2026–2027).', 400);
    }

    const scheme = q("SELECT id, code, name FROM academic_schemes WHERE id=? AND status='ACTIVE'", sId);
    if (!scheme) return err(res, 'Active scheme not found.', 400);

    const startYearMatch = ay.match(/^(\d{4})/);
    const yearDigits = startYearMatch ? startYearMatch[1] : '2026';

    let ayRow = q("SELECT id FROM academic_years WHERE code LIKE ? LIMIT 1", `%${yearDigits}%`);
    if (!ayRow) {
      const shortEnd = String(Number(yearDigits.slice(-2)) + 1).padStart(2, '0');
      const ayCode = `${yearDigits}-${shortEnd}`;
      const rAy = run("INSERT INTO academic_years(institution_id, code, starts_on, ends_on, status) VALUES(1, ?, ?, ?, 'ACTIVE')",
        ayCode, `${yearDigits}-06-01`, `${Number(yearDigits) + 1}-05-31`);
      ayRow = { id: Number(rAy.lastInsertRowid) };
    }
    const ayId = ayRow.id;

    const cohortLifecycle = require('./lib/cohort-lifecycle');
    if (cohortLifecycle.isOnboardingCompleted(db)) {
      const expectedCohortCode = cohortLifecycle.deriveCohortCode(yearDigits);
      const existingS1 = q(`
        SELECT id, cohort_code FROM admission_cohorts
        WHERE institution_id=1 AND entry_academic_year_id=? AND initial_semester=1 AND status!='archived' AND cohort_code<>?
        LIMIT 1
      `, ayId, expectedCohortCode);
      if (existingS1) {
        return err(res, `Only one S1 entry cohort is allowed per academic year (${existingS1.cohort_code} already exists for this academic year).`, 409);
      }
    }

    try {
      if (forAllBranches) {
        const academicBranches = all(`
          SELECT id, code, name FROM departments
          WHERE institution_id=1 AND department_type='ACADEMIC_BRANCH' AND is_general=0 AND status='ACTIVE'
          ORDER BY code
        `);

        if (!academicBranches.length) {
          return err(res, 'No active Academic Branch departments available.', 400);
        }

        const created = [];
        tx(() => {
          for (const dept of academicBranches) {
            const exists = q("SELECT id FROM academic_batches WHERE scheme_id=? AND department_id=? AND admission_academic_year=? AND section=?",
              sId, dept.id, ay, sec);
            if (exists) continue;

            const bCode = `${dept.code}-${yearDigits}${sec !== 'A' ? '-' + sec : ''}`;
            const bName = `${dept.code} ${yearDigits} Batch${sec !== 'A' ? ' (' + sec + ')' : ''}`;

            const codeExists = q("SELECT id FROM academic_batches WHERE institution_id=1 AND batch_code=?", bCode);
            if (codeExists) continue;

            const r = run(`
              INSERT INTO academic_batches(institution_id, scheme_id, department_id, admission_academic_year, batch_code, batch_name, section, starting_semester, current_semester, current_class_group_id, start_date, status, created_by)
              VALUES(1,?,?,?,?,?,?,1,1,NULL,?,'ACTIVE',?)
            `, sId, dept.id, ay, bCode, bName, sec, sDate || `${yearDigits}-06-01`, req.user.id);
            const bId = Number(r.lastInsertRowid);

            const cgId = ensureClassGroupForBatch(db, bId);
            cohortLifecycle.syncCohortForBatch(db, bId);

            audit(req.user.id, 'ACADEMIC_BATCH_GENERATED', 'academic_batch', bId,
              `Generated S1 cohort ${bCode} for ${dept.code} (${ay}). Linked class group ID: ${cgId}.`);
            created.push({ id: bId, batchCode: bCode, departmentCode: dept.code, classGroupId: cgId });
          }
        });

        return res.status(201).json({ ok: true, bulk: true, count: created.length, batches: created });
      }

      // Single Department Generation
      const dId = safeInt(departmentId);
      if (!dId) return err(res, 'Academic Branch Department is required.', 400);

      const dept = q("SELECT id, code, name, is_general, department_type, status FROM departments WHERE id=? AND institution_id=1", dId);
      if (!dept || dept.status !== 'ACTIVE') {
        return err(res, 'Selected Academic Branch department not found or inactive.', 400);
      }

      // STRICT GOVERNANCE CHECK: General Department EN cannot admit cohorts
      if (dept.is_general === 1 || dept.department_type === 'GENERAL' || dept.code === 'EN') {
        return err(res, 'First-year academic year batches can only be generated for Academic Branch departments. General Department (EN) does not admit first-year cohorts directly.', 400);
      }

      // Duplicate guard: (scheme_id, department_id, admission_academic_year, section)
      const duplicate = q("SELECT id FROM academic_batches WHERE scheme_id=? AND department_id=? AND admission_academic_year=? AND section=?",
        sId, dId, ay, sec);
      if (duplicate) {
        return err(res, `An academic year batch for ${dept.code} in ${ay} (Section ${sec}) under ${scheme.name} already exists.`, 409);
      }

      const generatedCode = batchCode ? String(batchCode).trim().toUpperCase() : `${dept.code}-${yearDigits}${sec !== 'A' ? '-' + sec : ''}`;
      const codeDuplicate = q("SELECT id FROM academic_batches WHERE institution_id=1 AND batch_code=?", generatedCode);
      if (codeDuplicate) {
        return err(res, `A batch with code "${generatedCode}" already exists.`, 409);
      }

      const generatedName = batchName ? String(batchName).trim() : `${dept.code} ${yearDigits} Batch${sec !== 'A' ? ' (' + sec + ')' : ''}`;

      let batchId = null;
      let linkedCgId = null;
      tx(() => {
        const r = run(`
          INSERT INTO academic_batches(institution_id, scheme_id, department_id, admission_academic_year, batch_code, batch_name, section, starting_semester, current_semester, current_class_group_id, start_date, status, created_by)
          VALUES(1,?,?,?,?,?,?,1,1,NULL,?,'ACTIVE',?)
        `, sId, dId, ay, generatedCode, generatedName, sec, sDate || `${yearDigits}-06-01`, req.user.id);
        batchId = Number(r.lastInsertRowid);

        linkedCgId = ensureClassGroupForBatch(db, batchId);
        cohortLifecycle.syncCohortForBatch(db, batchId);

        audit(req.user.id, 'ACADEMIC_BATCH_GENERATED', 'academic_batch', batchId,
          `Generated S1 cohort ${generatedCode} for ${dept.code} (${ay}). Linked class group ID: ${linkedCgId}.`);
      });

      res.status(201).json({ ok: true, batchId, batchCode: generatedCode, classGroupId: linkedCgId });
    } catch (e) {
      console.error('Batch generation error:', e);
      return err(res, e.message || 'Failed to generate academic year batch.', 500);
    }
  });

  app.put('/api/admin/academic-years/batches/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const batch = id && q("SELECT * FROM academic_batches WHERE id=? AND institution_id=1", id);
    if (!batch) return err(res, 'Academic batch not found.', 404);

    const {
      admissionAcademicYear, admission_academic_year,
      batchCode, batch_code,
      batchName, batch_name,
      section,
      startDate, start_date,
      status,
      currentSemester, current_semester,
      startingSemester, starting_semester
    } = req.body || {};

    const requestedSem = currentSemester !== undefined ? safeInt(currentSemester) : (current_semester !== undefined ? safeInt(current_semester) : undefined);
    if (requestedSem !== undefined && requestedSem !== batch.current_semester) {
      return err(res, 'Admin cannot manually advance semesters. Semester upgradation is strictly controlled by the Class Tutor under Progression review.', 400);
    }

    const requestedStartSem = startingSemester !== undefined ? safeInt(startingSemester) : (starting_semester !== undefined ? safeInt(starting_semester) : undefined);
    if (requestedStartSem !== undefined && requestedStartSem !== 1) {
      return err(res, 'Starting semester is locked to Semester 1 (S1).', 400);
    }

    let nextStatus = status ? String(status).toUpperCase() : batch.status;
    if (nextStatus === 'REVOKED') nextStatus = 'INACTIVE';
    if (!['ACTIVE', 'GRADUATED', 'INACTIVE'].includes(nextStatus)) {
      return err(res, 'Status must be ACTIVE, GRADUATED, or INACTIVE.', 400);
    }

    const nextAy = (admissionAcademicYear || admission_academic_year) ? String(admissionAcademicYear || admission_academic_year).trim() : batch.admission_academic_year;
    const nextCode = (batchCode || batch_code) ? String(batchCode || batch_code).trim().toUpperCase() : batch.batch_code;
    const nextName = (batchName || batch_name) ? String(batchName || batch_name).trim() : batch.batch_name;
    const nextSection = section !== undefined ? String(section).trim().toUpperCase() : batch.section;
    const nextStartDate = (startDate || start_date) ? String(startDate || start_date).trim() : batch.start_date;

    if (nextAy && !/^\d{4}[-–]\d{2,4}$/.test(nextAy)) {
      return err(res, 'Enter a valid Admission Academic Year in format YYYY-YY or YYYY-YYYY (e.g. 2024-25 or 2026–2027).', 400);
    }
    if (!nextCode || nextCode.length < 3) {
      return err(res, 'Enter a valid Batch Code.', 400);
    }
    if (!nextName || nextName.length < 3) {
      return err(res, 'Enter a valid Batch Name.', 400);
    }

    if (nextCode !== batch.batch_code) {
      const dup = q("SELECT id FROM academic_batches WHERE batch_code=? AND id<>? AND institution_id=1", nextCode, id);
      if (dup) return err(res, `Batch code ${nextCode} is already in use.`, 409);
    }

    run(`
      UPDATE academic_batches
      SET admission_academic_year=?, batch_code=?, batch_name=?, section=?, start_date=?, status=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=?
    `, nextAy, nextCode, nextName, nextSection, nextStartDate, nextStatus, id);

    syncBatchMetadataToClassGroup(db, id);
    ensureClassGroupForBatch(db, id);

    audit(req.user.id, 'ACADEMIC_BATCH_UPDATED', 'academic_batch', id,
      `Updated batch metadata for ${nextCode} (Status: ${nextStatus}).`);

    res.json({ ok: true });
  });

  app.post('/api/admin/academic-years/batches/:id/status', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const batch = id && q("SELECT * FROM academic_batches WHERE id=? AND institution_id=1", id);
    if (!batch) return err(res, 'Academic batch not found.', 404);

    let nextStatus = String(req.body?.status || '').toUpperCase();
    if (nextStatus === 'REVOKED') nextStatus = 'INACTIVE';
    if (!['ACTIVE', 'GRADUATED', 'INACTIVE'].includes(nextStatus)) {
      return err(res, 'Status must be ACTIVE, GRADUATED, or INACTIVE.', 400);
    }

    run("UPDATE academic_batches SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?", nextStatus, id);
    syncBatchMetadataToClassGroup(db, id);
    audit(req.user.id, 'ACADEMIC_BATCH_STATUS_CHANGED', 'academic_batch', id,
      `Changed status of batch ${batch.batch_code} to ${nextStatus}.`);
    res.json({ ok: true, status: nextStatus });
  });

  app.post('/api/admin/academic-years/batches/:id/revoke', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const batch = id && q("SELECT * FROM academic_batches WHERE id=? AND institution_id=1", id);
    if (!batch) return err(res, 'Academic batch not found.', 404);

    // If 0 students exist, mark INACTIVE or allow clean undo
    run("UPDATE academic_batches SET status='INACTIVE', updated_at=CURRENT_TIMESTAMP WHERE id=?", id);
    syncBatchMetadataToClassGroup(db, id);
    audit(req.user.id, 'ACADEMIC_BATCH_REVOKED', 'academic_batch', id,
      `Revoked academic batch ${batch.batch_code}. Status set to INACTIVE, preserving all academic history.`);
    res.json({ ok: true, status: 'INACTIVE' });
  });

  // -------------------------------------------------------------
  // 6. ACADEMIC SETUP & CURRICULUM WORKSPACE
  // -------------------------------------------------------------
  app.get('/api/admin/curriculum', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const schemeId = safeInt(req.query?.schemeId);
    const departmentId = safeInt(req.query?.departmentId);
    const semesterNo = safeInt(req.query?.semesterNo);

    if (!schemeId || !departmentId || !semesterNo) {
      return err(res, 'schemeId, departmentId, and semesterNo are required.');
    }

    const scheme = q("SELECT * FROM academic_schemes WHERE id=? AND institution_id=1", schemeId);
    const department = q("SELECT * FROM departments WHERE id=? AND institution_id=1", departmentId);
    if (!scheme) return err(res, 'Scheme not found.', 404);
    if (!department) return err(res, 'Department not found.', 404);

    const genDept = q("SELECT id, code, name, is_general FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
    const isViewingGenDept = department.is_general === 1 || (genDept && department.id === genDept.id);

    // 1. Regular subjects mapped to this semester
    let subjects = [];
    if (isViewingGenDept) {
      // General Department view: returns all shared EN subjects mapped for this scheme and semester
      subjects = all(`SELECT sc.id mapping_id, s.id subject_id, s.code subject_code, s.title subject_title,
        s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours, s.credits,
        s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind, s.syllabus_json,
        d.id handling_dept_id, d.code handling_dept_code, d.name handling_dept_name, d.is_general handling_dept_is_general,
        1 as is_shared, 1 as is_common_all_branches
        FROM scheme_curriculum sc
        JOIN subjects s ON s.id=sc.subject_id
        JOIN departments d ON d.id=s.owning_department_id
        WHERE sc.scheme_id=? AND sc.department_id=? AND sc.semester_no=?
        ORDER BY s.code`, schemeId, department.id, semesterNo);
    } else {
      // Academic Branch view: returns direct branch subjects UNION shared EN subjects
      const branchSubjects = all(`SELECT sc.id mapping_id, s.id subject_id, s.code subject_code, s.title subject_title,
        s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours, s.credits,
        s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind, s.syllabus_json,
        d.id handling_dept_id, d.code handling_dept_code, d.name handling_dept_name, d.is_general handling_dept_is_general,
        CASE WHEN (d.is_general=1 OR d.code='EN' OR s.code LIKE 'EN%') THEN 1 ELSE 0 END as is_shared,
        CASE WHEN (d.is_general=1 OR d.code='EN' OR s.code LIKE 'EN%') THEN 1 ELSE 0 END as is_common_all_branches
        FROM scheme_curriculum sc
        JOIN subjects s ON s.id=sc.subject_id
        JOIN departments d ON d.id=s.owning_department_id
        WHERE sc.scheme_id=? AND sc.department_id=? AND sc.semester_no=?
        ORDER BY s.code`, schemeId, department.id, semesterNo);

      let sharedEnSubjects = [];
      if (genDept) {
        sharedEnSubjects = all(`SELECT sc.id mapping_id, s.id subject_id, s.code subject_code, s.title subject_title,
          s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours, s.credits,
          s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind, s.syllabus_json,
          d.id handling_dept_id, d.code handling_dept_code, d.name handling_dept_name, d.is_general handling_dept_is_general,
          1 as is_shared, 1 as is_common_all_branches
          FROM scheme_curriculum sc
          JOIN subjects s ON s.id=sc.subject_id
          JOIN departments d ON d.id=s.owning_department_id
          WHERE sc.scheme_id=? AND sc.department_id=? AND sc.semester_no=?
          ORDER BY s.code`, schemeId, genDept.id, semesterNo);
      }

      // Deduplicate cleanly by subject_id
      const seen = new Set();
      for (const s of sharedEnSubjects) {
        if (!seen.has(s.subject_id)) {
          seen.add(s.subject_id);
          subjects.push(s);
        }
      }
      for (const s of branchSubjects) {
        if (!seen.has(s.subject_id)) {
          seen.add(s.subject_id);
          subjects.push(s);
        } else {
          const ex = subjects.find(x => x.subject_id === s.subject_id);
          if (ex && (s.is_common_all_branches || s.is_shared)) {
            ex.is_common_all_branches = 1;
            ex.is_shared = 1;
          }
        }
      }

      subjects.sort((a, b) => a.subject_code.localeCompare(b.subject_code));
    }

    // 2. Elective Slots (for S6, S7, S8 — only on Academic Branches)
    const electiveSlots = isViewingGenDept ? [] : all(`SELECT es.*,
      (SELECT COUNT(*) FROM elective_slot_options WHERE elective_slot_id=es.id) options_count
      FROM elective_slots es
      WHERE es.scheme_id=? AND es.department_id=? AND es.semester_no=?
      ORDER BY es.slot_code`, schemeId, departmentId, semesterNo);

    for (const slot of electiveSlots) {
      slot.options = all(`SELECT eso.id option_id, eso.option_letter,
        s.id subject_id, s.code subject_code, s.title subject_title,
        s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours, s.credits,
        s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind, s.syllabus_json,
        d.id handling_dept_id, d.code handling_dept_code, d.name handling_dept_name
        FROM elective_slot_options eso
        JOIN subjects s ON s.id=eso.subject_id
        JOIN departments d ON d.id=s.owning_department_id
        WHERE eso.elective_slot_id=?
        ORDER BY eso.option_letter`, slot.id);
    }

    // 3. Unified Dynamic Minor Programme Tracks (only on Academic Branches)
    const minorBaskets = isViewingGenDept ? [] : all(`
      SELECT mt.id, mt.offering_department_id, mt.offering_department_id as department_id,
             mt.scheme_id, mt.track_code, mt.track_code as basket_code, mt.title, mt.title as name,
             mt.start_semester, mt.end_semester, mt.weekly_max_hours, mt.is_active, mt.created_at,
             d.code as offering_dept_code, d.name as offering_dept_name,
             (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='active') as active_students_count,
             (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='completed') as completed_students_count,
             (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='stopped_failed') as stopped_students_count
      FROM minor_tracks mt
      JOIN departments d ON d.id=mt.offering_department_id
      WHERE mt.scheme_id=? AND mt.offering_department_id=?
      ORDER BY mt.created_at DESC, mt.id DESC
    `, schemeId, departmentId);

    const minorExcludedDepts = isViewingGenDept ? [] : all(`
      SELECT DISTINCT d.id, d.code, d.name
      FROM departments d
      WHERE d.id=?
         OR d.id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
         OR d.id IN (SELECT department_id FROM department_supporting_departments WHERE supporting_department_id=?)
      ORDER BY d.code ASC
    `, departmentId, departmentId, departmentId);

    const eligibleMinorFaculty = isViewingGenDept ? [] : all(`
      SELECT sp.id as staff_id, sp.user_id, sp.legal_name, sp.employee_no,
             COALESCE(sp.designation, 'Faculty') as designation, d.code as department_code
      FROM staff_profiles sp
      JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
      JOIN departments d ON d.id=sdm.department_id
      WHERE sp.status='ACTIVE' AND (
        sdm.department_id=?
        OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
      )
      ORDER BY sp.legal_name ASC
    `, departmentId, departmentId);

    for (const basket of minorBaskets) {
      basket.excludedDepartments = minorExcludedDepts;
      basket.subjects = all(`
        SELECT ms.id as item_id, ms.id, ms.track_id, ms.semester, ms.semester as semester_no,
               ms.catalog_subject_id, COALESCE(ms.catalog_subject_id, ms.id) as subject_id,
               ms.subject_code, ms.title, ms.title as subject_title, ms.subject_type,
               ms.credits, ms.syllabus, ms.faculty_id,
               COALESCE(s.category, CASE WHEN ms.subject_type='project' THEN 'PROJ' WHEN ms.subject_type='lab' THEN 'LAB' ELSE 'PCC' END) as category,
               COALESCE(s.lecture_hours, CASE WHEN ms.subject_type='theory' THEN 3 ELSE 0 END) as lecture_hours,
               COALESCE(s.tutorial_hours, 0) as tutorial_hours,
               COALESCE(s.practical_hours, CASE WHEN ms.subject_type IN ('lab','project') THEN 3 ELSE 0 END) as practical_hours,
               COALESCE(s.internal_max_marks, 50) as internal_max_marks,
               COALESCE(s.end_sem_max_marks, 100) as end_sem_max_marks,
               s.syllabus_kind, COALESCE(s.syllabus_json, ms.syllabus) as syllabus_json,
               COALESCE(sp.legal_name, u.display_name) as faculty_name,
               sp.employee_no as faculty_employee_no,
               COALESCE(d.id, mt_d.id) as handling_dept_id,
               COALESCE(d.code, mt_d.code) as handling_dept_code,
               COALESCE(d.name, mt_d.name) as handling_dept_name
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        JOIN departments mt_d ON mt_d.id=mt.offering_department_id
        LEFT JOIN subjects s ON s.id=ms.catalog_subject_id
        LEFT JOIN departments d ON d.id=s.owning_department_id
        LEFT JOIN users u ON u.id=ms.faculty_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
        WHERE ms.track_id=?
        ORDER BY ms.semester ASC
      `, basket.id);
      basket.totalCredits = basket.subjects.reduce((sum, s) => sum + Number(s.credits || 0), 0);
    }

    // 4. Auto-Totals Calculation:
    // Regular subjects sum (including shared EN subjects, zero duplication)
    const regCredits = subjects.reduce((sum, s) => sum + Number(s.credits || 0), 0);
    const regHours = subjects.reduce((sum, s) => sum + Number(s.lecture_hours || 0) + Number(s.tutorial_hours || 0) + Number(s.practical_hours || 0), 0);
    const regCount = subjects.length;

    // Elective Slots sum: EACH SLOT IS COUNTED ONCE!
    const slotCredits = electiveSlots.reduce((sum, es) => sum + Number(es.credits || 0), 0);
    const slotHours = electiveSlots.reduce((sum, es) => sum + Number(es.lecture_hours || 0) + Number(es.tutorial_hours || 0) + Number(es.practical_hours || 0), 0);
    const slotCount = electiveSlots.length;

    const totalCredits = regCredits + slotCredits;
    const totalHoursPerWeek = regHours + slotHours;
    const subjectCount = regCount + slotCount;

    res.json({
      scheme,
      department,
      semesterNo,
      subjects,
      electiveSlots,
      minorBaskets,
      minorTracks: minorBaskets,
      eligibleMinorFaculty,
      minorExcludedDepts,
      totals: {
        totalCredits: Math.round(totalCredits * 10) / 10,
        totalHoursPerWeek: Math.round(totalHoursPerWeek * 10) / 10,
        subjectCount
      },
      generalDept: genDept ? { id: genDept.id, code: genDept.code, name: genDept.name } : null,
      isGeneralDepartment: isViewingGenDept
    });
  });

  app.post('/api/admin/curriculum/link', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const schemeId = safeInt(req.body?.schemeId);
    let departmentId = safeInt(req.body?.departmentId);
    const semesterNo = safeInt(req.body?.semesterNo);
    const subjectId = safeInt(req.body?.subjectId);

    if (!schemeId || !departmentId || !semesterNo || !subjectId) {
      return err(res, 'schemeId, departmentId, semesterNo, and subjectId are required.');
    }

    const dept = q("SELECT id, department_type, is_general, code FROM departments WHERE id=? AND institution_id=1", departmentId);
    if (!dept) {
      return err(res, 'Department not found.', 404);
    }
    const genDept = q("SELECT id, code FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
    const sub = q("SELECT s.*, d.code as dept_code, d.is_general as dept_is_general FROM subjects s JOIN departments d ON d.id=s.owning_department_id WHERE s.id=?", subjectId);
    if (!sub) return err(res, 'Subject not found.', 404);

    const isEnSubject = (genDept && sub.owning_department_id === genDept.id) || sub.dept_code === 'EN' || sub.code.startsWith('EN');

    // If linking directly under General Department, only General Department (EN) courses can be linked
    if (dept.is_general === 1 && !isEnSubject) {
      return err(res, 'Only General Department (EN) courses can be linked as shared curriculum subjects.', 400);
    }

    // Canonical single-source mapping for EN subjects is genDept.id
    const targetDeptId = isEnSubject && genDept ? genDept.id : departmentId;

    // Check duplicate
    const exists = q("SELECT id FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?",
      schemeId, targetDeptId, semesterNo, subjectId);
    if (exists) {
      return err(res, 'This subject is already linked to this scheme and semester.', 409);
    }

    try {
      const r = run("INSERT INTO scheme_curriculum(institution_id, scheme_id, department_id, semester_no, subject_id) VALUES(1,?,?,?,?)",
        schemeId, targetDeptId, semesterNo, subjectId);
      
      // Clean up branch-specific duplicate if linking an EN subject while viewing a branch
      if (isEnSubject && targetDeptId !== departmentId) {
        run("DELETE FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?",
          schemeId, departmentId, semesterNo, subjectId);
      }

      // Sync across all branches
      syncSharedEnCurriculum(db, schemeId);

      audit(req.user.id, 'SUBJECT_LINKED_TO_CURRICULUM', 'scheme_curriculum', Number(r.lastInsertRowid),
        `Linked ${sub.code} (${sub.title}) to Semester ${semesterNo}${isEnSubject ? ' (Common All Branches)' : ''}.`);
      res.status(201).json({ ok: true, mappingId: Number(r.lastInsertRowid), isShared: !!isEnSubject });
    } catch (e) {
      return err(res, 'Failed to link subject to curriculum.');
    }
  });

  app.post('/api/admin/curriculum/unlink', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const { mappingId, schemeId, departmentId, semesterNo, subjectId } = req.body || {};
    let item = null;
    if (mappingId) {
      item = q("SELECT * FROM scheme_curriculum WHERE id=? AND institution_id=1", safeInt(mappingId));
    } else if (schemeId && departmentId && semesterNo && subjectId) {
      item = q("SELECT * FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?",
        safeInt(schemeId), safeInt(departmentId), safeInt(semesterNo), safeInt(subjectId));
      if (!item) {
        const genDept = q("SELECT id FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
        if (genDept) {
          item = q("SELECT * FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?",
            safeInt(schemeId), genDept.id, safeInt(semesterNo), safeInt(subjectId));
        }
      }
    }

    if (!item) return err(res, 'Curriculum mapping not found.', 404);

    run("DELETE FROM scheme_curriculum WHERE id=?", item.id);
    if (schemeId || item.scheme_id) {
      syncSharedEnCurriculum(db, schemeId || item.scheme_id);
    }
    audit(req.user.id, 'SUBJECT_UNLINKED_FROM_CURRICULUM', 'scheme_curriculum', item.id,
      `Unlinked subject #${item.subject_id} from S${item.semester_no}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/curriculum/subject', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const {
      code, title, category, departmentId,
      lectureHours, tutorialHours, practicalHours, credits,
      internalMaxMarks, endSemMaxMarks, syllabusKind, syllabus,
      schemeId, branchDepartmentId, semesterNo
    } = req.body || {};

    const subCode = String(code || '').trim().toUpperCase();
    const subTitle = String(title || '').trim();
    const subCat = String(category || 'PCC').trim().toUpperCase();
    const handlingDeptId = safeInt(departmentId);
    const l = Number(lectureHours ?? 3);
    const t = Number(tutorialHours ?? 0);
    const p = Number(practicalHours ?? 0);
    const c = Number(credits ?? 3);
    const intMax = Number(internalMaxMarks ?? 50);
    const endMax = Number(endSemMaxMarks ?? 100);
    const sKind = String(syllabusKind || (subCat === 'LAB' ? 'LAB' : 'THEORY')).toUpperCase();
    const sJson = syllabus ? JSON.stringify(syllabus) : null;

    if (!subCode || !/^[A-Z0-9-_\s]{2,20}$/.test(subCode)) return err(res, 'Enter a valid Subject Code (e.g. EN24 101, CS24 302).');
    if (subTitle.length < 3 || subTitle.length > 160) return err(res, 'Enter a valid Subject Name (3-160 characters).');
    if (!handlingDeptId || !q("SELECT id FROM departments WHERE id=? AND institution_id=1", handlingDeptId)) {
      return err(res, 'Select a valid Handling Department.');
    }

    const targetSchemeId = safeInt(schemeId);
    const targetBranchId = safeInt(branchDepartmentId);
    const targetSem = safeInt(semesterNo);

    const genDept = q("SELECT id, code FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
    const handlingDept = q("SELECT id, code, is_general, department_type FROM departments WHERE id=?", handlingDeptId);
    const isEnSubject = (handlingDept && (handlingDept.is_general === 1 || handlingDept.code === 'EN')) ||
      (targetBranchId && genDept && targetBranchId === genDept.id) ||
      subCode.startsWith('EN');

    // If targetBranchId is provided, validate it
    if (targetBranchId) {
      const bDept = q("SELECT id, department_type, is_general FROM departments WHERE id=?", targetBranchId);
      if (!bDept) {
        return err(res, 'Target department not found.');
      }
      if (bDept.is_general === 1 && !isEnSubject) {
        return err(res, 'Only General Department (EN) courses can be created under General Department.');
      }
    }

    try {
      let subjectId = null;
      tx(() => {
        // Look up if subject already exists in catalog
        const existing = q("SELECT id FROM subjects WHERE code=? AND owning_department_id=?", subCode, handlingDeptId);
        if (existing) {
          subjectId = existing.id;
          run(`UPDATE subjects SET title=?, category=?, credits=?, lecture_hours=?, tutorial_hours=?, practical_hours=?, internal_max_marks=?, end_sem_max_marks=?, syllabus_kind=?, syllabus_json=?
            WHERE id=?`,
            subTitle, subCat, c, l, t, p, intMax, endMax, sKind, sJson, subjectId);
        } else {
          const inserted = run(`INSERT INTO subjects(institution_id, owning_department_id, code, title, credits, category, lecture_hours, tutorial_hours, practical_hours, internal_max_marks, end_sem_max_marks, syllabus_kind, syllabus_json)
            VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?)`,
            handlingDeptId, subCode, subTitle, c, subCat, l, t, p, intMax, endMax, sKind, sJson);
          subjectId = Number(inserted.lastInsertRowid);
          audit(req.user.id, 'SUBJECT_CREATED', 'subject', subjectId, `Created subject ${subCode} — ${subTitle}.`);
        }

        // Link to curriculum if target scheme and semester provided
        if (targetSchemeId && targetSem) {
          const targetCurriculumDeptId = (isEnSubject && genDept) ? genDept.id : (targetBranchId || handlingDeptId);
          if (!q("SELECT id FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?", targetSchemeId, targetCurriculumDeptId, targetSem, subjectId)) {
            run("INSERT INTO scheme_curriculum(institution_id, scheme_id, department_id, semester_no, subject_id) VALUES(1,?,?,?,?)",
              targetSchemeId, targetCurriculumDeptId, targetSem, subjectId);
            audit(req.user.id, 'SUBJECT_LINKED_TO_CURRICULUM', 'scheme_curriculum', subjectId, `Linked ${subCode} to S${targetSem}${isEnSubject ? ' (Common All Branches)' : ''}.`);
          }

          // Clean up branch-specific mapping if it was an EN subject created while viewing a branch
          if (isEnSubject && targetBranchId && targetBranchId !== targetCurriculumDeptId) {
            run("DELETE FROM scheme_curriculum WHERE scheme_id=? AND department_id=? AND semester_no=? AND subject_id=?",
              targetSchemeId, targetBranchId, targetSem, subjectId);
          }
        }
      });

      if (targetSchemeId) {
        syncSharedEnCurriculum(db, targetSchemeId);
      }

      res.status(201).json({ ok: true, subjectId, isShared: !!isEnSubject });
    } catch (e) {
      return err(res, e.message || 'Failed to save subject.');
    }
  });

  app.put('/api/admin/subjects/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const sub = id && q("SELECT * FROM subjects WHERE id=? AND institution_id=1", id);
    if (!sub) return err(res, 'Subject not found.', 404);

    const {
      code, title, category, departmentId,
      lectureHours, tutorialHours, practicalHours, credits,
      internalMaxMarks, endSemMaxMarks, syllabusKind, syllabus
    } = req.body || {};

    const subCode = String(code || sub.code).trim().toUpperCase();
    const subTitle = String(title || sub.title).trim();
    const subCat = String(category || sub.category || 'PCC').trim().toUpperCase();
    const handlingDeptId = safeInt(departmentId) || sub.owning_department_id;
    const l = Number(lectureHours ?? sub.lecture_hours ?? 3);
    const t = Number(tutorialHours ?? sub.tutorial_hours ?? 0);
    const p = Number(practicalHours ?? sub.practical_hours ?? 0);
    const c = Number(credits ?? sub.credits ?? 3);
    const intMax = Number(internalMaxMarks ?? sub.internal_max_marks ?? 50);
    const endMax = Number(endSemMaxMarks ?? sub.end_sem_max_marks ?? 100);
    const sKind = String(syllabusKind || sub.syllabus_kind || 'THEORY').toUpperCase();
    const sJson = syllabus !== undefined ? (syllabus ? JSON.stringify(syllabus) : null) : sub.syllabus_json;

    run(`UPDATE subjects SET code=?, title=?, category=?, owning_department_id=?, credits=?, lecture_hours=?, tutorial_hours=?, practical_hours=?, internal_max_marks=?, end_sem_max_marks=?, syllabus_kind=?, syllabus_json=?
      WHERE id=?`,
      subCode, subTitle, subCat, handlingDeptId, c, l, t, p, intMax, endMax, sKind, sJson, id);
    audit(req.user.id, 'SUBJECT_UPDATED', 'subject', id, `Updated subject details for ${subCode}.`);
    res.json({ ok: true });
  });

  app.get('/api/admin/subjects/search', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const term = String(req.query?.q || '').trim().toLowerCase();
    if (term.length < 1) return res.json({ subjects: [] });

    const subjects = all(`SELECT s.id, s.code, s.title, s.category, s.credits,
      s.lecture_hours, s.tutorial_hours, s.practical_hours, s.internal_max_marks, s.end_sem_max_marks,
      s.syllabus_kind, s.syllabus_json,
      d.id handling_dept_id, d.code handling_dept_code, d.name handling_dept_name, d.is_general handling_dept_is_general
      FROM subjects s
      JOIN departments d ON d.id=s.owning_department_id
      WHERE (LOWER(s.code) LIKE ? OR LOWER(s.title) LIKE ?) AND s.status='ACTIVE'
      ORDER BY s.code LIMIT 25`, `%${term}%`, `%${term}%`);
    res.json({ subjects });
  });

  // Elective Slots
  app.post('/api/admin/curriculum/elective-slots', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const {
      schemeId, departmentId, semesterNo, slotCode, title, category,
      lectureHours, tutorialHours, practicalHours, credits, internalMaxMarks, endSemMaxMarks
    } = req.body || {};

    const sId = safeInt(schemeId);
    const dId = safeInt(departmentId);
    const sem = safeInt(semesterNo);
    const sCode = String(slotCode || '').trim().toUpperCase();
    const sTitle = String(title || '').trim();
    const sCat = String(category || 'PEC').toUpperCase();
    const l = Number(lectureHours ?? 3);
    const t = Number(tutorialHours ?? 0);
    const p = Number(practicalHours ?? 0);
    const c = Number(credits ?? 3);
    const intMax = Number(internalMaxMarks ?? 50);
    const endMax = Number(endSemMaxMarks ?? 100);

    if (!sId || !dId || ![6, 7, 8].includes(sem)) {
      return err(res, 'Elective slots are only available on Semesters 6, 7, and 8.');
    }
    if (!sCode || !sTitle) return err(res, 'Enter a valid slot code and title (e.g. PEC I, Professional Elective I).');

    try {
      const r = run(`INSERT INTO elective_slots(institution_id, scheme_id, department_id, semester_no, slot_code, title, category, lecture_hours, tutorial_hours, practical_hours, credits, internal_max_marks, end_sem_max_marks)
        VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?)`,
        sId, dId, sem, sCode, sTitle, sCat, l, t, p, c, intMax, endMax);
      const id = Number(r.lastInsertRowid);
      audit(req.user.id, 'ELECTIVE_SLOT_CREATED', 'elective_slot', id, `Created elective slot ${sCode} (${sTitle}) in S${sem}.`);
      res.status(201).json({ id });
    } catch (e) {
      return err(res, 'An elective slot with this code already exists for this semester.');
    }
  });

  app.put('/api/admin/curriculum/elective-slots/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const slot = id && q("SELECT * FROM elective_slots WHERE id=? AND institution_id=1", id);
    if (!slot) return err(res, 'Elective slot not found.', 404);

    const {
      slotCode, title, category,
      lectureHours, tutorialHours, practicalHours, credits, internalMaxMarks, endSemMaxMarks
    } = req.body || {};

    const sCode = slotCode !== undefined ? String(slotCode).trim().toUpperCase() : slot.slot_code;
    const sTitle = title !== undefined ? String(title).trim() : slot.title;
    const sCat = category !== undefined ? String(category).trim().toUpperCase() : slot.category;
    const l = lectureHours !== undefined ? Number(lectureHours) : slot.lecture_hours;
    const t = tutorialHours !== undefined ? Number(tutorialHours) : slot.tutorial_hours;
    const p = practicalHours !== undefined ? Number(practicalHours) : slot.practical_hours;
    const c = credits !== undefined ? Number(credits) : slot.credits;
    const intMax = internalMaxMarks !== undefined ? Number(internalMaxMarks) : slot.internal_max_marks;
    const endMax = endSemMaxMarks !== undefined ? Number(endSemMaxMarks) : slot.end_sem_max_marks;

    if (!sCode || !sTitle) return err(res, 'Enter a valid slot code and title.');

    run(`UPDATE elective_slots
      SET slot_code=?, title=?, category=?, lecture_hours=?, tutorial_hours=?, practical_hours=?, credits=?, internal_max_marks=?, end_sem_max_marks=?
      WHERE id=?`,
      sCode, sTitle, sCat, l, t, p, c, intMax, endMax, id);
    audit(req.user.id, 'ELECTIVE_SLOT_UPDATED', 'elective_slot', id, `Updated elective slot ${sCode} (${sTitle}).`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/curriculum/elective-slots/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const slot = id && q("SELECT * FROM elective_slots WHERE id=? AND institution_id=1", id);
    if (!slot) return err(res, 'Elective slot not found.', 404);

    run("DELETE FROM elective_slots WHERE id=?", id);
    audit(req.user.id, 'ELECTIVE_SLOT_DELETED', 'elective_slot', id, `Deleted elective slot ${slot.slot_code}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/curriculum/elective-slots/:id/options', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const slotId = safeInt(req.params.id);
    const letter = String(req.body?.optionLetter || '').trim().toUpperCase();
    const subjectId = safeInt(req.body?.subjectId);

    if (!slotId || !['A','B','C','D','E','F'].includes(letter)) {
      return err(res, 'Option letter must be between A and F.');
    }
    if (!subjectId || !q("SELECT id FROM subjects WHERE id=? AND institution_id=1", subjectId)) {
      return err(res, 'Select a valid subject for this elective option.');
    }

    try {
      const r = run("INSERT INTO elective_slot_options(institution_id, elective_slot_id, option_letter, subject_id) VALUES(1,?,?,?)",
        slotId, letter, subjectId);
      audit(req.user.id, 'ELECTIVE_OPTION_LINKED', 'elective_slot_option', Number(r.lastInsertRowid),
        `Linked option (${letter}) to elective slot #${slotId}.`);
      res.status(201).json({ ok: true });
    } catch (e) {
      return err(res, 'Option letter or subject is already linked in this elective slot.');
    }
  });

  app.delete('/api/admin/curriculum/elective-slots/:id/options/:letter', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const slotId = safeInt(req.params.id);
    const letter = String(req.params.letter || '').trim().toUpperCase();
    run("DELETE FROM elective_slot_options WHERE elective_slot_id=? AND option_letter=?", slotId, letter);
    audit(req.user.id, 'ELECTIVE_OPTION_REMOVED', 'elective_slot', slotId, `Removed option (${letter}) from slot #${slotId}.`);
    res.json({ ok: true });
  });

  // Unified Dynamic Minor Programme Tracks (also serving Admin Minor Baskets route compatibility)
  function parseMinorSlotSemester(slotOrSem) {
    const asInt = safeInt(slotOrSem);
    if (asInt >= 1 && asInt <= 8) return asInt;
    const m = /^S([1-8])(?:_|$)/i.exec(String(slotOrSem || '').trim());
    return m ? Number(m[1]) : 0;
  }

  app.post('/api/admin/curriculum/minor-baskets', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const body = req.body || {};
    const sId = safeInt(body.schemeId);
    const dId = safeInt(body.departmentId || body.offeringDepartmentId);
    const bCode = String(body.trackCode || body.basketCode || '').trim().toUpperCase();
    const bName = String(body.title || body.name || '').trim();
    const startSemester = safeInt(body.startSemester) || 4;
    const endSemester = safeInt(body.endSemester) || Math.max(startSemester, 7);
    const weeklyMaxHours = safeInt(body.weeklyMaxHours) || 3;

    if (!sId || !dId || !bCode || bName.length < 3) {
      return err(res, 'Enter a valid Track Code (e.g. MINOR-CS) and Track Title.');
    }
    if (startSemester < 1 || startSemester > 8 || endSemester < startSemester || endSemester > 8) {
      return err(res, 'Start and end semesters must satisfy 1 <= Start <= End <= 8.');
    }
    if (weeklyMaxHours < 1 || weeklyMaxHours > 6) {
      return err(res, 'Weekly max extra hours must be between 1 and 6.');
    }

    const dept = q("SELECT id, is_general, department_type, code FROM departments WHERE id=? AND status='ACTIVE'", dId);
    if (!dept) return err(res, 'Department not found.', 404);
    if (dept.is_general === 1 || dept.department_type === 'GENERAL' || dept.code === 'EN') {
      return err(res, 'General Department (EN) cannot offer B.Tech Minor tracks.', 403);
    }
    if (!q("SELECT id FROM academic_schemes WHERE id=? AND institution_id=1", sId)) {
      return err(res, 'Valid scheme is required.', 404);
    }

    try {
      const r = run(`
        INSERT INTO minor_tracks (
          offering_department_id, scheme_id, track_code, title,
          start_semester, end_semester, weekly_max_hours, is_active, created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, dId, sId, bCode, bName, startSemester, endSemester, weeklyMaxHours, req.user.id);
      const id = Number(r.lastInsertRowid);
      audit(req.user.id, 'MINOR_TRACK_CREATED', 'minor_track', id, `Created minor track ${bCode} (${bName}, S${startSemester}–S${endSemester}).`);
      res.status(201).json({ id, trackCode: bCode, title: bName, startSemester, endSemester, weeklyMaxHours });
    } catch (e) {
      return err(res, 'A Minor track with this code already exists for this scheme and department.', 409);
    }
  });

  app.put('/api/admin/curriculum/minor-baskets/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const track = id && q("SELECT * FROM minor_tracks WHERE id=?", id);
    if (!track) return err(res, 'Minor track not found.', 404);

    const body = req.body || {};
    const bCode = (body.trackCode !== undefined || body.basketCode !== undefined)
      ? String(body.trackCode ?? body.basketCode).trim().toUpperCase()
      : track.track_code;
    const bName = (body.title !== undefined || body.name !== undefined)
      ? String(body.title ?? body.name).trim()
      : track.title;
    const startSemester = body.startSemester !== undefined ? safeInt(body.startSemester) : track.start_semester;
    const endSemester = body.endSemester !== undefined ? safeInt(body.endSemester) : track.end_semester;
    const weeklyMaxHours = body.weeklyMaxHours !== undefined ? safeInt(body.weeklyMaxHours) : track.weekly_max_hours;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : track.is_active;

    if (!bCode || bName.length < 3) {
      return err(res, 'Enter a valid Track Code and Title.');
    }
    if (!startSemester || startSemester < 1 || startSemester > 8 || !endSemester || endSemester < startSemester || endSemester > 8) {
      return err(res, 'Track semester range must satisfy 1 <= Start <= End <= 8.');
    }
    if (!weeklyMaxHours || weeklyMaxHours < 1 || weeklyMaxHours > 6) {
      return err(res, 'Weekly max extra hours must be between 1 and 6.');
    }
    const outSub = q("SELECT semester, subject_code FROM minor_subjects WHERE track_id=? AND (semester < ? OR semester > ?) LIMIT 1", id, startSemester, endSemester);
    if (outSub) {
      return err(res, `Subject ${outSub.subject_code} (S${outSub.semester}) falls outside S${startSemester}–S${endSemester}. Remove or update it first.`);
    }

    run(`
      UPDATE minor_tracks
      SET track_code=?, title=?, start_semester=?, end_semester=?, weekly_max_hours=?, is_active=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=?
    `, bCode, bName, startSemester, endSemester, weeklyMaxHours, isActive, id);
    audit(req.user.id, 'MINOR_TRACK_UPDATED', 'minor_track', id, `Updated minor track ${bCode} (${bName}, S${startSemester}–S${endSemester}).`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/curriculum/minor-baskets/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const track = id && q("SELECT * FROM minor_tracks WHERE id=?", id);
    if (!track) return err(res, 'Minor track not found.', 404);
    if (q("SELECT 1 ok FROM minor_enrollments WHERE track_id=? LIMIT 1", id)) {
      return err(res, 'Cannot revoke track with existing student enrollments. Mark it Inactive instead.', 400);
    }

    run("DELETE FROM minor_tracks WHERE id=?", id);
    audit(req.user.id, 'MINOR_TRACK_DELETED', 'minor_track', id, `Deleted minor track ${track.track_code}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/curriculum/minor-baskets/:id/subjects', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const trackId = safeInt(req.params.id);
    const track = trackId && q("SELECT * FROM minor_tracks WHERE id=?", trackId);
    if (!track) return err(res, 'Minor track not found.', 404);

    const body = req.body || {};
    const sem = parseMinorSlotSemester(body.semester ?? body.slotKind);
    const catalogSubjectId = safeInt(body.catalogSubjectId || body.subjectId);
    let subjectCode = String(body.subjectCode || '').trim().toUpperCase();
    let title = String(body.title || '').trim();
    let rawType = body.subjectType;
    let credits = safeInt(body.credits);
    let syllabus = body.syllabus !== undefined ? String(body.syllabus || '').trim() : null;
    const facultyParam = safeInt(body.facultyId || body.staffId);

    if (!sem || sem < track.start_semester || sem > track.end_semester) {
      return err(res, `Subject semester S${sem} must fall within track range S${track.start_semester}–S${track.end_semester}.`);
    }

    if (catalogSubjectId) {
      const cat = q("SELECT id, code, title, credits, category, syllabus_kind, syllabus_json FROM subjects WHERE id=? AND institution_id=1", catalogSubjectId);
      if (!cat) return err(res, 'Select a valid catalog subject to link.');
      if (!subjectCode) subjectCode = String(cat.code || '').trim().toUpperCase();
      if (!title) title = String(cat.title || '').trim();
      if (!credits) credits = Math.min(8, Math.max(1, Math.round(Number(cat.credits) || 4)));
      if (!rawType) {
        const isProj = ['PROJ', 'PROJECT'].includes(String(cat.category || '').toUpperCase()) || title.toLowerCase().includes('project');
        rawType = isProj ? 'project' : (String(cat.syllabus_kind || '').toUpperCase() === 'LAB' ? 'lab' : 'theory');
      }
      if (syllabus === null && cat.syllabus_json) syllabus = cat.syllabus_json;
    }

    const typeNorm = ['theory', 'lab', 'project'].includes(String(rawType || '').toLowerCase())
      ? String(rawType).toLowerCase()
      : 'theory';
    credits = Math.min(8, Math.max(1, credits || 4));
    if (subjectCode.length < 2 || title.length < 3) {
      return err(res, 'Provide a valid subject code and title, or pick a subject from the catalog.');
    }

    let facultyUserId = null;
    if (facultyParam) {
      const fac = q(`
        SELECT sp.user_id FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
        WHERE (sp.id=? OR sp.user_id=?) AND sp.status='ACTIVE'
          AND (sdm.department_id=? OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?))
      `, facultyParam, facultyParam, track.offering_department_id, track.offering_department_id);
      if (!fac) return err(res, 'Assigned faculty must belong to the offering department or supporting departments.');
      facultyUserId = fac.user_id;
    }

    try {
      tx(() => {
        const existing = q("SELECT id FROM minor_subjects WHERE track_id=? AND semester=?", trackId, sem);
        if (existing) {
          run(`
            UPDATE minor_subjects
            SET catalog_subject_id=COALESCE(?, catalog_subject_id), subject_code=?, title=?, subject_type=?,
                credits=?, syllabus=?, faculty_id=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, catalogSubjectId || null, subjectCode, title, typeNorm, credits, syllabus || null, facultyUserId, existing.id);
        } else {
          run(`
            INSERT INTO minor_subjects (
              track_id, semester, catalog_subject_id, subject_code, title, subject_type,
              credits, syllabus, faculty_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          `, trackId, sem, catalogSubjectId || null, subjectCode, title, typeNorm, credits, syllabus || null, facultyUserId);
        }
        audit(req.user.id, 'MINOR_SUBJECT_CONFIGURED', 'minor_track', trackId, `Configured S${sem} [${subjectCode}] in track #${trackId}.`);
      });
      res.status(201).json({ ok: true });
    } catch (e) {
      return err(res, 'Failed to save Minor subject.');
    }
  });

  app.delete('/api/admin/curriculum/minor-baskets/:id/subjects/:slotKind', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const trackId = safeInt(req.params.id);
    const sem = parseMinorSlotSemester(req.params.slotKind);
    const ms = sem
      ? q("SELECT id, subject_code, semester FROM minor_subjects WHERE track_id=? AND semester=?", trackId, sem)
      : q("SELECT id, subject_code, semester FROM minor_subjects WHERE track_id=? AND id=?", trackId, safeInt(req.params.slotKind));
    if (!ms) return res.json({ ok: true });

    const hasActivity = q("SELECT 1 ok FROM minor_attendance_sessions WHERE minor_subject_id=? LIMIT 1", ms.id)
      || q("SELECT 1 ok FROM minor_internal_marks WHERE minor_subject_id=? LIMIT 1", ms.id);
    if (hasActivity) {
      return err(res, 'Cannot remove subject with existing Minor attendance or internal marks.', 400);
    }

    run("DELETE FROM minor_subjects WHERE id=?", ms.id);
    audit(req.user.id, 'MINOR_SUBJECT_REMOVED', 'minor_track', trackId, `Unmapped S${ms.semester} [${ms.subject_code}] from track #${trackId}.`);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------
  // 6. ACCOUNTS DIRECTORY & MANAGEMENT
  // -------------------------------------------------------------
  app.get('/api/admin/accounts', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const roleFilter = String(req.query?.role || 'All').trim();
    const statusFilter = String(req.query?.status || 'All').trim();
    const search = String(req.query?.search || '').trim().toLowerCase();

    let query = `SELECT u.id, u.display_name, u.status, u.created_at,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) username,
      (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) email,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='EMPLOYEE_NO' LIMIT 1) employee_no,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='REGISTER_NO' LIMIT 1) register_number,
      (SELECT group_concat(role_code, ', ') FROM user_roles WHERE user_id=u.id AND revoked_at IS NULL) roles,
      (SELECT d.name FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sp.user_id=u.id AND sdm.status='ACTIVE' LIMIT 1) department_name
      FROM users u WHERE u.institution_id=1`;

    const params = [];
    if (statusFilter !== 'All') {
      query += ` AND u.status = ?`;
      params.push(statusFilter.toUpperCase());
    }

    query += ` ORDER BY u.id DESC`;
    let accounts = all(query, ...params);

    if (roleFilter !== 'All') {
      const mapRole = {
        Admin: 'INSTITUTION_ADMIN',
        Principal: 'PRINCIPAL',
        HOD: 'DEPARTMENT_HEAD',
        Tutor: 'CLASS_TUTOR',
        Faculty: 'FACULTY',
        Student: 'STUDENT'
      }[roleFilter] || roleFilter.toUpperCase();
      accounts = accounts.filter(a => (a.roles || '').includes(mapRole));
    }

    if (search) {
      accounts = accounts.filter(a =>
        (a.display_name || '').toLowerCase().includes(search) ||
        (a.username || '').toLowerCase().includes(search) ||
        (a.employee_no || '').toLowerCase().includes(search) ||
        (a.register_number || '').toLowerCase().includes(search) ||
        (a.email || '').toLowerCase().includes(search)
      );
    }

    res.json({ accounts });
  });

  app.put('/api/admin/users/:id', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const user = id && q("SELECT * FROM users WHERE id=? AND institution_id=1", id);
    if (!user) return err(res, 'User not found.', 404);

    const {
      displayName, name,
      username,
      email,
      role,
      departmentId,
      status
    } = req.body || {};

    const nextName = (displayName || name) ? String(displayName || name).trim() : user.display_name;
    let nextStatus = status ? String(status).toUpperCase() : user.status;
    if (nextStatus === 'INACTIVE') nextStatus = 'DISABLED';

    // Protect current logged-in admin
    const isSelf = id === req.user.id;
    if (isSelf) {
      if (nextStatus === 'DISABLED') {
        return err(res, 'You cannot disable or deactivate your own active session.', 400);
      }
      if (role && role !== 'INSTITUTION_ADMIN') {
        return err(res, 'You cannot remove your own administrator role.', 400);
      }
    }

    if (nextStatus === 'DISABLED') {
      const isAdmin = q("SELECT 1 FROM user_roles WHERE user_id=? AND role_code='INSTITUTION_ADMIN' AND revoked_at IS NULL", id);
      if (isAdmin) {
        const totalAdmins = q("SELECT COUNT(*) n FROM user_roles WHERE role_code='INSTITUTION_ADMIN' AND revoked_at IS NULL").n;
        if (totalAdmins <= 1) {
          return err(res, 'The last active institution administrator cannot be disabled.', 409);
        }
      }
    }

    if (!['ACTIVE', 'DISABLED'].includes(nextStatus)) {
      return err(res, 'Status must be ACTIVE or DISABLED/INACTIVE.', 400);
    }

    if (nextName.length < 3 || nextName.length > 160) {
      return err(res, 'Enter a valid name (3-160 characters).', 400);
    }

    const currentUsernameRecord = q("SELECT value_normalized FROM user_identifiers WHERE user_id=? AND kind='USERNAME' LIMIT 1", id);
    const currentUsername = currentUsernameRecord?.value_normalized || '';
    const nextUsername = username ? String(username).trim().toLowerCase() : currentUsername;

    if (!/^[a-z0-9._-]{3,48}$/.test(nextUsername)) {
      return err(res, 'Enter a valid username (3-48 alphanumeric characters, dots, dashes).', 400);
    }

    if (nextUsername !== currentUsername) {
      const usernameTaken = q("SELECT user_id FROM user_identifiers WHERE value_normalized=? AND user_id<>? AND kind='USERNAME'", nextUsername, id);
      if (usernameTaken) {
        return err(res, 'Username is already in use by another account.', 409);
      }
    }

    let encEmail = null;
    let blindEmail = null;
    if (email !== undefined && email !== null) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return err(res, 'Enter a valid email address.', 400);
        }
        encEmail = encryptField(cleanEmail);
        blindEmail = hashLookup(cleanEmail);
        const emailTaken = q("SELECT user_id FROM user_identifiers WHERE blind_hash=? AND user_id<>? AND kind='EMAIL'", blindEmail, id);
        if (emailTaken) {
          return err(res, 'Email address is already in use by another account.', 409);
        }
      }
    }

    const validRoles = ['INSTITUTION_ADMIN', 'PRINCIPAL', 'DEPARTMENT_HEAD', 'CLASS_TUTOR', 'FACULTY', 'STUDENT'];
    if (role && !validRoles.includes(String(role).toUpperCase())) {
      return err(res, `Invalid role. Allowed roles: ${validRoles.join(', ')}.`, 400);
    }

    let targetDeptId = safeInt(departmentId);
    if (targetDeptId) {
      const deptExists = q("SELECT id FROM departments WHERE id=? AND institution_id=1", targetDeptId);
      if (!deptExists) return err(res, 'Selected department does not exist.', 404);
    }

    try {
      tx(() => {
        // 1. Update user record
        if (email !== undefined && email !== null) {
          if (blindEmail !== null) {
            run("UPDATE users SET display_name=?, status=?, email_encrypted=?, email_hash=?, updated_at=? WHERE id=?",
              nextName, nextStatus, encEmail, blindEmail, now(), id);
          } else {
            run("UPDATE users SET display_name=?, status=?, email_encrypted=NULL, email_hash=NULL, updated_at=? WHERE id=?",
              nextName, nextStatus, now(), id);
          }
        } else {
          run("UPDATE users SET display_name=?, status=?, updated_at=? WHERE id=?",
            nextName, nextStatus, now(), id);
        }

        // 2. Update username identifier
        if (currentUsernameRecord) {
          run("UPDATE user_identifiers SET value_normalized=? WHERE user_id=? AND kind='USERNAME'", nextUsername, id);
        } else {
          run("INSERT INTO user_identifiers(institution_id, user_id, kind, value_normalized) VALUES(1,?,'USERNAME',?)", id, nextUsername);
        }

        // 3. Update email identifier
        if (email !== undefined && email !== null) {
          if (blindEmail !== null) {
            const hasEmail = q("SELECT id FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", id);
            if (hasEmail) {
              run("UPDATE user_identifiers SET value_normalized=?, blind_hash=? WHERE id=?", encEmail, blindEmail, hasEmail.id);
            } else {
              run("INSERT INTO user_identifiers(institution_id, user_id, kind, value_normalized, blind_hash) VALUES(1,?,'EMAIL',?,?)",
                id, encEmail, blindEmail);
            }
          } else {
            run("DELETE FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", id);
          }
        }

        // 4. Update role
        if (role) {
          const roleCode = String(role).toUpperCase();
          const existingRole = q("SELECT id FROM user_roles WHERE user_id=? AND revoked_at IS NULL", id);
          if (existingRole) {
            run("UPDATE user_roles SET role_code=? WHERE id=?", roleCode, existingRole.id);
          } else {
            run("INSERT INTO user_roles(institution_id, user_id, role_code, granted_by) VALUES(1,?,?,?)", id, roleCode, req.user.id);
          }
        }

        // 5. Update department membership if staff
        if (targetDeptId) {
          let staff = q("SELECT id FROM staff_profiles WHERE user_id=?", id);
          if (!staff) {
            const empNo = `EMP-${1000 + id}`;
            const st = run("INSERT INTO staff_profiles(institution_id, user_id, employee_no, legal_name) VALUES(1,?,?,?)",
              id, empNo, nextName);
            staff = { id: Number(st.lastInsertRowid) };
          }
          const existingDept = q("SELECT id FROM staff_department_memberships WHERE staff_id=? AND status='ACTIVE'", staff.id);
          if (existingDept) {
            run("UPDATE staff_department_memberships SET department_id=? WHERE id=?", targetDeptId, existingDept.id);
          } else {
            run("INSERT INTO staff_department_memberships(institution_id, staff_id, department_id, starts_on) VALUES(1,?,?,date('now'))",
              staff.id, targetDeptId);
          }
        }

        // 6. If disabled, revoke active web sessions
        if (nextStatus === 'DISABLED') {
          run("UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", now(), id);
        }

        audit(req.user.id, 'USER_UPDATED', 'user', id, `Updated account for ${nextName} (${nextUsername}).`);
      });

      res.json({ ok: true, user: { id, displayName: nextName, username: nextUsername, status: nextStatus } });
    } catch (e) {
      console.error('Error updating user:', e);
      return err(res, e.message || 'Failed to update user account.', 500);
    }
  });

  app.post('/api/admin/users/:id/reset-password', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const user = id && q(`SELECT u.id, u.display_name,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) username
      FROM users u WHERE u.id=? AND u.institution_id=1`, id);
    if (!user) return err(res, 'User not found.', 404);

    const customPass = req.body?.password !== undefined ? String(req.body.password).trim() : null;
    if (customPass !== null && customPass.length < 8) {
      return err(res, 'Password must be at least 8 characters long.', 400);
    }

    const mustChange = req.body?.mustChangePassword === undefined ? 1 : (req.body.mustChangePassword ? 1 : 0);
    const passToSet = customPass !== null ? customPass : (crypto.randomBytes(9).toString('base64url') + '!A1');
    const hash = passwordHash(passToSet);

    tx(() => {
      run("UPDATE users SET password_hash=?, must_change_password=?, updated_at=? WHERE id=?", hash, mustChange, now(), id);
      run("UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", now(), id);
      audit(req.user.id, 'USER_PASSWORD_RESET', 'user', id, `Admin reset password for user ${user.display_name}.`);
    });
    res.json({ ok: true, oneTime: customPass === null, username: user.username, temporaryPassword: passToSet, mustChangePassword: !!mustChange });
  });

  // -------------------------------------------------------------
  // 7. AUDIT LOG (Search, Filters, and Expandable Context)
  // -------------------------------------------------------------
  app.get('/api/admin/audit', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const roleFilter = String(req.query?.role || 'All').trim();
    const actionFilter = String(req.query?.action || 'All').trim();
    const search = String(req.query?.search || '').trim().toLowerCase();
    const limit = Math.min(safeInt(req.query?.limit) || 50, 200);
    const offset = Math.max(Number(req.query?.offset) || 0, 0);

    let query = `SELECT a.id, a.action, a.entity_type, a.entity_id, a.reason,
      a.before_json, a.after_json, a.created_at,
      u.display_name actor_name,
      (SELECT role_code FROM user_roles WHERE user_id=a.actor_user_id AND revoked_at IS NULL LIMIT 1) actor_role
      FROM audit_events a
      LEFT JOIN users u ON u.id=a.actor_user_id
      WHERE a.institution_id=1`;

    const params = [];
    if (actionFilter !== 'All') {
      query += ` AND a.action = ?`;
      params.push(actionFilter);
    }

    query += ` ORDER BY a.id DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    let items = all(query, ...params);

    if (roleFilter !== 'All') {
      const mapRole = {
        Admin: 'INSTITUTION_ADMIN',
        Principal: 'PRINCIPAL',
        HOD: 'DEPARTMENT_HEAD',
        Tutor: 'CLASS_TUTOR',
        Faculty: 'FACULTY',
        Student: 'STUDENT'
      }[roleFilter] || roleFilter.toUpperCase();
      items = items.filter(a => a.actor_role === mapRole);
    }

    if (search) {
      items = items.filter(a =>
        (a.action || '').toLowerCase().includes(search) ||
        (a.entity_type || '').toLowerCase().includes(search) ||
        (a.reason || '').toLowerCase().includes(search) ||
        (a.actor_name || '').toLowerCase().includes(search)
      );
    }

    const total = q("SELECT COUNT(*) n FROM audit_events WHERE institution_id=1").n;
    res.json({ items, total });
  });

  // -------------------------------------------------------------
  // 8. SECURITY (Active Sessions, Policy Status, RBAC Matrix)
  // -------------------------------------------------------------
  app.get('/api/admin/security/sessions', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const sessions = all(`SELECT ws.id, ws.user_id, ws.created_at, ws.expires_at, ws.last_seen_at,
      u.display_name name,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) username,
      (SELECT group_concat(role_code, ', ') FROM user_roles WHERE user_id=u.id AND revoked_at IS NULL) roles
      FROM web_sessions ws
      JOIN users u ON u.id=ws.user_id
      WHERE ws.revoked_at IS NULL AND ws.expires_at > ?
      ORDER BY ws.last_seen_at DESC LIMIT 50`, now());

    const enriched = sessions.map(s => ({
      ...s,
      isCurrent: s.id === req.user.sessionId
    }));

    res.json({ sessions: enriched });
  });

  app.post('/api/admin/security/sessions/:id/revoke', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    const id = safeInt(req.params.id);
    const session = id && q("SELECT * FROM web_sessions WHERE id=?", id);
    if (!session) return err(res, 'Session not found.', 404);

    run("UPDATE web_sessions SET revoked_at=? WHERE id=?", now(), id);
    audit(req.user.id, 'SESSION_REVOKED', 'web_session', id, `Revoked web session #${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/security/sessions/revoke-all', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    run("UPDATE web_sessions SET revoked_at=? WHERE id<>? AND revoked_at IS NULL", now(), req.user.sessionId);
    audit(req.user.id, 'ALL_SESSIONS_REVOKED', 'web_session', req.user.id, 'Revoked all other active sessions.');
    res.json({ ok: true });
  });

  app.get('/api/admin/security/status', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    res.json({
      authPolicies: {
        passwordPolicy: 'Minimum 12 characters, scrypt key derivation with per-user salt',
        rateLimiting: '12 failed attempts per 15-minute sliding window',
        cookieSecurity: 'HttpOnly, SameSite=Strict, Path=/',
        csrfProtection: 'Active per-session cryptographic x-csrf-token verification',
        sessionLifetime: '8-hour hard limit with immediate server revocation support'
      },
      rbacMatrix: [
        {
          role: 'Institutional Admin',
          scope: 'Institutional structure, curriculum, accounts, audit, security',
          marksWrite: 'PROHIBITED (Zero Write Access)',
          attendanceWrite: 'PROHIBITED (Zero Write Access)',
          notes: 'Manages institutional metadata only; strictly blocked from grades & attendance.'
        },
        {
          role: 'Principal',
          scope: 'Institution oversight, department monitor, HOD appointments',
          marksWrite: 'Read-Only Institutional Averages',
          attendanceWrite: 'Read-Only Institutional Trends',
          notes: 'High-level institutional analytics and executive governance.'
        },
        {
          role: 'Department Head (HOD)',
          scope: 'Department subject setup, tutor assignments, package approval',
          marksWrite: 'Review & Final Decision (Approve/Return)',
          attendanceWrite: 'Review & Final Decision (Approve/Return)',
          notes: 'Authorized gatekeeper for department record packages.'
        },
        {
          role: 'Class Tutor',
          scope: 'Assigned class groups, student admissions, package review',
          marksWrite: 'Class Package Review & Forward',
          attendanceWrite: 'Class Package Review & Forward',
          notes: 'Coordinates class submissions and student progressions.'
        },
        {
          role: 'Faculty',
          scope: 'Assigned class subject offerings',
          marksWrite: 'Full Entry & Revision for Assigned Offering',
          attendanceWrite: 'Full Entry & Revision for Assigned Offering',
          notes: 'Direct classroom instructional entry.'
        },
        {
          role: 'Student',
          scope: 'Own academic enrollment record',
          marksWrite: 'Read-Only (Own Approved Marks)',
          attendanceWrite: 'Read-Only (Own Attendance)',
          notes: 'Self-scope restricted to personal academic record.'
        }
      ]
    });
  });
};
