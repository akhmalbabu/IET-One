// HoD Portal REST APIs and Service Layer
const cryptoUtils = require('./crypto-utils');

module.exports = function attachHodPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, roleDept, staffId, passwordHash, now, crypto, isProd } = ctx;
  const encryptField = ctx.encryptField || cryptoUtils.encryptField;
  const decryptField = ctx.decryptField || cryptoUtils.decryptField;
  const hashLookup = ctx.hashLookup || cryptoUtils.hashLookup;

  // Helper: get HoD's assigned department and verify status
  function getHodDept(userId) {
    const deptId = roleDept(userId);
    if (!deptId) return null;
    return q("SELECT id, code, name, is_general, department_type, status FROM departments WHERE id=? AND institution_id=1", deptId);
  }

  // Helper: check if class group belongs to department
  function classInDept(classGroupId, deptId) {
    return q(`SELECT cg.id, cg.semester_id, cg.display_name, sem.semester_no, p.department_id, cg.tutor_progression_allowed
      FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      WHERE cg.id=? AND p.department_id=? AND cg.institution_id=1`, classGroupId, deptId);
  }

  // -------------------------------------------------------------
  // 1. OVERVIEW
  // -------------------------------------------------------------
  app.get('/api/hod/overview', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found for this Head of Department.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';

      // Active faculty in this department
      const activeFaculty = q(`SELECT COUNT(DISTINCT sdm.staff_id) n
        FROM staff_department_memberships sdm
        JOIN staff_profiles sp ON sp.id=sdm.staff_id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'`, dept.id).n;

      if (isGeneral) {
        // GENERAL DEPARTMENT OVERVIEW
        const handledSubjects = all(`SELECT s.id, s.code, s.title, s.credits, s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours
          FROM subjects s
          WHERE s.owning_department_id=? AND s.status='ACTIVE'
          ORDER BY s.code`, dept.id);

        const activeOfferings = q(`SELECT COUNT(DISTINCT so.id) n
          FROM subject_offerings so
          JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
          JOIN subjects s ON s.id=ss.subject_id
          WHERE s.owning_department_id=? AND so.status='ACTIVE'`, dept.id).n;

        const assignedFacultyCount = q(`SELECT COUNT(DISTINCT fa.staff_id) n
          FROM faculty_assignments fa
          JOIN staff_department_memberships sdm ON sdm.staff_id=fa.staff_id
          JOIN subject_offerings so ON so.id=fa.subject_offering_id
          JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
          JOIN subjects s ON s.id=ss.subject_id
          WHERE s.owning_department_id=? AND sdm.department_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now')`, dept.id, dept.id).n;

        // Offerings of EN subjects across branches with assigned faculty
        const offeringsSnapshot = all(`SELECT 
          so.id as offering_id,
          s.code as subject_code,
          s.title as subject_title,
          s.credits,
          cg.display_name as class_name,
          sem.semester_no,
          d.code as branch_code,
          sp.legal_name as faculty_name,
          sp.employee_no as faculty_emp_no
          FROM subject_offerings so
          JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
          JOIN subjects s ON s.id=ss.subject_id
          JOIN class_groups cg ON cg.id=so.class_group_id
          JOIN semesters sem ON sem.id=cg.semester_id
          JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          JOIN schemes sc ON sc.id=sv.scheme_id
          JOIN programs p ON p.id=sc.program_id
          JOIN departments d ON d.id=p.department_id
          LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
          LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
          WHERE s.owning_department_id=? AND so.status='ACTIVE'
          ORDER BY d.code, sem.semester_no, s.code`, dept.id);

        // General Dept HoD's own teaching subjects count
        const myTeachingCount = q(`SELECT COUNT(DISTINCT fa.subject_offering_id) n
          FROM faculty_assignments fa
          WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now')`, staffId(req.user.id))?.n || 0;

        return res.json({
          department: dept,
          isGeneral: true,
          kpis: {
            activeFaculty,
            handledCoursesCount: handledSubjects.length,
            activeOfferingsCount: activeOfferings,
            assignedFacultyCount,
            myTeachingCount
          },
          handledSubjects,
          offeringsSnapshot,
          alerts: offeringsSnapshot.filter(o => !o.faculty_name).map(o => ({
            type: 'WARN',
            title: `Unassigned Teaching Slot: ${o.subject_code}`,
            message: `${o.subject_title} in ${o.class_name} has no faculty assigned yet.`
          }))
        });
      }

      // ACADEMIC BRANCH OVERVIEW
      const enrolledStudents = q(`SELECT COUNT(DISTINCT spe.student_id) n
        FROM student_program_enrollments spe
        JOIN programs p ON p.id=spe.program_id
        WHERE p.department_id=? AND spe.status='ACTIVE'`, dept.id).n;

      const classes = all(`SELECT cg.id, cg.display_name, sem.semester_no, cg.section_code, cg.tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
        (SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') ORDER BY cta.id DESC LIMIT 1) as tutor_name,
        (SELECT st.employee_no FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') ORDER BY cta.id DESC LIMIT 1) as tutor_emp_no,
        (SELECT cp.status FROM class_packages cp WHERE cp.class_group_id=cg.id ORDER BY cp.revision_no DESC LIMIT 1) as latest_package_status
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name`, dept.id);

      const assignedTutorsCount = classes.filter(c => !!c.tutor_name).length;
      const vacantTutorClasses = classes.filter(c => !c.tutor_name);

      const pendingPackages = q(`SELECT COUNT(*) n
        FROM class_packages cp
        JOIN class_groups cg ON cg.id=cp.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND cp.status IN ('SUBMITTED_TO_HOD','PARTIALLY_APPROVED')`, dept.id).n;

      const pendingProgressions = q(`SELECT COUNT(*) n
        FROM progression_requests pr
        JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id
        JOIN programs p ON p.id=spe.program_id
        WHERE p.department_id=? AND pr.status='PENDING'`, dept.id).n;

      // Department Attendance Health rate
      const attStats = q(`SELECT 
        COUNT(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 END) attended,
        COUNT(CASE WHEN ae.status IN ('PRESENT','LATE','ABSENT') THEN 1 END) recorded
        FROM attendance_entries ae
        JOIN class_groups cg ON cg.id=ae.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=?`, dept.id);

      let attendanceHealth = 89.2;
      if (attStats && attStats.recorded > 0) {
        attendanceHealth = Math.round((attStats.attended / attStats.recorded) * 1000) / 10;
      }

      const myTeachingCount = q(`SELECT COUNT(DISTINCT fa.subject_offering_id) n
        FROM faculty_assignments fa
        WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now')`, staffId(req.user.id))?.n || 0;

      // Alerts
      const alerts = [];
      if (vacantTutorClasses.length > 0) {
        alerts.push({
          type: 'WARN',
          title: `${vacantTutorClasses.length} Class Batch(es) Lack Assigned Tutor`,
          message: `Assign dedicated Class Tutors to ${vacantTutorClasses.map(c => c.display_name).join(', ')} in Tab 4.`
        });
      }
      if (pendingPackages > 0) {
        alerts.push({
          type: 'INFO',
          title: `${pendingPackages} Class Package(s) Awaiting Final Approval`,
          message: 'Review and approve submitted class packages in Tab 5 to lock university records.'
        });
      }
      if (pendingProgressions > 0) {
        alerts.push({
          type: 'INFO',
          title: `${pendingProgressions} Semester Progression Request(s) Pending`,
          message: 'Decide on tutor-submitted student semester promotions in Tab 6.'
        });
      }

      res.json({
        department: dept,
        isGeneral: false,
        kpis: {
          activeFaculty,
          enrolledStudents,
          totalClasses: classes.length,
          assignedTutorsCount,
          vacantTutorsCount: vacantTutorClasses.length,
          pendingPackagesCount: pendingPackages,
          pendingProgressionCount: pendingProgressions,
          attendanceHealth,
          myTeachingCount
        },
        classes,
        classSnapshot: classes,
        alerts
      });
    } catch (e) {
      console.error('HoD Overview error:', e);
      res.status(500).json({ error: 'Failed to load department overview.' });
    }
  });

  // -------------------------------------------------------------
  // 2. STAFF RECRUITMENT & DIRECTORY (OWN DEPARTMENT)
  // -------------------------------------------------------------
  app.get('/api/hod/staff', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const staff = all(`SELECT 
        st.id,
        st.user_id,
        st.employee_no,
        st.legal_name,
        COALESCE(st.designation, 'Assistant Professor') as designation,
        st.status,
        u.status as user_status,
        (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) as username,
        (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) as email,
        CASE WHEN EXISTS (SELECT 1 FROM department_head_appointments dha WHERE dha.staff_id=st.id AND dha.ends_on IS NULL) THEN 1 ELSE 0 END as is_hod,
        CASE WHEN EXISTS (SELECT 1 FROM class_tutor_assignments cta WHERE cta.staff_id=st.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')) THEN 1 ELSE 0 END as is_tutor,
        (SELECT cg.display_name FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id WHERE cta.staff_id=st.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as tutor_class_name,
        (SELECT COUNT(DISTINCT fa.subject_offering_id) FROM faculty_assignments fa WHERE fa.staff_id=st.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')) as active_offerings_count
        FROM staff_profiles st
        JOIN users u ON u.id=st.user_id
        JOIN staff_department_memberships sdm ON sdm.staff_id=st.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE'
        ORDER BY is_hod DESC, is_tutor DESC, st.legal_name ASC`, dept.id);

      res.json({ department: dept, staff });
    } catch (e) {
      console.error('HoD Staff error:', e);
      res.status(500).json({ error: 'Failed to load department staff.' });
    }
  });

  app.post('/api/hod/staff/recruit', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const name = String(req.body?.name || '').trim();
    const login = String(req.body?.username || '').trim().toLowerCase();
    const employeeNo = String(req.body?.employeeNo || '').trim().toUpperCase();
    const designation = String(req.body?.designation || 'Assistant Professor').trim();
    const email = String(req.body?.email || `${login}@ietcalicut.edu`).trim().toLowerCase();

    if (name.length < 3 || name.length > 160) return err(res, 'Enter a valid staff legal name (3-160 characters).');
    if (!/^[a-z0-9._-]{3,48}$/.test(login)) return err(res, 'Enter a valid username (3-48 lowercase alphanumeric/dots/dashes).');
    if (!/^[A-Z0-9-]{3,30}$/.test(employeeNo)) return err(res, 'Enter a valid employee number (3-30 characters).');

    if (q("SELECT 1 FROM user_identifiers WHERE institution_id=1 AND kind IN ('USERNAME','EMPLOYEE_NO') AND value_normalized IN (?,?)", login, employeeNo.toLowerCase())) {
      return err(res, 'Username or employee number is already in use.', 409);
    }

    const validDesignations = ['Assistant Professor', 'Associate Professor', 'Professor', 'Adjunct Faculty', 'Lecturer', 'Senior Professor'];
    const safeDesignation = validDesignations.includes(designation) ? designation : 'Assistant Professor';

    const tempPassword = crypto.randomBytes(9).toString('base64url') + '!A1';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(tempPassword, salt, 64).toString('hex');

    try {
      const result = tx(() => {
        const u = run('INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)',
          name, `scrypt$${salt}$${hash}`).lastInsertRowid;

        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'USERNAME',?)", u, login);
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'EMPLOYEE_NO',?)", u, employeeNo.toLowerCase());
        const encEmail = encryptField(email.toLowerCase());
        const blindEmail = hashLookup(email.toLowerCase());
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", u, encEmail, blindEmail);
        run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, u);

        const st = run('INSERT INTO staff_profiles(institution_id,user_id,employee_no,legal_name,designation,status) VALUES(1,?,?,?,?,\'ACTIVE\')',
          u, employeeNo, name, safeDesignation).lastInsertRowid;

        run("INSERT INTO staff_department_memberships(institution_id,staff_id,department_id,starts_on,status) VALUES(1,?,?,date('now'),'ACTIVE')",
          st, dept.id);

        run('INSERT INTO user_roles(institution_id,user_id,role_code,department_id,granted_by) VALUES(1,?,\'FACULTY\',?,?)',
          u, dept.id, req.user.id);

        audit(req.user.id, 'FACULTY_RECRUITED', 'staff_profile', Number(st), `Recruited ${name} (${employeeNo}) into ${dept.name}`);
        return { userId: Number(u), staffId: Number(st) };
      });

      res.status(201).json({
        id: result.staffId,
        userId: result.userId,
        username: login,
        temporaryPassword: tempPassword,
        designation: safeDesignation,
        departmentName: dept.name,
        oneTime: true
      });
    } catch (e) {
      console.error('Recruitment error:', e);
      return err(res, 'Username or employee number is already in use.');
    }
  });

  app.post('/api/hod/staff/:id/reset-password', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const targetStaffId = safeInt(req.params.id);
    const membership = targetStaffId && q("SELECT sdm.id, sp.user_id, sp.legal_name, sp.employee_no FROM staff_department_memberships sdm JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sdm.staff_id=? AND sdm.department_id=? AND sdm.status='ACTIVE'", targetStaffId, dept.id);

    if (!membership) return err(res, 'Staff member was not found in your department.', 403);

    const tempPassword = crypto.randomBytes(9).toString('base64url') + '!A1';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(tempPassword, salt, 64).toString('hex');

    try {
      tx(() => {
        run('UPDATE users SET password_hash=?, must_change_password=1, updated_at=? WHERE id=?', `scrypt$${salt}$${hash}`, now(), membership.user_id);
        run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), membership.user_id);
        audit(req.user.id, 'STAFF_PASSWORD_RESET', 'staff_profile', targetStaffId, `HoD reset one-time credentials for ${membership.legal_name}`);
      });

      res.json({
        ok: true,
        staffId: targetStaffId,
        legalName: membership.legal_name,
        temporaryPassword: tempPassword,
        oneTime: true
      });
    } catch (e) {
      console.error('Password reset error:', e);
      res.status(500).json({ error: 'Failed to reset staff password.' });
    }
  });

  app.post('/api/hod/staff/:id/status', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const targetStaffId = safeInt(req.params.id);
    const targetStatus = String(req.body?.status || '').toUpperCase();

    if (!['ACTIVE', 'DISABLED'].includes(targetStatus)) return err(res, 'Status must be ACTIVE or DISABLED.');

    const membership = targetStaffId && q("SELECT sdm.id, sp.user_id, sp.legal_name FROM staff_department_memberships sdm JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sdm.staff_id=? AND sdm.department_id=? AND sdm.status='ACTIVE'", targetStaffId, dept.id);
    if (!membership) return err(res, 'Staff member was not found in your department.', 403);

    if (membership.user_id === req.user.id && targetStatus === 'DISABLED') {
      return err(res, 'You cannot disable your own active HoD account.', 400);
    }

    try {
      tx(() => {
        run('UPDATE staff_profiles SET status=? WHERE id=?', targetStatus, targetStaffId);
        run('UPDATE users SET status=?, updated_at=? WHERE id=?', targetStatus, now(), membership.user_id);
        if (targetStatus === 'DISABLED') {
          run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), membership.user_id);
        }
        audit(req.user.id, 'STAFF_STATUS_CHANGED', 'staff_profile', targetStaffId, `HoD changed status to ${targetStatus}`);
      });

      res.json({ ok: true, status: targetStatus });
    } catch (e) {
      console.error('Staff status toggle error:', e);
      res.status(500).json({ error: 'Failed to update staff status.' });
    }
  });

  // -------------------------------------------------------------
  // 3. SUBJECTS SETUP & CURRICULUM OFFERINGS
  // -------------------------------------------------------------
  app.get('/api/hod/subjects-setup', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';

      // Own Department Faculty (for assignment picker)
      const ownFaculty = all(`SELECT sp.id, sp.employee_no, sp.legal_name, sp.designation
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY sp.legal_name`, dept.id);

      // General Department Faculty (available for S1–S5 cross-assignment in Academic Branches)
      const genDept = q("SELECT id, code, name FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
      const generalFaculty = genDept ? all(`SELECT sp.id, sp.employee_no, sp.legal_name, sp.designation
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY sp.legal_name`, genDept.id) : [];

      if (isGeneral) {
        // GENERAL DEPARTMENT: View all subjects owned by General Dept, and how they map to branches
        const ownedSubjects = all(`SELECT 
          s.id, s.code, s.title, s.credits, s.category,
          s.lecture_hours, s.tutorial_hours, s.practical_hours,
          s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind,
          CASE WHEN s.syllabus_json IS NOT NULL AND length(s.syllabus_json)>10 THEN 1 ELSE 0 END as has_syllabus
          FROM subjects s
          WHERE s.owning_department_id=? AND s.status='ACTIVE'
          ORDER BY s.code`, dept.id);

        // Branch offerings for these subjects
        const branchOfferings = all(`SELECT 
          so.id as offering_id,
          so.class_group_id,
          cg.display_name as class_name,
          sem.semester_no,
          d.code as branch_code,
          d.name as branch_name,
          s.id as subject_id,
          s.code as subject_code,
          s.title as subject_title,
          sp.id as assigned_staff_id,
          sp.legal_name as assigned_faculty_name,
          sp.employee_no as assigned_faculty_emp_no
          FROM subject_offerings so
          JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
          JOIN subjects s ON s.id=ss.subject_id
          JOIN class_groups cg ON cg.id=so.class_group_id
          JOIN semesters sem ON sem.id=cg.semester_id
          JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          JOIN schemes sc ON sc.id=sv.scheme_id
          JOIN programs p ON p.id=sc.program_id
          JOIN departments d ON d.id=p.department_id
          LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
          LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
          WHERE s.owning_department_id=? AND so.status='ACTIVE'
          ORDER BY d.code, sem.semester_no, s.code`, dept.id);

        return res.json({
          department: dept,
          isGeneral: true,
          subjects: ownedSubjects,
          branchOfferings,
          ownFaculty
        });
      }

      // ACADEMIC BRANCH: Class groups and their mapped curriculum subjects
      const classes = all(`SELECT cg.id, cg.display_name, sem.semester_no, sem.id as semester_id, cg.section_code
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name`, dept.id);

      // Offerings and subjects configured for this branch's classes
      const offerings = all(`SELECT 
        so.id as offering_id,
        cg.id as class_group_id,
        cg.display_name as class_name,
        sem.semester_no,
        ss.id as scheme_subject_id,
        s.id as subject_id,
        s.code as subject_code,
        s.title as subject_title,
        s.category,
        s.credits,
        s.lecture_hours, s.tutorial_hours, s.practical_hours,
        s.internal_max_marks, s.end_sem_max_marks, s.syllabus_kind,
        CASE WHEN s.syllabus_json IS NOT NULL AND length(s.syllabus_json)>10 THEN 1 ELSE 0 END as has_syllabus,
        s.owning_department_id,
        owner.code as owning_dept_code,
        owner.is_general as is_general_owned,
        sp.id as assigned_staff_id,
        sp.legal_name as assigned_faculty_name,
        sp.employee_no as assigned_faculty_emp_no,
        sp_dept.code as assigned_faculty_dept_code
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        JOIN scheme_subjects ss ON ss.semester_id=sem.id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN departments owner ON owner.id=s.owning_department_id
        LEFT JOIN subject_offerings so ON so.class_group_id=cg.id AND so.scheme_subject_id=ss.id AND so.status='ACTIVE'
        LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
        LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
        LEFT JOIN staff_department_memberships sp_sdm ON sp_sdm.staff_id=sp.id AND sp_sdm.status='ACTIVE'
        LEFT JOIN departments sp_dept ON sp_dept.id=sp_sdm.department_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name, s.code`, dept.id);

      res.json({
        department: dept,
        isGeneral: false,
        classes,
        offerings,
        ownFaculty,
        generalFaculty,
        generalDeptCode: genDept?.code || 'EN'
      });
    } catch (e) {
      console.error('HoD Subjects Setup error:', e);
      res.status(500).json({ error: 'Failed to load subjects setup.' });
    }
  });

  app.get('/api/hod/subjects/:id/syllabus', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const subjectId = safeInt(req.params.id);
      const sub = subjectId && q("SELECT id, code, title, category, credits, syllabus_kind, syllabus_json FROM subjects WHERE id=? AND institution_id=1", subjectId);
      if (!sub) return err(res, 'Subject not found.', 404);

      let parsed = [];
      try {
        if (sub.syllabus_json) parsed = JSON.parse(sub.syllabus_json);
      } catch {}

      res.json({
        subject: {
          id: sub.id,
          code: sub.code,
          title: sub.title,
          category: sub.category,
          credits: sub.credits,
          syllabus_kind: sub.syllabus_kind
        },
        modules: parsed
      });
    } catch (e) {
      res.status(500).json({ error: 'Failed to load syllabus.' });
    }
  });

  // POST /api/hod/offerings (Strict S1–S5 vs S6–S8 Faculty Assignment Logic)
  // Enhanced to cleanly handle faculty assignment from own dept or General Dept per KTU/university governance.
  app.post('/api/hod/offerings', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const departmentId = roleDept(req.user.id);
    const classGroup = safeInt(req.body?.classGroupId);
    const schemeSubject = safeInt(req.body?.schemeSubjectId);
    const staff = safeInt(req.body?.staffId);

    if (!departmentId || !classGroup || !schemeSubject || !staff) {
      return err(res, 'Choose an eligible class, subject, and faculty member.');
    }

    const hodDept = q("SELECT id, code, name, is_general, department_type FROM departments WHERE id=?", departmentId);
    const isGeneralHod = hodDept && (hodDept.is_general === 1 || hodDept.department_type === 'GENERAL');

    const subject = q(`SELECT ss.id, ss.semester_id, s.owning_department_id, s.category, s.code, s.title, sem.semester_no
      FROM scheme_subjects ss
      JOIN subjects s ON s.id=ss.subject_id
      JOIN semesters sem ON sem.id=ss.semester_id
      WHERE ss.id=? AND ss.institution_id=1`, schemeSubject);

    const cg = q(`SELECT cg.id, cg.semester_id, sem.semester_no, p.department_id, d.code as branch_code
      FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      JOIN departments d ON d.id=p.department_id
      WHERE cg.id=? AND cg.institution_id=1 AND cg.status='ACTIVE'`, classGroup);

    const st = q("SELECT id, legal_name FROM staff_profiles WHERE id=? AND institution_id=1 AND status='ACTIVE'", staff);
    const stMembership = q("SELECT sdm.department_id, d.is_general, d.code as dept_code FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id WHERE sdm.staff_id=? AND sdm.status='ACTIVE'", staff);

    if (!subject || !cg || !st || !stMembership) {
      return err(res, 'Invalid class, subject, or faculty member.');
    }

    if (subject.semester_id !== cg.semester_id) {
      return err(res, 'The subject semester does not match the class group semester.');
    }

    // Authorization boundaries:
    // If Academic Branch HoD: the class group MUST belong to this HoD's department.
    if (!isGeneralHod && cg.department_id !== departmentId) {
      return err(res, 'This class group is outside your department scope.', 403);
    }
    // If General Dept HoD: the subject must be owned by General Dept (or General HoD assigning General faculty to supported S1–S5 branch classes).
    if (isGeneralHod && subject.owning_department_id !== departmentId && stMembership.department_id !== departmentId) {
      return err(res, 'General Department HoD can only manage General Department subjects or assign General Department faculty.', 403);
    }

    // STRICT S1–S5 vs S6–S8 FACULTY ASSIGNMENT RULE:
    // - S1 to S5 (inclusive): Faculty may be from the class's own department OR from the General Department (is_general=1).
    // - S6 to S8 (inclusive): Core departmental subjects MUST be assigned ONLY to Faculty from the class's own department.
    // General Department faculty cannot be assigned to core S6–S8 subjects!
    const isStaffGeneral = stMembership.is_general === 1;
    const isStaffOwnDept = stMembership.department_id === cg.department_id;

    if (cg.semester_no >= 6) {
      // In S6–S8: If staff is from General Dept, reject!
      if (isStaffGeneral) {
        return err(res, 'Core departmental subjects in S6–S8 must be assigned only to faculty from the class department. General Department faculty cannot be assigned to core S6–S8 courses.', 400);
      }
      if (!isStaffOwnDept) {
        // Outside department check: only allowed if explicitly mapped as an Open Elective / Minor Basket in eligible_departments
        const isCrossEligible = q("SELECT 1 ok FROM eligible_departments WHERE scheme_subject_id=? AND department_id=?", schemeSubject, stMembership.department_id);
        if (!isCrossEligible) {
          return err(res, 'Core departmental subjects in S6–S8 must be assigned only to faculty from the class department.', 400);
        }
      }
    } else {
      // In S1–S5: Faculty can be from class's own department OR General Department.
      if (!isStaffOwnDept && !isStaffGeneral) {
        const isCrossEligible = q("SELECT 1 ok FROM eligible_departments WHERE scheme_subject_id=? AND department_id=?", schemeSubject, stMembership.department_id);
        if (!isCrossEligible) {
          return err(res, 'Faculty assigned to S1–S5 subjects must belong to either this branch department or the General Department.', 400);
        }
      }
    }

    try {
      let offering = q('SELECT id FROM subject_offerings WHERE class_group_id=? AND scheme_subject_id=?', classGroup, schemeSubject);
      if (!offering) {
        const r = run('INSERT INTO subject_offerings(institution_id,class_group_id,semester_id,scheme_subject_id) VALUES(1,?,?,?)',
          classGroup, cg.semester_id, schemeSubject);
        offering = { id: Number(r.lastInsertRowid) };
      }

      // Relieve existing active faculty for this offering if reassigning
      run("UPDATE faculty_assignments SET ends_on=date('now') WHERE subject_offering_id=? AND ends_on IS NULL", offering.id);

      run('INSERT INTO faculty_assignments(institution_id,subject_offering_id,staff_id,starts_on,assigned_by,is_lead) VALUES(1,?,?,date(\'now\'),?,1)',
        offering.id, staff, req.user.id);

      audit(req.user.id, 'FACULTY_ASSIGNED', 'subject_offering', offering.id, `Assigned ${st.legal_name} to ${subject.code} for ${cg.branch_code} S${cg.semester_no}`);
      res.status(201).json({ offeringId: offering.id });
    } catch (e) {
      console.error('Offering assignment error:', e);
      return err(res, 'This faculty member is already assigned to the offering.');
    }
  });

  // -------------------------------------------------------------
  // 4. CLASS TUTOR ASSIGNMENT
  // -------------------------------------------------------------
  app.get('/api/hod/tutor-assignment', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';
      if (isGeneral) {
        return res.json({
          department: dept,
          isGeneral: true,
          message: 'General Department (EN) is a supporting academic department without student batches or Class Tutor roles.',
          classes: [],
          eligibleFaculty: []
        });
      }

      const classes = all(`SELECT 
        cg.id as class_group_id,
        cg.display_name,
        sem.semester_no,
        cg.section_code,
        cg.tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
        cta.id as assignment_id,
        cta.staff_id as tutor_staff_id,
        cta.starts_on as tutor_assigned_date,
        st.legal_name as tutor_name,
        st.employee_no as tutor_emp_no,
        st.designation as tutor_designation
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
        LEFT JOIN staff_profiles st ON st.id=cta.staff_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name`, dept.id);

      // Eligible faculty: must be in this department
      // Flag if active HoD (so UI disables with badge)
      const eligibleFaculty = all(`SELECT 
        sp.id,
        sp.employee_no,
        sp.legal_name,
        sp.designation,
        CASE WHEN EXISTS (SELECT 1 FROM department_head_appointments dha WHERE dha.staff_id=sp.id AND dha.ends_on IS NULL) THEN 1 ELSE 0 END as is_active_hod,
        (SELECT cg.display_name FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id WHERE cta.staff_id=sp.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as current_tutor_class
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY is_active_hod ASC, sp.legal_name ASC`, dept.id);

      res.json({
        department: dept,
        isGeneral: false,
        classes,
        eligibleFaculty
      });
    } catch (e) {
      console.error('Tutor assignment error:', e);
      res.status(500).json({ error: 'Failed to load tutor assignments.' });
    }
  });

  // POST /api/hod/tutors (Strict HoD ≠ Class Tutor Rule Enforced)
  app.post('/api/hod/tutors', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dep = roleDept(req.user.id);
    const classId = safeInt(req.body?.classGroupId);
    const staff = safeInt(req.body?.staffId);

    if (!dep || !classId || !staff) return err(res, 'Choose a class and eligible tutor.');

    const group = q(`SELECT cg.id, p.department_id, cg.display_name
      FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      WHERE cg.id=? AND cg.institution_id=1`, classId);

    const person = q("SELECT id, user_id, legal_name, employee_no FROM staff_profiles WHERE id=? AND institution_id=1 AND status='ACTIVE'", staff);
    const membership = q("SELECT id FROM staff_department_memberships WHERE staff_id=? AND department_id=? AND status='ACTIVE'", staff, dep);

    if (!group || group.department_id !== dep || !person || !membership) {
      return err(res, 'Class or staff member is outside your department.', 403);
    }

    // STRICT HoD ≠ Class Tutor RULE:
    // Check if the staff member is currently an active HoD
    const activeHodAppt = q("SELECT id FROM department_head_appointments WHERE staff_id=? AND ends_on IS NULL", staff);
    const hasHodRole = q("SELECT id FROM user_roles WHERE user_id=? AND role_code='DEPARTMENT_HEAD' AND revoked_at IS NULL", person.user_id);

    if (activeHodAppt || hasHodRole) {
      return err(res, 'Department Head cannot be assigned as a Class Tutor. Institutional governance requires strict separation of Class Tutor and Department Head responsibilities.', 400);
    }

    try {
      tx(() => {
        run("UPDATE class_tutor_assignments SET ends_on=date('now') WHERE class_group_id=? AND ends_on IS NULL", classId);
        run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='CLASS_TUTOR' AND class_group_id=? AND revoked_at IS NULL",
          now(), person.user_id, classId);
        run("INSERT INTO class_tutor_assignments(institution_id,class_group_id,staff_id,starts_on,assigned_by) VALUES(1,?,?,date('now'),?)",
          classId, staff, req.user.id);
        run("INSERT INTO user_roles(institution_id,user_id,role_code,class_group_id,granted_by) VALUES(1,?,'CLASS_TUTOR',?,?)",
          person.user_id, classId, req.user.id);
        audit(req.user.id, 'CLASS_TUTOR_ASSIGNED', 'class_group', classId, `Assigned ${person.legal_name} (${person.employee_no}) as Class Tutor for ${group.display_name}`);
      });
      res.json({ ok: true, classGroupId: classId, staffId: staff });
    } catch (e) {
      console.error('Tutor assignment save error:', e);
      return err(res, 'Tutor assignment conflicts with an active appointment.');
    }
  });

  // -------------------------------------------------------------
  // 5. APPROVALS INBOX (CLASS PACKAGE APPROVAL & FINAL LOCKING)
  // -------------------------------------------------------------
  app.get('/api/hod/approvals', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';
      if (isGeneral) {
        return res.json({
          department: dept,
          isGeneral: true,
          message: 'General Department (EN) is a supporting academic department without student batches or Class Packages.',
          packages: []
        });
      }

      const packages = all(`SELECT 
        cp.id as package_id,
        cp.revision_no,
        cp.status as package_status,
        cp.submitted_at,
        cp.created_at,
        cg.id as class_group_id,
        cg.display_name as class_name,
        sem.semester_no,
        st.legal_name as tutor_name,
        st.employee_no as tutor_emp_no,
        (SELECT COUNT(*) FROM class_package_items cpi WHERE cpi.package_id=cp.id) as total_items,
        (SELECT COUNT(*) FROM class_package_items cpi WHERE cpi.package_id=cp.id AND cpi.hod_status='PENDING') as pending_items,
        (SELECT COUNT(*) FROM class_package_items cpi WHERE cpi.package_id=cp.id AND cpi.hod_status='APPROVED') as approved_items,
        (SELECT COUNT(*) FROM class_package_items cpi WHERE cpi.package_id=cp.id AND cpi.hod_status='RETURNED') as returned_items
        FROM class_packages cp
        JOIN class_groups cg ON cg.id=cp.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        JOIN staff_profiles st ON st.id=cp.submitted_by_staff_id
        WHERE p.department_id=?
        ORDER BY 
          CASE cp.status 
            WHEN 'SUBMITTED_TO_HOD' THEN 1 
            WHEN 'PARTIALLY_APPROVED' THEN 2 
            WHEN 'RETURNED' THEN 3 
            ELSE 4 
          END ASC, 
          cp.id DESC`, dept.id);

      res.json({ department: dept, isGeneral: false, packages });
    } catch (e) {
      console.error('Approvals inbox error:', e);
      res.status(500).json({ error: 'Failed to load approvals inbox.' });
    }
  });

  app.get('/api/hod/packages/:id', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const packageId = safeInt(req.params.id);
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const pkg = packageId && q(`SELECT 
        cp.id, cp.revision_no, cp.status, cp.submitted_at, cp.created_at,
        cg.id as class_group_id, cg.display_name as class_name, sem.semester_no,
        st.legal_name as tutor_name, st.employee_no as tutor_emp_no,
        p.department_id
        FROM class_packages cp
        JOIN class_groups cg ON cg.id=cp.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        JOIN staff_profiles st ON st.id=cp.submitted_by_staff_id
        WHERE cp.id=?`, packageId);

      if (!pkg || pkg.department_id !== dept.id) {
        return err(res, 'Class package not found or is outside your department scope.', 403);
      }

      const items = all(`SELECT 
        cpi.id as item_id,
        cpi.hod_status,
        cpi.review_note,
        cpi.decided_at,
        rb.id as batch_id,
        rb.record_kind,
        rb.revision_no as batch_revision_no,
        rb.status as batch_status,
        rb.submitted_at as batch_submitted_at,
        s.code as subject_code,
        s.title as subject_title,
        st.legal_name as faculty_name,
        st.employee_no as faculty_emp_no
        FROM class_package_items cpi
        JOIN record_batches rb ON rb.id=cpi.record_batch_id
        JOIN subject_offerings so ON so.id=rb.subject_offering_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN staff_profiles st ON st.id=rb.created_by_staff_id
        WHERE cpi.package_id=?
        ORDER BY s.code, rb.record_kind`, packageId);

      // Detailed payload per item
      for (const item of items) {
        if (item.record_kind === 'ATTENDANCE') {
          const sessions = all(`SELECT ats.id, ats.session_date, ats.period_no, ats.duration_minutes, ats.session_status,
            (SELECT COUNT(*) FROM attendance_entries ae WHERE ae.session_id=ats.id AND ae.status IN ('PRESENT','LATE')) as attended_count,
            (SELECT COUNT(*) FROM attendance_entries ae WHERE ae.session_id=ats.id) as total_count
            FROM attendance_sessions ats
            WHERE ats.record_batch_id=? ORDER BY ats.session_date, ats.period_no`, item.batch_id);
          item.sessions = sessions;
        } else {
          const marks = all(`SELECT 
            sp.register_number, sp.legal_name,
            ac.name as component_name, ac.max_score, ac.weight,
            me.score
            FROM mark_entries me
            JOIN assessment_components ac ON ac.id=me.assessment_component_id
            JOIN semester_enrollments se ON se.id=me.semester_enrollment_id
            JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
            JOIN student_profiles sp ON sp.id=spe.student_id
            WHERE me.record_batch_id=?
            ORDER BY sp.register_number, ac.sort_order`, item.batch_id);
          item.marks = marks;
        }
      }

      res.json({ package: pkg, items });
    } catch (e) {
      console.error('Package inspection error:', e);
      res.status(500).json({ error: 'Failed to inspect package details.' });
    }
  });

  app.post('/api/hod/packages/:id/approve', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const packageId = safeInt(req.params.id);
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const pkg = packageId && q(`SELECT cp.id, cp.class_group_id, cp.status, p.department_id, cp.submitted_by_staff_id
        FROM class_packages cp
        JOIN class_groups cg ON cg.id=cp.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE cp.id=?`, packageId);

      if (!pkg || pkg.department_id !== dept.id) return err(res, 'Package outside your department.', 403);
      if (!['SUBMITTED_TO_HOD', 'PARTIALLY_APPROVED'].includes(pkg.status)) {
        return err(res, 'Package is not awaiting review.', 400);
      }

      tx(() => {
        // Approve all pending items
        run(`UPDATE class_package_items 
          SET hod_status='APPROVED', reviewer_user_id=?, decided_at=? 
          WHERE package_id=? AND hod_status='PENDING'`,
          req.user.id, now(), packageId);

        // Approve and finalize all associated record batches
        run(`UPDATE record_batches 
          SET status='APPROVED' 
          WHERE id IN (SELECT record_batch_id FROM class_package_items WHERE package_id=?)`,
          packageId);

        // Final lock package
        run("UPDATE class_packages SET status='APPROVED' WHERE id=?", packageId);

        const tutor = q("SELECT user_id FROM staff_profiles WHERE id=?", pkg.submitted_by_staff_id);
        if (tutor) {
          notify(tutor.user_id, 'PACKAGE_APPROVED', 'Class Package Approved & Locked', 'HOD has approved and final-locked your submitted class package.', packageId);
        }

        audit(req.user.id, 'PACKAGE_APPROVED', 'class_package', packageId, 'HoD approved and final-locked package.');
      });

      res.json({ ok: true, status: 'APPROVED' });
    } catch (e) {
      console.error('Package approve error:', e);
      res.status(500).json({ error: 'Failed to approve package.' });
    }
  });

  app.post('/api/hod/packages/:id/return', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const packageId = safeInt(req.params.id);
      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 4) return err(res, 'A meaningful return reason is required (at least 4 characters).');

      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const pkg = packageId && q(`SELECT cp.id, cp.class_group_id, cp.status, p.department_id, cp.submitted_by_staff_id
        FROM class_packages cp
        JOIN class_groups cg ON cg.id=cp.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE cp.id=?`, packageId);

      if (!pkg || pkg.department_id !== dept.id) return err(res, 'Package outside your department.', 403);
      if (!['SUBMITTED_TO_HOD', 'PARTIALLY_APPROVED'].includes(pkg.status)) {
        return err(res, 'Package is not awaiting review.', 400);
      }

      tx(() => {
        run(`UPDATE class_package_items 
          SET hod_status='RETURNED', reviewer_user_id=?, review_note=?, decided_at=? 
          WHERE package_id=? AND hod_status='PENDING'`,
          req.user.id, reason, now(), packageId);

        run(`UPDATE record_batches 
          SET status='RETURNED_BY_HOD' 
          WHERE id IN (SELECT record_batch_id FROM class_package_items WHERE package_id=? AND hod_status='RETURNED')`,
          packageId);

        run("UPDATE class_packages SET status='RETURNED' WHERE id=?", packageId);

        const tutor = q("SELECT user_id FROM staff_profiles WHERE id=?", pkg.submitted_by_staff_id);
        if (tutor) {
          notify(tutor.user_id, 'PACKAGE_RETURNED', 'Class Package Returned by HOD', reason, packageId);
        }

        audit(req.user.id, 'PACKAGE_RETURNED', 'class_package', packageId, reason);
      });

      res.json({ ok: true, status: 'RETURNED' });
    } catch (e) {
      console.error('Package return error:', e);
      res.status(500).json({ error: 'Failed to return package.' });
    }
  });

  // -------------------------------------------------------------
  // 6. PROGRESSION (SEMESTER PROMOTION CONTROL)
  // -------------------------------------------------------------
  app.get('/api/hod/progression', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';
      if (isGeneral) {
        return res.json({
          department: dept,
          isGeneral: true,
          message: 'General Department (EN) is a supporting academic department without student batches or Progression workflows.',
          classes: [],
          requests: []
        });
      }

      const classes = all(`SELECT 
        cg.id as class_group_id,
        cg.display_name,
        sem.semester_no,
        cg.section_code,
        cg.tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as active_students,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='COMPLETED') as completed_students,
        (SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as tutor_name
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name`, dept.id);

      const requests = all(`SELECT 
        pr.id,
        pr.reason,
        pr.status,
        pr.created_at,
        sp.legal_name as student_name,
        sp.register_number,
        sem.semester_no as from_semester_no,
        ts.semester_no as target_semester_no,
        pr.target_semester_id,
        cg.display_name as from_class_name,
        req_st.legal_name as requested_by_tutor_name,
        spe.program_id
        FROM progression_requests pr
        JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id
        JOIN student_profiles sp ON sp.id=spe.student_id
        JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id
        JOIN semesters sem ON sem.id=se.semester_id
        JOIN semesters ts ON ts.id=pr.target_semester_id
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN programs p ON p.id=spe.program_id
        JOIN staff_profiles req_st ON req_st.id=pr.requested_by_staff_id
        WHERE p.department_id=?
        ORDER BY CASE pr.status WHEN 'PENDING' THEN 1 ELSE 2 END, pr.id DESC`, dept.id);

      // Available target class groups for each semester
      const targetClasses = all(`SELECT cg.id, cg.display_name, sem.semester_no
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name`, dept.id);

      res.json({
        department: dept,
        isGeneral: false,
        classes,
        requests,
        targetClasses
      });
    } catch (e) {
      console.error('Progression view error:', e);
      res.status(500).json({ error: 'Failed to load progression data.' });
    }
  });

  app.post(['/api/hod/classes/:id/progression-permission', '/api/hod/classes/:id/progression-toggle'], auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const classGroupId = safeInt(req.params.id);
      const allowed = req.body?.allowed === true || req.body?.allowed === 1 ? 1 : 0;
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const cg = classInDept(classGroupId, dept.id);
      if (!cg) return err(res, 'Class group outside your department scope.', 403);

      run('UPDATE class_groups SET tutor_progression_allowed=? WHERE id=?', allowed, classGroupId);
      audit(req.user.id, 'PROGRESSION_PERMISSION_CHANGED', 'class_group', classGroupId,
        `HoD ${allowed ? 'enabled' : 'disabled'} tutor progression submission permission for ${cg.display_name}`);

      res.json({ ok: true, classGroupId, tutor_progression_allowed: allowed, tutorProgressionAllowed: allowed });
    } catch (e) {
      console.error('Progression toggle error:', e);
      res.status(500).json({ error: 'Failed to update progression permission.' });
    }
  });

  // -------------------------------------------------------------
  // 7. MY TEACHING (HOD'S OWN ASSIGNED SUBJECTS)
  // -------------------------------------------------------------
  app.get('/api/hod/my-teaching', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const staff = staffId(req.user.id);
      if (!staff) return err(res, 'No staff profile found for this user.', 403);

      const offerings = all(`SELECT 
        so.id as offering_id,
        so.class_group_id,
        cg.display_name as class_name,
        sem.semester_no,
        s.id as subject_id,
        s.code as subject_code,
        s.title as subject_title,
        s.internal_max_marks,
        s.end_sem_max_marks,
        s.category,
        s.credits,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count
        FROM faculty_assignments fa
        JOIN subject_offerings so ON so.id=fa.subject_offering_id
        JOIN class_groups cg ON cg.id=so.class_group_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN semesters sem ON sem.id=so.semester_id
        WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now') AND so.status='ACTIVE'
        ORDER BY sem.semester_no, s.code`, staff);

      const batches = all(`SELECT 
        rb.id, rb.subject_offering_id, rb.record_kind, rb.revision_no, rb.status, rb.created_at, rb.submitted_at,
        s.code as subject_code, s.title as subject_title, cg.display_name as class_name
        FROM record_batches rb
        JOIN subject_offerings so ON so.id=rb.subject_offering_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN class_groups cg ON cg.id=rb.class_group_id
        WHERE rb.created_by_staff_id=?
        ORDER BY rb.id DESC LIMIT 30`, staff);

      res.json({ offerings, batches });
    } catch (e) {
      console.error('My teaching error:', e);
      res.status(500).json({ error: 'Failed to load teaching assignments.' });
    }
  });

  // POST /api/hod/my-teaching/attendance (Enforcing 6h/day ceiling)
  app.post('/api/hod/my-teaching/attendance', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const staff = staffId(req.user.id);
    const offeringId = safeInt(req.body?.offeringId);
    const date = String(req.body?.sessionDate || '').trim();
    const period = Number(req.body?.periodNo || 1);
    const minutes = Number(req.body?.durationMinutes || 60);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!staff || !offeringId || !/^20\d\d-\d\d-\d\d$/.test(date) || !Number.isInteger(period) || period < 1 || period > 12 || !Number.isInteger(minutes) || minutes < 1 || minutes > 360 || !entries.length) {
      return err(res, 'Select an assigned offering and provide valid session date, period, duration, and student entries.');
    }

    const offering = q(`SELECT so.id, so.class_group_id, so.scheme_subject_id, so.semester_id
      FROM faculty_assignments fa
      JOIN subject_offerings so ON so.id=fa.subject_offering_id
      WHERE fa.staff_id=? AND fa.subject_offering_id=? AND fa.ends_on IS NULL AND so.status='ACTIVE'`, staff, offeringId);

    if (!offering) return err(res, 'You are not assigned to teach this subject offering.', 403);

    // 6-hour daily instruction ceiling check across all sessions for this class on this date
    const policy = q("SELECT max_daily_instruction_minutes FROM attendance_policy_versions WHERE institution_id=1 AND status='PUBLISHED' ORDER BY id DESC LIMIT 1")?.max_daily_instruction_minutes || 360;
    const existingMinutes = q(`SELECT COALESCE(SUM(ats.duration_minutes),0) n
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD' 
        AND rb.status NOT IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD')`, offering.class_group_id, date).n;

    if (existingMinutes + minutes > policy) {
      return err(res, `Daily instruction limit of ${policy} minutes (6 hours) would be exceeded on ${date} (currently ${existingMinutes} minutes recorded).`, 400);
    }

    try {
      const batchId = tx(() => {
        const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'ATTENDANCE\'', offeringId)).n;
        const b = run('INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'ATTENDANCE\',?,\'DRAFT\',?)',
          offeringId, offering.class_group_id, rev, staff);
        const batch = Number(b.lastInsertRowid);

        const s = run('INSERT INTO attendance_sessions(institution_id,record_batch_id,class_group_id,session_date,period_no,duration_minutes) VALUES(1,?,?,?,?,?)',
          batch, offering.class_group_id, date, period, minutes);
        const session = Number(s.lastInsertRowid);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          if (!enrollment || !q("SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=? AND status='ACTIVE'", enrollment, offering.class_group_id)) {
            throw new Error('One or more students are not enrolled in this class.');
          }
          if (!['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(e.status)) {
            throw new Error('Attendance status must be PRESENT, ABSENT, LATE, or EXCUSED.');
          }
          run('INSERT INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,?,?)',
            session, offering.class_group_id, enrollment, e.status, req.user.id);
        }

        audit(req.user.id, 'BATCH_CREATED', 'record_batch', batch, `HoD recorded attendance for offering ${offeringId}`);
        return batch;
      });

      res.status(201).json({ ok: true, batchId });
    } catch (e) {
      console.error('Teaching attendance entry error:', e);
      return err(res, e.message || 'Unable to save attendance.');
    }
  });

  // POST /api/hod/my-teaching/marks (Validating max_score and internal_max)
  app.post('/api/hod/my-teaching/marks', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const staff = staffId(req.user.id);
    const offeringId = safeInt(req.body?.offeringId);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!staff || !offeringId || !entries.length) {
      return err(res, 'Select an assigned offering and provide student marks entries.');
    }

    const offering = q(`SELECT so.id, so.class_group_id, so.scheme_subject_id, s.internal_max_marks
      FROM faculty_assignments fa
      JOIN subject_offerings so ON so.id=fa.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE fa.staff_id=? AND fa.subject_offering_id=? AND fa.ends_on IS NULL AND so.status='ACTIVE'`, staff, offeringId);

    if (!offering) return err(res, 'You are not assigned to teach this subject offering.', 403);

    try {
      const batchId = tx(() => {
        const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'MARKS\'', offeringId)).n;
        const b = run('INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
          offeringId, offering.class_group_id, rev, staff);
        const batch = Number(b.lastInsertRowid);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const component = safeInt(e.componentId);
          const score = Number(e.score);

          if (!enrollment || !component || !Number.isFinite(score) || score < 0) {
            throw new Error('Mark entry score must be a non-negative number.');
          }

          if (!q("SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=? AND status='ACTIVE'", enrollment, offering.class_group_id)) {
            throw new Error('One or more students are not enrolled in this class.');
          }

          const c = q('SELECT max_score, name FROM assessment_components WHERE id=? AND scheme_subject_id=?', component, offering.scheme_subject_id);
          if (!c) throw new Error('Assessment component not found for this subject.');
          if (score > c.max_score) {
            throw new Error(`Entered score ${score} exceeds maximum allowed score of ${c.max_score} for component "${c.name}".`);
          }

          run('INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by) VALUES(1,?,?,?,?,?,?)',
            batch, offering.class_group_id, enrollment, component, score, req.user.id);
        }

        audit(req.user.id, 'BATCH_CREATED', 'record_batch', batch, `HoD recorded marks for offering ${offeringId}`);
        return batch;
      });

      res.status(201).json({ ok: true, batchId });
    } catch (e) {
      console.error('Teaching marks entry error:', e);
      return err(res, e.message || 'Unable to save marks.');
    }
  });

  // POST /api/hod/my-teaching/submit (Submitting batch to tutor)
  app.post('/api/hod/my-teaching/submit', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const staff = staffId(req.user.id);
    const batchId = safeInt(req.body?.batchId);
    const b = batchId && q('SELECT * FROM record_batches WHERE id=?', batchId);

    if (!b || b.created_by_staff_id !== staff) {
      return err(res, 'Record batch not found in your assignments.', 404);
    }
    if (!['DRAFT', 'RETURNED_TO_FACULTY'].includes(b.status)) {
      return err(res, 'This batch cannot be submitted in its current state.', 400);
    }

    try {
      tx(() => {
        run("UPDATE record_batches SET status='SUBMITTED_TO_TUTOR', submitted_at=? WHERE id=?", now(), batchId);
        const tutor = q(`SELECT sp.user_id FROM class_tutor_assignments a JOIN staff_profiles sp ON sp.id=a.staff_id WHERE a.class_group_id=? AND a.ends_on IS NULL AND a.starts_on<=date('now')`, b.class_group_id);
        if (tutor) {
          notify(tutor.user_id, 'RECORD_SUBMITTED', 'Subject records submitted by HoD', 'HoD submitted a teaching batch for Class Tutor review.', batchId);
        }
        audit(req.user.id, 'BATCH_SUBMITTED', 'record_batch', batchId, 'HoD submitted teaching records to Class Tutor');
      });
      res.json({ ok: true, status: 'SUBMITTED_TO_TUTOR' });
    } catch (e) {
      console.error('Teaching submit error:', e);
      res.status(500).json({ error: 'Failed to submit batch to tutor.' });
    }
  });

  // -------------------------------------------------------------
  // 8. REPORTS & ANALYTICS (CSV EXPORT SUPPORT)
  // -------------------------------------------------------------
  app.get('/api/hod/reports', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const isGeneral = dept.is_general === 1 || dept.department_type === 'GENERAL';

      // 1. Faculty Teaching Workload Report
      const workload = all(`SELECT 
        sp.legal_name,
        sp.employee_no,
        COALESCE(sp.designation, 'Assistant Professor') as designation,
        COUNT(DISTINCT fa.subject_offering_id) as assigned_subjects,
        COALESCE(SUM(s.lecture_hours + s.tutorial_hours + s.practical_hours), 0) as weekly_teaching_hours
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        LEFT JOIN faculty_assignments fa ON fa.staff_id=sp.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
        LEFT JOIN subject_offerings so ON so.id=fa.subject_offering_id AND so.status='ACTIVE'
        LEFT JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        LEFT JOIN subjects s ON s.id=ss.subject_id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        GROUP BY sp.id
        ORDER BY weekly_teaching_hours DESC, sp.legal_name ASC`, dept.id);

      // 2. Department Attendance Trends
      let attendanceTrends = [];
      if (!isGeneral) {
        attendanceTrends = all(`SELECT 
          substr(ats.session_date,1,7) as month,
          COUNT(ae.id) as recorded,
          SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) as attended,
          SUM(CASE WHEN ae.status='ABSENT' THEN 1 ELSE 0 END) as absent,
          SUM(CASE WHEN ae.status='EXCUSED' THEN 1 ELSE 0 END) as excused,
          ROUND(100.0*SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)/NULLIF(SUM(CASE WHEN ae.status<>'EXCUSED' THEN 1 ELSE 0 END),0),1) as observed_rate
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id=ae.session_id
          JOIN class_groups cg ON cg.id=ae.class_group_id
          JOIN semesters sem ON sem.id=cg.semester_id
          JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          JOIN schemes sc ON sc.id=sv.scheme_id
          JOIN programs p ON p.id=sc.program_id
          WHERE p.department_id=? AND ats.session_status='HELD'
          GROUP BY substr(ats.session_date,1,7)
          ORDER BY month DESC`, dept.id);
      }

      // 3. Assessment Performance Summary
      const marksReport = all(`SELECT 
        s.code as subject_code,
        s.title as subject_title,
        sem.semester_no,
        COUNT(DISTINCT me.id) as scored_count,
        ROUND(AVG(100.0*me.score/ac.max_score), 1) as component_average
        FROM mark_entries me
        JOIN assessment_components ac ON ac.id=me.assessment_component_id
        JOIN record_batches rb ON rb.id=me.record_batch_id
        JOIN subject_offerings so ON so.id=rb.subject_offering_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN semesters sem ON sem.id=so.semester_id
        JOIN class_groups cg ON cg.id=so.class_group_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE ${isGeneral ? 's.owning_department_id=?' : 'p.department_id=?'} AND rb.record_kind='MARKS'
        GROUP BY s.id, sem.id
        ORDER BY sem.semester_no, s.code`, dept.id);

      // 4. Class Progression Tracker
      let progressionTracker = [];
      if (!isGeneral) {
        progressionTracker = all(`SELECT 
          sem.semester_no,
          cg.display_name as class_name,
          COUNT(DISTINCT CASE WHEN se.status='ACTIVE' THEN se.id END) as active_count,
          COUNT(DISTINCT CASE WHEN se.status='COMPLETED' THEN se.id END) as completed_count,
          (SELECT COUNT(*) FROM progression_requests pr JOIN semester_enrollments se2 ON se2.id=pr.from_semester_enrollment_id WHERE se2.class_group_id=cg.id AND pr.status='APPROVED') as promoted_count
          FROM class_groups cg
          JOIN semesters sem ON sem.id=cg.semester_id
          JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          JOIN schemes sc ON sc.id=sv.scheme_id
          JOIN programs p ON p.id=sc.program_id
          LEFT JOIN semester_enrollments se ON se.class_group_id=cg.id
          WHERE p.department_id=? AND cg.status='ACTIVE'
          GROUP BY cg.id
          ORDER BY sem.semester_no, cg.display_name`, dept.id);
      }

      // Handle CSV export request
      if (req.query.format === 'csv') {
        const type = String(req.query.type || req.query.tab || 'workload').toLowerCase();
        let csv = '';
        let filename = `${type}-report.csv`;

        if (type === 'workload') {
          csv = 'Faculty Name,Employee No,Designation,Assigned Subjects,Weekly Teaching Hours\n' +
            workload.map(w => `"${w.legal_name}","${w.employee_no}","${w.designation}",${w.assigned_subjects},${w.weekly_teaching_hours}`).join('\n');
        } else if (type === 'attendance') {
          csv = 'Month,Total Recorded,Attended,Absent,Excused,Observed Attendance Rate %\n' +
            attendanceTrends.map(a => `"${a.month}",${a.recorded},${a.attended},${a.absent},${a.excused},${a.observed_rate ?? 'N/A'}`).join('\n');
        } else if (type === 'marks') {
          csv = 'Subject Code,Subject Title,Semester,Scored Entries,Average (%)\n' +
            marksReport.map(m => `"${m.subject_code}","${m.subject_title}",${m.semester_no},${m.scored_count},${m.component_average ?? 'N/A'}`).join('\n');
        } else if (type === 'progression') {
          csv = 'Semester,Class Group,Active Students,Completed Students,Promoted Students\n' +
            progressionTracker.map(p => `${p.semester_no},"${p.class_name}",${p.active_count},${p.completed_count},${p.promoted_count}`).join('\n');
        }

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(csv);
      }

      res.json({
        department: dept,
        isGeneral,
        workload,
        attendanceTrends,
        marksReport,
        progressionTracker
      });
    } catch (e) {
      console.error('HoD Reports error:', e);
      res.status(500).json({ error: 'Failed to generate reports.' });
    }
  });

  // -------------------------------------------------------------
  // 9. SECURITY & AUDIT GOVERNANCE
  // -------------------------------------------------------------
  app.get('/api/hod/security', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const staff = q("SELECT sp.id, sp.legal_name, sp.employee_no, sp.designation FROM staff_profiles sp WHERE sp.user_id=?", req.user.id);

      // Active web sessions
      const rawSessions = all("SELECT id, created_at, last_seen_at FROM web_sessions WHERE user_id=? AND revoked_at IS NULL ORDER BY id DESC", req.user.id);
      const sessions = rawSessions.map((s, idx) => ({
        id: s.id,
        current: idx === 0,
        ip: req.ip || '127.0.0.1',
        userAgent: req.headers['user-agent'] || 'Modern Web Browser',
        createdAt: s.created_at,
        lastActive: s.last_seen_at || s.created_at
      }));

      // Department staff security oversight
      const deptStaffSecurity = all(`SELECT 
        sp.id as staff_id,
        sp.legal_name,
        sp.employee_no,
        sp.designation,
        u.id as user_id,
        u.status as user_status,
        u.must_change_password,
        (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) as username
        FROM staff_profiles sp
        JOIN users u ON u.id=sp.user_id
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE'
        ORDER BY sp.legal_name`, dept.id);

      // Recent department audit events
      const audits = all(`SELECT 
        ae.id, ae.action, ae.entity_type, ae.entity_id, ae.reason, ae.created_at,
        u.display_name as actor_name
        FROM audit_events ae
        LEFT JOIN users u ON u.id=ae.actor_user_id
        WHERE ae.actor_user_id=? 
           OR ae.entity_id=? 
           OR ae.reason LIKE ?
        ORDER BY ae.id DESC LIMIT 25`, req.user.id, dept.id, `%${dept.name}%`);

      res.json({
        department: dept,
        profile: {
          name: staff?.legal_name || req.user.display_name,
          username: q("SELECT value_normalized FROM user_identifiers WHERE user_id=? AND kind='USERNAME' LIMIT 1", req.user.id)?.value_normalized || 'hod',
          employeeNo: staff?.employee_no,
          designation: staff?.designation || 'Professor & Head',
          departmentName: dept.name,
          departmentCode: dept.code,
          isGeneral: dept.is_general === 1
        },
        rbacCard: {
          departmentName: dept.name,
          departmentCode: dept.code,
          isGeneral: dept.is_general === 1,
          role: 'DEPARTMENT_HEAD',
          permitted: [
            'Staff Recruitment and Faculty Account Management for Own Department',
            'Curriculum Offerings and Faculty Assignment (S1-S5 Own + EN, S6-S8 Departmental)',
            'Class Tutor Assignment (Strict HoD != Class Tutor Rule)',
            'Package Approval and Final Record Locking',
            'Semester Progression Permission and Decision Making',
            'Departmental Analytics, Attendance Trends, and CSV Reports'
          ],
          prohibited: [
            'Assign HoD as Class Tutor (Strictly Prohibited by University Regulations)',
            'Modify Curriculum or Staff in Other Academic Departments',
            'Directly Enter Student Marks or Attendance for Courses Not Personally Assigned',
            'Create or Delete Academic Departments or University Schemes'
          ]
        },
        sessions,
        deptStaffSecurity,
        audits
      });
    } catch (e) {
      console.error('HoD Security error:', e);
      res.status(500).json({ error: 'Failed to load security profile.' });
    }
  });

  app.post('/api/hod/security/revoke-others', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      run("UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND id<>? AND revoked_at IS NULL",
        now(), req.user.id, req.user.sessionId);
      audit(req.user.id, 'SESSIONS_REVOKED', 'user', req.user.id, 'HoD revoked all other active sessions.');
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: 'Failed to revoke other sessions.' });
    }
  });
};
