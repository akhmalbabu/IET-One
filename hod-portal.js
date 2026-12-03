// HoD Portal REST APIs and Service Layer
const cryptoUtils = require('./crypto-utils');
const { ensureClassGroupForBatch, syncSharedEnCurriculum } = require('./batch-sync-utils');

module.exports = function attachHodPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, roleDept, staffId, passwordHash, now, crypto, isProd } = ctx;
  const encryptField = ctx.encryptField || cryptoUtils.encryptField;
  const decryptField = ctx.decryptField || cryptoUtils.decryptField;
  const hashLookup = ctx.hashLookup || cryptoUtils.hashLookup;
  const cohortLifecycle = require('./lib/cohort-lifecycle');

  // Centralized Archived Semester Write Lock Guard across HoD mutations
  app.use('/api/hod', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const p = req.path || '';
    const checkOffer = p.startsWith('/my-teaching/');
    const checkPkg = p.startsWith('/packages/');
    const checkOff = p.startsWith('/offerings') || p.startsWith('/subjects/');
    const checkTutor = p.startsWith('/tutors');
    const checkClassProg = p.startsWith('/classes/');
    if (!checkOffer && !checkPkg && !checkOff && !checkTutor && !checkClassProg) return next();

    return auth(req, res, () => csrf(req, res, () => {
      try {
        if (checkOffer) {
          let offId = safeInt(req.body?.offeringId);
          if (!offId && req.body?.batchId) {
            offId = q('SELECT subject_offering_id FROM record_batches WHERE id=?', safeInt(req.body.batchId))?.subject_offering_id;
          }
          if (offId) cohortLifecycle.assertOfferingMutable(db, offId);
        } else if (checkPkg) {
          const pkgId = safeInt(p.split('/')[2]);
          const cgId = pkgId && q('SELECT class_group_id FROM class_packages WHERE id=?', pkgId)?.class_group_id;
          if (cgId) cohortLifecycle.assertClassGroupMutable(db, cgId);
        } else if (checkOff) {
          const cgId = safeInt(req.body?.classGroupId) || (safeInt(p.split('/')[2]) && q('SELECT class_group_id FROM subject_offerings WHERE id=?', safeInt(p.split('/')[2]))?.class_group_id);
          if (cgId) cohortLifecycle.assertClassGroupMutable(db, cgId);
        } else if (checkTutor) {
          let cgId = safeInt(req.body?.classGroupId) || safeInt(p.split('/')[2]);
          if (!cgId && (req.body?.academicBatchId || req.body?.batchId)) {
            cgId = q('SELECT current_class_group_id FROM academic_batches WHERE id=?', safeInt(req.body.academicBatchId || req.body.batchId))?.current_class_group_id;
          }
          if (cgId) cohortLifecycle.assertClassGroupMutable(db, cgId);
        } else if (checkClassProg) {
          const cgId = safeInt(p.split('/')[2]);
          if (cgId) cohortLifecycle.assertClassGroupMutable(db, cgId);
        }
        next();
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }
    }));
  });

  // Helper: get HoD's assigned department and verify status
  function getHodDept(userId) {
    const deptId = roleDept(userId);
    if (!deptId) return null;
    const d = q("SELECT id, code, name, is_general, department_type, status, hod_user_id FROM departments WHERE id=? AND institution_id=1", deptId);
    if (!d) return null;
    const staff = staffId(userId);
    const home = staff ? q("SELECT d.id, d.code, d.name FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id WHERE sdm.staff_id=? AND sdm.status='ACTIVE' LIMIT 1", staff) : null;
    d.home_department_id = home?.id || d.id;
    d.home_department_code = home?.code || d.code;
    d.home_department_name = home?.name || d.name;
    d.is_in_charge = Boolean(home && home.id !== d.id);
    return d;
  }

  // Helper: check if class group belongs to department
  function classInDept(classGroupId, deptId) {
    return q(`SELECT cg.id, cg.semester_id, cg.display_name,
              COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
              COALESCE(b.department_id, p.department_id) as department_id,
              cg.tutor_progression_allowed
      FROM class_groups cg
      LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
      LEFT JOIN semesters sem ON sem.id=cg.semester_id
      LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      LEFT JOIN schemes sc ON sc.id=sv.scheme_id
      LEFT JOIN programs p ON p.id=sc.program_id
      WHERE cg.id=? AND (p.department_id=? OR b.department_id=?) AND cg.institution_id=1`, classGroupId, deptId, deptId);
  }

  function requireBranchHod(req, res, next) {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found for this Head of Department.', 403);
    if (dept.is_general === 1 || dept.department_type === 'GENERAL' || dept.code === 'EN') {
      return err(res, 'Access forbidden: General Department (EN) does not manage batches, curriculum subjects, class tutors, approvals, or student progressions.', 403);
    }
    next();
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

      const classes = all(`SELECT cg.id, cg.display_name,
        COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
        COALESCE(cg.section_code, b.section, 'A') as section_code,
        cg.tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
        (SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') ORDER BY cta.id DESC LIMIT 1) as tutor_name,
        (SELECT st.employee_no FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') ORDER BY cta.id DESC LIMIT 1) as tutor_emp_no,
        (SELECT cp.status FROM class_packages cp WHERE cp.class_group_id=cg.id ORDER BY cp.revision_no DESC LIMIT 1) as latest_package_status
        FROM class_groups cg
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY COALESCE(sem.semester_no, b.current_semester, 1), cg.display_name`, dept.id, dept.id);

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

      // Shared supporting faculty from parent / supporting departments (read-only in this department)
      const sharedSupportingStaff = all(`SELECT 
        st.id,
        st.user_id,
        st.employee_no,
        st.legal_name,
        COALESCE(st.designation, 'Assistant Professor') as designation,
        st.status,
        u.status as user_status,
        d.id as home_department_id,
        d.code as home_department_code,
        d.name as home_department_name,
        (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) as username,
        (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) as email,
        CASE WHEN EXISTS (SELECT 1 FROM department_head_appointments dha WHERE dha.staff_id=st.id AND dha.ends_on IS NULL) THEN 1 ELSE 0 END as is_hod,
        CASE WHEN EXISTS (SELECT 1 FROM class_tutor_assignments cta WHERE cta.staff_id=st.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')) THEN 1 ELSE 0 END as is_tutor,
        (SELECT cg.display_name FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id WHERE cta.staff_id=st.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as tutor_class_name,
        (SELECT COUNT(DISTINCT fa.subject_offering_id) FROM faculty_assignments fa WHERE fa.staff_id=st.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')) as active_offerings_count
        FROM staff_profiles st
        JOIN users u ON u.id=st.user_id
        JOIN staff_department_memberships sdm ON sdm.staff_id=st.id
        JOIN department_supporting_departments dsd ON dsd.supporting_department_id=sdm.department_id
        JOIN departments d ON d.id=sdm.department_id
        WHERE dsd.department_id=? AND sdm.status='ACTIVE' AND st.status='ACTIVE'
        ORDER BY d.code ASC, st.legal_name ASC`, dept.id);

      // Outgoing service assignments: staff from this department teaching in other departments
      const outgoingServiceAssignments = all(`SELECT 
        st.id as staff_id,
        st.legal_name,
        st.employee_no,
        s.code as subject_code,
        s.title as subject_title,
        cg.display_name as class_name,
        sem.semester_no,
        target_d.code as target_dept_code,
        target_d.name as target_dept_name
        FROM staff_profiles st
        JOIN staff_department_memberships sdm ON sdm.staff_id=st.id
        JOIN faculty_assignments fa ON fa.staff_id=st.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
        JOIN subject_offerings so ON so.id=fa.subject_offering_id AND so.status='ACTIVE'
        JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        JOIN departments target_d ON target_d.id=COALESCE(b.department_id, p.department_id)
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND st.status='ACTIVE'
          AND target_d.id != ?
        ORDER BY st.legal_name, target_d.code, s.code`, dept.id, dept.id);

      res.json({ department: dept, staff, sharedSupportingStaff, outgoingServiceAssignments });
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
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (name.length < 3 || name.length > 160) return err(res, 'Enter a valid staff legal name (3-160 characters).');
    if (!/^[a-z0-9._-]{3,48}$/.test(login)) return err(res, 'Enter a valid username (3-48 lowercase alphanumeric/dots/dashes).');
    if (!/^[A-Z0-9-]{3,30}$/.test(employeeNo)) return err(res, 'Enter a valid employee number (3-30 characters).');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(res, 'Enter a valid email address.');

    if (q("SELECT 1 FROM user_identifiers WHERE institution_id=1 AND kind IN ('USERNAME','EMPLOYEE_NO') AND value_normalized IN (?,?)", login, employeeNo.toLowerCase())) {
      return err(res, 'Username or employee number is already in use.', 409);
    }
    if (email && q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='EMAIL' AND (blind_hash=? OR value_normalized=?)", hashLookup(email), email)) {
      return err(res, 'Email is already in use by another account.', 409);
    }

    const validDesignations = ['Assistant Professor', 'Associate Professor', 'Professor', 'Adjunct Faculty', 'Lecturer', 'Senior Professor'];
    const safeDesignation = validDesignations.includes(designation) ? designation : 'Assistant Professor';

    const DEFAULT_ACCOUNT_PASSWORD = ctx.DEFAULT_ACCOUNT_PASSWORD || cryptoUtils.DEFAULT_ACCOUNT_PASSWORD || 'password';
    const tempPassword = DEFAULT_ACCOUNT_PASSWORD;
    const passH = passwordHash(tempPassword);

    try {
      const result = tx(() => {
        const u = run('INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)',
          name, passH).lastInsertRowid;

        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'USERNAME',?)", u, login);
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'EMPLOYEE_NO',?)", u, employeeNo.toLowerCase());
        if (email) {
          const encEmail = encryptField(email);
          const blindEmail = hashLookup(email);
          run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", u, encEmail, blindEmail);
          run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, u);
        }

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

  // Edit Staff Profile (Name, Username, Email, Designation, Status)
  app.put('/api/hod/staff/:id', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const targetStaffId = safeInt(req.params.id);
    const membership = targetStaffId && q("SELECT sdm.id, sp.user_id, sp.legal_name, sp.employee_no, sp.designation, sp.status FROM staff_department_memberships sdm JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sdm.staff_id=? AND sdm.department_id=?", targetStaffId, dept.id);
    if (!membership) return err(res, 'Staff member was not found in your department.', 403);

    const name = String(req.body?.name || req.body?.legalName || '').trim();
    const login = String(req.body?.username || '').trim().toLowerCase();
    const designation = String(req.body?.designation || membership.designation || 'Assistant Professor').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const status = String(req.body?.status || membership.status || 'ACTIVE').toUpperCase();

    if (name.length < 3 || name.length > 160) return err(res, 'Enter a valid staff legal name (3-160 characters).');
    if (!/^[a-z0-9._-]{3,48}$/.test(login)) return err(res, 'Enter a valid username (3-48 lowercase alphanumeric/dots/dashes).');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(res, 'Enter a valid email address.');
    if (!['ACTIVE', 'DISABLED', 'INACTIVE'].includes(status)) return err(res, 'Status must be ACTIVE or DISABLED.');

    // Prevent HoD from disabling self
    if (membership.user_id === req.user.id && status !== 'ACTIVE') {
      return err(res, 'You cannot disable your own active HoD account.', 400);
    }

    // Check username uniqueness
    const existingUser = q("SELECT user_id FROM user_identifiers WHERE kind='USERNAME' AND value_normalized=? AND user_id<>?", login, membership.user_id);
    if (existingUser) {
      return err(res, `Username "${login}" is already in use by another account.`, 409);
    }

    if (email) {
      const existingEmail = q("SELECT user_id FROM user_identifiers WHERE kind='EMAIL' AND (blind_hash=? OR value_normalized=?) AND user_id<>?", hashLookup(email), email, membership.user_id);
      if (existingEmail) {
        return err(res, `Email "${email}" is already in use by another account.`, 409);
      }
    }

    const validDesignations = ['Assistant Professor', 'Associate Professor', 'Professor', 'Adjunct Faculty', 'Lecturer', 'Senior Professor'];
    const safeDesignation = validDesignations.includes(designation) ? designation : designation;

    const normalizedStatus = status === 'INACTIVE' ? 'DISABLED' : status;

    try {
      tx(() => {
        run('UPDATE staff_profiles SET legal_name=?, designation=?, status=? WHERE id=?', name, safeDesignation, normalizedStatus, targetStaffId);
        if (email) {
          const encEmail = encryptField(email);
          const blindEmail = hashLookup(email);
          run('UPDATE users SET display_name=?, status=?, email_encrypted=?, email_hash=?, updated_at=? WHERE id=?',
            name, normalizedStatus, encEmail, blindEmail, now(), membership.user_id);

          const existingEmailId = q("SELECT id FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", membership.user_id);
          if (existingEmailId) {
            run("UPDATE user_identifiers SET value_normalized=?, blind_hash=? WHERE id=?", encEmail, blindEmail, existingEmailId.id);
          } else {
            run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?, 'EMAIL', ?, ?)",
              membership.user_id, encEmail, blindEmail);
          }
        } else {
          run('UPDATE users SET display_name=?, status=?, email_encrypted=NULL, email_hash=NULL, updated_at=? WHERE id=?',
            name, normalizedStatus, now(), membership.user_id);
          run("DELETE FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", membership.user_id);
        }

        // Update username
        run("INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?, 'USERNAME', ?)",
          membership.user_id, login);

        // If deactivated, close active Class Tutor tenure if any and revoke sessions
        if (normalizedStatus === 'DISABLED') {
          const activeTutor = q("SELECT id, class_group_id FROM class_tutor_assignments WHERE staff_id=? AND ends_on IS NULL", targetStaffId);
          if (activeTutor) {
            run("UPDATE class_tutor_assignments SET ends_on=CASE WHEN starts_on > date('now') THEN starts_on ELSE date('now') END WHERE id=?", activeTutor.id);
            run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='CLASS_TUTOR' AND class_group_id=? AND revoked_at IS NULL",
              now(), membership.user_id, activeTutor.class_group_id);
          }
          run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), membership.user_id);
        }

        audit(req.user.id, 'STAFF_UPDATED', 'staff_profile', targetStaffId, `HoD updated staff details for ${name} (${login}) in ${dept.name}`);
      });

      res.json({
        ok: true,
        staffId: targetStaffId,
        name,
        legalName: name,
        username: login,
        email,
        designation: safeDesignation,
        status: normalizedStatus
      });
    } catch (e) {
      console.error('Update staff error:', e);
      return err(res, 'Failed to update staff details.', 500);
    }
  });

  app.post('/api/hod/staff/:id/reset-password', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const targetStaffId = safeInt(req.params.id);
    const membership = targetStaffId && q("SELECT sdm.id, sp.user_id, sp.legal_name, sp.employee_no, (SELECT value_normalized FROM user_identifiers WHERE user_id=sp.user_id AND kind='USERNAME' LIMIT 1) as username FROM staff_department_memberships sdm JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sdm.staff_id=? AND sdm.department_id=?", targetStaffId, dept.id);

    if (!membership) return err(res, 'Staff member was not found in your department.', 403);

    const customPass = req.body?.password ? String(req.body.password).trim() : null;
    if (customPass && (customPass.length < 8 || customPass.length > 200)) {
      return err(res, 'Password must be between 8 and 200 characters.');
    }
    const tempPassword = customPass || (crypto.randomBytes(9).toString('base64url') + '!A1');
    const mustChange = req.body?.mustChangePassword === undefined ? 1 : (req.body.mustChangePassword ? 1 : 0);

    try {
      tx(() => {
        run('UPDATE users SET password_hash=?, must_change_password=?, updated_at=? WHERE id=?',
          passwordHash(tempPassword), mustChange, now(), membership.user_id);
        run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), membership.user_id);
        audit(req.user.id, 'STAFF_PASSWORD_RESET', 'staff_profile', targetStaffId, `HoD reset credentials for ${membership.legal_name}`);
      });

      res.json({
        ok: true,
        staffId: targetStaffId,
        username: membership.username,
        legalName: membership.legal_name,
        password: tempPassword,
        temporaryPassword: tempPassword,
        oneTime: !customPass,
        mustChangePassword: !!mustChange
      });
    } catch (e) {
      console.error('Password reset error:', e);
      res.status(500).json({ error: 'Failed to reset staff password.' });
    }
  });

  app.post(['/api/hod/staff/:id/status', '/api/hod/staff/:id/revoke'], auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    const dept = getHodDept(req.user.id);
    if (!dept) return err(res, 'No assigned department found.', 403);

    const targetStaffId = safeInt(req.params.id);
    let targetStatus = String(req.body?.status || '').toUpperCase();
    if (!targetStatus && req.path.endsWith('/revoke')) targetStatus = 'DISABLED';

    if (!['ACTIVE', 'DISABLED', 'INACTIVE'].includes(targetStatus)) return err(res, 'Status must be ACTIVE or DISABLED.');
    const normalizedStatus = targetStatus === 'INACTIVE' ? 'DISABLED' : targetStatus;

    const membership = targetStaffId && q("SELECT sdm.id, sp.user_id, sp.legal_name FROM staff_department_memberships sdm JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sdm.staff_id=? AND sdm.department_id=?", targetStaffId, dept.id);
    if (!membership) return err(res, 'Staff member was not found in your department.', 403);

    if (membership.user_id === req.user.id && normalizedStatus === 'DISABLED') {
      return err(res, 'You cannot disable your own active HoD account.', 400);
    }

    try {
      tx(() => {
        run('UPDATE staff_profiles SET status=? WHERE id=?', normalizedStatus, targetStaffId);
        run('UPDATE users SET status=?, updated_at=? WHERE id=?', normalizedStatus, now(), membership.user_id);
        if (normalizedStatus === 'DISABLED') {
          // If staff is an active Class Tutor, warn / cleanly close tutor tenure and revoke role
          const activeTutor = q("SELECT id, class_group_id FROM class_tutor_assignments WHERE staff_id=? AND ends_on IS NULL", targetStaffId);
          if (activeTutor) {
            run("UPDATE class_tutor_assignments SET ends_on=CASE WHEN starts_on > date('now') THEN starts_on ELSE date('now') END WHERE id=?", activeTutor.id);
            run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='CLASS_TUTOR' AND class_group_id=? AND revoked_at IS NULL",
              now(), membership.user_id, activeTutor.class_group_id);
          }
          run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), membership.user_id);
        }
        audit(req.user.id, 'STAFF_STATUS_CHANGED', 'staff_profile', targetStaffId, `HoD changed status to ${normalizedStatus}`);
      });

      res.json({ ok: true, status: normalizedStatus, staffId: targetStaffId });
    } catch (e) {
      console.error('Staff status toggle error:', e);
      res.status(500).json({ error: 'Failed to update staff status.' });
    }
  });

  // -------------------------------------------------------------
  // 3. SUBJECTS SETUP & CURRICULUM OFFERINGS
  // -------------------------------------------------------------
  app.get('/api/hod/subjects-setup', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      if (typeof syncSharedEnCurriculum === 'function') {
        syncSharedEnCurriculum(db);
      }

      // Own Department Faculty (for assignment picker)
      const ownFaculty = all(`SELECT sp.id, sp.employee_no, sp.legal_name, sp.designation
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY sp.legal_name`, dept.id);

      // General Department Faculty (available for EN subjects across S1–S8 and foundational S1–S5)
      const genDept = q("SELECT id, code, name FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1");
      const generalFaculty = genDept ? all(`SELECT sp.id, sp.employee_no, sp.legal_name, sp.designation
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY sp.legal_name`, genDept.id) : [];

      // Supporting Department Faculty (for assignment picker in Combined/Interdisciplinary branches)
      const supportingFaculty = all(`SELECT sp.id, sp.employee_no, sp.legal_name, sp.designation, d.code as dept_code, d.name as dept_name
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        JOIN department_supporting_departments dsd ON dsd.supporting_department_id=sdm.department_id
        JOIN departments d ON d.id=sdm.department_id
        WHERE dsd.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY d.code ASC, sp.legal_name ASC`, dept.id);

      // ACADEMIC BRANCH: Class groups and their mapped curriculum subjects
      const classes = all(`SELECT cg.id, cg.display_name,
        COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
        sem.id as semester_id,
        COALESCE(cg.section_code, b.section, 'A') as section_code
        FROM class_groups cg
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY COALESCE(sem.semester_no, b.current_semester, 1), cg.display_name`, dept.id, dept.id);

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
        CASE WHEN (owner.is_general=1 OR owner.code='EN' OR s.code LIKE 'EN%') THEN 1 ELSE 0 END as is_general_owned,
        so.servicing_department_id,
        serv_dept.code as servicing_dept_code,
        serv_dept.name as servicing_dept_name,
        sar.id as staff_request_id,
        sar.status as staff_request_status,
        sar.request_note as staff_request_note,
        sar.response_note as staff_response_note,
        sar.servicing_department_id as request_servicing_dept_id,
        req_serv_dept.code as request_servicing_dept_code,
        sp.id as assigned_staff_id,
        sp.legal_name as assigned_faculty_name,
        sp.employee_no as assigned_faculty_emp_no,
        sp_dept.code as assigned_faculty_dept_code
        FROM class_groups cg
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        JOIN scheme_subjects ss ON ss.semester_id=sem.id
        JOIN subjects s ON s.id=ss.subject_id
        JOIN departments owner ON owner.id=s.owning_department_id
        LEFT JOIN subject_offerings so ON so.class_group_id=cg.id AND so.scheme_subject_id=ss.id AND so.status='ACTIVE'
        LEFT JOIN departments serv_dept ON serv_dept.id=so.servicing_department_id
        LEFT JOIN staff_allotment_requests sar ON sar.id=(SELECT sar2.id FROM staff_allotment_requests sar2 WHERE sar2.offering_id=so.id ORDER BY sar2.id DESC LIMIT 1)
        LEFT JOIN departments req_serv_dept ON req_serv_dept.id=sar.servicing_department_id
        LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
        LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
        LEFT JOIN staff_department_memberships sp_sdm ON sp_sdm.staff_id=sp.id AND sp_sdm.status='ACTIVE'
        LEFT JOIN departments sp_dept ON sp_dept.id=sp_sdm.department_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY sem.semester_no, cg.display_name, s.code`, dept.id, dept.id);

      const academicDepartments = all(`SELECT id, code, name FROM departments WHERE is_general=0 AND institution_id=1 AND status='ACTIVE' ORDER BY code ASC`);
      const pendingIncomingCount = (q("SELECT COUNT(*) as n FROM staff_allotment_requests WHERE servicing_department_id=? AND status IN ('pending', 'replacement_requested')", dept.id))?.n || 0;

      res.json({
        department: dept,
        isGeneral: false,
        classes,
        offerings,
        ownFaculty,
        supportingFaculty,
        generalFaculty,
        generalDeptCode: genDept?.code || 'EN',
        academicDepartments,
        pendingIncomingCount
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

  // POST /api/hod/offerings & /api/hod/subjects/assign (Strict S1–S8 EN Cross-Assignment & S6–S8 Core Boundary)
  app.post(['/api/hod/offerings', '/api/hod/subjects/assign'], auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    const departmentId = roleDept(req.user.id);
    const classGroup = safeInt(req.body?.classGroupId);
    const schemeSubject = safeInt(req.body?.schemeSubjectId);
    const staff = safeInt(req.body?.staffId);

    if (!departmentId || !classGroup || !schemeSubject || !staff) {
      return err(res, 'Choose an eligible class, subject, and faculty member.');
    }

    const subject = q(`SELECT ss.id, ss.semester_id, s.owning_department_id, s.category, s.code, s.title, sem.semester_no,
      owner.is_general as is_general_subject, owner.code as owning_dept_code
      FROM scheme_subjects ss
      JOIN subjects s ON s.id=ss.subject_id
      JOIN departments owner ON owner.id=s.owning_department_id
      JOIN semesters sem ON sem.id=ss.semester_id
      WHERE ss.id=? AND ss.institution_id=1`, schemeSubject);

    const cg = q(`SELECT cg.id, cg.semester_id, sem.semester_no, COALESCE(p.department_id, b.department_id) as department_id, d.code as branch_code
      FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
      JOIN departments d ON d.id=COALESCE(p.department_id, b.department_id)
      WHERE cg.id=? AND cg.institution_id=1 AND cg.status='ACTIVE'`, classGroup);

    const st = q("SELECT id, legal_name FROM staff_profiles WHERE id=? AND institution_id=1 AND status='ACTIVE'", staff);
    const stMembership = q("SELECT sdm.department_id, d.is_general, d.code as dept_code FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id WHERE sdm.staff_id=? AND sdm.status='ACTIVE'", staff);

    if (!subject || !cg || !st || !stMembership) {
      return err(res, 'Invalid class, subject, or faculty member.');
    }

    if (subject.semester_id !== cg.semester_id) {
      return err(res, 'The subject semester does not match the class group semester.');
    }

    // Authorization: the class group MUST belong to this Academic Branch HoD's department
    if (cg.department_id !== departmentId) {
      return err(res, 'This class group is outside your department scope.', 403);
    }

    const isStaffGeneral = stMembership.is_general === 1 || stMembership.dept_code === 'EN';
    const isStaffOwnDept = stMembership.department_id === cg.department_id;
    const isSupportingDeptStaff = !!q("SELECT 1 ok FROM department_supporting_departments WHERE department_id=? AND supporting_department_id=?", cg.department_id, stMembership.department_id);
    const isGeneralSubject = subject.is_general_subject === 1 || subject.owning_dept_code === 'EN' || subject.code.startsWith('EN');

    // Strict Cross-Department Assignment Rule:
    // Block faculty from other Academic Branches (e.g. ME faculty teaching CS subjects remains strictly blocked).
    if (!isStaffOwnDept && !isStaffGeneral && !isSupportingDeptStaff) {
      const isCrossEligible = q("SELECT 1 ok FROM eligible_departments WHERE scheme_subject_id=? AND department_id=?", schemeSubject, stMembership.department_id);
      if (!isCrossEligible) {
        return err(res, 'Faculty from other academic departments cannot be assigned to this subject. Only faculty from this department, linked supporting departments, or General Department (EN) can be assigned.', 400);
      }
    }

    // General Department staff assignment:
    // - Permitted across S1–S8 for EN subjects (e.g. Maths, Science, Humanities).
    // - Permitted across S1–S5 for foundational subjects.
    // - For core departmental subjects in S6–S8, General Department faculty cannot be assigned.
    if (isStaffGeneral && !isGeneralSubject && cg.semester_no >= 6) {
      return err(res, 'Core departmental subjects in S6–S8 must be assigned only to faculty from the class department. General Department faculty cannot be assigned to core S6–S8 courses.', 400);
    }

    try {
      const servDept = safeInt(req.body?.servicingDepartmentId) || stMembership.department_id;

      let offering = q('SELECT id FROM subject_offerings WHERE class_group_id=? AND scheme_subject_id=?', classGroup, schemeSubject);
      if (!offering) {
        const r = run('INSERT INTO subject_offerings(institution_id,class_group_id,semester_id,scheme_subject_id,servicing_department_id) VALUES(1,?,?,?,?)',
          classGroup, cg.semester_id, schemeSubject, servDept);
        offering = { id: Number(r.lastInsertRowid) };
      } else {
        run('UPDATE subject_offerings SET servicing_department_id=? WHERE id=?', servDept, offering.id);
      }

      // Check if offering is locked
      const lockedBatch = q("SELECT id FROM record_batches WHERE subject_offering_id=? AND status='APPROVED' LIMIT 1", offering.id);
      if (lockedBatch) {
        return err(res, 'Cannot modify faculty assignment: subject records are Final & Locked.', 400);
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

  // Revoke / Unassign Faculty from Subject Offering
  app.post(['/api/hod/offerings/:id/revoke', '/api/hod/offerings/:id/unassign', '/api/hod/subjects/:id/revoke', '/api/hod/subjects/:id/unassign'], auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    const departmentId = roleDept(req.user.id);
    const offeringId = safeInt(req.params.id);
    if (!departmentId || !offeringId) return err(res, 'Valid offering ID is required.');

    const offering = q(`
      SELECT so.id, COALESCE(p.department_id, b.department_id) as department_id, s.owning_department_id, s.code, s.title, cg.display_name
      FROM subject_offerings so
      JOIN class_groups cg ON cg.id=so.class_group_id
      LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE so.id=? AND so.institution_id=1
    `, offeringId);
    if (!offering) return err(res, 'Subject offering not found.', 404);

    const hodDept = q("SELECT id, is_general, department_type FROM departments WHERE id=?", departmentId);
    const isGeneralHod = hodDept && (hodDept.is_general === 1 || hodDept.department_type === 'GENERAL');
    if (!isGeneralHod && offering.department_id !== departmentId) {
      return err(res, 'Subject offering is outside your department scope.', 403);
    }

    // Block if locked/approved
    const locked = q("SELECT id FROM record_batches WHERE subject_offering_id=? AND status='APPROVED' LIMIT 1", offeringId);
    if (locked) {
      return err(res, 'Cannot unassign faculty: subject records are Final & Locked.', 400);
    }

    const prev = q("SELECT fa.id, fa.staff_id, fa.starts_on, sp.legal_name FROM faculty_assignments fa JOIN staff_profiles sp ON sp.id=fa.staff_id WHERE fa.subject_offering_id=? AND fa.ends_on IS NULL", offeringId);
    if (!prev) {
      return err(res, 'No active faculty assigned to this offering.', 404);
    }

    tx(() => {
      run("UPDATE faculty_assignments SET ends_on=CASE WHEN starts_on > date('now') THEN starts_on ELSE date('now') END WHERE id=?", prev.id);
      audit(req.user.id, 'FACULTY_UNASSIGNED', 'subject_offering', offeringId, `Unassigned ${prev.legal_name} from ${offering.code} (${offering.display_name})`);
    });

    res.json({ ok: true, offeringId, unassignedStaffId: prev.staff_id, name: prev.legal_name });
  });

  // -------------------------------------------------------------
  // 3b. HOD-TO-HOD STAFF ALLOTMENT REQUESTS (CROSS-DEPARTMENT SERVICE SUBJECTS)
  // -------------------------------------------------------------

  // GET /api/hod/staff-requests (Incoming, Outgoing, Servicing Staff Workload)
  app.get('/api/hod/staff-requests', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      // Incoming requests: where servicing_department_id === dept.id
      const incoming = all(`
        SELECT sar.id, sar.offering_id, sar.status, sar.request_note, sar.response_note,
               sar.created_at, sar.updated_at, sar.responded_at,
               req_d.id as requesting_department_id, req_d.code as requesting_dept_code, req_d.name as requesting_dept_name,
               cg.id as class_group_id, cg.display_name as class_name, sem.semester_no,
               COALESCE(cg.section_code, b.section, 'A') as section_code,
               s.id as subject_id, s.code as subject_code, s.title as subject_title,
               s.category, s.credits, s.internal_max_marks, s.end_sem_max_marks,
               s.lecture_hours, s.tutorial_hours, s.practical_hours,
               sp.id as allocated_staff_id, sp.legal_name as allocated_faculty_name, sp.employee_no as allocated_faculty_emp_no,
               u_resp.display_name as responded_by_name
        FROM staff_allotment_requests sar
        JOIN departments req_d ON req_d.id=sar.requesting_department_id
        JOIN subject_offerings so ON so.id=sar.offering_id
        JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=sar.allocated_faculty_id OR sp.id=sar.allocated_faculty_id)
        LEFT JOIN users u_resp ON u_resp.id=sar.responded_by_hod_id
        WHERE sar.servicing_department_id=?
        ORDER BY 
          CASE sar.status
            WHEN 'replacement_requested' THEN 1
            WHEN 'pending' THEN 2
            WHEN 'allocated' THEN 3
            WHEN 'declined' THEN 4
            ELSE 5
          END ASC, sar.updated_at DESC
      `, dept.id);

      // Servicing department staff with live workload / active class count
      const staffList = all(`
        SELECT sp.id, sp.user_id, sp.legal_name, sp.employee_no,
               COALESCE(sp.designation, 'Faculty') as designation,
               (
                 SELECT COUNT(DISTINCT fa.subject_offering_id) 
                 FROM faculty_assignments fa 
                 JOIN subject_offerings so ON so.id=fa.subject_offering_id AND so.status='ACTIVE'
                 WHERE fa.staff_id=sp.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
               ) as active_class_count,
               (
                 SELECT COALESCE(SUM(s.lecture_hours + s.tutorial_hours + s.practical_hours), 0)
                 FROM faculty_assignments fa 
                 JOIN subject_offerings so ON so.id=fa.subject_offering_id AND so.status='ACTIVE'
                 JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
                 JOIN subjects s ON s.id=ss.subject_id
                 WHERE fa.staff_id=sp.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
               ) as weekly_teaching_hours
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY active_class_count ASC, sp.legal_name ASC
      `, dept.id);

      // Outgoing requests: where requesting_department_id === dept.id
      const outgoing = all(`
        SELECT sar.id, sar.offering_id, sar.status, sar.request_note, sar.response_note,
               sar.created_at, sar.updated_at, sar.responded_at,
               serv_d.id as servicing_department_id, serv_d.code as servicing_dept_code, serv_d.name as servicing_dept_name,
               cg.id as class_group_id, cg.display_name as class_name, sem.semester_no,
               s.id as subject_id, s.code as subject_code, s.title as subject_title,
               sp.id as allocated_staff_id, sp.legal_name as allocated_faculty_name, sp.employee_no as allocated_faculty_emp_no
        FROM staff_allotment_requests sar
        JOIN departments serv_d ON serv_d.id=sar.servicing_department_id
        JOIN subject_offerings so ON so.id=sar.offering_id
        JOIN class_groups cg ON cg.id=so.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=sar.allocated_faculty_id OR sp.id=sar.allocated_faculty_id)
        WHERE sar.requesting_department_id=?
        ORDER BY sar.updated_at DESC
      `, dept.id);

      const pendingIncomingCount = incoming.filter(r => ['pending', 'replacement_requested'].includes(r.status)).length;

      res.json({
        incoming,
        outgoing,
        staffList,
        staffWorkload: staffList,
        pending_incoming_count: pendingIncomingCount
      });
    } catch (e) {
      console.error('Staff requests error:', e);
      res.status(500).json({ error: 'Failed to load staff allotment requests.' });
    }
  });

  // POST /api/hod/staff-requests (Requesting HoD submits request)
  app.post('/api/hod/staff-requests', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      let offeringId = safeInt(req.body?.offeringId);
      const classGroupId = safeInt(req.body?.classGroupId);
      const schemeSubjectId = safeInt(req.body?.schemeSubjectId);
      const servicingDeptId = safeInt(req.body?.servicingDepartmentId);
      const requestNote = String(req.body?.requestNote || '').trim();

      if (!servicingDeptId) {
        return err(res, 'Please choose a target servicing department.', 400);
      }

      if (servicingDeptId === dept.id) {
        return err(res, 'Target servicing department must be an external academic department.', 400);
      }

      const targetDept = q("SELECT id, code, name, is_general FROM departments WHERE id=? AND status='ACTIVE'", servicingDeptId);
      if (!targetDept) {
        return err(res, 'Target servicing department not found or inactive.', 404);
      }
      if (targetDept.is_general === 1 || targetDept.code === 'EN') {
        return err(res, 'General Department subjects are shared directly and do not require inter-branch staff requests.', 400);
      }

      // Resolve or create offering if needed
      if (!offeringId && classGroupId && schemeSubjectId) {
        const cg = q(`SELECT cg.id, cg.semester_id, COALESCE(b.department_id, p.department_id) as dept_id 
          FROM class_groups cg 
          LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
          LEFT JOIN semesters sem ON sem.id=cg.semester_id
          LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          LEFT JOIN schemes sc ON sc.id=sv.scheme_id
          LEFT JOIN programs p ON p.id=sc.program_id
          WHERE cg.id=? AND cg.status='ACTIVE'`, classGroupId);
        if (!cg) return err(res, 'Class group not found.', 404);
        if (cg.dept_id !== dept.id) return err(res, 'Class group is outside your department scope.', 403);

        let off = q("SELECT id FROM subject_offerings WHERE class_group_id=? AND scheme_subject_id=?", classGroupId, schemeSubjectId);
        if (!off) {
          const r = run("INSERT INTO subject_offerings(institution_id, class_group_id, semester_id, scheme_subject_id, servicing_department_id) VALUES(1, ?, ?, ?, ?)",
            classGroupId, cg.semester_id, schemeSubjectId, servicingDeptId);
          offeringId = Number(r.lastInsertRowid);
        } else {
          offeringId = off.id;
          run("UPDATE subject_offerings SET servicing_department_id=? WHERE id=?", servicingDeptId, offeringId);
        }
      }

      if (!offeringId) {
        return err(res, 'Valid subject offering or class/subject identifier required.', 400);
      }

      // Verify offering belongs to requesting HoD's department
      const off = q(`
        SELECT so.id, cg.id as class_group_id, COALESCE(b.department_id, p.department_id) as dept_id, s.code as subject_code
        FROM subject_offerings so
        JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        WHERE so.id=?
      `, offeringId);

      if (!off) return err(res, 'Subject offering not found.', 404);
      if (off.dept_id !== dept.id) return err(res, 'This subject offering is outside your department scope.', 403);

      // Check for existing active request
      const existingActive = q("SELECT id, status FROM staff_allotment_requests WHERE offering_id=? AND status IN ('pending', 'replacement_requested')", offeringId);
      if (existingActive) {
        return err(res, `An active staff request (status: ${existingActive.status}) already exists for this subject. Cancel it or wait for response before submitting a new one.`, 409);
      }

      // Update offering servicing_department_id
      run("UPDATE subject_offerings SET servicing_department_id=? WHERE id=?", servicingDeptId, offeringId);

      // Insert staff allotment request
      const ins = run(`
        INSERT INTO staff_allotment_requests (
          offering_id, requesting_department_id, requesting_hod_id, servicing_department_id,
          status, request_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, offeringId, dept.id, req.user.id, servicingDeptId, requestNote || null);

      const requestId = Number(ins.lastInsertRowid);
      audit(req.user.id, 'STAFF_REQUEST_CREATED', 'staff_allotment_requests', requestId,
        `Requested faculty from ${targetDept.code} for ${off.subject_code}`);

      res.status(201).json({
        id: requestId,
        requestId,
        offeringId,
        status: 'pending',
        message: `Staff allotment request successfully sent to ${targetDept.code} Department Head.`
      });
    } catch (e) {
      console.error('Create staff request error:', e);
      res.status(500).json({ error: 'Failed to create staff allotment request.' });
    }
  });

  // POST /api/hod/staff-requests/:id/cancel (Requesting HoD cancels pending request)
  app.post('/api/hod/staff-requests/:id/cancel', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const requestId = safeInt(req.params.id);
      const sar = requestId && q("SELECT id, requesting_department_id, status, offering_id FROM staff_allotment_requests WHERE id=?", requestId);
      if (!sar) return err(res, 'Staff allotment request not found.', 404);

      if (sar.requesting_department_id !== dept.id) {
        return err(res, 'You are not authorized to cancel this request.', 403);
      }
      if (sar.status !== 'pending') {
        return err(res, `Cannot cancel request in '${sar.status}' status.`, 400);
      }

      run("UPDATE staff_allotment_requests SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE id=?", sar.id);
      audit(req.user.id, 'STAFF_REQUEST_CANCELLED', 'staff_allotment_requests', sar.id, 'Cancelled pending staff allotment request');

      res.json({ ok: true, message: 'Staff allotment request cancelled.' });
    } catch (e) {
      console.error('Cancel staff request error:', e);
      res.status(500).json({ error: 'Failed to cancel staff request.' });
    }
  });

  // POST /api/hod/staff-requests/:id/request-replacement (Requesting HoD asks for replacement)
  app.post('/api/hod/staff-requests/:id/request-replacement', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const requestId = safeInt(req.params.id);
      const sar = requestId && q("SELECT id, requesting_department_id, status, offering_id FROM staff_allotment_requests WHERE id=?", requestId);
      if (!sar) return err(res, 'Staff allotment request not found.', 404);

      if (sar.requesting_department_id !== dept.id) {
        return err(res, 'You are not authorized to request replacement for this request.', 403);
      }
      if (sar.status !== 'allocated') {
        return err(res, `Can only request replacement for allocated requests (current status: '${sar.status}').`, 400);
      }

      const note = String(req.body?.requestNote || '').trim();
      run("UPDATE staff_allotment_requests SET status='replacement_requested', request_note=COALESCE(?, request_note), updated_at=CURRENT_TIMESTAMP WHERE id=?", note || null, sar.id);
      audit(req.user.id, 'STAFF_REPLACEMENT_REQUESTED', 'staff_allotment_requests', sar.id, `Replacement requested: ${note || 'Mid-semester replacement'}`);

      res.json({ ok: true, message: 'Replacement request sent to servicing Department Head.' });
    } catch (e) {
      console.error('Request replacement error:', e);
      res.status(500).json({ error: 'Failed to request replacement.' });
    }
  });

  // POST /api/hod/staff-requests/:id/allocate (Servicing HoD assigns faculty)
  app.post('/api/hod/staff-requests/:id/allocate', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const requestId = safeInt(req.params.id);
      const sar = requestId && q("SELECT id, offering_id, requesting_department_id, servicing_department_id, status FROM staff_allotment_requests WHERE id=?", requestId);
      if (!sar) return err(res, 'Staff allotment request not found.', 404);

      if (sar.servicing_department_id !== dept.id) {
        return err(res, 'Only the servicing department HoD can allocate staff for this request.', 403);
      }
      if (!['pending', 'replacement_requested'].includes(sar.status)) {
        return err(res, `Cannot allocate request in '${sar.status}' status.`, 400);
      }

      const facultyParam = safeInt(req.body?.facultyId || req.body?.staffId);
      if (!facultyParam) return err(res, 'Choose an eligible faculty member to allocate.', 400);

      const staffProfile = q(`
        SELECT sp.id, sp.user_id, sp.legal_name, sp.employee_no 
        FROM staff_profiles sp 
        WHERE sp.id=? AND sp.status='ACTIVE' AND sp.institution_id=1
      `, facultyParam) || q(`
        SELECT sp.id, sp.user_id, sp.legal_name, sp.employee_no 
        FROM staff_profiles sp 
        WHERE sp.user_id=? AND sp.status='ACTIVE' AND sp.institution_id=1
      `, facultyParam);
      if (!staffProfile) return err(res, 'Faculty member not found or inactive.', 404);

      // Validate Home Department is the servicing department
      const membership = q(`
        SELECT id FROM staff_department_memberships 
        WHERE staff_id=? AND department_id=? AND status='ACTIVE'
      `, staffProfile.id, dept.id);
      if (!membership) {
        return err(res, 'Selected faculty does not belong to your servicing department.', 400);
      }

      const responseNote = String(req.body?.responseNote || '').trim();

      tx(() => {
        // End previous assignment if any
        run("UPDATE faculty_assignments SET ends_on=date('now') WHERE subject_offering_id=? AND ends_on IS NULL", sar.offering_id);

        // Insert new faculty assignment
        run("INSERT INTO faculty_assignments(institution_id, subject_offering_id, staff_id, starts_on, assigned_by, is_lead) VALUES(1, ?, ?, date('now'), ?, 1)",
          sar.offering_id, staffProfile.id, req.user.id);

        // If draft record batch exists, update created_by_staff_id to new staff
        run("UPDATE record_batches SET created_by_staff_id=? WHERE subject_offering_id=? AND status='DRAFT'",
          staffProfile.id, sar.offering_id);

        // Update staff allotment request
        run(`
          UPDATE staff_allotment_requests 
          SET status='allocated', allocated_faculty_id=?, responded_by_hod_id=?, response_note=?, responded_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
          WHERE id=?
        `, staffProfile.user_id, req.user.id, responseNote || null, sar.id);

        audit(req.user.id, 'STAFF_REQUEST_ALLOCATED', 'staff_allotment_requests', sar.id,
          `Allocated ${staffProfile.legal_name} (${staffProfile.employee_no}) to offering ${sar.offering_id}`);
      });

      res.json({ ok: true, message: `Successfully allocated ${staffProfile.legal_name} to the service class.` });
    } catch (e) {
      console.error('Allocate staff request error:', e);
      res.status(500).json({ error: 'Failed to allocate staff request.' });
    }
  });

  // POST /api/hod/staff-requests/:id/decline (Servicing HoD declines request)
  app.post('/api/hod/staff-requests/:id/decline', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const requestId = safeInt(req.params.id);
      const sar = requestId && q("SELECT id, offering_id, requesting_department_id, servicing_department_id, status FROM staff_allotment_requests WHERE id=?", requestId);
      if (!sar) return err(res, 'Staff allotment request not found.', 404);

      if (sar.servicing_department_id !== dept.id) {
        return err(res, 'Only the servicing department HoD can decline this request.', 403);
      }
      if (!['pending', 'replacement_requested'].includes(sar.status)) {
        return err(res, `Cannot decline request in '${sar.status}' status.`, 400);
      }

      const reason = String(req.body?.responseNote || req.body?.reason || '').trim();
      if (!reason) {
        return err(res, 'Please provide a reason for declining the staff allotment request.', 400);
      }

      run(`
        UPDATE staff_allotment_requests 
        SET status='declined', responded_by_hod_id=?, response_note=?, responded_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, req.user.id, reason, sar.id);

      audit(req.user.id, 'STAFF_REQUEST_DECLINED', 'staff_allotment_requests', sar.id, `Declined staff request: ${reason}`);

      res.json({ ok: true, message: 'Staff allotment request declined.' });
    } catch (e) {
      console.error('Decline staff request error:', e);
      res.status(500).json({ error: 'Failed to decline staff request.' });
    }
  });

  // POST /api/hod/staff-requests/:id/reassign (Servicing HoD reassigns staff mid-semester with ZERO data loss)
  app.post('/api/hod/staff-requests/:id/reassign', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const requestId = safeInt(req.params.id);
      const sar = requestId && q("SELECT id, offering_id, requesting_department_id, servicing_department_id, status, allocated_faculty_id FROM staff_allotment_requests WHERE id=?", requestId);
      if (!sar) return err(res, 'Staff allotment request not found.', 404);

      if (sar.servicing_department_id !== dept.id) {
        return err(res, 'Only the servicing department HoD can reassign staff for this request.', 403);
      }

      const facultyParam = safeInt(req.body?.facultyId || req.body?.staffId);
      if (!facultyParam) return err(res, 'Choose an eligible replacement faculty member.', 400);

      const newStaff = q(`
        SELECT sp.id, sp.user_id, sp.legal_name, sp.employee_no 
        FROM staff_profiles sp 
        WHERE sp.id=? AND sp.status='ACTIVE' AND sp.institution_id=1
      `, facultyParam) || q(`
        SELECT sp.id, sp.user_id, sp.legal_name, sp.employee_no 
        FROM staff_profiles sp 
        WHERE sp.user_id=? AND sp.status='ACTIVE' AND sp.institution_id=1
      `, facultyParam);
      if (!newStaff) return err(res, 'Replacement faculty member not found or inactive.', 404);

      const membership = q(`
        SELECT id FROM staff_department_memberships 
        WHERE staff_id=? AND department_id=? AND status='ACTIVE'
      `, newStaff.id, dept.id);
      if (!membership) {
        return err(res, 'Selected faculty does not belong to your servicing department.', 400);
      }

      const responseNote = String(req.body?.responseNote || '').trim();

      tx(() => {
        // 1. Relieve previous active faculty
        run("UPDATE faculty_assignments SET ends_on=date('now') WHERE subject_offering_id=? AND ends_on IS NULL", sar.offering_id);

        // 2. Assign new faculty without touching or resetting attendance or mark records
        run("INSERT INTO faculty_assignments(institution_id, subject_offering_id, staff_id, starts_on, assigned_by, is_lead) VALUES(1, ?, ?, date('now'), ?, 1)",
          sar.offering_id, newStaff.id, req.user.id);

        // 3. Update draft or submitted batch author to new faculty so they own subsequent additions
        run("UPDATE record_batches SET created_by_staff_id=?, status=CASE WHEN status='SUBMITTED_TO_TUTOR' THEN 'DRAFT' ELSE status END WHERE subject_offering_id=? AND status IN ('DRAFT', 'SUBMITTED_TO_TUTOR')",
          newStaff.id, sar.offering_id);

        // 4. Update request metadata
        run(`
          UPDATE staff_allotment_requests 
          SET status='allocated', allocated_faculty_id=?, responded_by_hod_id=?, response_note=COALESCE(?, response_note), updated_at=CURRENT_TIMESTAMP
          WHERE id=?
        `, newStaff.user_id, req.user.id, responseNote || null, sar.id);

        audit(req.user.id, 'STAFF_REQUEST_REASSIGNED', 'staff_allotment_requests', sar.id,
          `Mid-semester reassignment of offering ${sar.offering_id} to ${newStaff.legal_name} (${newStaff.employee_no}). All existing records preserved.`);
      });

      res.json({ ok: true, message: `Reassigned to ${newStaff.legal_name}. All existing attendance sessions and marks have been preserved.` });
    } catch (e) {
      console.error('Reassign staff request error:', e);
      res.status(500).json({ error: 'Failed to reassign staff request.' });
    }
  });

  // -------------------------------------------------------------
  // 4. CLASS TUTOR ASSIGNMENT
  // -------------------------------------------------------------
  app.get('/api/hod/tutor-assignment', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      // Ensure any unlinked batches for this department are synced to active class groups
      const unlinkedBatches = all("SELECT id FROM academic_batches WHERE department_id=? AND (current_class_group_id IS NULL OR current_class_group_id NOT IN (SELECT id FROM class_groups))", dept.id);
      for (const b of unlinkedBatches) {
        ensureClassGroupForBatch(db, b.id);
      }

      const classes = all(`SELECT 
        cg.id as class_group_id,
        COALESCE(cg.display_name, b.batch_name) as display_name,
        COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
        COALESCE(cg.section_code, b.section, 'A') as section_code,
        COALESCE(cg.tutor_progression_allowed, 0) as tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
        cta.id as assignment_id,
        cta.staff_id as tutor_staff_id,
        cta.starts_on as tutor_assigned_date,
        st.legal_name as tutor_name,
        st.employee_no as tutor_emp_no,
        st.designation as tutor_designation
        FROM academic_batches b
        JOIN class_groups cg ON (cg.id=b.current_class_group_id OR cg.academic_batch_id=b.id)
        LEFT JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
        LEFT JOIN staff_profiles st ON st.id=cta.staff_id
        WHERE b.department_id=? AND b.status='ACTIVE'
        UNION
        SELECT 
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
        LEFT JOIN academic_batches b ON (b.current_class_group_id=cg.id OR b.id=cg.academic_batch_id)
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
        LEFT JOIN staff_profiles st ON st.id=cta.staff_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY semester_no, display_name`, dept.id, dept.id, dept.id);

      // Eligible faculty: must be in this department or linked supporting departments
      // Flag if active HoD (so UI disables with badge)
      const eligibleFaculty = all(`SELECT 
        sp.id,
        sp.employee_no,
        sp.legal_name,
        sp.designation,
        d.code as home_dept_code,
        d.name as home_dept_name,
        CASE WHEN d.id <> ? THEN 1 ELSE 0 END as is_supporting_staff,
        CASE WHEN EXISTS (
          SELECT 1 FROM department_head_appointments dha WHERE dha.staff_id=sp.id AND dha.ends_on IS NULL
        ) OR EXISTS (
          SELECT 1 FROM departments d_hod WHERE d_hod.hod_user_id=sp.user_id AND d_hod.status='ACTIVE'
        ) THEN 1 ELSE 0 END as is_active_hod,
        (SELECT cg.display_name FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id WHERE cta.staff_id=sp.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as current_tutor_class
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id
        JOIN departments d ON d.id=sdm.department_id
        WHERE (
          sdm.department_id=? 
          OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
        ) AND sdm.status='ACTIVE' AND sp.status='ACTIVE'
        ORDER BY is_active_hod ASC, (sdm.department_id=?) DESC, sp.legal_name ASC`, dept.id, dept.id, dept.id, dept.id);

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
  app.post('/api/hod/tutors', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    const dep = roleDept(req.user.id);
    let classId = safeInt(req.body?.classGroupId);
    const batchId = safeInt(req.body?.academicBatchId || req.body?.batchId);
    if (!classId && batchId) {
      const bRow = q("SELECT current_class_group_id FROM academic_batches WHERE id=?", batchId);
      if (bRow?.current_class_group_id) {
        classId = bRow.current_class_group_id;
      }
    }
    const staff = safeInt(req.body?.staffId);

    if (!dep || !classId || !staff) return err(res, 'Choose a class and eligible tutor.');

    const group = classInDept(classId, dep);

    const person = q("SELECT id, user_id, legal_name, employee_no FROM staff_profiles WHERE id=? AND institution_id=1 AND status='ACTIVE'", staff);
    const membership = q(`
      SELECT sdm.id, sdm.department_id 
      FROM staff_department_memberships sdm 
      WHERE sdm.staff_id=? AND sdm.status='ACTIVE'
      AND (
        sdm.department_id=? 
        OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
      )
    `, staff, dep, dep);

    if (!group || !person || !membership) {
      return err(res, 'Class or staff member is outside your department scope. External servicing faculty cannot be assigned as Class Tutor.', 403);
    }

    // STRICT HoD ≠ Class Tutor RULE:
    // Check if the staff member is currently an active HoD anywhere
    const activeHodAppt = q("SELECT id FROM department_head_appointments WHERE staff_id=? AND ends_on IS NULL", staff);
    const activeDeptHod = q("SELECT id FROM departments WHERE hod_user_id=? AND status='ACTIVE'", person.user_id);
    const hasHodRole = q("SELECT id FROM user_roles WHERE user_id=? AND role_code='DEPARTMENT_HEAD' AND revoked_at IS NULL", person.user_id);

    if (activeHodAppt || activeDeptHod || hasHodRole) {
      return err(res, 'Department Head cannot be assigned as a Class Tutor. Institutional governance requires strict separation of Class Tutor and Department Head responsibilities.', 400);
    }

    try {
      tx(() => {
        // Find previous active tutor and cleanly close tenure + revoke role
        const prev = q("SELECT cta.id, cta.staff_id, cta.starts_on, sp.user_id FROM class_tutor_assignments cta JOIN staff_profiles sp ON sp.id=cta.staff_id WHERE cta.class_group_id=? AND cta.ends_on IS NULL", classId);
        if (prev) {
          run("UPDATE class_tutor_assignments SET ends_on=CASE WHEN starts_on > date('now') THEN starts_on ELSE date('now') END WHERE id=?", prev.id);
          run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='CLASS_TUTOR' AND class_group_id=? AND revoked_at IS NULL",
            now(), prev.user_id, classId);
        }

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

  // Revoke / Unassign Class Tutor from Batch
  app.post(['/api/hod/tutors/:classGroupId/revoke', '/api/hod/tutors/:classGroupId/unassign'], auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    const dep = roleDept(req.user.id);
    let classId = safeInt(req.params.classGroupId);
    if (!dep || !classId) return err(res, 'Valid class group ID is required.');

    const group = classInDept(classId, dep);

    if (!group) {
      return err(res, 'Class group is outside your department scope.', 403);
    }

    const prev = q("SELECT cta.id, cta.staff_id, cta.starts_on, sp.user_id, sp.legal_name FROM class_tutor_assignments cta JOIN staff_profiles sp ON sp.id=cta.staff_id WHERE cta.class_group_id=? AND cta.ends_on IS NULL", classId);
    if (!prev) {
      return err(res, 'No active Class Tutor assigned to this batch.', 404);
    }

    tx(() => {
      run("UPDATE class_tutor_assignments SET ends_on=CASE WHEN starts_on > date('now') THEN starts_on ELSE date('now') END WHERE id=?", prev.id);
      run("UPDATE user_roles SET revoked_at=? WHERE user_id=? AND role_code='CLASS_TUTOR' AND class_group_id=? AND revoked_at IS NULL", now(), prev.user_id, classId);
      audit(req.user.id, 'CLASS_TUTOR_REVOKED', 'class_group', classId, `Revoked ${prev.legal_name} as Class Tutor for ${group.display_name}`);
    });

    res.json({ ok: true, classGroupId: classId, previousStaffId: prev.staff_id, name: prev.legal_name });
  });

  // -------------------------------------------------------------
  // 5. APPROVALS INBOX (CLASS PACKAGE APPROVAL & FINAL LOCKING)
  // -------------------------------------------------------------
  app.get('/api/hod/approvals', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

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

  app.get('/api/hod/packages/:id', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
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

          const internalMarks = all(`SELECT 
            sim.*,
            sp.register_number, sp.legal_name
            FROM student_internal_marks sim
            JOIN semester_enrollments se ON se.id=sim.semester_enrollment_id
            JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
            JOIN student_profiles sp ON sp.id=spe.student_id
            WHERE sim.record_batch_id=?
            ORDER BY sp.register_number`, item.batch_id);
          item.internalMarks = internalMarks;
        }
      }

      res.json({ package: pkg, items });
    } catch (e) {
      console.error('Package inspection error:', e);
      res.status(500).json({ error: 'Failed to inspect package details.' });
    }
  });

  app.post('/api/hod/packages/:id/approve', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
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

  app.post('/api/hod/packages/:id/return', auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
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
  app.get('/api/hod/progression', auth, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
    try {
      const dept = getHodDept(req.user.id);
      if (!dept) return err(res, 'No assigned department found.', 403);

      const classes = all(`SELECT 
        cg.id as class_group_id,
        cg.display_name,
        COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
        COALESCE(cg.section_code, b.section, 'A') as section_code,
        cg.tutor_progression_allowed,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as active_students,
        (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='COMPLETED') as completed_students,
        (SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now') LIMIT 1) as tutor_name
        FROM class_groups cg
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY COALESCE(sem.semester_no, b.current_semester, 1), cg.display_name`, dept.id, dept.id);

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
      const targetClasses = all(`SELECT cg.id, cg.display_name,
        COALESCE(sem.semester_no, b.current_semester, 1) as semester_no
        FROM class_groups cg
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        WHERE (p.department_id=? OR b.department_id=?) AND cg.status='ACTIVE'
        ORDER BY COALESCE(sem.semester_no, b.current_semester, 1), cg.display_name`, dept.id, dept.id);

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

  app.post(['/api/hod/classes/:id/progression-permission', '/api/hod/classes/:id/progression-toggle'], auth, csrf, requireRole('DEPARTMENT_HEAD'), requireBranchHod, (req, res) => {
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
      if (!staff) return res.json({ offerings: [], batches: [], staff: null });

      const offerings = all(`SELECT 
        so.id as offering_id,
        so.class_group_id,
        cg.display_name as class_name,
        sem.semester_no,
        ay.code as academic_year,
        ac.id as cohort_id,
        ac.cohort_code,
        ac.label as cohort_label,
        csr.status as semester_record_status,
        COALESCE(csr.term_type, CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END) as term_type,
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
        LEFT JOIN academic_years ay ON ay.id=cg.academic_year_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN admission_cohorts ac ON ac.id=b.cohort_id
        LEFT JOIN cohort_semester_records csr ON csr.id=cg.cohort_semester_record_id
        WHERE fa.staff_id=? AND fa.ends_on IS NULL AND so.status='ACTIVE'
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

    const startPeriod = Number(req.body?.startPeriod || period || 1);
    const hoursFromMinutes = Math.round(minutes / 60);
    const endPeriod = Number(req.body?.endPeriod || (req.body?.startPeriod ? startPeriod : Math.max(startPeriod, startPeriod + hoursFromMinutes - 1)));
    const hoursConducted = endPeriod - startPeriod + 1;
    const actualMinutes = hoursConducted * 60;

    // Strict Double-Booking check
    const existingSessions = all(`
      SELECT ats.id, ats.start_period, ats.end_period, ats.period_no, s.code as subject_code
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD' 
        AND rb.status NOT IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD')`, offering.class_group_id, date);

    for (const s of existingSessions) {
      const sStart = s.start_period || s.period_no;
      const sEnd = s.end_period || s.period_no;
      if (Math.max(startPeriod, sStart) <= Math.min(endPeriod, sEnd)) {
        const conflictP = Math.max(startPeriod, sStart);
        return err(res, `Period ${conflictP} is already logged by ${s.subject_code} on ${date}.`, 409);
      }
    }

    // Faculty double-booking check across all classes
    const facultyConflictSessions = all(`
      SELECT ats.id, ats.start_period, ats.end_period, ats.period_no, s.code as subject_code, cg.display_name as class_name
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN class_groups cg ON cg.id=ats.class_group_id
      WHERE (rb.created_by_staff_id=? OR EXISTS (SELECT 1 FROM faculty_assignments fa WHERE fa.subject_offering_id=so.id AND fa.staff_id=? AND fa.ends_on IS NULL))
        AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD')
    `, staff, staff, date);

    for (const s of facultyConflictSessions) {
      const sStart = s.start_period || s.period_no;
      const sEnd = s.end_period || s.period_no;
      if (Math.max(startPeriod, sStart) <= Math.min(endPeriod, sEnd)) {
        const conflictP = Math.max(startPeriod, sStart);
        return err(res, `Faculty double-booking conflict: You are already logged teaching ${s.subject_code} (${s.class_name}) during Period ${conflictP} on ${date}. Simultaneous class sessions are prohibited.`, 409);
      }
    }

    // 6-hour daily instruction ceiling check across all sessions for this class on this date
    const policy = q("SELECT max_daily_instruction_minutes FROM attendance_policy_versions WHERE institution_id=1 AND status='PUBLISHED' ORDER BY id DESC LIMIT 1")?.max_daily_instruction_minutes || 360;
    const existingMinutes = q(`SELECT COALESCE(SUM(ats.duration_minutes),0) n
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD' 
        AND rb.status NOT IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD')`, offering.class_group_id, date).n;

    const reqMinutes = Math.max(minutes, actualMinutes);
    if (existingMinutes + reqMinutes > policy) {
      return err(res, `Daily instruction limit of ${policy} minutes (6 hours) would be exceeded on ${date} (currently ${existingMinutes} minutes recorded).`, 400);
    }

    try {
      const batchId = tx(() => {
        const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'ATTENDANCE\'', offeringId)).n;
        const b = run('INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'ATTENDANCE\',?,\'DRAFT\',?)',
          offeringId, offering.class_group_id, rev, staff);
        const batch = Number(b.lastInsertRowid);

        const periodSlots = Array.from({ length: hoursConducted }, (_, i) => startPeriod + i);
        const s = run('INSERT INTO attendance_sessions(institution_id,record_batch_id,class_group_id,session_date,period_no,start_period,end_period,period_slots,duration_minutes) VALUES(1,?,?,?,?,?,?,?,?)',
          batch, offering.class_group_id, date, startPeriod, startPeriod, endPeriod, JSON.stringify(periodSlots), actualMinutes);
        const session = Number(s.lastInsertRowid);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          if (!enrollment || !q("SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=? AND status='ACTIVE'", enrollment, offering.class_group_id)) {
            throw new Error('One or more students are not enrolled in this class.');
          }
          let tickedPeriods = [];
          if (Array.isArray(e.periods)) {
            tickedPeriods = e.periods.map(Number).filter(p => p >= startPeriod && p <= endPeriod);
          } else if (e.status) {
            if (['PRESENT', 'LATE'].includes(e.status)) tickedPeriods = periodSlots;
          }
          const attendedHours = tickedPeriods.length;
          const finalStatus = attendedHours > 0 ? 'PRESENT' : 'ABSENT';

          run('INSERT INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,period_mask,attended_hours,updated_by) VALUES(1,?,?,?,?,?,?,?)',
            session, offering.class_group_id, enrollment, finalStatus, JSON.stringify(tickedPeriods), attendedHours, req.user.id);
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

      // Outgoing service classes for workload visibility
      const outgoingServiceClasses = all(`SELECT 
        st.id as staff_id,
        st.legal_name,
        st.employee_no,
        s.code as subject_code,
        s.title as subject_title,
        cg.display_name as class_name,
        sem.semester_no,
        target_d.code as target_dept_code,
        target_d.name as target_dept_name
        FROM staff_profiles st
        JOIN staff_department_memberships sdm ON sdm.staff_id=st.id
        JOIN faculty_assignments fa ON fa.staff_id=st.id AND fa.ends_on IS NULL AND fa.starts_on<=date('now')
        JOIN subject_offerings so ON so.id=fa.subject_offering_id AND so.status='ACTIVE'
        JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        JOIN semesters sem ON sem.id=cg.semester_id
        JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        LEFT JOIN schemes sc ON sc.id=sv.scheme_id
        LEFT JOIN programs p ON p.id=sc.program_id
        JOIN departments target_d ON target_d.id=COALESCE(b.department_id, p.department_id)
        WHERE sdm.department_id=? AND sdm.status='ACTIVE' AND st.status='ACTIVE'
          AND target_d.id != ?
        ORDER BY st.legal_name, target_d.code, s.code`, dept.id, dept.id);

      // Students from this department enrolled in external Minor tracks
      const rawMinorStudents = all(`
        SELECT me.id as enrollment_id, me.current_minor_semester, me.status, me.stopped_at_semester,
               mt.id as track_id, mt.title as track_title, mt.track_code, mt.start_semester, mt.end_semester,
               off_d.code as offering_dept_code, off_d.name as offering_dept_name,
               home_d.code as home_dept_code,
               sem.semester_no as branch_semester,
               sp.register_number, sp.legal_name
        FROM minor_enrollments me
        JOIN minor_tracks mt ON mt.id=me.track_id
        JOIN departments off_d ON off_d.id=mt.offering_department_id
        JOIN student_profiles sp ON sp.id=me.student_id
        JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
        JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
        LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
        JOIN programs p ON p.id=spe.program_id
        JOIN departments home_d ON home_d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
        WHERE COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)=?
        ORDER BY mt.title ASC, sp.register_number ASC
      `, dept.id);

      const minorStudents = rawMinorStudents.map(msRow => {
        const curSub = q('SELECT id FROM minor_subjects WHERE track_id=? AND semester=?', msRow.track_id, msRow.current_minor_semester);
        let extraHours = 0;
        let conductedHours = 0;
        let attendancePct = 100;
        let totalMark = null;
        if (curSub) {
          conductedHours = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', curSub.id))?.n || 0;
          extraHours = (q(`
            SELECT COALESCE(SUM(mas.hours_count), 0) as n
            FROM minor_attendance_entries mae
            JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
            WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
          `, msRow.enrollment_id, curSub.id))?.n || 0;
          attendancePct = conductedHours > 0 ? Math.round((extraHours / conductedHours) * 1000) / 10 : 100;
          const m = q('SELECT total_internal FROM minor_internal_marks WHERE minor_subject_id=? AND enrollment_id=?', curSub.id, msRow.enrollment_id);
          totalMark = m ? m.total_internal : null;
        }
        const examGateStatus = msRow.status === 'completed'
          ? 'Completed'
          : msRow.status === 'stopped_failed'
            ? `Stopped (S${msRow.stopped_at_semester || msRow.current_minor_semester})`
            : (attendancePct >= 75 ? 'Permitted' : 'Attendance Shortage');
        return {
          ...msRow,
          minor_semester: msRow.current_minor_semester,
          extra_hours: extraHours,
          conducted_hours: conductedHours,
          attendance_pct: attendancePct,
          total_mark: totalMark,
          exam_gate_status: examGateStatus
        };
      });

      res.json({
        department: dept,
        isGeneral,
        workload,
        attendanceTrends,
        marksReport,
        progressionTracker,
        outgoingServiceClasses,
        minorStudents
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
          staff_id: staff?.id,
          id: staff?.id,
          name: staff?.legal_name || req.user.display_name,
          legalName: staff?.legal_name || req.user.display_name,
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
