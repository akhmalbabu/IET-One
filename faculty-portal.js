// IET One — Unified Faculty Portal REST API & Business Logic Layer
// Handles My Teaching (all faculty & General Dept faculty) and My Class (strictly HoD-assigned Class Tutors)
const cryptoUtils = require('./crypto-utils');
const { COLLEGE_PERIODS, getPeriodRangeLabel } = require('./timetable-constants');
const {
  getNowIst,
  getIstInfo,
  isDateInClosedMonth,
  isDateInCurrentMonth,
  isDateInFuture,
  getMonthlyWindowInfo,
  expireStaleUnlockRequests,
  computeSessionLockState
} = require('./lib/attendance-lock');

module.exports = function attachFacultyPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, staffId, passwordHash, now, crypto, isProd } = ctx;
  const encryptField = ctx.encryptField || cryptoUtils.encryptField;
  const decryptField = ctx.decryptField || cryptoUtils.decryptField;
  const hashLookup = ctx.hashLookup || cryptoUtils.hashLookup;
  const cohortLifecycle = require('./lib/cohort-lifecycle');

  // Centralized Archive Guard for all Teaching write endpoints
  app.use('/api/faculty/teaching/:offeringId', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    return auth(req, res, () => csrf(req, res, () => {
      try {
        cohortLifecycle.assertOfferingMutable(db, safeInt(req.params.offeringId));
        next();
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }
    }));
  });

  app.use('/api/faculty/attendance-sessions/:sessionId', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    return auth(req, res, () => csrf(req, res, () => {
      try {
        const s = q('SELECT rb.subject_offering_id FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE ats.id=?', safeInt(req.params.sessionId));
        if (s?.subject_offering_id) cohortLifecycle.assertOfferingMutable(db, s.subject_offering_id);
        next();
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }
    }));
  });

  // Helper: check if a user is regular faculty, tutor, or General Dept faculty
  function getStaff(userId) {
    return q(`SELECT sp.id, sp.legal_name, sp.employee_no, sp.designation, sp.status,
              d.id as department_id, d.name as department_name, d.code as department_code, d.is_general
              FROM staff_profiles sp
              LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
              LEFT JOIN departments d ON d.id=sdm.department_id
              WHERE sp.user_id=? AND sp.status='ACTIVE'`, userId);
  }

  // Helper: get active Class Tutor assignment for staff
  function getActiveTutorClass(staffIdVal) {
    if (!staffIdVal) return null;
    return q(`SELECT cta.id as assignment_id, cta.class_group_id, cg.display_name as class_name,
              cg.section_code, COALESCE(sem.semester_no, b.current_semester, 1) as semester_no,
              COALESCE(p.code, 'BTECH-' || d.code) as program_code,
              COALESCE(p.name, d.name || ' B.Tech') as program_name,
              d.code as department_code, d.name as department_name,
              cg.tutor_progression_allowed, ay.code as academic_year,
              cg.academic_batch_id, cg.batch_code, cg.admission_academic_year,
              ac.id as cohort_id, ac.cohort_code, ac.label as cohort_label,
              csr.status as semester_record_status,
              COALESCE(csr.term_type, CASE WHEN COALESCE(sem.semester_no, b.current_semester, 1) % 2 = 1 THEN 'ODD' ELSE 'EVEN' END) as term_type,
              (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
              (SELECT status FROM class_packages cp WHERE cp.class_group_id=cg.id ORDER BY cp.revision_no DESC LIMIT 1) as package_status
              FROM class_tutor_assignments cta
              JOIN class_groups cg ON cg.id=cta.class_group_id
              LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
              LEFT JOIN admission_cohorts ac ON ac.id=b.cohort_id
              LEFT JOIN cohort_semester_records csr ON csr.id=cg.cohort_semester_record_id
              LEFT JOIN semesters sem ON sem.id=cg.semester_id
              LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
              LEFT JOIN schemes sc ON sc.id=sv.scheme_id
              LEFT JOIN programs p ON p.id=sc.program_id
              LEFT JOIN departments d ON d.id=COALESCE(p.department_id, b.department_id)
              LEFT JOIN academic_years ay ON ay.id=cg.academic_year_id
              WHERE cta.staff_id=? AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
              LIMIT 1`, staffIdVal);
  }

  // Helper: verify subject offering is actively assigned to this staff member
  function verifyAssignedOffering(staffIdVal, offeringId) {
    if (!staffIdVal || !offeringId) return null;
    return q(`SELECT so.id as offering_id, so.class_group_id, so.scheme_subject_id, so.semester_id,
              cg.display_name as class_name, sem.semester_no, s.id as subject_id, s.code as subject_code,
              s.title as subject_title, s.internal_max_marks, s.end_sem_max_marks, s.credits,
              s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours,
              p.code as program_code, d.code as department_code, d.name as department_name,
              ay.code as academic_year,
              ac.id as cohort_id, ac.cohort_code, ac.label as cohort_label,
              csr.status as semester_record_status,
              COALESCE(csr.term_type, CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END) as term_type,
              so.servicing_department_id, s.syllabus_kind, s.syllabus_json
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
              LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
              LEFT JOIN schemes sc ON sc.id=sv.scheme_id
              LEFT JOIN programs p ON p.id=sc.program_id
              LEFT JOIN departments d ON d.id=COALESCE(b.department_id, p.department_id)
              WHERE fa.staff_id=? AND fa.subject_offering_id=? AND fa.ends_on IS NULL
                AND (fa.starts_on IS NULL OR fa.starts_on<=date('now')) AND so.status='ACTIVE'`, staffIdVal, offeringId);
  }

  // Helper: check if offering is a Laboratory subject
  function isLabOffering(offering) {
    if (!offering) return false;
    const cat = String(offering.category || '').toUpperCase();
    if (cat === 'LAB') return true;
    const p = Number(offering.practical_hours || 0);
    const l = Number(offering.lecture_hours || 0);
    if (p > 0 && l === 0) return true;
    const title = String(offering.subject_title || '');
    if (/\b(lab|laboratory|practical|workshop)\b/i.test(title)) return true;
    return false;
  }

  // Helper: 5-mark regularity from attendance percentage
  function regularityFromAttendanceRate(rate) {
    const r = Number(rate) || 0;
    if (r >= 90) return 5;
    if (r >= 85) return 4;
    if (r >= 80) return 3;
    if (r >= 75) return 2;
    return 0;
  }

  // Helper: exact 50-mark calculation for Theory subjects
  function computeTheoryInternal(a1, a2, s1, s2, s3, regularity) {
    const mA1 = (a1 !== null && a1 !== undefined && Number.isFinite(Number(a1))) ? Math.max(0, Math.min(15, Number(a1))) : 0;
    const mA2 = (a2 !== null && a2 !== undefined && Number.isFinite(Number(a2))) ? Math.max(0, Math.min(15, Number(a2))) : 0;
    const finalAssignment = Math.round(((mA1 + mA2) / 2) * 10) / 10;

    const mS1 = (s1 !== null && s1 !== undefined && Number.isFinite(Number(s1))) ? Math.max(0, Math.min(30, Number(s1))) : 0;
    const mS2 = (s2 !== null && s2 !== undefined && Number.isFinite(Number(s2))) ? Math.max(0, Math.min(30, Number(s2))) : 0;
    const mS3 = (s3 !== null && s3 !== undefined && Number.isFinite(Number(s3))) ? Math.max(0, Math.min(30, Number(s3))) : 0;
    const seriesList = [mS1, mS2, mS3].sort((a, b) => b - a);
    const bestSeries = [seriesList[0], seriesList[1]];
    const finalSeries = Math.round(((bestSeries[0] + bestSeries[1]) / 2) * 10) / 10;

    const reg = (regularity !== null && regularity !== undefined && Number.isFinite(Number(regularity))) ? Math.max(0, Math.min(5, Number(regularity))) : 0;
    const totalInternal = Math.min(50, Math.round((finalAssignment + finalSeries + reg) * 10) / 10);

    return {
      assignment1: mA1,
      assignment2: mA2,
      finalAssignment,
      series1: mS1,
      series2: mS2,
      series3: mS3,
      bestSeries,
      finalSeries,
      regularityMark: reg,
      totalInternal
    };
  }

  // Helper: exact 50-mark calculation for Laboratory subjects
  function computeLabInternal(practicalRecordViva, internalExam, regularity, remarks = '') {
    const mPractical = (practicalRecordViva !== null && practicalRecordViva !== undefined && Number.isFinite(Number(practicalRecordViva))) ? Math.max(0, Math.min(30, Number(practicalRecordViva))) : 0;
    const mExam = (internalExam !== null && internalExam !== undefined && Number.isFinite(Number(internalExam))) ? Math.max(0, Math.min(15, Number(internalExam))) : 0;
    const reg = (regularity !== null && regularity !== undefined && Number.isFinite(Number(regularity))) ? Math.max(0, Math.min(5, Number(regularity))) : 0;
    const totalInternal = Math.min(50, Math.round((mPractical + mExam + reg) * 10) / 10);

    return {
      practicalRecordViva: mPractical,
      internalExam: mExam,
      regularityMark: reg,
      remarks: remarks || '',
      totalInternal
    };
  }

  // Helper: Ensure default subject_assessment_items and assessment_components exist
  function ensureDefaultAssessmentItems(offering) {
    if (!offering) return;
    const isLab = isLabOffering(offering);

    if (isLab) {
      run(`INSERT OR IGNORE INTO subject_assessment_items(institution_id, subject_offering_id, item_type, slot_number, title, max_marks)
           VALUES
           (1, ?, 'LAB_PRACTICAL', 1, 'Laboratory Practical, Record & Viva Voce', 30.0),
           (1, ?, 'LAB_INTERNAL_EXAM', 1, 'Lab Internal Examination', 15.0)`,
           offering.offering_id, offering.offering_id);

      run(`INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
           VALUES
           (1, ?, 'LAB-PRACTICAL', 'Laboratory Practical, Record & Viva Voce', 'LAB_PRACTICAL', 30, 0.6, 1),
           (1, ?, 'LAB-INTERNAL-EXAM', 'Lab Internal Examination', 'LAB_INTERNAL_EXAM', 15, 0.3, 2),
           (1, ?, 'LAB-REGULARITY', 'Regularity in Lab', 'REGULARITY', 5, 0.1, 3)`,
           offering.scheme_subject_id, offering.scheme_subject_id, offering.scheme_subject_id);
    } else {
      run(`INSERT OR IGNORE INTO subject_assessment_items(institution_id, subject_offering_id, item_type, slot_number, title, max_marks)
           VALUES
           (1, ?, 'ASSIGNMENT', 1, 'Assignment 1', 15.0),
           (1, ?, 'ASSIGNMENT', 2, 'Assignment 2', 15.0),
           (1, ?, 'SERIES_EXAM', 1, 'Series Examination 1', 30.0),
           (1, ?, 'SERIES_EXAM', 2, 'Series Examination 2', 30.0),
           (1, ?, 'SERIES_EXAM', 3, 'Series Examination 3', 30.0)`,
           offering.offering_id, offering.offering_id, offering.offering_id, offering.offering_id, offering.offering_id);

      const existingAssign = all(`SELECT id, code FROM assessment_components WHERE scheme_subject_id=? AND kind='ASSIGNMENT'`, offering.scheme_subject_id);
      if (existingAssign.length < 2) {
        if (!existingAssign.some(c => c.code === 'ASSIGN-1')) {
          run(`INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
               VALUES (1, ?, 'ASSIGN-1', 'Assignment 1', 'ASSIGNMENT', 15, 0.15, 1)`, offering.scheme_subject_id);
        }
        if (!existingAssign.some(c => c.code === 'ASSIGN-2')) {
          run(`INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
               VALUES (1, ?, 'ASSIGN-2', 'Assignment 2', 'ASSIGNMENT', 15, 0.15, 2)`, offering.scheme_subject_id);
        }
      }
      const existingSeries = all(`SELECT id FROM assessment_components WHERE scheme_subject_id=? AND kind='SERIES_EXAM'`, offering.scheme_subject_id);
      if (existingSeries.length < 3) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
             VALUES
             (1, ?, 'SERIES-1', 'Series Examination 1', 'SERIES_EXAM', 30, 0.3, 3),
             (1, ?, 'SERIES-2', 'Series Examination 2', 'SERIES_EXAM', 30, 0.3, 4),
             (1, ?, 'SERIES-3', 'Series Examination 3', 'SERIES_EXAM', 30, 0.3, 5)`,
             offering.scheme_subject_id, offering.scheme_subject_id, offering.scheme_subject_id);
      }
      run(`INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
           VALUES (1, ?, 'REGULARITY', 'Regularity in Class', 'REGULARITY', 5, 0.1, 6)`,
           offering.scheme_subject_id);
    }
  }

  // Helper: Synchronize student_internal_marks row and mark_entries
  function syncInternalMarksRecord(batchId, offering, enrollmentId, userId, fields = {}) {
    const isLab = isLabOffering(offering);
    const existing = q(`
      SELECT * FROM student_internal_marks
      WHERE record_batch_id=? AND semester_enrollment_id=?
    `, batchId, enrollmentId) || q(`
      SELECT * FROM student_internal_marks
      WHERE subject_offering_id=? AND semester_enrollment_id=?
      ORDER BY id DESC LIMIT 1
    `, offering.offering_id, enrollmentId);

    const merged = {
      is_lab: isLab ? 1 : 0,
      assignment_1: fields.assignment_1 !== undefined ? fields.assignment_1 : (existing?.assignment_1 ?? null),
      assignment_2: fields.assignment_2 !== undefined ? fields.assignment_2 : (existing?.assignment_2 ?? null),
      series_1: fields.series_1 !== undefined ? fields.series_1 : (existing?.series_1 ?? null),
      series_2: fields.series_2 !== undefined ? fields.series_2 : (existing?.series_2 ?? null),
      series_3: fields.series_3 !== undefined ? fields.series_3 : (existing?.series_3 ?? null),
      regularity_mark: fields.regularity_mark !== undefined ? fields.regularity_mark : (existing?.regularity_mark ?? null),
      lab_practical_record_viva: fields.lab_practical_record_viva !== undefined ? fields.lab_practical_record_viva : (existing?.lab_practical_record_viva ?? null),
      lab_internal_exam: fields.lab_internal_exam !== undefined ? fields.lab_internal_exam : (existing?.lab_internal_exam ?? null),
      lab_regularity: fields.lab_regularity !== undefined ? fields.lab_regularity : (existing?.lab_regularity ?? null),
      lab_remarks: fields.lab_remarks !== undefined ? fields.lab_remarks : (existing?.lab_remarks || null),
    };

    let finalAssignment = null;
    let finalSeries = null;
    let totalInternal = 0;

    if (isLab) {
      const calc = computeLabInternal(
        merged.lab_practical_record_viva,
        merged.lab_internal_exam,
        merged.lab_regularity,
        merged.lab_remarks
      );
      totalInternal = calc.totalInternal;
    } else {
      const calc = computeTheoryInternal(
        merged.assignment_1,
        merged.assignment_2,
        merged.series_1,
        merged.series_2,
        merged.series_3,
        merged.regularity_mark
      );
      finalAssignment = calc.finalAssignment;
      finalSeries = calc.finalSeries;
      totalInternal = calc.totalInternal;
    }

    run(`
      INSERT INTO student_internal_marks(
        institution_id, record_batch_id, subject_offering_id, semester_enrollment_id,
        is_lab, assignment_1, assignment_2, series_1, series_2, series_3,
        regularity_mark, final_assignment, final_series,
        lab_practical_record_viva, lab_internal_exam, lab_regularity, lab_remarks,
        total_internal, updated_by, updated_at
      ) VALUES (
        1, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, CURRENT_TIMESTAMP
      )
      ON CONFLICT(record_batch_id, semester_enrollment_id)
      DO UPDATE SET
        is_lab=excluded.is_lab,
        assignment_1=excluded.assignment_1,
        assignment_2=excluded.assignment_2,
        series_1=excluded.series_1,
        series_2=excluded.series_2,
        series_3=excluded.series_3,
        regularity_mark=excluded.regularity_mark,
        final_assignment=excluded.final_assignment,
        final_series=excluded.final_series,
        lab_practical_record_viva=excluded.lab_practical_record_viva,
        lab_internal_exam=excluded.lab_internal_exam,
        lab_regularity=excluded.lab_regularity,
        lab_remarks=excluded.lab_remarks,
        total_internal=excluded.total_internal,
        updated_by=excluded.updated_by,
        updated_at=CURRENT_TIMESTAMP
    `, batchId, offering.offering_id, enrollmentId,
       merged.is_lab, merged.assignment_1, merged.assignment_2, merged.series_1, merged.series_2, merged.series_3,
       merged.regularity_mark, finalAssignment, finalSeries,
       merged.lab_practical_record_viva, merged.lab_internal_exam, merged.lab_regularity, merged.lab_remarks,
       totalInternal, userId);

    return { finalAssignment, finalSeries, totalInternal, merged };
  }

  // Middleware: Require Class Tutor role or active Class Tutor assignment
  function requireClassTutor(req, res, next) {
    const staff = staffId(req.user.id);
    if (!staff) return err(res, 'Staff profile required.', 403);
    const tutorClass = getActiveTutorClass(staff);
    if (!tutorClass) {
      return err(res, 'Access forbidden: you are not assigned as an active Class Tutor for any class.', 403);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      try {
        require('./lib/cohort-lifecycle').assertClassGroupMutable(db, tutorClass.class_group_id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }
    }
    req.tutorClass = tutorClass;
    next();
  }

  // Middleware: Require faculty member
  function requireFaculty(req, res, next) {
    const staff = staffId(req.user.id);
    if (!staff) return err(res, 'Faculty credentials required.', 403);
    req.facultyStaffId = staff;
    next();
  }

  // --------------------------------------------------------------------------
  // 1. WORKSPACE ENDPOINT
  // --------------------------------------------------------------------------
  app.get('/api/faculty/workspace', auth, requireFaculty, (req, res) => {
    const staff = getStaff(req.user.id);
    if (!staff) return err(res, 'Active staff profile not found.', 404);

    const tutorClass = getActiveTutorClass(staff.id);
    const isClassTutor = !!tutorClass;

    // Assigned subjects
    const offerings = all(`
      SELECT so.id as offering_id, so.class_group_id, cg.display_name as class_name,
             s.id as subject_id, s.code as subject_code, s.title as subject_title,
             s.internal_max_marks, s.end_sem_max_marks, s.credits, sem.semester_no, p.code as program_code,
             (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as latest_batch_status,
             (SELECT return_reason FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.status IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD') ORDER BY rb.id DESC LIMIT 1) as return_reason,
             (SELECT COUNT(*) FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE rb.subject_offering_id=so.id AND ats.session_status='HELD') as session_count
      FROM faculty_assignments fa
      JOIN subject_offerings so ON so.id=fa.subject_offering_id
      JOIN class_groups cg ON cg.id=so.class_group_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN semesters sem ON sem.id=so.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now') AND so.status='ACTIVE'
      ORDER BY sem.semester_no, s.code
    `, staff.id);

    // Recent batches
    const batches = all(`
      SELECT rb.id, rb.record_kind, rb.status, rb.revision_no, rb.return_reason, rb.submitted_at, rb.created_at,
             s.title as subject_title, s.code as subject_code, cg.display_name as class_name
      FROM record_batches rb
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN class_groups cg ON cg.id=rb.class_group_id
      WHERE rb.created_by_staff_id=?
      ORDER BY rb.id DESC LIMIT 20
    `, staff.id);

    res.json({
      facultyProfile: staff,
      isClassTutor,
      tutorClass: tutorClass || null,
      offerings,
      batches,
      stats: {
        totalSubjects: offerings.length,
        totalSessions: offerings.reduce((acc, o) => acc + (o.session_count || 0), 0),
        pendingBatches: batches.filter(b => b.status === 'SUBMITTED_TO_TUTOR').length,
        returnedBatches: batches.filter(b => ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(b.status)).length
      }
    });
  });

  // --------------------------------------------------------------------------
  // 2. MY TEACHING ENDPOINTS
  // --------------------------------------------------------------------------

  // List assigned subjects
  app.get('/api/faculty/teaching/subjects', auth, requireFaculty, (req, res) => {
    const staff = req.facultyStaffId;
    const subjects = all(`
      SELECT so.id as offering_id, so.class_group_id, cg.display_name as class_name,
             s.id as subject_id, s.code as subject_code, s.title as subject_title,
             s.internal_max_marks, s.end_sem_max_marks, s.credits, s.category,
             s.lecture_hours, s.tutorial_hours, s.practical_hours, s.syllabus_kind,
             sem.semester_no, p.code as program_code,
             d.code as department_code, d.name as department_name,
             ay.code as academic_year,
             ac.id as cohort_id, ac.cohort_code, ac.label as cohort_label,
             csr.status as semester_record_status,
             COALESCE(csr.term_type, CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END) as term_type,
             so.servicing_department_id,
             serv_d.code as servicing_department_code,
             CASE WHEN so.servicing_department_id IS NOT NULL AND so.servicing_department_id <> COALESCE(b.department_id, p.department_id) THEN 1 ELSE 0 END as is_service_class,
             (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as latest_batch_status,
             (SELECT return_reason FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.status IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD') ORDER BY rb.id DESC LIMIT 1) as return_reason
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
      LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      LEFT JOIN schemes sc ON sc.id=sv.scheme_id
      LEFT JOIN programs p ON p.id=sc.program_id
      LEFT JOIN departments d ON d.id=COALESCE(b.department_id, p.department_id)
      LEFT JOIN departments serv_d ON serv_d.id=so.servicing_department_id
      WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now') AND so.status='ACTIVE'
      ORDER BY sem.semester_no, s.code
    `, staff);

    // Also include assigned Minor subjects
    const minorSubjects = all(`
      SELECT ms.id as minor_subject_id, ms.id as offering_id, ms.semester, ms.subject_code, ms.title as subject_title,
             ms.credits, ms.subject_type, ms.syllabus as syllabus_json,
             mt.id as track_id, mt.title as track_title, mt.track_code, mt.start_semester, mt.end_semester,
             mt.weekly_max_hours,
             d.code as department_code, d.name as department_name,
             1 as is_minor,
             (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.current_minor_semester=ms.semester AND me.status='active') as student_count,
             (SELECT status FROM minor_submissions msub WHERE msub.minor_subject_id=ms.id ORDER BY msub.id DESC LIMIT 1) as latest_batch_status
      FROM minor_subjects ms
      JOIN minor_tracks mt ON mt.id=ms.track_id
      JOIN departments d ON d.id=mt.offering_department_id
      WHERE (ms.faculty_id=? OR ms.faculty_id IN (SELECT user_id FROM staff_profiles WHERE id=?))
      ORDER BY mt.title, ms.semester
    `, req.user.id, staff);

    const minorItems = minorSubjects.map(m => ({
      ...m,
      offering_id: `minor_${m.minor_subject_id}`,
      offering_dept_code: m.department_code,
      range_label: `S${m.start_semester}–S${m.end_semester}`,
      is_minor: 1,
      class_name: `${m.track_title} (Minor · S${m.semester})`,
      display_name: `${m.track_title} (Minor · S${m.semester})`,
      category: m.subject_type === 'lab' ? 'LAB' : m.subject_type === 'project' ? 'PROJECT' : 'THEORY'
    }));

    res.json({ items: [...subjects, ...minorItems] });
  });

  // Get syllabus preview
  app.get('/api/faculty/teaching/:offeringId/syllabus', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    let parsedSyllabus = null;
    if (offering.syllabus_json) {
      try { parsedSyllabus = JSON.parse(offering.syllabus_json); } catch {}
    }
    res.json({
      offeringId: offering.offering_id,
      subjectCode: offering.subject_code,
      subjectTitle: offering.subject_title,
      credits: offering.credits,
      internalMaxMarks: offering.internal_max_marks,
      endSemMaxMarks: offering.end_sem_max_marks,
      syllabusKind: offering.syllabus_kind,
      syllabus: parsedSyllabus
    });
  });

  // Helper: Strict Double-Booking Prevention for College Timetable Periods
  function checkPeriodDoubleBooking(classGroupId, sessionDate, startPeriod, endPeriod, excludeSessionId = null) {
    let query = `
      SELECT ats.id, ats.start_period, ats.end_period, ats.period_no, ats.period_slots, s.code as subject_code
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
    `;
    const params = [classGroupId, sessionDate];
    if (excludeSessionId) {
      query += ' AND ats.id<>?';
      params.push(excludeSessionId);
    }
    const existingSessions = all(query, ...params);

    for (const s of existingSessions) {
      const sStart = s.start_period || s.period_no;
      const sEnd = s.end_period || s.period_no;
      if (Math.max(startPeriod, sStart) <= Math.min(endPeriod, sEnd)) {
        const conflictPeriod = Math.max(startPeriod, sStart);
        const slot = COLLEGE_PERIODS.find(p => p.period === conflictPeriod) || { label: `Period ${conflictPeriod}` };
        return {
          conflict: true,
          period: conflictPeriod,
          subjectCode: s.subject_code,
          message: `Period ${conflictPeriod} (${slot.label}) is already logged by ${s.subject_code} on ${sessionDate}.`
        };
      }
    }
    return { conflict: false };
  }

  // Helper: Strict Faculty Double-Booking Prevention across batches/classes
  function checkFacultyDoubleBooking(staffId, sessionDate, startPeriod, endPeriod, excludeSessionId = null) {
    let query = `
      SELECT ats.id, ats.start_period, ats.end_period, ats.period_no, ats.period_slots, s.code as subject_code, cg.display_name as class_name
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN class_groups cg ON cg.id=ats.class_group_id
      WHERE (rb.created_by_staff_id=? OR EXISTS (SELECT 1 FROM faculty_assignments fa WHERE fa.subject_offering_id=so.id AND fa.staff_id=? AND fa.ends_on IS NULL))
        AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
    `;
    const params = [staffId, staffId, sessionDate];
    if (excludeSessionId) {
      query += ' AND ats.id<>?';
      params.push(excludeSessionId);
    }
    const existingSessions = all(query, ...params);

    for (const s of existingSessions) {
      const sStart = s.start_period || s.period_no;
      const sEnd = s.end_period || s.period_no;
      if (Math.max(startPeriod, sStart) <= Math.min(endPeriod, sEnd)) {
        const conflictPeriod = Math.max(startPeriod, sStart);
        const slot = COLLEGE_PERIODS.find(p => p.period === conflictPeriod) || { label: `Period ${conflictPeriod}` };
        return {
          conflict: true,
          period: conflictPeriod,
          subjectCode: s.subject_code,
          className: s.class_name,
          message: `Faculty double-booking conflict: You are already logged teaching ${s.subject_code} (${s.class_name}) during Period ${conflictPeriod} (${slot.label}) on ${sessionDate}. Institutional rules prohibit simultaneous class sessions.`
        };
      }
    }
    return { conflict: false };
  }

  // Sub-Tab 1: Attendance Workspace
  app.get('/api/faculty/teaching/:offeringId/attendance', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const students = all(`
      SELECT se.id as enrollment_id, sp.id as student_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const sessions = all(`
      SELECT ats.id, ats.session_date, ats.period_no, ats.start_period, ats.end_period, ats.period_slots,
             ats.duration_minutes, ats.topic_covered, ats.session_status,
             rb.id as batch_id, rb.status as batch_status, rb.return_reason
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE rb.subject_offering_id=? AND rb.record_kind='ATTENDANCE'
      ORDER BY ats.session_date DESC, ats.start_period DESC, ats.period_no DESC
    `, offering.offering_id);

    // Compute attendance statistics per student based on exact period hours
    let totalConductedHours = 0;
    for (const s of sessions) {
      if (s.session_status === 'HELD') {
        const hrs = (s.start_period && s.end_period) ? (s.end_period - s.start_period + 1) : Math.max(1, Math.round((s.duration_minutes || 60) / 60));
        totalConductedHours += hrs;
      }
    }

    const studentStats = students.map(st => {
      const records = all(`
        SELECT ae.status, ae.attended_hours, ae.period_mask, ats.start_period, ats.end_period, ats.duration_minutes
        FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        WHERE ae.semester_enrollment_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
      `, st.enrollment_id, offering.offering_id);

      let presentHours = 0;
      let absentHours = 0;
      for (const r of records) {
        const sessionHours = (r.start_period && r.end_period) ? (r.end_period - r.start_period + 1) : Math.max(1, Math.round((r.duration_minutes || 60) / 60));
        const attended = (r.attended_hours !== null && r.attended_hours !== undefined)
          ? Number(r.attended_hours)
          : (['PRESENT', 'LATE'].includes(r.status) ? sessionHours : 0);
        presentHours += attended;
        absentHours += (sessionHours - attended);
      }

      const rate = totalConductedHours > 0 ? Math.round((presentHours / totalConductedHours) * 1000) / 10 : 100;
      return {
        ...st,
        totalSessions: totalConductedHours,
        totalHours: totalConductedHours,
        presentCount: presentHours,
        presentHours,
        absentCount: absentHours,
        absentHours,
        excusedCount: 0,
        rate,
        below75: rate < 75
      };
    });

    const latestBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='ATTENDANCE'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const isLocked = latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status);

    expireStaleUnlockRequests(db);
    const monthlyWindow = getMonthlyWindowInfo();
    const nowIso = getNowIst().toISOString();

    const enhancedSessions = sessions.map(s => {
      const entries = all(`
        SELECT ae.id, ae.semester_enrollment_id, ae.status, ae.period_mask, ae.attended_hours,
               sp.register_number, sp.legal_name
        FROM attendance_entries ae
        JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        JOIN student_profiles sp ON sp.id=spe.student_id
        WHERE ae.session_id=?
        ORDER BY sp.register_number ASC
      `, s.id);

      const activeUnlockReq = q(`
        SELECT id, scope, request_type, status, approver_role, approver_department_id,
               reason, review_note, approved_at, expires_at, created_at
        FROM attendance_unlock_requests
        WHERE scope='regular' AND session_id=? AND requested_by_user_id=?
        ORDER BY id DESC LIMIT 1
      `, s.id, req.user.id);

      const lockMeta = computeSessionLockState(s, !!isLocked, activeUnlockReq, monthlyWindow.currentYearMonth);

      return {
        ...s,
        entries,
        ...lockMeta
      };
    });

    const approvedBackdatedRequests = all(`
      SELECT id, scope, request_type, offering_id, target_date, target_start_hour, target_end_hour,
             status, approver_role, reason, review_note, approved_at, expires_at
      FROM attendance_unlock_requests
      WHERE scope='regular' AND offering_id=? AND request_type='backdated_entry'
        AND requested_by_user_id=? AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY id DESC
    `, offering.offering_id, req.user.id, nowIso);

    res.json({
      offering,
      students: studentStats,
      sessions: enhancedSessions,
      totalSessions: totalConductedHours,
      totalHours: totalConductedHours,
      periods: COLLEGE_PERIODS,
      isLocked: !!isLocked,
      batchStatus: latestBatch ? latestBatch.status : 'DRAFT',
      returnReason: latestBatch ? latestBatch.return_reason : null,
      submittedAt: latestBatch ? latestBatch.submitted_at : null,
      monthlyWindow,
      approvedBackdatedRequests
    });
  });

  // Get Single Attendance Session Details & Entries
  app.get('/api/faculty/attendance-sessions/:sessionId', auth, requireFaculty, (req, res) => {
    expireStaleUnlockRequests(db);
    const sessionId = safeInt(req.params.sessionId);
    const session = q(`
      SELECT ats.id, ats.record_batch_id, ats.session_date, ats.period_no, ats.start_period, ats.end_period,
             ats.period_slots, ats.duration_minutes, ats.topic_covered, ats.session_status,
             rb.subject_offering_id, rb.status as batch_status, rb.return_reason
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.id=?
    `, sessionId);

    if (!session) return err(res, 'Attendance session not found.', 404);

    const offering = verifyAssignedOffering(req.facultyStaffId, session.subject_offering_id);
    if (!offering && req.user.role !== 'INSTITUTION_ADMIN') {
      return err(res, 'Unauthorized access to this attendance session.', 403);
    }

    const entries = all(`
      SELECT ae.id, ae.semester_enrollment_id, ae.status, ae.period_mask, ae.attended_hours,
             sp.register_number, sp.legal_name
      FROM attendance_entries ae
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE ae.session_id=?
      ORDER BY sp.register_number ASC
    `, sessionId);

    const isLocked = ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(session.batch_status);
    const monthlyWindow = getMonthlyWindowInfo();

    const activeUnlockReq = q(`
      SELECT id, scope, request_type, status, approver_role, approver_department_id,
             reason, review_note, approved_at, expires_at, created_at
      FROM attendance_unlock_requests
      WHERE scope='regular' AND session_id=? AND requested_by_user_id=?
      ORDER BY id DESC LIMIT 1
    `, sessionId, req.user.id);

    const lockMeta = computeSessionLockState(session, isLocked, activeUnlockReq, monthlyWindow.currentYearMonth);

    res.json({
      session: {
        ...session,
        entries,
        ...lockMeta
      },
      monthlyWindow
    });
  });

  // Clean Endpoint: Day Grid of 6 Periods & Student Tick States
  app.get('/api/faculty/attendance/day-grid', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.query.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const date = String(req.query.date || '').trim() || new Date().toISOString().slice(0, 10);
    if (!/^20\d\d-\d\d-\d\d$/.test(date)) {
      return err(res, 'Valid date in YYYY-MM-DD format is required.', 400);
    }

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const daySessions = all(`
      SELECT ats.id as session_id, ats.start_period, ats.end_period, ats.period_no, ats.period_slots,
             ats.duration_minutes, ats.topic_covered, ats.session_status,
             rb.subject_offering_id, rb.status as batch_status,
             s.code as subject_code, s.title as subject_title
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
    `, offering.class_group_id, date);

    const sessionIds = daySessions.map(s => s.session_id);
    let entries = [];
    if (sessionIds.length > 0) {
      entries = all(`
        SELECT session_id, semester_enrollment_id, status, period_mask, attended_hours
        FROM attendance_entries
        WHERE session_id IN (${sessionIds.map(() => '?').join(',')})
      `, ...sessionIds);
    }

    const periods = COLLEGE_PERIODS.map(p => {
      const session = daySessions.find(s => {
        const sStart = s.start_period || s.period_no;
        const sEnd = s.end_period || s.period_no;
        return sStart <= p.period && p.period <= sEnd;
      });

      if (!session) {
        return {
          ...p,
          taken: false,
          sessionId: null,
          subjectCode: null,
          subjectTitle: null,
          topicCovered: null,
          isCurrentOffering: false,
          canEdit: false
        };
      }

      const isCurrentOffering = session.subject_offering_id === offering.offering_id;
      const isLocked = ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(session.batch_status);

      return {
        ...p,
        taken: true,
        sessionId: session.session_id,
        subjectCode: session.subject_code,
        subjectTitle: session.subject_title,
        topicCovered: session.topic_covered,
        isCurrentOffering,
        batchStatus: session.batch_status,
        canEdit: isCurrentOffering && !isLocked
      };
    });

    const studentRows = students.map(st => {
      const periodTicks = { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false };
      for (const p of periods) {
        if (p.taken && p.sessionId) {
          const entry = entries.find(e => e.session_id === p.sessionId && e.semester_enrollment_id === st.enrollment_id);
          if (entry) {
            if (entry.period_mask) {
              try {
                const mask = JSON.parse(entry.period_mask);
                if (Array.isArray(mask)) {
                  periodTicks[p.period] = mask.includes(p.period);
                } else if (typeof mask === 'object' && mask !== null) {
                  periodTicks[p.period] = mask[p.period] === 'PRESENT';
                }
              } catch (_) {
                periodTicks[p.period] = ['PRESENT', 'LATE'].includes(entry.status);
              }
            } else {
              periodTicks[p.period] = ['PRESENT', 'LATE'].includes(entry.status);
            }
          }
        }
      }
      return {
        enrollmentId: st.enrollment_id,
        registerNumber: st.register_number,
        legalName: st.legal_name,
        periodTicks
      };
    });

    res.json({
      ok: true,
      offeringId: offering.offering_id,
      date,
      periods,
      students: studentRows
    });
  });

  // Record Attendance Session (6-Period Timetable Register with Conflict & Ceiling Check)
  app.post('/api/faculty/teaching/:offeringId/attendance', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const sessionDate = String(req.body?.sessionDate || '').trim();
    const rawMinutes = req.body?.durationMinutes !== undefined ? Number(req.body.durationMinutes) : null;
    if (rawMinutes !== null && (!Number.isInteger(rawMinutes) || rawMinutes < 1 || rawMinutes > 360)) {
      return err(res, `Daily class instruction ceiling of 6 hours (360 minutes) exceeded for ${sessionDate}. Duration must be between 1 and 360 minutes.`, 400);
    }

    const startPeriod = Number(req.body?.startPeriod || req.body?.periodNo || 1);
    const hoursFromDuration = rawMinutes ? Math.round(rawMinutes / 60) : 1;
    if (startPeriod + hoursFromDuration - 1 > 6) {
      return err(res, `Daily class instruction ceiling of 6 hours (360 minutes) exceeded for ${sessionDate}. Period slot exceeds 6-hour timetable.`, 400);
    }
    const endPeriod = Number(req.body?.endPeriod || (req.body?.startPeriod ? startPeriod : Math.max(startPeriod, startPeriod + hoursFromDuration - 1)));
    const topicCovered = String(req.body?.topicCovered || '').trim();
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!/^20\d\d-\d\d-\d\d$/.test(sessionDate)) {
      return err(res, 'Valid session date in YYYY-MM-DD format is required.', 400);
    }
    if (isDateInFuture(sessionDate)) {
      return err(res, 'Cannot record attendance for future dates.', 400);
    }
    if (!Number.isInteger(startPeriod) || startPeriod < 1 || startPeriod > 6) {
      return err(res, 'Start period must be between 1 and 6.', 400);
    }
    if (!Number.isInteger(endPeriod) || endPeriod < startPeriod || endPeriod > 6) {
      return err(res, 'End period must be between start period and 6.', 400);
    }
    if (!entries.length) {
      return err(res, 'Attendance entries are required for students.', 400);
    }

    // MONTHLY ROLLING LOCK CHECK FOR BACKDATED ENTRY IN CLOSED MONTH
    let backdatedUnlockReq = null;
    if (isDateInClosedMonth(sessionDate)) {
      const nowIso = getNowIst().toISOString();
      backdatedUnlockReq = q(`
        SELECT id, status, expires_at FROM attendance_unlock_requests
        WHERE scope='regular' AND offering_id=? AND request_type='backdated_entry'
          AND target_date=? AND target_start_hour=? AND requested_by_user_id=?
          AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
        ORDER BY id DESC LIMIT 1
      `, offering.offering_id, sessionDate, startPeriod, req.user.id, nowIso);

      if (!backdatedUnlockReq) {
        return err(res, 'Attendance for closed months is locked. Request backdated unlock approval from your HoD.', 403);
      }
    }

    const hoursConducted = endPeriod - startPeriod + 1;
    const durationMinutes = rawMinutes || (hoursConducted * 60);

    // Check if current batch is locked
    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='ATTENDANCE'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Attendance record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    // STRICT DOUBLE-BOOKING PREVENTION
    const conflict = checkPeriodDoubleBooking(offering.class_group_id, sessionDate, startPeriod, endPeriod);
    if (conflict.conflict) {
      return err(res, conflict.message, 409);
    }

    const facultyConflict = checkFacultyDoubleBooking(req.facultyStaffId, sessionDate, startPeriod, endPeriod);
    if (facultyConflict.conflict) {
      return err(res, facultyConflict.message, 409);
    }

    // MANDATORY 6-HOUR (360 MIN) DAILY CEILING ENFORCEMENT
    const classTotal = q(`
      SELECT COALESCE(SUM(ats.duration_minutes), 0) as total
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
    `, offering.class_group_id, sessionDate).total;

    if (classTotal + durationMinutes > 360) {
      return err(res, `Daily class instruction ceiling of 6 hours (360 minutes) exceeded for ${sessionDate}. Already recorded: ${classTotal} minutes. Attempting to add: ${durationMinutes} minutes.`, 400);
    }

    try {
      const result = tx(() => {
        let batchId;
        if (!latestBatch || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(latestBatch.status)) {
          const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'ATTENDANCE\'', offering.offering_id)).n;
          const r = run(
            'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'ATTENDANCE\',?,\'DRAFT\',?)',
            offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
          );
          batchId = Number(r.lastInsertRowid);
        } else {
          batchId = latestBatch.id;
        }

        const periodSlots = Array.from({ length: hoursConducted }, (_, i) => startPeriod + i);
        const sr = run(
          'INSERT INTO attendance_sessions(institution_id,record_batch_id,class_group_id,session_date,period_no,start_period,end_period,period_slots,duration_minutes,topic_covered) VALUES(1,?,?,?,?,?,?,?,?,?)',
          batchId, offering.class_group_id, sessionDate, startPeriod, startPeriod, endPeriod, JSON.stringify(periodSlots), durationMinutes, topicCovered || null
        );
        const sessionId = Number(sr.lastInsertRowid);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          if (!enrollment) throw new Error('Invalid attendance enrollment.');

          let tickedPeriods = [];
          if (Array.isArray(e.periods)) {
            tickedPeriods = e.periods.map(Number).filter(p => p >= startPeriod && p <= endPeriod);
          } else if (e.status) {
            const st = String(e.status).toUpperCase();
            if (['PRESENT', 'LATE'].includes(st)) {
              tickedPeriods = periodSlots;
            }
          }

          const attendedHours = tickedPeriods.length;
          const finalStatus = attendedHours > 0 ? 'PRESENT' : 'ABSENT';
          const periodMask = JSON.stringify(tickedPeriods);

          run(
            'INSERT INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,period_mask,attended_hours,updated_by) VALUES(1,?,?,?,?,?,?,?)',
            sessionId, offering.class_group_id, enrollment, finalStatus, periodMask, attendedHours, req.user.id
          );
        }

        if (backdatedUnlockReq) {
          run(`
            UPDATE attendance_unlock_requests
            SET status='consumed', consumed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, backdatedUnlockReq.id);
        }

        const rangeLabel = getPeriodRangeLabel(startPeriod, endPeriod);
        audit(req.user.id, 'ATTENDANCE_RECORDED', 'attendance_session', sessionId, `Recorded ${rangeLabel} on ${sessionDate}${backdatedUnlockReq ? ` (Backdated Unlock #${backdatedUnlockReq.id})` : ''}`);
        return { batchId, sessionId, startPeriod, endPeriod, hoursConducted };
      });

      res.status(201).json({ ok: true, ...result });
    } catch (e) {
      return err(res, e.message || 'Unable to record attendance session.');
    }
  });

  // Edit Logged Attendance Session
  app.put(['/api/faculty/teaching/:offeringId/attendance/:sessionId', '/api/faculty/attendance-sessions/:sessionId'], auth, csrf, requireFaculty, (req, res) => {
    const sessionId = safeInt(req.params.sessionId);
    let offeringId = safeInt(req.params.offeringId);
    if (!offeringId) {
      const sessOffering = q("SELECT rb.subject_offering_id FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE ats.id=?", sessionId);
      if (sessOffering) offeringId = sessOffering.subject_offering_id;
    }

    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering && req.user.role !== 'INSTITUTION_ADMIN') return err(res, 'Subject offering not found in your assignments.', 404);

    const session = q(`
      SELECT ats.id, ats.record_batch_id, ats.session_date, ats.start_period, ats.end_period, ats.period_no, ats.duration_minutes, ats.topic_covered, rb.status
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.id=? AND rb.subject_offering_id=?
    `, sessionId, offering.offering_id);

    if (!session) return err(res, 'Attendance session not found.', 404);

    if (['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(session.status)) {
      return err(res, 'Attendance record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    const sessionDate = String(req.body?.sessionDate || session.session_date).trim();
    if (isDateInFuture(sessionDate)) {
      return err(res, 'Cannot set session date in the future.', 400);
    }

    // MONTHLY ROLLING LOCK & SINGLE-USE UNLOCK GATE
    let editUnlockReq = null;
    if (isDateInClosedMonth(session.session_date)) {
      const nowIso = getNowIst().toISOString();
      editUnlockReq = q(`
        SELECT id, status, expires_at FROM attendance_unlock_requests
        WHERE scope='regular' AND session_id=? AND requested_by_user_id=?
          AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
        ORDER BY id DESC LIMIT 1
      `, session.id, req.user.id, nowIso);

      if (!editUnlockReq) {
        return err(res, 'Attendance for closed months is locked. Request unlock approval from your HoD.', 403);
      }
      if (sessionDate !== session.session_date) {
        return err(res, 'Cannot change session date on unlocked past-month sessions.', 400);
      }
    }

    const rawMinutes = req.body?.durationMinutes !== undefined ? Number(req.body.durationMinutes) : null;
    if (rawMinutes !== null && (!Number.isInteger(rawMinutes) || rawMinutes < 1 || rawMinutes > 360)) {
      return err(res, 'Duration must be between 1 and 360 minutes (up to 6 hours).', 400);
    }

    const startPeriod = Number(req.body?.startPeriod || req.body?.periodNo || session.start_period || session.period_no || 1);
    const hoursFromDuration = rawMinutes ? Math.round(rawMinutes / 60) : 1;
    const endPeriod = Number(req.body?.endPeriod || (req.body?.startPeriod ? startPeriod : (session.end_period || Math.max(startPeriod, startPeriod + hoursFromDuration - 1))));
    const topicCovered = String(req.body?.topicCovered !== undefined ? req.body.topicCovered : session.topic_covered || '').trim();
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!/^20\d\d-\d\d-\d\d$/.test(sessionDate)) {
      return err(res, 'Valid session date in YYYY-MM-DD format is required.', 400);
    }
    if (!Number.isInteger(startPeriod) || startPeriod < 1 || startPeriod > 6) {
      return err(res, 'Start period must be between 1 and 6.', 400);
    }
    if (!Number.isInteger(endPeriod) || endPeriod < startPeriod || endPeriod > 6) {
      return err(res, 'End period must be between start period and 6.', 400);
    }

    const hoursConducted = endPeriod - startPeriod + 1;
    const durationMinutes = rawMinutes || (hoursConducted * 60);

    // Check double-booking conflict (excluding current session)
    const conflict = checkPeriodDoubleBooking(offering.class_group_id, sessionDate, startPeriod, endPeriod, sessionId);
    if (conflict.conflict) {
      return err(res, conflict.message, 409);
    }

    const facultyConflict = checkFacultyDoubleBooking(req.facultyStaffId, sessionDate, startPeriod, endPeriod, sessionId);
    if (facultyConflict.conflict) {
      return err(res, facultyConflict.message, 409);
    }

    // MANDATORY 6-HOUR DAILY CEILING ENFORCEMENT (excluding current session)
    const classTotal = q(`
      SELECT COALESCE(SUM(ats.duration_minutes), 0) as total
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD' AND ats.id<>?
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
    `, offering.class_group_id, sessionDate, sessionId).total;

    if (classTotal + durationMinutes > 360) {
      return err(res, `Daily class instruction ceiling of 6 hours (360 minutes) exceeded for ${sessionDate}. Already recorded: ${classTotal} minutes.`, 400);
    }

    // Capture previous entries to calculate exact student-level diffs
    const prevEntries = all(`
      SELECT ae.semester_enrollment_id, ae.status, sp.register_number
      FROM attendance_entries ae
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE ae.session_id=?
    `, sessionId);
    const prevMap = new Map(prevEntries.map(p => [p.semester_enrollment_id, { status: p.status, reg: p.register_number }]));
    const diffs = [];

    try {
      tx(() => {
        // ATOMIC SINGLE-USE RE-LOCK
        if (editUnlockReq) {
          run(`
            UPDATE attendance_unlock_requests
            SET status='consumed', consumed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, editUnlockReq.id);
        }

        const periodSlots = Array.from({ length: hoursConducted }, (_, i) => startPeriod + i);
        run('UPDATE attendance_sessions SET session_date=?, period_no=?, start_period=?, end_period=?, period_slots=?, duration_minutes=?, topic_covered=? WHERE id=?',
          sessionDate, startPeriod, startPeriod, endPeriod, JSON.stringify(periodSlots), durationMinutes, topicCovered, sessionId);

        if (entries.length > 0) {
          for (const e of entries) {
            const enrollment = safeInt(e.enrollmentId);
            if (enrollment) {
              let tickedPeriods = [];
              if (Array.isArray(e.periods)) {
                tickedPeriods = e.periods.map(Number).filter(p => p >= startPeriod && p <= endPeriod);
              } else if (e.status) {
                const st = String(e.status).toUpperCase();
                if (['PRESENT', 'LATE'].includes(st)) {
                  tickedPeriods = periodSlots;
                }
              }
              const attendedHours = tickedPeriods.length;
              const finalStatus = attendedHours > 0 ? 'PRESENT' : 'ABSENT';
              const periodMask = JSON.stringify(tickedPeriods);

              const prev = prevMap.get(enrollment);
              if (prev && prev.status !== finalStatus) {
                diffs.push(`${prev.reg}: ${prev.status} -> ${finalStatus}`);
              }

              run('INSERT OR REPLACE INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,period_mask,attended_hours,updated_by) VALUES(1,?,?,?,?,?,?,?)',
                sessionId, offering.class_group_id, enrollment, finalStatus, periodMask, attendedHours, req.user.id);
            }
          }
        }
        const rangeLabel = getPeriodRangeLabel(startPeriod, endPeriod);
        const diffSummary = diffs.length > 0 ? ` Diffs: ${diffs.join(', ')}` : '';
        audit(req.user.id, 'ATTENDANCE_SESSION_UPDATED', 'attendance_session', sessionId,
          `Updated ${rangeLabel} on ${sessionDate}.${diffSummary}${editUnlockReq ? ` (Unlock #${editUnlockReq.id})` : ''}`);
      });

      res.json({ ok: true, sessionId, sessionDate, startPeriod, endPeriod, hoursConducted, durationMinutes });
    } catch (e) {
      return err(res, e.message || 'Unable to update attendance session.');
    }
  });

  // Revoke / Delete Logged Attendance Session
  app.delete(['/api/faculty/teaching/:offeringId/attendance/:sessionId', '/api/faculty/attendance-sessions/:sessionId'], auth, csrf, requireFaculty, (req, res) => {
    const sessionId = safeInt(req.params.sessionId);
    let offeringId = safeInt(req.params.offeringId);
    if (!offeringId) {
      const sessOffering = q("SELECT rb.subject_offering_id FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE ats.id=?", sessionId);
      if (sessOffering) offeringId = sessOffering.subject_offering_id;
    }

    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering && req.user.role !== 'INSTITUTION_ADMIN') return err(res, 'Subject offering not found in your assignments.', 404);

    const session = q(`
      SELECT ats.id, ats.record_batch_id, ats.session_date, ats.duration_minutes, rb.status
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE ats.id=? AND rb.subject_offering_id=?
    `, sessionId, offering.offering_id);

    if (!session) return err(res, 'Attendance session not found.', 404);

    if (['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(session.status)) {
      return err(res, 'Attendance record for this subject is submitted or locked. Deletion is disabled.', 403);
    }

    if (isDateInClosedMonth(session.session_date)) {
      return err(res, 'Attendance sessions in closed previous months cannot be deleted.', 403);
    }

    try {
      tx(() => {
        run('DELETE FROM attendance_entries WHERE session_id=?', sessionId);
        run('DELETE FROM attendance_sessions WHERE id=?', sessionId);
        audit(req.user.id, 'ATTENDANCE_SESSION_DELETED', 'attendance_session', sessionId, `Revoked attendance session on ${session.session_date}`);
      });

      res.json({ ok: true, sessionId, deleted: true });
    } catch (e) {
      return err(res, e.message || 'Unable to delete attendance session.');
    }
  });

  // --------------------------------------------------------------------------
  // ASSESSMENT ITEMS CRUD (Theory & Lab Customization)
  // --------------------------------------------------------------------------

  // Get Assessment Items for an offering
  app.get('/api/faculty/teaching/:offeringId/assessment-items', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    ensureDefaultAssessmentItems(offering);
    const isLab = isLabOffering(offering);

    const items = all(`
      SELECT id, item_type, slot_number, title, max_marks, due_date, description
      FROM subject_assessment_items
      WHERE subject_offering_id=?
      ORDER BY item_type, slot_number, id
    `, offering.offering_id);

    res.json({ ok: true, isLab, items });
  });

  // Create an Assessment Item
  app.post('/api/faculty/teaching/:offeringId/assessment-items', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const latestBatch = q(`SELECT status FROM record_batches WHERE subject_offering_id=? AND record_kind='MARKS' ORDER BY revision_no DESC, id DESC LIMIT 1`, offering.offering_id);
    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Subject record is submitted or locked. Cannot add assessment items.', 403);
    }

    const { item_type, title, max_marks, slot_number, due_date, description } = req.body || {};
    const validTypes = ['ASSIGNMENT', 'SEMINAR', 'CASE_STUDY', 'QUIZ', 'SERIES_EXAM', 'LAB_PRACTICAL', 'LAB_INTERNAL_EXAM', 'OTHER'];
    if (!item_type || !validTypes.includes(item_type)) {
      return err(res, 'Invalid assessment item type.', 400);
    }

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return err(res, 'Item title is required.', 400);

    const maxM = Number(max_marks);
    if (!Number.isFinite(maxM) || maxM <= 0) return err(res, 'Max marks must be a positive number.', 400);
    if (['ASSIGNMENT', 'SEMINAR', 'CASE_STUDY', 'QUIZ', 'OTHER'].includes(item_type) && maxM > 15) {
      return err(res, 'Assignment/Seminar items cannot exceed 15 marks.', 400);
    }
    if (item_type === 'SERIES_EXAM' && maxM > 30) {
      return err(res, 'Series exam items cannot exceed 30 marks.', 400);
    }
    if (item_type === 'LAB_PRACTICAL' && maxM > 30) {
      return err(res, 'Lab practical items cannot exceed 30 marks.', 400);
    }
    if (item_type === 'LAB_INTERNAL_EXAM' && maxM > 15) {
      return err(res, 'Lab internal exam items cannot exceed 15 marks.', 400);
    }

    const slot = safeInt(slot_number) || ((q(`SELECT COALESCE(MAX(slot_number), 0) + 1 as s FROM subject_assessment_items WHERE subject_offering_id=? AND item_type=?`, offering.offering_id, item_type)).s);

    try {
      const r = run(`
        INSERT INTO subject_assessment_items(institution_id, subject_offering_id, item_type, slot_number, title, max_marks, due_date, description)
        VALUES(1, ?, ?, ?, ?, ?, ?, ?)
      `, offering.offering_id, item_type, slot, cleanTitle, maxM, due_date || null, description || null);

      const item = q(`SELECT * FROM subject_assessment_items WHERE id=?`, r.lastInsertRowid);
      audit(req.user.id, 'ASSESSMENT_ITEM_CREATED', 'subject_assessment_item', item.id, `Created ${item_type} item "${cleanTitle}"`);
      res.json({ ok: true, item });
    } catch (e) {
      return err(res, e.message || 'Unable to create assessment item.');
    }
  });

  // Edit an Assessment Item
  app.put('/api/faculty/teaching/:offeringId/assessment-items/:itemId', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const latestBatch = q(`SELECT status FROM record_batches WHERE subject_offering_id=? AND record_kind='MARKS' ORDER BY revision_no DESC, id DESC LIMIT 1`, offering.offering_id);
    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Subject record is submitted or locked. Cannot edit assessment items.', 403);
    }

    const itemId = safeInt(req.params.itemId);
    const existing = q(`SELECT * FROM subject_assessment_items WHERE id=? AND subject_offering_id=?`, itemId, offering.offering_id);
    if (!existing) return err(res, 'Assessment item not found.', 404);

    const { title, max_marks, due_date, description } = req.body || {};
    const cleanTitle = title !== undefined ? String(title).trim() : existing.title;
    if (!cleanTitle) return err(res, 'Title cannot be empty.', 400);

    let maxM = existing.max_marks;
    if (max_marks !== undefined) {
      maxM = Number(max_marks);
      if (!Number.isFinite(maxM) || maxM <= 0) return err(res, 'Max marks must be a positive number.', 400);
      if (['ASSIGNMENT', 'SEMINAR', 'CASE_STUDY', 'QUIZ', 'OTHER'].includes(existing.item_type) && maxM > 15) {
        return err(res, 'Assignment/Seminar items cannot exceed 15 marks.', 400);
      }
      if (existing.item_type === 'SERIES_EXAM' && maxM > 30) {
        return err(res, 'Series exam items cannot exceed 30 marks.', 400);
      }
    }

    try {
      run(`UPDATE subject_assessment_items SET title=?, max_marks=?, due_date=?, description=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
          cleanTitle, maxM, due_date !== undefined ? due_date : existing.due_date, description !== undefined ? description : existing.description, itemId);
      const updated = q(`SELECT * FROM subject_assessment_items WHERE id=?`, itemId);
      audit(req.user.id, 'ASSESSMENT_ITEM_UPDATED', 'subject_assessment_item', itemId, `Updated item "${cleanTitle}"`);
      res.json({ ok: true, item: updated });
    } catch (e) {
      return err(res, e.message || 'Unable to update assessment item.');
    }
  });

  // Delete an Assessment Item
  app.delete('/api/faculty/teaching/:offeringId/assessment-items/:itemId', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const latestBatch = q(`SELECT status FROM record_batches WHERE subject_offering_id=? AND record_kind='MARKS' ORDER BY revision_no DESC, id DESC LIMIT 1`, offering.offering_id);
    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Subject record is submitted or locked. Cannot delete assessment items.', 403);
    }

    const itemId = safeInt(req.params.itemId);
    const existing = q(`SELECT * FROM subject_assessment_items WHERE id=? AND subject_offering_id=?`, itemId, offering.offering_id);
    if (!existing) return err(res, 'Assessment item not found.', 404);

    try {
      run(`DELETE FROM subject_assessment_items WHERE id=?`, itemId);
      audit(req.user.id, 'ASSESSMENT_ITEM_DELETED', 'subject_assessment_item', itemId, `Deleted assessment item "${existing.title}"`);
      res.json({ ok: true, deleted: true });
    } catch (e) {
      return err(res, e.message || 'Unable to delete assessment item.');
    }
  });

  // Sub-Tab 2: Assignment Marks
  app.get('/api/faculty/teaching/:offeringId/assignments', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    ensureDefaultAssessmentItems(offering);
    const isLab = isLabOffering(offering);

    let components = all(`
      SELECT id, code, name, max_score, weight, sort_order
      FROM assessment_components
      WHERE scheme_subject_id=? AND kind='ASSIGNMENT'
      ORDER BY sort_order, id
    `, offering.scheme_subject_id);

    if (components.length < 2) {
      if (!components.some(c => c.code === 'ASSIGN-1')) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
             VALUES(1,?,'ASSIGN-1','Assignment 1','ASSIGNMENT',15,0.15,1)`, offering.scheme_subject_id);
      }
      if (!components.some(c => c.code === 'ASSIGN-2')) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
             VALUES(1,?,'ASSIGN-2','Assignment 2','ASSIGNMENT',15,0.15,2)`, offering.scheme_subject_id);
      }
      components = all(`
        SELECT id, code, name, max_score, weight, sort_order
        FROM assessment_components
        WHERE scheme_subject_id=? AND kind='ASSIGNMENT'
        ORDER BY sort_order, id
      `, offering.scheme_subject_id);
    }

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const latestBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const isLocked = latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status);

    const scores = latestBatch ? all(`
      SELECT semester_enrollment_id, assessment_component_id, score
      FROM mark_entries
      WHERE record_batch_id=?
    `, latestBatch.id) : [];

    const internalRecs = all(`
      SELECT * FROM student_internal_marks
      WHERE subject_offering_id=?
    `, offering.offering_id);

    const studentRows = students.map(st => {
      const componentScores = {};
      let totalEarned = 0;
      let totalMax = 0;
      const sim = internalRecs.find(r => r.semester_enrollment_id === st.enrollment_id);

      for (const comp of components) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === comp.id);
        const score = entry ? Number(entry.score) : null;
        componentScores[comp.id] = score;
        if (score !== null) totalEarned += score;
        totalMax += comp.max_score;
      }

      const a1Val = sim?.assignment_1 ?? (components[0] ? componentScores[components[0].id] : null);
      const a2Val = sim?.assignment_2 ?? (components[1] ? componentScores[components[1].id] : null);
      const mA1 = Number.isFinite(Number(a1Val)) ? Number(a1Val) : 0;
      const mA2 = Number.isFinite(Number(a2Val)) ? Number(a2Val) : 0;
      const finalAssignment = sim?.final_assignment ?? (Math.round(((mA1 + mA2) / 2) * 10) / 10);

      return {
        ...st,
        scores: componentScores,
        assignment1: a1Val,
        assignment2: a2Val,
        finalAssignment,
        totalEarned: Math.round(totalEarned * 10) / 10,
        totalMax
      };
    });

    res.json({
      offering,
      isLab,
      components,
      students: studentRows,
      isLocked: !!isLocked,
      batchStatus: latestBatch ? latestBatch.status : 'DRAFT',
      returnReason: latestBatch ? latestBatch.return_reason : null,
      submittedAt: latestBatch ? latestBatch.submitted_at : null
    });
  });

  // Save Assignment Marks
  app.post('/api/faculty/teaching/:offeringId/assignments', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return err(res, 'Mark entries are required.');

    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Mark record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    // Validate all scores against maximum scores
    for (const e of entries) {
      const score = Number(e.score);
      const comp = q('SELECT max_score FROM assessment_components WHERE id=? AND scheme_subject_id=?', e.componentId, offering.scheme_subject_id);
      if (!comp) return err(res, `Assessment component #${e.componentId} not found.`);
      if (!Number.isFinite(score) || score < 0) return err(res, 'Marks must be positive numbers.');
      if (score > comp.max_score) {
        return err(res, `Score ${score} exceeds maximum allowed score of ${comp.max_score} for component.`);
      }
    }

    try {
      tx(() => {
        let batchId;
        if (!latestBatch || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(latestBatch.status)) {
          const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'MARKS\'', offering.offering_id)).n;
          const r = run(
            'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
            offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
          );
          batchId = Number(r.lastInsertRowid);
        } else {
          batchId = latestBatch.id;
        }

        const assignComps = all(`
          SELECT id, code, sort_order, max_score FROM assessment_components
          WHERE scheme_subject_id=? AND kind='ASSIGNMENT'
          ORDER BY sort_order, id
        `, offering.scheme_subject_id);

        const byEnrollment = {};
        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const component = safeInt(e.componentId);
          const score = Number(e.score);
          run(`
            INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
            VALUES(1,?,?,?,?,?,?)
            ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id)
            DO UPDATE SET score=excluded.score, entered_by=excluded.entered_by, updated_at=CURRENT_TIMESTAMP
          `, batchId, offering.class_group_id, enrollment, component, score, req.user.id);

          if (!byEnrollment[enrollment]) byEnrollment[enrollment] = {};
          const compIdx = assignComps.findIndex(c => c.id === component);
          if (compIdx === 0) {
            byEnrollment[enrollment].assignment_1 = score;
          } else if (compIdx === 1) {
            byEnrollment[enrollment].assignment_2 = score;
          }
        }

        for (const [enrollmentStr, fields] of Object.entries(byEnrollment)) {
          syncInternalMarksRecord(batchId, offering, Number(enrollmentStr), req.user.id, fields);
        }

        audit(req.user.id, 'MARKS_SAVED', 'record_batch', batchId, `Saved ${entries.length} assignment marks.`);
      });
      res.json({ ok: true, count: entries.length });
    } catch (e) {
      return err(res, e.message || 'Unable to save assignment marks.');
    }
  });

  // Sub-Tab 3: Series Marks
  app.get('/api/faculty/teaching/:offeringId/series', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    ensureDefaultAssessmentItems(offering);
    const isLab = isLabOffering(offering);

    let components = all(`
      SELECT id, code, name, max_score, weight, sort_order
      FROM assessment_components
      WHERE scheme_subject_id=? AND kind='SERIES_EXAM'
      ORDER BY sort_order, id
    `, offering.scheme_subject_id);

    if (components.length < 3) {
      const existingCodes = components.map(c => c.code);
      if (!existingCodes.includes('SERIES-1')) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
             VALUES(1,?,'SERIES-1','Series Examination 1','SERIES_EXAM',30,0.3,1)`, offering.scheme_subject_id);
      }
      if (!existingCodes.includes('SERIES-2')) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
             VALUES(1,?,'SERIES-2','Series Examination 2','SERIES_EXAM',30,0.3,2)`, offering.scheme_subject_id);
      }
      if (!existingCodes.includes('SERIES-3')) {
        run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
             VALUES(1,?,'SERIES-3','Series Examination 3','SERIES_EXAM',30,0.3,3)`, offering.scheme_subject_id);
      }
      components = all(`
        SELECT id, code, name, max_score, weight, sort_order
        FROM assessment_components
        WHERE scheme_subject_id=? AND kind='SERIES_EXAM'
        ORDER BY sort_order, id
      `, offering.scheme_subject_id);
    }

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const latestBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const isLocked = latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status);

    const scores = latestBatch ? all(`
      SELECT semester_enrollment_id, assessment_component_id, score
      FROM mark_entries
      WHERE record_batch_id=?
    `, latestBatch.id) : [];

    const internalRecs = all(`
      SELECT * FROM student_internal_marks
      WHERE subject_offering_id=?
    `, offering.offering_id);

    const studentRows = students.map(st => {
      const componentScores = {};
      let totalEarned = 0;
      let totalMax = 0;
      const sim = internalRecs.find(r => r.semester_enrollment_id === st.enrollment_id);

      for (const comp of components) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === comp.id);
        const score = entry ? Number(entry.score) : null;
        componentScores[comp.id] = score;
        if (score !== null) totalEarned += score;
        totalMax += comp.max_score;
      }

      const s1Val = sim?.series_1 ?? (components[0] ? componentScores[components[0].id] : null);
      const s2Val = sim?.series_2 ?? (components[1] ? componentScores[components[1].id] : null);
      const s3Val = sim?.series_3 ?? (components[2] ? componentScores[components[2].id] : null);

      const mS1 = Number.isFinite(Number(s1Val)) ? Number(s1Val) : 0;
      const mS2 = Number.isFinite(Number(s2Val)) ? Number(s2Val) : 0;
      const mS3 = Number.isFinite(Number(s3Val)) ? Number(s3Val) : 0;
      const sorted = [mS1, mS2, mS3].sort((a, b) => b - a);
      const bestSeries = [sorted[0], sorted[1]];
      const finalSeries = sim?.final_series ?? (Math.round(((bestSeries[0] + bestSeries[1]) / 2) * 10) / 10);
      const normalizedScore = Math.round((finalSeries / 30) * 1000) / 10;

      return {
        ...st,
        scores: componentScores,
        series_1: s1Val,
        series_2: s2Val,
        series_3: s3Val,
        bestSeries,
        finalSeries,
        totalEarned: Math.round(totalEarned * 10) / 10,
        totalMax,
        normalizedScore
      };
    });

    res.json({
      offering,
      isLab,
      components,
      students: studentRows,
      isLocked: !!isLocked,
      batchStatus: latestBatch ? latestBatch.status : 'DRAFT',
      returnReason: latestBatch ? latestBatch.return_reason : null,
      submittedAt: latestBatch ? latestBatch.submitted_at : null
    });
  });

  // Save Series Exam Marks
  app.post('/api/faculty/teaching/:offeringId/series', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return err(res, 'Mark entries are required.');

    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Mark record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    for (const e of entries) {
      const score = Number(e.score);
      const comp = q('SELECT max_score FROM assessment_components WHERE id=? AND scheme_subject_id=?', e.componentId, offering.scheme_subject_id);
      if (!comp) return err(res, `Assessment component #${e.componentId} not found.`);
      if (!Number.isFinite(score) || score < 0) return err(res, 'Marks must be positive numbers.');
      if (score > comp.max_score) {
        return err(res, `Score ${score} exceeds maximum allowed score of ${comp.max_score} for series exam.`);
      }
    }

    try {
      tx(() => {
        let batchId;
        if (!latestBatch || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(latestBatch.status)) {
          const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'MARKS\'', offering.offering_id)).n;
          const r = run(
            'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
            offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
          );
          batchId = Number(r.lastInsertRowid);
        } else {
          batchId = latestBatch.id;
        }

        const seriesComps = all(`
          SELECT id, code, sort_order, max_score FROM assessment_components
          WHERE scheme_subject_id=? AND kind='SERIES_EXAM'
          ORDER BY sort_order, id
        `, offering.scheme_subject_id);

        const byEnrollment = {};
        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const component = safeInt(e.componentId);
          const score = Number(e.score);
          run(`
            INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
            VALUES(1,?,?,?,?,?,?)
            ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id)
            DO UPDATE SET score=excluded.score, entered_by=excluded.entered_by, updated_at=CURRENT_TIMESTAMP
          `, batchId, offering.class_group_id, enrollment, component, score, req.user.id);

          if (!byEnrollment[enrollment]) byEnrollment[enrollment] = {};
          const compIdx = seriesComps.findIndex(c => c.id === component);
          if (compIdx === 0) byEnrollment[enrollment].series_1 = score;
          else if (compIdx === 1) byEnrollment[enrollment].series_2 = score;
          else if (compIdx === 2) byEnrollment[enrollment].series_3 = score;
        }

        for (const [enrollmentStr, fields] of Object.entries(byEnrollment)) {
          syncInternalMarksRecord(batchId, offering, Number(enrollmentStr), req.user.id, fields);
        }

        audit(req.user.id, 'SERIES_MARKS_SAVED', 'record_batch', batchId, `Saved ${entries.length} series marks.`);
      });
      res.json({ ok: true, count: entries.length });
    } catch (e) {
      return err(res, e.message || 'Unable to save series exam marks.');
    }
  });

  // --------------------------------------------------------------------------
  // LAB EVALUATION ENDPOINTS (Practical 30 + Exam 15 + Regularity 5 = 50)
  // --------------------------------------------------------------------------

  // Get Lab Marks
  app.get('/api/faculty/teaching/:offeringId/lab-marks', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    ensureDefaultAssessmentItems(offering);
    const isLab = isLabOffering(offering);

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const latestBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const isLocked = latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status);

    const totalSessions = q(`
      SELECT COALESCE(SUM(COALESCE(ats.end_period - ats.start_period + 1, ROUND(ats.duration_minutes / 60.0, 1))), 0) as n FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE rb.subject_offering_id=? AND ats.session_status='HELD'
    `, offering.offering_id).n;

    const internalRecs = all(`
      SELECT * FROM student_internal_marks
      WHERE subject_offering_id=?
    `, offering.offering_id);

    const studentRows = students.map(st => {
      const attCount = q(`
        SELECT COALESCE(SUM(COALESCE(ae.attended_hours, CASE WHEN ae.status IN ('PRESENT', 'LATE') THEN (COALESCE(ats.end_period - ats.start_period + 1, 1)) ELSE 0 END)), 0) as n FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        WHERE ae.semester_enrollment_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
      `, st.enrollment_id, offering.offering_id).n;

      const attRate = totalSessions > 0 ? Math.round((attCount / totalSessions) * 1000) / 10 : 100;
      const recommendedReg = regularityFromAttendanceRate(attRate);
      const sim = internalRecs.find(r => r.semester_enrollment_id === st.enrollment_id);

      const practical = sim?.lab_practical_record_viva ?? null;
      const internalExam = sim?.lab_internal_exam ?? null;
      const reg = sim?.lab_regularity ?? null;
      const effectiveReg = reg !== null ? reg : recommendedReg;
      const calc = computeLabInternal(practical, internalExam, effectiveReg, sim?.lab_remarks);

      return {
        ...st,
        attendanceRate: attRate,
        below75: attRate < 75,
        totalSessions,
        attendedSessions: attCount,
        practicalRecordViva: practical,
        internalExam,
        regularityMark: reg,
        recommendedRegularity: recommendedReg,
        remarks: sim?.lab_remarks || '',
        totalInternal: calc.totalInternal
      };
    });

    res.json({
      offering,
      isLab,
      students: studentRows,
      isLocked: !!isLocked,
      batchStatus: latestBatch ? latestBatch.status : 'DRAFT',
      returnReason: latestBatch ? latestBatch.return_reason : null,
      submittedAt: latestBatch ? latestBatch.submitted_at : null
    });
  });

  // Save Lab Marks
  app.post('/api/faculty/teaching/:offeringId/lab-marks', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return err(res, 'Lab mark entries are required.');

    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Mark record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    // Validate bounds
    for (const e of entries) {
      if (e.practicalRecordViva !== undefined && e.practicalRecordViva !== null && e.practicalRecordViva !== '') {
        const val = Number(e.practicalRecordViva);
        if (!Number.isFinite(val) || val < 0 || val > 30) {
          return err(res, `Laboratory practical score ${val} exceeds allowed maximum of 30 marks.`);
        }
      }
      if (e.internalExam !== undefined && e.internalExam !== null && e.internalExam !== '') {
        const val = Number(e.internalExam);
        if (!Number.isFinite(val) || val < 0 || val > 15) {
          return err(res, `Lab internal exam score ${val} exceeds allowed maximum of 15 marks.`);
        }
      }
      if (e.regularityMark !== undefined && e.regularityMark !== null && e.regularityMark !== '') {
        const val = Number(e.regularityMark);
        if (!Number.isFinite(val) || val < 0 || val > 5) {
          return err(res, `Regularity score ${val} exceeds allowed maximum of 5 marks.`);
        }
      }
    }

    try {
      tx(() => {
        let batchId;
        if (!latestBatch || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(latestBatch.status)) {
          const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'MARKS\'', offering.offering_id)).n;
          const r = run(
            'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
            offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
          );
          batchId = Number(r.lastInsertRowid);
        } else {
          batchId = latestBatch.id;
        }

        ensureDefaultAssessmentItems(offering);
        const compPractical = q(`SELECT id FROM assessment_components WHERE scheme_subject_id=? AND kind='LAB_PRACTICAL'`, offering.scheme_subject_id);
        const compExam = q(`SELECT id FROM assessment_components WHERE scheme_subject_id=? AND kind='LAB_INTERNAL_EXAM'`, offering.scheme_subject_id);
        const compReg = q(`SELECT id FROM assessment_components WHERE scheme_subject_id=? AND kind='REGULARITY'`, offering.scheme_subject_id);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const practical = (e.practicalRecordViva !== undefined && e.practicalRecordViva !== null && e.practicalRecordViva !== '') ? Number(e.practicalRecordViva) : null;
          const exam = (e.internalExam !== undefined && e.internalExam !== null && e.internalExam !== '') ? Number(e.internalExam) : null;
          const reg = (e.regularityMark !== undefined && e.regularityMark !== null && e.regularityMark !== '') ? Number(e.regularityMark) : null;
          const remarks = e.remarks || '';

          syncInternalMarksRecord(batchId, offering, enrollment, req.user.id, {
            is_lab: 1,
            lab_practical_record_viva: practical,
            lab_internal_exam: exam,
            lab_regularity: reg,
            lab_remarks: remarks
          });

          if (compPractical && practical !== null) {
            run(`INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
                 VALUES(1,?,?,?,?,?,?) ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id) DO UPDATE SET score=excluded.score`,
                 batchId, offering.class_group_id, enrollment, compPractical.id, practical, req.user.id);
          }
          if (compExam && exam !== null) {
            run(`INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
                 VALUES(1,?,?,?,?,?,?) ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id) DO UPDATE SET score=excluded.score`,
                 batchId, offering.class_group_id, enrollment, compExam.id, exam, req.user.id);
          }
          if (compReg && reg !== null) {
            run(`INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
                 VALUES(1,?,?,?,?,?,?) ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id) DO UPDATE SET score=excluded.score`,
                 batchId, offering.class_group_id, enrollment, compReg.id, reg, req.user.id);
          }
        }

        audit(req.user.id, 'LAB_MARKS_SAVED', 'record_batch', batchId, `Saved ${entries.length} lab mark records.`);
      });
      res.json({ ok: true, count: entries.length });
    } catch (e) {
      return err(res, e.message || 'Unable to save lab marks.');
    }
  });

  // Sub-Tab 4: Total Internal Mark Calculation Sheet
  app.get(['/api/faculty/teaching/:offeringId/internal-calculation', '/api/faculty/teaching/:offeringId/calculation'], auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    ensureDefaultAssessmentItems(offering);
    const isLab = isLabOffering(offering);

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, offering.class_group_id);

    const components = all(`
      SELECT id, code, name, kind, max_score, weight
      FROM assessment_components
      WHERE scheme_subject_id=?
      ORDER BY sort_order, id
    `, offering.scheme_subject_id);

    const latestMarksBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const latestAttBatch = q(`
      SELECT id, status, return_reason, revision_no, submitted_at
      FROM record_batches
      WHERE subject_offering_id=? AND record_kind='ATTENDANCE'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    const totalSessions = q(`
      SELECT COALESCE(SUM(COALESCE(ats.end_period - ats.start_period + 1, ROUND(ats.duration_minutes / 60.0, 1))), 0) as n FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE rb.subject_offering_id=? AND ats.session_status='HELD'
    `, offering.offering_id).n;

    const internalRecs = all(`
      SELECT * FROM student_internal_marks
      WHERE subject_offering_id=?
    `, offering.offering_id);

    const scores = latestMarksBatch ? all(`
      SELECT semester_enrollment_id, assessment_component_id, score
      FROM mark_entries
      WHERE record_batch_id=?
    `, latestMarksBatch.id) : [];

    const internalMax = 50;

    const matrix = students.map(st => {
      const attCount = q(`
        SELECT COALESCE(SUM(COALESCE(ae.attended_hours, CASE WHEN ae.status IN ('PRESENT', 'LATE') THEN (COALESCE(ats.end_period - ats.start_period + 1, 1)) ELSE 0 END)), 0) as n FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        WHERE ae.semester_enrollment_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
      `, st.enrollment_id, offering.offering_id).n;

      const attRate = totalSessions > 0 ? Math.round((attCount / totalSessions) * 1000) / 10 : 100;
      const recommendedReg = regularityFromAttendanceRate(attRate);
      const sim = internalRecs.find(r => r.semester_enrollment_id === st.enrollment_id);

      if (isLab) {
        const practical = sim?.lab_practical_record_viva ?? 0;
        const exam = sim?.lab_internal_exam ?? 0;
        const reg = sim?.lab_regularity ?? null;
        const effectiveReg = reg !== null ? reg : recommendedReg;
        const labCalc = computeLabInternal(practical, exam, effectiveReg, sim?.lab_remarks);

        return {
          ...st,
          totalSessions,
          attendedSessions: attCount,
          attendanceRate: attRate,
          below75: attRate < 75,
          practicalRecordViva: practical,
          internalExam: exam,
          regularityMark: reg,
          recommendedRegularity: recommendedReg,
          remarks: sim?.lab_remarks || '',
          assignmentTotal: practical,
          assignmentMax: 30,
          seriesTotal: exam,
          seriesMax: 15,
          finalInternalMark: labCalc.totalInternal,
          internalMax
        };
      }

      // Theory calculation: A1, A2, S1, S2, S3, Regularity
      let a1 = sim?.assignment_1;
      let a2 = sim?.assignment_2;
      let s1 = sim?.series_1;
      let s2 = sim?.series_2;
      let s3 = sim?.series_3;

      // Fallback to component scores if not populated in student_internal_marks yet
      if (a1 === undefined || a1 === null) {
        const assignComps = components.filter(c => c.kind === 'ASSIGNMENT');
        if (assignComps[0]) {
          const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === assignComps[0].id);
          if (sc) a1 = Number(sc.score);
        }
        if (assignComps[1]) {
          const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === assignComps[1].id);
          if (sc) a2 = Number(sc.score);
        }
      }

      if (s1 === undefined || s1 === null) {
        const seriesComps = components.filter(c => c.kind === 'SERIES_EXAM');
        if (seriesComps[0]) {
          const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === seriesComps[0].id);
          if (sc) s1 = Number(sc.score);
        }
        if (seriesComps[1]) {
          const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === seriesComps[1].id);
          if (sc) s2 = Number(sc.score);
        }
        if (seriesComps[2]) {
          const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === seriesComps[2].id);
          if (sc) s3 = Number(sc.score);
        }
      }

      const reg = sim?.regularity_mark ?? null;
      const effectiveReg = reg !== null ? reg : recommendedReg;
      const theoryCalc = computeTheoryInternal(a1, a2, s1, s2, s3, effectiveReg);

      return {
        ...st,
        totalSessions,
        attendedSessions: attCount,
        attendanceRate: attRate,
        below75: attRate < 75,
        assignment1: a1 ?? null,
        assignment2: a2 ?? null,
        finalAssignment: theoryCalc.finalAssignment,
        series1: s1 ?? null,
        series2: s2 ?? null,
        series3: s3 ?? null,
        bestSeries: theoryCalc.bestSeries,
        finalSeries: theoryCalc.finalSeries,
        regularityMark: reg,
        recommendedRegularity: recommendedReg,
        assignmentTotal: theoryCalc.finalAssignment,
        assignmentMax: 15,
        seriesTotal: theoryCalc.finalSeries,
        seriesMax: 30,
        finalInternalMark: theoryCalc.totalInternal,
        internalMax
      };
    });

    const isSubmitted = (latestMarksBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestMarksBatch.status)) ||
                        (latestAttBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestAttBatch.status));

    const overallStatus = latestMarksBatch?.status || latestAttBatch?.status || 'DRAFT';
    const returnReason = latestMarksBatch?.return_reason || latestAttBatch?.return_reason || null;

    res.json({
      offering,
      isLab,
      matrix,
      internalMax,
      components,
      isSubmitted: !!isSubmitted,
      overallStatus,
      returnReason,
      latestMarksBatch,
      latestAttBatch
    });
  });

  // Save Regularity / Internal Calculations
  app.post(['/api/faculty/teaching/:offeringId/internal-calculation', '/api/faculty/teaching/:offeringId/calculation'], auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return err(res, 'Calculation entries are required.');

    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Mark record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    const isLab = isLabOffering(offering);

    for (const e of entries) {
      if (e.regularityMark !== undefined && e.regularityMark !== null && e.regularityMark !== '') {
        const val = Number(e.regularityMark);
        if (!Number.isFinite(val) || val < 0 || val > 5) {
          return err(res, 'Regularity mark must be between 0 and 5.');
        }
      }
      if (isLab) {
        if (e.practicalRecordViva !== undefined && e.practicalRecordViva !== null && e.practicalRecordViva !== '') {
          const val = Number(e.practicalRecordViva);
          if (!Number.isFinite(val) || val < 0 || val > 30) return err(res, 'Lab practical mark must be between 0 and 30.');
        }
        if (e.internalExam !== undefined && e.internalExam !== null && e.internalExam !== '') {
          const val = Number(e.internalExam);
          if (!Number.isFinite(val) || val < 0 || val > 15) return err(res, 'Lab internal exam mark must be between 0 and 15.');
        }
      }
    }

    try {
      tx(() => {
        let batchId;
        if (!latestBatch || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(latestBatch.status)) {
          const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM record_batches WHERE subject_offering_id=? AND record_kind=\'MARKS\'', offering.offering_id)).n;
          const r = run(
            'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
            offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
          );
          batchId = Number(r.lastInsertRowid);
        } else {
          batchId = latestBatch.id;
        }

        ensureDefaultAssessmentItems(offering);
        const compReg = q(`SELECT id FROM assessment_components WHERE scheme_subject_id=? AND kind='REGULARITY'`, offering.scheme_subject_id);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const reg = (e.regularityMark !== undefined && e.regularityMark !== null && e.regularityMark !== '') ? Number(e.regularityMark) : null;
          const updateFields = isLab ? {
            is_lab: 1,
            lab_regularity: reg,
            lab_practical_record_viva: (e.practicalRecordViva !== undefined && e.practicalRecordViva !== null && e.practicalRecordViva !== '') ? Number(e.practicalRecordViva) : undefined,
            lab_internal_exam: (e.internalExam !== undefined && e.internalExam !== null && e.internalExam !== '') ? Number(e.internalExam) : undefined,
            lab_remarks: e.remarks || undefined
          } : {
            regularity_mark: reg
          };

          syncInternalMarksRecord(batchId, offering, enrollment, req.user.id, updateFields);

          if (compReg && reg !== null) {
            run(`INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by)
                 VALUES(1,?,?,?,?,?,?) ON CONFLICT(record_batch_id,semester_enrollment_id,assessment_component_id) DO UPDATE SET score=excluded.score`,
                 batchId, offering.class_group_id, enrollment, compReg.id, reg, req.user.id);
          }
        }

        audit(req.user.id, 'INTERNAL_CALCULATION_SAVED', 'record_batch', batchId, `Saved regularity and calculated internals for ${entries.length} students.`);
      });
      res.json({ ok: true, count: entries.length });
    } catch (e) {
      return err(res, e.message || 'Unable to save internal calculation.');
    }
  });

  // Submit Subject Record to Class Tutor
  app.post('/api/faculty/teaching/:offeringId/submit', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    // Look up latest attendance and marks batches
    let attBatch = q(`
      SELECT id, status FROM record_batches
      WHERE subject_offering_id=? AND record_kind='ATTENDANCE'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    let marksBatch = q(`
      SELECT id, status FROM record_batches
      WHERE subject_offering_id=? AND record_kind='MARKS'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    // If no draft batch exists yet, create one
    if (!attBatch) {
      const rev = 1;
      const r = run(
        'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'ATTENDANCE\',?,\'DRAFT\',?)',
        offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
      );
      attBatch = { id: Number(r.lastInsertRowid), status: 'DRAFT' };
    }

    if (!marksBatch) {
      const rev = 1;
      const r = run(
        'INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,\'MARKS\',?,\'DRAFT\',?)',
        offering.offering_id, offering.class_group_id, rev, req.facultyStaffId
      );
      marksBatch = { id: Number(r.lastInsertRowid), status: 'DRAFT' };
    }

    tx(() => {
      run('UPDATE record_batches SET status=\'SUBMITTED_TO_TUTOR\', submitted_at=? WHERE id IN (?,?)', now(), attBatch.id, marksBatch.id);

      // Notify the class tutor
      const tutor = q(`
        SELECT sp.user_id, sp.legal_name FROM class_tutor_assignments cta
        JOIN staff_profiles sp ON sp.id=cta.staff_id
        WHERE cta.class_group_id=? AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
      `, offering.class_group_id);

      if (tutor) {
        notify(
          tutor.user_id,
          'RECORD_SUBMITTED',
          'Subject Record Submitted',
          `Faculty submitted ${offering.subject_code} (${offering.subject_title}) for class ${offering.class_name} review.`,
          attBatch.id
        );
      }

      audit(req.user.id, 'FACULTY_SUBJECT_SUBMITTED', 'subject_offering', offering.offering_id, `Submitted ${offering.subject_code} to Class Tutor.`);
    });

    res.json({ ok: true, message: 'Subject record successfully submitted to Class Tutor.' });
  });

  // Withdraw Subject Record Submission from Class Tutor (while in SUBMITTED_TO_TUTOR)
  app.post('/api/faculty/teaching/:offeringId/withdraw', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const batches = all(`
      SELECT id, status FROM record_batches
      WHERE subject_offering_id=? AND status='SUBMITTED_TO_TUTOR'
    `, offering.offering_id);

    if (!batches.length) {
      return err(res, 'No batches currently in SUBMITTED_TO_TUTOR status to withdraw.', 400);
    }

    tx(() => {
      run(`UPDATE record_batches SET status='DRAFT', submitted_at=NULL WHERE subject_offering_id=? AND status='SUBMITTED_TO_TUTOR'`, offering.offering_id);
      audit(req.user.id, 'FACULTY_SUBJECT_SUBMISSION_WITHDRAWN', 'subject_offering', offering.offering_id, `Withdrew submission of ${offering.subject_code} from Class Tutor.`);
    });

    res.json({ ok: true, message: 'Subject submission withdrawn. Batches returned to Draft.' });
  });

  // --------------------------------------------------------------------------
  // 3. MY CLASS ENDPOINTS (STRICTLY FOR ACTIVE CLASS TUTORS)
  // --------------------------------------------------------------------------

  // Class Overview
  app.get('/api/faculty/class/overview', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const classGroupId = tutorClass.class_group_id;

    // 1. Student admission counts (Total, Regular, Lateral)
    const countRow = q(`
      SELECT 
        COUNT(se.id) as total,
        SUM(CASE WHEN ac.code = 'LATERAL' THEN 1 ELSE 0 END) as lateral,
        SUM(CASE WHEN ac.code != 'LATERAL' OR ac.code IS NULL THEN 1 ELSE 0 END) as regular
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
      LEFT JOIN intakes i ON i.id = spe.intake_id
      LEFT JOIN admission_categories ac ON ac.id = i.category_id
      WHERE se.class_group_id = ? AND se.status = 'ACTIVE'
    `, classGroupId);

    const studentsCount = {
      total: countRow?.total || 0,
      regular: countRow?.regular || 0,
      lateral: countRow?.lateral || 0
    };

    // 2. Mapped subjects & readiness
    const rawSubjects = all(`
      SELECT so.id as offering_id, s.code as subject_code, s.title as subject_title, s.credits,
             dept.code as department_code,
             st.legal_name as faculty_name, d.code as faculty_dept,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC LIMIT 1) as attendance_status,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC LIMIT 1) as marks_status
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      LEFT JOIN departments dept ON dept.id=s.owning_department_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL
      LEFT JOIN staff_profiles st ON st.id=fa.staff_id
      LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=st.id AND sdm.status='ACTIVE'
      LEFT JOIN departments d ON d.id=sdm.department_id
      WHERE so.class_group_id=? AND so.status='ACTIVE'
      ORDER BY s.code
    `, classGroupId);

    const subjects = rawSubjects.map(s => {
      let overall_status = 'DRAFT';
      if (s.attendance_status === 'APPROVED' && s.marks_status === 'APPROVED') {
        overall_status = 'FINAL_LOCKED';
      } else if (['ACCEPTED_BY_TUTOR', 'APPROVED'].includes(s.attendance_status) && ['ACCEPTED_BY_TUTOR', 'APPROVED'].includes(s.marks_status)) {
        overall_status = 'ACCEPTED_BY_TUTOR';
      } else if (['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(s.attendance_status) || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(s.marks_status)) {
        overall_status = 'RETURNED';
      } else if (s.attendance_status === 'SUBMITTED_TO_TUTOR' || s.marks_status === 'SUBMITTED_TO_TUTOR') {
        overall_status = 'SUBMITTED_TO_TUTOR';
      } else if (s.attendance_status === 'IN_HOD_PACKAGE' || s.marks_status === 'IN_HOD_PACKAGE') {
        overall_status = 'IN_HOD_PACKAGE';
      }
      return { ...s, overall_status };
    });

    const totalSubjects = subjects.length;
    const verifiedSubjects = subjects.filter(s => ['ACCEPTED_BY_TUTOR', 'FINAL_LOCKED'].includes(s.overall_status)).length;
    const pendingReviewSubjects = subjects.filter(s => s.overall_status === 'SUBMITTED_TO_TUTOR').length;
    const returnedSubjects = subjects.filter(s => s.overall_status === 'RETURNED').length;
    const draftSubjects = totalSubjects - verifiedSubjects - pendingReviewSubjects - returnedSubjects;

    const subjectsReadiness = {
      total: totalSubjects,
      verified: verifiedSubjects,
      pendingReview: pendingReviewSubjects,
      returned: returnedSubjects,
      draft: Math.max(0, draftSubjects)
    };

    // 3. Class Attendance Health (Average rate % + count < 75%)
    const studentAttendanceRows = all(`
      SELECT se.id as enrollment_id,
             COALESCE(SUM(COALESCE(ats.end_period - ats.start_period + 1, ROUND(ats.duration_minutes / 60.0, 1))), 0) as total_recorded,
             COALESCE(SUM(COALESCE(ae.attended_hours, CASE WHEN ae.status IN ('PRESENT', 'LATE') THEN (COALESCE(ats.end_period - ats.start_period + 1, 1)) ELSE 0 END)), 0) as attended
      FROM semester_enrollments se
      LEFT JOIN attendance_entries ae ON ae.semester_enrollment_id = se.id
      LEFT JOIN attendance_sessions ats ON ats.id = ae.session_id
      LEFT JOIN record_batches rb ON rb.id = ats.record_batch_id AND rb.record_kind = 'ATTENDANCE'
      WHERE se.class_group_id = ? AND se.status = 'ACTIVE'
      GROUP BY se.id
    `, classGroupId);

    let shortageCount = 0;
    let totalRateSum = 0;
    const evaluatedCount = studentAttendanceRows.length;

    for (const row of studentAttendanceRows) {
      if (row.total_recorded > 0) {
        const rate = (row.attended / row.total_recorded) * 100;
        totalRateSum += rate;
        if (rate < 75) shortageCount++;
      } else {
        totalRateSum += 100; // No recorded sessions yet
      }
    }

    const averageRate = evaluatedCount > 0 ? Math.round((totalRateSum / evaluatedCount) * 10) / 10 : 100.0;
    const attendanceHealth = {
      averageRate,
      shortageCount
    };

    // 4. Activity Attendance Hours Granted
    const actRow = q(`
      SELECT COALESCE(SUM(duration_minutes), 0) / 60.0 as hours
      FROM additional_activity_sessions
      WHERE class_group_id = ?
    `, classGroupId);
    const activityHoursGranted = Number(actRow?.hours || 0);

    // 5. Class Package Status
    const pkgRow = q(`
      SELECT status FROM class_packages
      WHERE class_group_id = ?
      ORDER BY revision_no DESC LIMIT 1
    `, classGroupId);
    const packageStatus = pkgRow?.status || tutorClass.package_status || 'DRAFT';
    const isPackageReady = totalSubjects > 0 && verifiedSubjects === totalSubjects;

    // 6. Progression Gate
    const progressionGate = {
      allowed: Boolean(tutorClass.tutor_progression_allowed),
      status: tutorClass.tutor_progression_allowed ? 'OPEN' : 'LOCKED'
    };

    // 7. Action Alerts Strip
    const alerts = [];
    if (pendingReviewSubjects > 0) {
      alerts.push({
        id: 'pending-submissions',
        type: 'REVIEW',
        title: 'Subject Submissions Pending Review',
        message: `${pendingReviewSubjects} subject submission(s) from course instructors await your verification.`,
        jumpTab: 'submissions',
        actionLabel: 'Review Submissions'
      });
    }
    if (returnedSubjects > 0) {
      alerts.push({
        id: 'returned-submissions',
        type: 'RETURNED',
        title: 'Returned Revisions Pending',
        message: `${returnedSubjects} subject submission(s) are currently returned to faculty for corrections.`,
        jumpTab: 'submissions',
        actionLabel: 'Inspect Submissions'
      });
    }
    if (shortageCount > 0) {
      alerts.push({
        id: 'attendance-shortage',
        type: 'ATTENDANCE_SHORTAGE',
        title: 'Attendance Shortage Alert',
        message: `${shortageCount} student(s) currently fall below the university-mandated 75% attendance threshold.`,
        jumpTab: 'submissions',
        actionLabel: 'Check Attendance'
      });
    }
    if (isPackageReady && packageStatus === 'DRAFT') {
      alerts.push({
        id: 'package-ready',
        type: 'PACKAGE_READY',
        title: 'Class Package Ready for HoD',
        message: 'All curriculum subjects are fully verified. You can now submit the complete class package to the Head of Department.',
        jumpTab: 'submissions',
        actionLabel: 'Submit Package to HoD'
      });
    }
    if (tutorClass.tutor_progression_allowed) {
      alerts.push({
        id: 'progression-window-open',
        type: 'PROGRESSION_OPEN',
        title: 'Semester Progression Window Enabled',
        message: 'The Head of Department has unlocked semester progression for this class group.',
        jumpTab: 'progression',
        actionLabel: 'Open Progression'
      });
    }

    res.json({
      tutorClass,
      studentsCount,
      subjectsReadiness,
      attendanceHealth,
      activityHoursGranted,
      packageStatus,
      isPackageReady,
      progressionGate,
      alerts,
      subjects,
      totalSubjects,
      verifiedSubjects
    });
  });

  // Sub-Tab 1: Student Admissions
  app.get('/api/faculty/class/students', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const students = all(`
      SELECT sp.id as student_id, se.id as enrollment_id, sp.register_number, sp.legal_name,
             u.id as user_id, u.status as account_status, u.must_change_password,
             (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) as email,
             ac.name as category_name, spe.admitted_on, se.status as enrollment_status
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      JOIN users u ON u.id=sp.user_id
      JOIN intakes i ON i.id=spe.intake_id
      JOIN admission_categories ac ON ac.id=i.category_id
      WHERE se.class_group_id=?
      ORDER BY sp.register_number
    `, tutorClass.class_group_id);

    for (const st of students) {
      const minor = q(`
        SELECT me.id, me.current_minor_semester, me.status, me.stopped_at_semester,
               mt.track_code, mt.title as track_title, mt.start_semester, mt.end_semester,
               d.code as offering_dept_code
        FROM minor_enrollments me
        JOIN minor_tracks mt ON mt.id=me.track_id
        JOIN departments d ON d.id=mt.offering_department_id
        WHERE me.student_id=?
        LIMIT 1
      `, st.student_id);
      st.minor_info = minor ? {
        track_title: minor.track_title,
        offering_dept_code: minor.offering_dept_code,
        range_label: `S${minor.start_semester}–S${minor.end_semester}`,
        status: minor.status,
        current_minor_semester: minor.current_minor_semester,
        stopped_at_semester: minor.stopped_at_semester
      } : null;
    }

    const admissionGate = cohortLifecycle.getAdmissionGateStatus(db, tutorClass.class_group_id);
    res.json({ items: students, students, classGroup: tutorClass, admissionGate });
  });

  // Admit new student
  app.post('/api/faculty/class/students', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const name = String(req.body?.legalName || req.body?.name || '').trim();
    const reg = String(req.body?.registerNumber || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const requestedEntryType = String(req.body?.entryType || req.body?.admissionCategory || '').trim().toLowerCase() === 'lateral' ? 'lateral' : 'regular';

    if (name.length < 3 || name.length > 160 || !/^[A-Z0-9-]{4,40}$/.test(reg)) {
      return err(res, 'Valid student name (min 3 chars) and register number (alphanumeric, min 4 chars) are required.');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return err(res, 'Enter a valid email address.');
    }
    if (email && q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='EMAIL' AND (blind_hash=? OR value_normalized=?)", hashLookup(email), email)) {
      return err(res, `Email ${email} is already in use by another student.`, 409);
    }

    let gateCheck;
    try {
      gateCheck = cohortLifecycle.checkStudentAdmissionGate(db, {
        classGroupId: tutorClass.class_group_id,
        requestedEntryType
      });
    } catch (gateErr) {
      return err(res, gateErr.message, gateErr.status || 403);
    }

    const group = q(`
      SELECT cg.id, cg.semester_id, cg.academic_year_id, sv.id as scheme_version_id, sc.program_id
      FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      WHERE cg.id=? AND cg.institution_id=1
    `, tutorClass.class_group_id);

    if (!group) return err(res, 'Assigned class not found.', 404);

    const ensuredIntakeId = cohortLifecycle.ensureIntakeForClassGroup(db, group.id, gateCheck.entryType);
    let intake = ensuredIntakeId ? { id: ensuredIntakeId } : null;

    if (!intake) {
      // Auto-provision intake for this program & scheme version so student admission never fails on clean setups
      let cat = q("SELECT id FROM admission_categories WHERE institution_id=1 AND status='ACTIVE' ORDER BY id ASC LIMIT 1");
      if (!cat) {
        run("INSERT OR IGNORE INTO admission_categories(id,institution_id,code,name) VALUES(1,1,'REGULAR','Regular Admission'),(2,1,'LATERAL','Lateral Entry')");
        cat = q("SELECT id FROM admission_categories WHERE institution_id=1 AND status='ACTIVE' ORDER BY id ASC LIMIT 1");
      }
      const catId = cat ? cat.id : 1;
      const intakeCode = `INTAKE-${group.program_id}-${group.scheme_version_id}-${group.academic_year_id}`;
      const existingAnyIntake = q("SELECT id FROM intakes WHERE institution_id=1 AND code=?", intakeCode);
      if (existingAnyIntake) {
        run("UPDATE intakes SET admission_open=1, status='ACTIVE' WHERE id=?", existingAnyIntake.id);
        intake = existingAnyIntake;
      } else {
        const newIntake = run("INSERT INTO intakes(institution_id, program_id, scheme_version_id, category_id, academic_year_id, code, admission_open, status) VALUES(1, ?, ?, ?, ?, ?, 1, 'ACTIVE')",
          group.program_id, group.scheme_version_id, catId, group.academic_year_id, intakeCode);
        intake = { id: Number(newIntake.lastInsertRowid) };
      }
    }

    // Check duplicate register number
    const dupReg = q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='REGISTER_NO' AND value_normalized=? LIMIT 1", reg.toLowerCase());
    if (dupReg) return err(res, `Register number ${reg} is already assigned to an existing student.`, 409);

    const DEFAULT_ACCOUNT_PASSWORD = ctx.DEFAULT_ACCOUNT_PASSWORD || cryptoUtils.DEFAULT_ACCOUNT_PASSWORD || 'password';
    const tempPassword = DEFAULT_ACCOUNT_PASSWORD;
    const passH = passwordHash(tempPassword);

    try {
      const student = tx(() => {
        const user = run(
          'INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)',
          name, passH
        ).lastInsertRowid;

        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'REGISTER_NO',?)", user, reg.toLowerCase());
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'USERNAME',?)", user, reg.toLowerCase());
        if (email) {
          const encEmail = encryptField(email.toLowerCase());
          const blindEmail = hashLookup(email.toLowerCase());
          run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", user, encEmail, blindEmail);
          run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, user);
        }

        const sp = run(
          'INSERT INTO student_profiles(institution_id,user_id,register_number,legal_name,cohort_id,entry_type,academic_status,admission_cohort_year) VALUES(1,?,?,?,?,?,?,?)',
          user, reg, name, gateCheck.cohort?.id || null, gateCheck.entryType || 'regular', 'active', gateCheck.cohort?.cohort_code || null
        ).lastInsertRowid;
        run("INSERT INTO user_roles(institution_id,user_id,role_code) VALUES(1,?,'STUDENT')", user);

        const pe = run(
          "INSERT INTO student_program_enrollments(institution_id,student_id,intake_id,program_id,scheme_version_id,admitted_on) VALUES(1,?,?,?,?,date('now'))",
          sp, intake.id, group.program_id, group.scheme_version_id
        ).lastInsertRowid;

        const se = run(
          "INSERT INTO semester_enrollments(institution_id,program_enrollment_id,semester_id,academic_year_id,class_group_id,started_on) VALUES(1,?,?,?,?,date('now'))",
          pe, group.semester_id, group.academic_year_id, group.id
        ).lastInsertRowid;

        audit(req.user.id, 'STUDENT_ADMITTED', 'student', Number(sp), `Admitted into ${tutorClass.class_name}`);
        return { studentId: Number(sp), enrollmentId: Number(se) };
      });

      res.status(201).json({
        ok: true,
        ...student,
        username: reg,
        temporaryPassword: tempPassword,
        oneTime: true
      });
    } catch (e) {
      console.error('Student admission error:', e);
      return err(res, e.message || 'Unable to complete student admission.', 400);
    }
  });

  // Edit student profile
  app.put('/api/faculty/class/students/:id', auth, csrf, requireClassTutor, (req, res) => {
    const studentId = safeInt(req.params.id);
    const tutorClass = req.tutorClass;
    const name = String(req.body?.legalName || '').trim();
    const reg = String(req.body?.registerNumber || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const admissionCategory = String(req.body?.admissionCategory || '').trim().toUpperCase();
    const status = String(req.body?.status || '').trim().toUpperCase();

    if (!studentId || name.length < 3) return err(res, 'Valid student name is required.');

    const sp = q(`
      SELECT sp.id, sp.user_id, sp.register_number, sp.legal_name, spe.id as pe_id, se.id as enrollment_id
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.student_id=sp.id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
      WHERE sp.id=? AND se.class_group_id=?
    `, studentId, tutorClass.class_group_id);

    if (!sp) return err(res, 'Student record not found in your assigned class.', 404);

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return err(res, 'Enter a valid email address.');
    }
    if (email) {
      const dupEmail = q("SELECT user_id FROM user_identifiers WHERE institution_id=1 AND kind='EMAIL' AND (blind_hash=? OR value_normalized=?) AND user_id<>? LIMIT 1", hashLookup(email), email, sp.user_id);
      if (dupEmail) return err(res, `Email ${email} is already in use by another student.`, 409);
    }

    if (reg && reg.toLowerCase() !== sp.register_number.toLowerCase()) {
      const dup = q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind IN ('REGISTER_NO', 'USERNAME') AND value_normalized=? AND user_id<>? LIMIT 1", reg.toLowerCase(), sp.user_id);
      if (dup) return err(res, `Register number ${reg} is already assigned to another student.`, 409);
    }

    tx(() => {
      run('UPDATE student_profiles SET legal_name=? WHERE id=?', name, studentId);
      run('UPDATE users SET display_name=? WHERE id=?', name, sp.user_id);

      if (reg && reg.toLowerCase() !== sp.register_number.toLowerCase()) {
        run('UPDATE student_profiles SET register_number=? WHERE id=?', reg, studentId);
        run("UPDATE user_identifiers SET value_normalized=? WHERE user_id=? AND kind='REGISTER_NO'", reg.toLowerCase(), sp.user_id);
        run("UPDATE user_identifiers SET value_normalized=? WHERE user_id=? AND kind='USERNAME'", reg.toLowerCase(), sp.user_id);
      }

      if (email) {
        const existingEmail = q("SELECT id FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", sp.user_id);
        const encEmail = encryptField(email.toLowerCase());
        const blindEmail = hashLookup(email.toLowerCase());
        if (existingEmail) {
          run("UPDATE user_identifiers SET value_normalized=?, blind_hash=? WHERE id=?", encEmail, blindEmail, existingEmail.id);
        } else {
          run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", sp.user_id, encEmail, blindEmail);
        }
        run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, sp.user_id);
      } else {
        run("UPDATE users SET email_encrypted=NULL, email_hash=NULL WHERE id=?", sp.user_id);
        run("DELETE FROM user_identifiers WHERE user_id=? AND kind='EMAIL'", sp.user_id);
      }

      if (admissionCategory && ['REGULAR', 'LATERAL'].includes(admissionCategory)) {
        const cat = q("SELECT id FROM admission_categories WHERE code=? OR name=?", admissionCategory, admissionCategory);
        if (cat) {
          const group = q(`SELECT sc.program_id, sv.id as scheme_version_id FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id WHERE cg.id=?`, tutorClass.class_group_id);
          if (group) {
            const intake = q("SELECT id FROM intakes WHERE category_id=? AND program_id=? LIMIT 1", cat.id, group.program_id);
            if (intake) {
              run("UPDATE student_program_enrollments SET intake_id=? WHERE student_id=?", intake.id, studentId);
            }
          }
        }
      }

      if (status && ['ACTIVE', 'DISABLED'].includes(status)) {
        run('UPDATE users SET status=?, updated_at=? WHERE id=?', status, now(), sp.user_id);
        run('UPDATE student_profiles SET status=? WHERE id=?', status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE', studentId);
        if (status === 'DISABLED') {
          run('UPDATE web_sessions SET revoked_at=? WHERE user_id=?', now(), sp.user_id);
        }
      }

      audit(req.user.id, 'STUDENT_PROFILE_UPDATED', 'student', studentId, `Updated by Class Tutor: ${name}`);
    });

    res.json({ ok: true, legalName: name, registerNumber: reg || sp.register_number });
  });

  // Reset / Set student custom password
  app.post('/api/faculty/class/students/:id/reset-password', auth, csrf, requireClassTutor, (req, res) => {
    const studentId = safeInt(req.params.id);
    const tutorClass = req.tutorClass;

    const sp = q(`
      SELECT sp.id, sp.user_id, sp.register_number, sp.legal_name
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.student_id=sp.id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
      WHERE sp.id=? AND se.class_group_id=?
    `, studentId, tutorClass.class_group_id);

    if (!sp) return err(res, 'Student not found in your assigned class.', 404);

    let password = String(req.body?.password || '').trim();
    const mustChangePassword = req.body?.mustChangePassword !== false;

    if (password) {
      if (password.length < 8) {
        return err(res, 'Password must be at least 8 characters long.', 400);
      }
    } else {
      password = crypto.randomBytes(9).toString('base64url') + '!A1';
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');

    tx(() => {
      run('UPDATE users SET password_hash=?, must_change_password=?, updated_at=? WHERE id=?',
        `scrypt$${salt}$${hash}`, mustChangePassword ? 1 : 0, now(), sp.user_id);
      run('UPDATE web_sessions SET revoked_at=? WHERE user_id=?', now(), sp.user_id);
      audit(req.user.id, 'STUDENT_PASSWORD_RESET', 'student', studentId, 'Password updated by Class Tutor');
    });

    res.json({
      ok: true,
      username: sp.register_number,
      password,
      temporaryPassword: password,
      mustChangePassword
    });
  });

  // Toggle student status
  app.post('/api/faculty/class/students/:id/status', auth, csrf, requireClassTutor, (req, res) => {
    const studentId = safeInt(req.params.id);
    const tutorClass = req.tutorClass;
    const status = String(req.body?.status || '').toUpperCase();

    if (!studentId || !['ACTIVE', 'DISABLED'].includes(status)) {
      return err(res, 'Valid student status (ACTIVE or DISABLED) is required.');
    }

    const sp = q(`
      SELECT sp.id, sp.user_id, sp.register_number, sp.legal_name
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.student_id=sp.id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
      WHERE sp.id=? AND se.class_group_id=?
    `, studentId, tutorClass.class_group_id);

    if (!sp) return err(res, 'Student not found in your assigned class.', 404);

    tx(() => {
      run('UPDATE users SET status=?, updated_at=? WHERE id=?', status, now(), sp.user_id);
      run('UPDATE student_profiles SET status=? WHERE id=?', status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE', studentId);
      if (status === 'DISABLED') {
        run('UPDATE web_sessions SET revoked_at=? WHERE user_id=?', now(), sp.user_id);
      }
      audit(req.user.id, 'STUDENT_STATUS_TOGGLED', 'student', studentId, `Status set to ${status} by Class Tutor.`);
    });

    res.json({ ok: true, status });
  });

  // Revoke / Delete or Deactivate student
  app.post('/api/faculty/class/students/:id/revoke', auth, csrf, requireClassTutor, (req, res) => {
    const studentId = safeInt(req.params.id);
    const tutorClass = req.tutorClass;

    const sp = q(`
      SELECT sp.id, sp.user_id, sp.register_number, sp.legal_name, spe.id as pe_id, se.id as se_id
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.student_id=sp.id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
      WHERE sp.id=? AND se.class_group_id=?
    `, studentId, tutorClass.class_group_id);

    if (!sp) return err(res, 'Student not found in your assigned class.', 404);

    // Check attendance entries, marks entries, and activity attendance
    const attCount = q(`
      SELECT COUNT(*) as c FROM attendance_entries
      WHERE semester_enrollment_id IN (
        SELECT se.id FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        WHERE spe.student_id=?
      )
    `, studentId)?.c || 0;

    const marksCount = q(`
      SELECT COUNT(*) as c FROM mark_entries
      WHERE semester_enrollment_id IN (
        SELECT se.id FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        WHERE spe.student_id=?
      )
    `, studentId)?.c || 0;

    const actCount = q(`
      SELECT COUNT(*) as c FROM additional_activity_attendance
      WHERE semester_enrollment_id IN (
        SELECT se.id FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        WHERE spe.student_id=?
      )
    `, studentId)?.c || 0;

    if (attCount === 0 && marksCount === 0 && actCount === 0) {
      // Clean hard delete (undo erroneous admission)
      tx(() => {
        run('DELETE FROM semester_enrollments WHERE program_enrollment_id IN (SELECT id FROM student_program_enrollments WHERE student_id=?)', studentId);
        run('DELETE FROM student_program_enrollments WHERE student_id=?', studentId);
        run('DELETE FROM student_profiles WHERE id=?', studentId);
        run('DELETE FROM user_identifiers WHERE user_id=?', sp.user_id);
        run('DELETE FROM user_roles WHERE user_id=?', sp.user_id);
        run('DELETE FROM web_sessions WHERE user_id=?', sp.user_id);
        run('DELETE FROM users WHERE id=?', sp.user_id);
        audit(req.user.id, 'STUDENT_ADMISSION_REVOKED', 'student', studentId, `Deleted student ${sp.register_number} (${sp.legal_name}) admission cleanly.`);
      });
      return res.json({ ok: true, deleted: true, message: `Student admission for ${sp.legal_name} (${sp.register_number}) has been completely deleted.` });
    } else {
      // Non-destructive soft deactivate
      tx(() => {
        run("UPDATE users SET status='DISABLED', updated_at=? WHERE id=?", now(), sp.user_id);
        run("UPDATE student_profiles SET status='INACTIVE' WHERE id=?", studentId);
        run("UPDATE semester_enrollments SET status='WITHDRAWN' WHERE program_enrollment_id IN (SELECT id FROM student_program_enrollments WHERE student_id=?)", studentId);
        run('UPDATE web_sessions SET revoked_at=? WHERE user_id=?', now(), sp.user_id);
        audit(req.user.id, 'STUDENT_DEACTIVATED', 'student', studentId, `Deactivated student ${sp.register_number} (${sp.legal_name}) due to existing academic records.`);
      });
      return res.json({
        ok: true,
        deleted: false,
        message: `Student ${sp.legal_name} has existing academic records (${attCount} attendance, ${marksCount} marks, ${actCount} activity). Account and enrollment have been deactivated to Inactive/Disabled.`
      });
    }
  });

  // Sub-Tab 2: Submissions Tracker & Review
  app.get('/api/faculty/class/submissions', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const subjects = all(`
      SELECT so.id as offering_id, s.code as subject_code, s.title as subject_title, s.credits,
             st.legal_name as faculty_name, st.employee_no as faculty_employee_no, d.name as faculty_dept,
             (SELECT COUNT(*) FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE rb.subject_offering_id=so.id AND ats.session_status='HELD') as attendance_sessions_count,
             (SELECT rb.status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC LIMIT 1) as attendance_status,
             (SELECT rb.id FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC LIMIT 1) as attendance_batch_id,
             (SELECT rb.return_reason FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC LIMIT 1) as attendance_return_reason,
             (SELECT COUNT(DISTINCT me.semester_enrollment_id) FROM mark_entries me JOIN record_batches rb ON rb.id=me.record_batch_id WHERE rb.subject_offering_id=so.id) as marks_scored_count,
             (SELECT rb.status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC LIMIT 1) as marks_status,
             (SELECT rb.id FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC LIMIT 1) as marks_batch_id,
             (SELECT rb.return_reason FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC LIMIT 1) as marks_return_reason,
             (SELECT MAX(rb.submitted_at) FROM record_batches rb WHERE rb.subject_offering_id=so.id) as latest_submission_time
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL
      LEFT JOIN staff_profiles st ON st.id=fa.staff_id
      LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=st.id AND sdm.status='ACTIVE'
      LEFT JOIN departments d ON d.id=sdm.department_id
      WHERE so.class_group_id=? AND so.status='ACTIVE'
      ORDER BY s.code
    `, tutorClass.class_group_id);

    const mappedSubjects = subjects.map(s => {
      let overall = 'DRAFT';
      if (s.attendance_status === 'APPROVED' && s.marks_status === 'APPROVED') {
        overall = 'FINAL_LOCKED';
      } else if (s.attendance_status === 'IN_HOD_PACKAGE' || s.marks_status === 'IN_HOD_PACKAGE') {
        overall = 'IN_HOD_PACKAGE';
      } else if (s.attendance_status === 'ACCEPTED_BY_TUTOR' && s.marks_status === 'ACCEPTED_BY_TUTOR') {
        overall = 'VERIFIED_BY_TUTOR';
      } else if (['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(s.attendance_status) || ['RETURNED_TO_FACULTY', 'RETURNED_BY_HOD'].includes(s.marks_status)) {
        overall = 'RETURNED';
      } else if (s.attendance_status === 'SUBMITTED_TO_TUTOR' || s.marks_status === 'SUBMITTED_TO_TUTOR') {
        overall = 'SUBMITTED_TO_TUTOR';
      }
      return {
        ...s,
        overallStatus: overall
      };
    });

    const latestPkg = q(`
      SELECT id, status, revision_no, submitted_at
      FROM class_packages
      WHERE class_group_id=?
      ORDER BY revision_no DESC LIMIT 1
    `, tutorClass.class_group_id);

    res.json({
      items: mappedSubjects,
      classGroup: tutorClass,
      latestPackage: latestPkg || null
    });
  });

  // Inspect batch drawer data
  app.get('/api/faculty/class/submissions/:batchId/inspect', auth, requireClassTutor, (req, res) => {
    const batchId = safeInt(req.params.batchId);
    const tutorClass = req.tutorClass;

    const batch = q(`
      SELECT rb.*, so.id as offering_id, s.code as subject_code, s.title as subject_title,
             st.legal_name as faculty_name
      FROM record_batches rb
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN staff_profiles st ON st.id=rb.created_by_staff_id
      WHERE rb.id=? AND rb.class_group_id=?
    `, batchId, tutorClass.class_group_id);

    if (!batch) return err(res, 'Record batch not found in your assigned class.', 404);

    let details = {};
    if (batch.record_kind === 'ATTENDANCE') {
      const sessions = all(`
        SELECT id, session_date, period_no, duration_minutes, topic_covered, session_status
        FROM attendance_sessions
        WHERE record_batch_id=?
        ORDER BY session_date DESC, period_no DESC
      `, batchId);
      details = { sessions };
    } else {
      const markEntries = all(`
        SELECT me.score, ac.name as component_name, ac.max_score, sp.register_number, sp.legal_name
        FROM mark_entries me
        JOIN assessment_components ac ON ac.id=me.assessment_component_id
        JOIN semester_enrollments se ON se.id=me.semester_enrollment_id
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        JOIN student_profiles sp ON sp.id=spe.student_id
        WHERE me.record_batch_id=?
        ORDER BY sp.register_number, ac.sort_order
      `, batchId);
      details = { markEntries };
    }

    res.json({ batch, details });
  });

  // Verify batch
  app.post('/api/faculty/class/submissions/:batchId/verify', auth, csrf, requireClassTutor, (req, res) => {
    const batchId = safeInt(req.params.batchId);
    const tutorClass = req.tutorClass;

    const b = q('SELECT * FROM record_batches WHERE id=? AND class_group_id=?', batchId, tutorClass.class_group_id);
    if (!b) return err(res, 'Record batch not found in your assigned class.', 404);
    if (!['SUBMITTED_TO_TUTOR', 'DRAFT'].includes(b.status)) {
      return err(res, 'Only submitted batches can be verified.', 409);
    }

    tx(() => {
      run('UPDATE record_batches SET status=\'ACCEPTED_BY_TUTOR\', return_reason=NULL WHERE id=?', batchId);
      const user = q('SELECT user_id FROM staff_profiles WHERE id=?', b.created_by_staff_id);
      if (user) {
        notify(user.user_id, 'RECORD_ACCEPTED', 'Subject Record Verified', 'Class Tutor verified your subject records.', batchId);
      }
      audit(req.user.id, 'TUTOR_ACCEPT', 'record_batch', batchId, 'Verified by Class Tutor.');
    });

    res.json({ ok: true, status: 'ACCEPTED_BY_TUTOR' });
  });

  // Return batch to faculty (Mandatory Return Reason Enforced)
  app.post('/api/faculty/class/submissions/:batchId/return', auth, csrf, requireClassTutor, (req, res) => {
    const batchId = safeInt(req.params.batchId);
    const tutorClass = req.tutorClass;
    const reason = String(req.body?.reason || '').trim();

    if (!reason || reason.length < 4) {
      return err(res, 'A meaningful return reason of at least 4 characters is mandatory.');
    }

    const b = q('SELECT * FROM record_batches WHERE id=? AND class_group_id=?', batchId, tutorClass.class_group_id);
    if (!b) return err(res, 'Record batch not found in your assigned class.', 404);
    if (b.status === 'APPROVED') {
      return err(res, 'Final approved records cannot be returned.', 409);
    }

    tx(() => {
      run('UPDATE record_batches SET status=\'RETURNED_TO_FACULTY\', return_reason=? WHERE id=?', reason, batchId);
      const user = q('SELECT user_id FROM staff_profiles WHERE id=?', b.created_by_staff_id);
      if (user) {
        notify(user.user_id, 'RECORD_RETURNED', 'Subject Record Returned', `Tutor returned record: ${reason}`, batchId);
      }
      audit(req.user.id, 'TUTOR_RETURN', 'record_batch', batchId, reason);
    });

    res.json({ ok: true, status: 'RETURNED_TO_FACULTY', returnReason: reason });
  });

  // Submit complete class package to HoD
  app.post('/api/faculty/class/package/submit', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const group = tutorClass.class_group_id;

    const offerings = all('SELECT id FROM subject_offerings WHERE class_group_id=? AND status=\'ACTIVE\'', group);
    if (!offerings.length) return err(res, 'This class has no active subject offerings.', 409);

    const batchIds = [];
    for (const o of offerings) {
      for (const kind of ['ATTENDANCE', 'MARKS']) {
        const b = q('SELECT id, status FROM record_batches WHERE subject_offering_id=? AND record_kind=? ORDER BY revision_no DESC LIMIT 1', o.id, kind);
        if (!b || !['ACCEPTED_BY_TUTOR', 'APPROVED'].includes(b.status)) {
          return err(res, 'Class package is incomplete: each active subject needs verified attendance and marks.', 409);
        }
        batchIds.push(b);
      }
    }

    try {
      const packageId = tx(() => {
        const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 as n FROM class_packages WHERE class_group_id=?', group)).n;
        const r = run(
          'INSERT INTO class_packages(institution_id,class_group_id,revision_no,status,submitted_by_staff_id,submitted_at) VALUES(1,?,?,\'SUBMITTED_TO_HOD\',?,?)',
          group, rev, staffId(req.user.id), now()
        );
        const pkgId = Number(r.lastInsertRowid);

        for (const b of batchIds) {
          run(
            'INSERT INTO class_package_items(institution_id,package_id,class_group_id,record_batch_id,hod_status) VALUES(1,?,?,?,?)',
            pkgId, group, b.id, b.status === 'APPROVED' ? 'APPROVED' : 'PENDING'
          );
        }

        // Set pending batches to IN_HOD_PACKAGE
        run(`
          UPDATE record_batches SET status='IN_HOD_PACKAGE'
          WHERE id IN (SELECT record_batch_id FROM class_package_items WHERE package_id=? AND hod_status='PENDING')
            AND status='ACCEPTED_BY_TUTOR'
        `, pkgId);

        // Notify HoD
        const deptInfo = q(`
          SELECT d.id as department_id FROM class_groups cg
          JOIN semesters sem ON sem.id=cg.semester_id
          JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
          JOIN schemes sc ON sc.id=sv.scheme_id
          JOIN programs p ON p.id=sc.program_id
          JOIN departments d ON d.id=p.department_id
          WHERE cg.id=?
        `, group);

        if (deptInfo) {
          const hod = q(`
            SELECT u.id as user_id FROM department_head_appointments dha
            JOIN staff_profiles sp ON sp.id=dha.staff_id
            JOIN users u ON u.id=sp.user_id
            WHERE dha.department_id=? AND dha.ends_on IS NULL
          `, deptInfo.department_id);

          if (hod) {
            notify(hod.user_id, 'PACKAGE_SUBMITTED', 'Class Package Submitted', `Complete class package for ${tutorClass.class_name} submitted for review.`, pkgId);
          }
        }

        audit(req.user.id, 'PACKAGE_SUBMITTED', 'class_package', pkgId, `Submitted ${tutorClass.class_name} package to HoD.`);
        return pkgId;
      });

      res.status(201).json({ ok: true, packageId });
    } catch (e) {
      return err(res, e.message || 'Unable to submit complete class package.');
    }
  });

  // Withdraw Class Package from HoD (while in SUBMITTED_TO_HOD)
  app.post('/api/faculty/class/package/withdraw', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const group = tutorClass.class_group_id;

    const pkg = q('SELECT id, status, revision_no FROM class_packages WHERE class_group_id=? ORDER BY revision_no DESC LIMIT 1', group);
    if (!pkg) return err(res, 'No class package found for this class.', 404);

    if (pkg.status === 'APPROVED') {
      return err(res, 'Final approved class packages are locked and cannot be withdrawn.', 409);
    }
    if (pkg.status !== 'SUBMITTED_TO_HOD') {
      return err(res, `Package is currently ${pkg.status.toLowerCase()} and cannot be withdrawn.`, 400);
    }

    tx(() => {
      run("UPDATE class_packages SET status='DRAFT' WHERE id=?", pkg.id);
      run(`
        UPDATE record_batches SET status='ACCEPTED_BY_TUTOR'
        WHERE id IN (SELECT record_batch_id FROM class_package_items WHERE package_id=?)
          AND status='IN_HOD_PACKAGE'
      `, pkg.id);

      audit(req.user.id, 'PACKAGE_WITHDRAWN', 'class_package', pkg.id, `Withdrew ${tutorClass.class_name} package from HoD review.`);
    });

    res.json({ ok: true, message: 'Class package successfully withdrawn from HoD review. Batches returned to Verified status.' });
  });

  // Sub-Tab 3: Progression (Strict HoD Permission Gate Enforced)
  app.get('/api/faculty/class/progression', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const cg = q('SELECT tutor_progression_allowed, academic_batch_id, batch_code, admission_academic_year, semester_id FROM class_groups WHERE id=?', tutorClass.class_group_id);
    const tutorProgressionAllowed = cg ? cg.tutor_progression_allowed : 0;

    let batch = null;
    if (cg?.academic_batch_id) {
      batch = q(`
        SELECT b.*, sc.name as scheme_name, d.code as department_code, d.name as department_name
        FROM academic_batches b
        JOIN academic_schemes sc ON sc.id=b.scheme_id
        JOIN departments d ON d.id=b.department_id
        WHERE b.id=?
      `, cg.academic_batch_id);
    }
    if (!batch) {
      batch = q(`
        SELECT b.*, sc.name as scheme_name, d.code as department_code, d.name as department_name
        FROM academic_batches b
        JOIN academic_schemes sc ON sc.id=b.scheme_id
        JOIN departments d ON d.id=b.department_id
        WHERE b.current_class_group_id=?
      `, tutorClass.class_group_id);
    }

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name, sem.semester_no as current_semester,
             sem.semester_no + 1 as target_semester_no,
             (SELECT pr.status FROM progression_requests pr WHERE pr.from_semester_enrollment_id=se.id ORDER BY pr.id DESC LIMIT 1) as progression_status,
             (SELECT pr.reason FROM progression_requests pr WHERE pr.from_semester_enrollment_id=se.id ORDER BY pr.id DESC LIMIT 1) as progression_reason
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      JOIN semesters sem ON sem.id=se.semester_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, tutorClass.class_group_id);

    const history = all(`
      SELECT pr.id, pr.reason, pr.status, pr.created_at, pr.decided_at,
             sp.legal_name, sp.register_number, fromsem.semester_no as from_semester,
             targetsem.semester_no as target_semester
      FROM progression_requests pr
      JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      JOIN semesters fromsem ON fromsem.id=se.semester_id
      JOIN semesters targetsem ON targetsem.id=pr.target_semester_id
      WHERE se.class_group_id=?
      ORDER BY pr.id DESC
    `, tutorClass.class_group_id);

    res.json({
      tutorProgressionAllowed,
      isLocked: tutorProgressionAllowed === 0,
      batch: batch || null,
      students,
      history,
      classGroup: tutorClass
    });
  });

  // Batch Semester Upgradation (Strictly Assigned Class Tutor under HoD Approval)
  app.post(['/api/faculty/class/progression/upgrade-batch', '/api/faculty/class/progression/advance'], auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const detainedIds = Array.isArray(req.body?.detainedEnrollmentIds) ? req.body.detainedEnrollmentIds.map(safeInt).filter(Boolean) : [];
    const reason = String(req.body?.reason || '').trim();

    // STRICT HoD PERMISSION GATE ENFORCEMENT
    const cg = q('SELECT id, semester_id, academic_year_id, section_code, display_name, tutor_progression_allowed, academic_batch_id, batch_code, admission_academic_year FROM class_groups WHERE id=?', tutorClass.class_group_id);
    if (!cg || cg.tutor_progression_allowed === 0) {
      return err(res, 'Access forbidden: semester upgradation for this class is currently locked by the Department Head. HoD must unlock progression permissions first.', 403);
    }

    let batch = cg.academic_batch_id && q('SELECT * FROM academic_batches WHERE id=?', cg.academic_batch_id);
    if (!batch) {
      batch = q('SELECT * FROM academic_batches WHERE current_class_group_id=?', tutorClass.class_group_id);
    }
    if (!batch) {
      return err(res, 'No active academic year batch is linked to this class group.', 400);
    }
    if (batch.status !== 'ACTIVE') {
      return err(res, `Batch is ${batch.status.toLowerCase()} and cannot be upgraded.`, 400);
    }

    const currentSem = batch.current_semester;
    const currentSemNo = q('SELECT semester_no FROM semesters WHERE id=?', cg.semester_id)?.semester_no || currentSem;

    if (currentSem >= 8 || currentSemNo >= 8) {
      // S8 Cohort Completes & Graduates!
      let promoted = 0;
      tx(() => {
        const activeEnrollments = all("SELECT id FROM semester_enrollments WHERE class_group_id=? AND status='ACTIVE'", cg.id);
        for (const en of activeEnrollments) {
          if (!detainedIds.includes(en.id)) {
            run("UPDATE semester_enrollments SET status='COMPLETED', completed_on=date('now') WHERE id=?", en.id);
            promoted++;
          }
        }
        run("UPDATE academic_batches SET status='GRADUATED', updated_at=CURRENT_TIMESTAMP WHERE id=?", batch.id);
        run("UPDATE class_groups SET tutor_progression_allowed=0 WHERE id=?", cg.id);
        audit(req.user.id, 'COHORT_GRADUATED', 'academic_batch', batch.id,
          `Cohort ${batch.batch_code} successfully completed Semester 8 and graduated. ${promoted} students graduated.`);
      });
      return res.json({ ok: true, graduated: true, message: `Cohort ${batch.batch_code} has successfully graduated!`, promotedCount: promoted });
    }

    const nextSemNo = currentSemNo + 1;

    // Enforce 1 Odd + 1 Even Cap: Even->Odd requires targeting a newer Active Academic Year
    let targetAyId = cg.academic_year_id;
    if (currentSemNo % 2 === 0) {
      const requestedAyId = safeInt(req.body?.targetAcademicYearId);
      if (!requestedAyId || requestedAyId === cg.academic_year_id) {
        return err(res, `Even-to-Odd semester transition (S${currentSemNo} -> S${nextSemNo}) cannot run inside the same Academic Year (1 Odd + 1 Even cap). Open the next Academic Year or use the Admin Cohort Control Board.`, 400);
      }
      const ayCheck = q("SELECT id FROM academic_years WHERE id=? AND institution_id=1 AND status='ACTIVE'", requestedAyId);
      if (!ayCheck) return err(res, 'Selected target Academic Year is invalid or inactive.', 400);
      targetAyId = ayCheck.id;
    }

    // Find next semester row in curriculum for this department & program
    let nextSemRow = null;
    const currSem = q("SELECT scheme_version_id FROM semesters WHERE id=?", cg.semester_id);
    if (currSem?.scheme_version_id) {
      const directSem = q("SELECT id as next_sem_id, semester_no FROM semesters WHERE scheme_version_id=? AND semester_no=?", currSem.scheme_version_id, nextSemNo);
      if (directSem) nextSemRow = directSem;
    }
    if (!nextSemRow) {
      nextSemRow = q(`
        SELECT sem.id as next_sem_id, sem.semester_no, sv.id as scheme_version_id, sc.id as scheme_id, p.id as program_id
        FROM semesters sem
        JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
        JOIN schemes sc ON sc.id=sv.scheme_id
        JOIN programs p ON p.id=sc.program_id
        WHERE p.department_id=? AND sem.semester_no=?
        LIMIT 1
      `, batch.department_id, nextSemNo);
    }

    if (!nextSemRow) {
      return err(res, `Target Semester S${nextSemNo} is not configured in the curriculum for this department.`, 400);
    }

    let promotedCount = 0;
    let detainedCount = 0;
    let nextCgId = null;

    tx(() => {
      // Find or create next semester class group
      const existingNextCg = q("SELECT id FROM class_groups WHERE semester_id=? AND academic_year_id=? AND section_code=?", nextSemRow.next_sem_id, targetAyId, cg.section_code);
      if (existingNextCg) {
        nextCgId = existingNextCg.id;
        run("UPDATE class_groups SET academic_batch_id=?, batch_code=?, admission_academic_year=?, status='ACTIVE' WHERE id=?",
          batch.id, batch.batch_code, batch.admission_academic_year, nextCgId);
      } else {
        const nextCgName = `${tutorClass.department_code || 'Dept'} Semester ${nextSemNo} - ${cg.section_code}`;
        const newCg = run(`
          INSERT INTO class_groups(institution_id, semester_id, academic_year_id, section_code, display_name, status, tutor_progression_allowed, academic_batch_id, batch_code, admission_academic_year)
          VALUES(1, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, ?)
        `, nextSemRow.next_sem_id, targetAyId, cg.section_code, nextCgName, batch.id, batch.batch_code, batch.admission_academic_year);
        nextCgId = Number(newCg.lastInsertRowid);
      }

      // Promote eligible students
      const activeEnrollments = all(`
        SELECT se.id as enrollment_id, se.program_enrollment_id, sp.register_number, sp.legal_name
        FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        JOIN student_profiles sp ON sp.id=spe.student_id
        WHERE se.class_group_id=? AND se.status='ACTIVE'
      `, cg.id);

      for (const en of activeEnrollments) {
        if (detainedIds.includes(en.enrollment_id)) {
          detainedCount++;
          continue; // Detained student remains in current semester enrollment
        }
        run("UPDATE semester_enrollments SET status='COMPLETED', completed_on=date('now') WHERE id=?", en.enrollment_id);
        run(`
          INSERT INTO semester_enrollments(institution_id, program_enrollment_id, semester_id, academic_year_id, class_group_id, started_on, status)
          VALUES(1, ?, ?, ?, ?, date('now'), 'ACTIVE')
        `, en.program_enrollment_id, nextSemRow.next_sem_id, targetAyId, nextCgId);
        promotedCount++;
      }

      // Update academic_batches current_semester and current_class_group_id
      run("UPDATE academic_batches SET current_semester=?, current_class_group_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
        nextSemNo, nextCgId, batch.id);

      // Sync cohort metadata if linked
      cohortLifecycle.syncCohortForBatch(db, batch.id);
      if (batch.cohort_id && currentSemNo === 1) {
        run("UPDATE admission_cohorts SET s1_admission_closed_at = COALESCE(s1_admission_closed_at, CURRENT_TIMESTAMP) WHERE id=?", batch.cohort_id);
      }
      if (batch.cohort_id && currentSemNo === 3) {
        run("UPDATE admission_cohorts SET s3_lateral_closed_at = COALESCE(s3_lateral_closed_at, CURRENT_TIMESTAMP) WHERE id=?", batch.cohort_id);
      }

      // Advance Tutor assignment so tutor continues with their upgraded class cohort
      run("UPDATE class_tutor_assignments SET class_group_id=? WHERE id=?", nextCgId, tutorClass.assignment_id);

      // Lock progression on the completed class group
      run("UPDATE class_groups SET tutor_progression_allowed=0, status='ARCHIVED' WHERE id=?", cg.id);

      audit(req.user.id, 'SEMESTER_UPGRADATION_EXECUTED', 'academic_batch', batch.id,
        `Upgraded cohort ${batch.batch_code} from S${currentSemNo} to S${nextSemNo}. Promoted ${promotedCount} students, ${detainedCount} detained. ${reason ? 'Reason: ' + reason : ''}`);
    });

    res.json({
      ok: true,
      upgradedSemester: nextSemNo,
      promotedCount,
      detainedCount,
      nextClassGroupId: nextCgId,
      message: `Successfully upgraded ${batch.batch_code} to Semester S${nextSemNo}. ${promotedCount} students promoted.`
    });
  });

  // Submit Progression Request
  app.post('/api/faculty/class/progression', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const enrollmentId = safeInt(req.body?.enrollmentId);
    const targetSemesterId = safeInt(req.body?.targetSemesterId);
    const reason = String(req.body?.reason || '').trim();

    // STRICT HoD PERMISSION GATE ENFORCEMENT
    const cg = q('SELECT tutor_progression_allowed FROM class_groups WHERE id=?', tutorClass.class_group_id);
    if (!cg || cg.tutor_progression_allowed === 0) {
      return err(res, 'Access forbidden: student progression requests for this class are currently locked by the Department Head.', 403);
    }

    if (!enrollmentId || !targetSemesterId || reason.length < 4) {
      return err(res, 'Valid student enrollment, target semester, and meaningful reason (min 4 chars) are required.');
    }

    const e = q('SELECT se.id, se.program_enrollment_id, se.semester_id FROM semester_enrollments se WHERE se.id=? AND se.class_group_id=?', enrollmentId, tutorClass.class_group_id);
    const s = q('SELECT id FROM semesters WHERE id=? AND institution_id=1', targetSemesterId);
    if (!e || !s) return err(res, 'Student or target semester is invalid.', 403);

    const r = run(
      'INSERT INTO progression_requests(institution_id,program_enrollment_id,from_semester_enrollment_id,target_semester_id,requested_by_staff_id,reason) VALUES(1,?,?,?,?,?)',
      e.program_enrollment_id, e.id, targetSemesterId, staffId(req.user.id), reason
    );
    const reqId = Number(r.lastInsertRowid);

    // Notify HoD
    const deptInfo = q(`
      SELECT d.id as department_id FROM class_groups cg
      JOIN semesters sem ON sem.id=cg.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      JOIN departments d ON d.id=p.department_id
      WHERE cg.id=?
    `, tutorClass.class_group_id);

    if (deptInfo) {
      const hod = q(`
        SELECT u.id as user_id FROM department_head_appointments dha
        JOIN staff_profiles sp ON sp.id=dha.staff_id
        JOIN users u ON u.id=sp.user_id
        WHERE dha.department_id=? AND dha.ends_on IS NULL
      `, deptInfo.department_id);
      if (hod) {
        notify(hod.user_id, 'PROGRESSION_REQUESTED', 'Progression Request', `Tutor submitted student progression request for ${tutorClass.class_name}.`, reqId);
      }
    }

    audit(req.user.id, 'PROGRESSION_REQUESTED', 'progression_request', reqId, reason);
    res.status(201).json({ ok: true, id: reqId });
  });

  // Withdraw Progression Request (while PENDING)
  app.post('/api/faculty/class/progression/withdraw', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const reqId = safeInt(req.body?.id || req.body?.requestId);
    if (!reqId) return err(res, 'Progression request ID is required.', 400);

    const pr = q(`
      SELECT pr.id, pr.status, sp.legal_name, sp.register_number
      FROM progression_requests pr
      JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE pr.id=? AND se.class_group_id=?
    `, reqId, tutorClass.class_group_id);

    if (!pr) return err(res, 'Progression request not found in your class.', 404);
    if (pr.status !== 'PENDING') {
      return err(res, `Only pending progression requests can be withdrawn (current status: ${pr.status}).`, 409);
    }

    tx(() => {
      run("UPDATE progression_requests SET status='CANCELLED', decided_at=CURRENT_TIMESTAMP WHERE id=?", reqId);
      audit(req.user.id, 'PROGRESSION_REQUEST_WITHDRAWN', 'progression_request', reqId, `Withdrew progression request for ${pr.legal_name} (${pr.register_number}).`);
    });

    res.json({ ok: true, message: 'Progression request successfully withdrawn.' });
  });

  // Sub-Tab 4: Activity Attendance (Strictly Separated Dedicated Table)
  app.get('/api/faculty/class/activity-attendance', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;

    const sessions = all(`
      SELECT aas.id, aas.activity_code, aas.activity_name, aas.session_date, aas.duration_minutes,
             aas.status, aas.created_at, st.legal_name as recorded_by,
             (SELECT COUNT(*) FROM additional_activity_attendance aaa WHERE aaa.activity_session_id=aas.id AND aaa.status='PRESENT') as present_count
      FROM additional_activity_sessions aas
      JOIN staff_profiles st ON st.id=aas.created_by_staff_id
      WHERE aas.class_group_id=?
      ORDER BY aas.session_date DESC, aas.id DESC
    `, tutorClass.class_group_id);

    const students = all(`
      SELECT se.id as enrollment_id, sp.register_number, sp.legal_name,
             (SELECT COALESCE(SUM(duration_minutes),0) FROM additional_activity_attendance aaa JOIN additional_activity_sessions s ON s.id=aaa.activity_session_id WHERE aaa.semester_enrollment_id=se.id AND aaa.status='PRESENT') as total_activity_minutes
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN student_profiles sp ON sp.id=spe.student_id
      WHERE se.class_group_id=? AND se.status='ACTIVE'
      ORDER BY sp.register_number
    `, tutorClass.class_group_id);

    res.json({
      sessions,
      students,
      classGroup: tutorClass
    });
  });

  // Record Activity Attendance
  app.post('/api/faculty/class/activity-attendance', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const date = String(req.body?.date || '').trim();
    const name = String(req.body?.name || '').trim();
    const minutes = Number(req.body?.minutes);
    const ids = Array.isArray(req.body?.enrollmentIds) ? req.body.enrollmentIds.map(safeInt) : [];

    if (!/^20\d\d-\d\d-\d\d$/.test(date) || name.length < 3 || !Number.isInteger(minutes) || minutes < 1 || minutes > 720 || !ids.length) {
      return err(res, 'Valid activity name (min 3 chars), date (YYYY-MM-DD), duration (1-720 mins), and student list are required.');
    }

    try {
      const sessionId = tx(() => {
        const r = run(
          'INSERT INTO additional_activity_sessions(institution_id,class_group_id,activity_name,session_date,duration_minutes,status,created_by_staff_id) VALUES(1,?,?,?,?, \'SUBMITTED\',?)',
          tutorClass.class_group_id, name, date, minutes, staffId(req.user.id)
        );
        const id = Number(r.lastInsertRowid);

        for (const en of ids) {
          if (!en || !q('SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=?', en, tutorClass.class_group_id)) {
            throw new Error('Student is not in your assigned class.');
          }
          run(
            'INSERT INTO additional_activity_attendance(institution_id,activity_session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,\'PRESENT\',?)',
            id, tutorClass.class_group_id, en, req.user.id
          );
        }
        audit(req.user.id, 'ACTIVITY_ATTENDANCE_CREATED', 'activity_session', id, `Recorded ${minutes} mins for ${name}`);
        return id;
      });

      res.status(201).json({ ok: true, id: sessionId });
    } catch (e) {
      return err(res, e.message || 'Unable to record activity attendance.');
    }
  });

  // Edit Activity Attendance Session
  app.put('/api/faculty/class/activity-attendance/:id', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const sessionId = safeInt(req.params.id);
    const date = String(req.body?.date || '').trim();
    const name = String(req.body?.name || '').trim();
    const minutes = Number(req.body?.minutes);
    const ids = Array.isArray(req.body?.enrollmentIds) ? req.body.enrollmentIds.map(safeInt) : [];

    const session = q('SELECT id, status, class_group_id FROM additional_activity_sessions WHERE id=? AND class_group_id=?', sessionId, tutorClass.class_group_id);
    if (!session) return err(res, 'Activity session not found in your assigned class.', 404);

    const pkg = q("SELECT id FROM class_packages WHERE class_group_id=? AND status='APPROVED' LIMIT 1", tutorClass.class_group_id);
    if (pkg) {
      return err(res, 'Activity attendance cannot be edited after final class package approval.', 403);
    }

    if (!/^20\d\d-\d\d-\d\d$/.test(date) || name.length < 3 || !Number.isInteger(minutes) || minutes < 1 || minutes > 720 || !ids.length) {
      return err(res, 'Valid activity name (min 3 chars), date (YYYY-MM-DD), duration (1-720 mins), and student list are required.');
    }

    try {
      tx(() => {
        run('UPDATE additional_activity_sessions SET activity_name=?, session_date=?, duration_minutes=? WHERE id=?',
          name, date, minutes, sessionId);
        run('DELETE FROM additional_activity_attendance WHERE activity_session_id=?', sessionId);
        for (const en of ids) {
          if (!en || !q('SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=?', en, tutorClass.class_group_id)) {
            throw new Error('Student is not in your assigned class.');
          }
          run(
            'INSERT INTO additional_activity_attendance(institution_id,activity_session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,\'PRESENT\',?)',
            sessionId, tutorClass.class_group_id, en, req.user.id
          );
        }
        audit(req.user.id, 'ACTIVITY_ATTENDANCE_UPDATED', 'activity_session', sessionId, `Updated ${minutes} mins for ${name}`);
      });

      res.json({ ok: true, message: 'Activity session updated successfully.' });
    } catch (e) {
      return err(res, e.message || 'Unable to update activity attendance.');
    }
  });

  // Revoke / Delete Activity Attendance Session
  app.delete('/api/faculty/class/activity-attendance/:id', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const sessionId = safeInt(req.params.id);

    const session = q('SELECT id, activity_name, class_group_id FROM additional_activity_sessions WHERE id=? AND class_group_id=?', sessionId, tutorClass.class_group_id);
    if (!session) return err(res, 'Activity session not found in your assigned class.', 404);

    const pkg = q("SELECT id FROM class_packages WHERE class_group_id=? AND status='APPROVED' LIMIT 1", tutorClass.class_group_id);
    if (pkg) {
      return err(res, 'Activity attendance cannot be deleted after final class package approval.', 403);
    }

    tx(() => {
      run('DELETE FROM additional_activity_attendance WHERE activity_session_id=?', sessionId);
      run('DELETE FROM additional_activity_sessions WHERE id=?', sessionId);
      audit(req.user.id, 'ACTIVITY_ATTENDANCE_DELETED', 'activity_session', sessionId, `Deleted activity session ${session.activity_name}`);
    });

    res.json({ ok: true, message: 'Activity session deleted successfully.' });
  });

  // Sub-Tab 5: Class Security & Audit
  app.get('/api/faculty/class/audit', auth, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;

    const events = all(`
      SELECT a.id, a.action, a.entity_type, a.entity_id, a.reason, a.created_at,
             u.display_name as actor_name
      FROM audit_events a
      LEFT JOIN users u ON u.id=a.actor_user_id
      WHERE a.institution_id=1
        AND (
          (a.entity_type='student' AND a.entity_id IN (
            SELECT sp.id FROM student_profiles sp
            JOIN student_program_enrollments spe ON spe.student_id=sp.id
            JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
            WHERE se.class_group_id=?
          ))
          OR (a.entity_type='class_package' AND a.entity_id IN (
            SELECT id FROM class_packages WHERE class_group_id=?
          ))
          OR (a.entity_type='progression_request' AND a.entity_id IN (
            SELECT pr.id FROM progression_requests pr
            JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id
            WHERE se.class_group_id=?
          ))
          OR (a.entity_type='activity_session' AND a.entity_id IN (
            SELECT id FROM additional_activity_sessions WHERE class_group_id=?
          ))
        )
      ORDER BY a.id DESC LIMIT 40
    `, tutorClass.class_group_id, tutorClass.class_group_id, tutorClass.class_group_id, tutorClass.class_group_id);

    res.json({ items: events });
  });

  // --------------------------------------------------------------------------
  // 4. SECURITY (SESSIONS & PASSWORD)
  // --------------------------------------------------------------------------
  app.get('/api/faculty/security/sessions', auth, (req, res) => {
    const sessions = all(`
      SELECT id, created_at, expires_at, last_seen_at,
             (id = ?) as is_current
      FROM web_sessions
      WHERE user_id=? AND revoked_at IS NULL
      ORDER BY last_seen_at DESC
    `, req.user.sessionId, req.user.id);
    res.json({ items: sessions });
  });

  app.post('/api/faculty/security/revoke-others', auth, csrf, (req, res) => {
    run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND id<>?', now(), req.user.id, req.user.sessionId);
    audit(req.user.id, 'SESSIONS_REVOKED', 'user', req.user.id, 'Revoked all other active web sessions');
    res.json({ ok: true });
  });
};
