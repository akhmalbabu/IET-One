// IET One — Unified Faculty Portal REST API & Business Logic Layer
// Handles My Teaching (all faculty & General Dept faculty) and My Class (strictly HoD-assigned Class Tutors)
const cryptoUtils = require('./crypto-utils');

module.exports = function attachFacultyPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, staffId, passwordHash, now, crypto, isProd } = ctx;
  const encryptField = ctx.encryptField || cryptoUtils.encryptField;
  const decryptField = ctx.decryptField || cryptoUtils.decryptField;
  const hashLookup = ctx.hashLookup || cryptoUtils.hashLookup;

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
              cg.section_code, sem.semester_no, p.code as program_code, p.name as program_name,
              d.code as department_code, d.name as department_name,
              cg.tutor_progression_allowed, ay.code as academic_year,
              cg.academic_batch_id, cg.batch_code, cg.admission_academic_year,
              (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
              (SELECT status FROM class_packages cp WHERE cp.class_group_id=cg.id ORDER BY cp.revision_no DESC LIMIT 1) as package_status
              FROM class_tutor_assignments cta
              JOIN class_groups cg ON cg.id=cta.class_group_id
              JOIN semesters sem ON sem.id=cg.semester_id
              JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
              JOIN schemes sc ON sc.id=sv.scheme_id
              JOIN programs p ON p.id=sc.program_id
              JOIN departments d ON d.id=p.department_id
              JOIN academic_years ay ON ay.id=cg.academic_year_id
              WHERE cta.staff_id=? AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
              LIMIT 1`, staffIdVal);
  }

  // Helper: verify subject offering is actively assigned to this staff member
  function verifyAssignedOffering(staffIdVal, offeringId) {
    if (!staffIdVal || !offeringId) return null;
    return q(`SELECT so.id as offering_id, so.class_group_id, so.scheme_subject_id, so.semester_id,
              cg.display_name as class_name, sem.semester_no, s.id as subject_id, s.code as subject_code,
              s.title as subject_title, s.internal_max_marks, s.end_sem_max_marks, s.credits,
              p.code as program_code, d.code as department_code, s.syllabus_kind, s.syllabus_json
              FROM faculty_assignments fa
              JOIN subject_offerings so ON so.id=fa.subject_offering_id
              JOIN class_groups cg ON cg.id=so.class_group_id
              JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
              JOIN subjects s ON s.id=ss.subject_id
              JOIN semesters sem ON sem.id=so.semester_id
              JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
              JOIN schemes sc ON sc.id=sv.scheme_id
              JOIN programs p ON p.id=sc.program_id
              JOIN departments d ON d.id=p.department_id
              WHERE fa.staff_id=? AND fa.subject_offering_id=? AND fa.ends_on IS NULL
                AND fa.starts_on<=date('now') AND so.status='ACTIVE'`, staffIdVal, offeringId);
  }

  // Middleware: Require Class Tutor role or active Class Tutor assignment
  function requireClassTutor(req, res, next) {
    const staff = staffId(req.user.id);
    if (!staff) return err(res, 'Staff profile required.', 403);
    const tutorClass = getActiveTutorClass(staff);
    if (!tutorClass) {
      return err(res, 'Access forbidden: you are not assigned as an active Class Tutor for any class.', 403);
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
             sem.semester_no, p.code as program_code, d.name as department_name,
             (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') as student_count,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as latest_batch_status,
             (SELECT return_reason FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.status IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD') ORDER BY rb.id DESC LIMIT 1) as return_reason
      FROM faculty_assignments fa
      JOIN subject_offerings so ON so.id=fa.subject_offering_id
      JOIN class_groups cg ON cg.id=so.class_group_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN semesters sem ON sem.id=so.semester_id
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      JOIN departments d ON d.id=p.department_id
      WHERE fa.staff_id=? AND fa.ends_on IS NULL AND fa.starts_on<=date('now') AND so.status='ACTIVE'
      ORDER BY sem.semester_no, s.code
    `, staff);
    res.json({ items: subjects });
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
      SELECT ats.id, ats.session_date, ats.period_no, ats.duration_minutes, ats.topic_covered,
             ats.session_status, rb.id as batch_id, rb.status as batch_status, rb.return_reason
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE rb.subject_offering_id=? AND rb.record_kind='ATTENDANCE'
      ORDER BY ats.session_date DESC, ats.period_no DESC
    `, offering.offering_id);

    // Compute attendance statistics per student
    const totalSessions = sessions.filter(s => s.session_status === 'HELD').length;
    const studentStats = students.map(st => {
      const records = all(`
        SELECT ae.status
        FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        WHERE ae.semester_enrollment_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
      `, st.enrollment_id, offering.offering_id);

      const presentCount = records.filter(r => ['PRESENT', 'LATE'].includes(r.status)).length;
      const absentCount = records.filter(r => r.status === 'ABSENT').length;
      const excusedCount = records.filter(r => r.status === 'EXCUSED').length;
      const rate = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 1000) / 10 : 100;
      return {
        ...st,
        totalSessions,
        presentCount,
        absentCount,
        excusedCount,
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

    res.json({
      offering,
      students: studentStats,
      sessions,
      totalSessions,
      isLocked: !!isLocked,
      batchStatus: latestBatch ? latestBatch.status : 'DRAFT',
      returnReason: latestBatch ? latestBatch.return_reason : null,
      submittedAt: latestBatch ? latestBatch.submitted_at : null
    });
  });

  // Record Attendance Session (Mandatory 6-Hour Daily Ceiling Enforced)
  app.post('/api/faculty/teaching/:offeringId/attendance', auth, csrf, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    const sessionDate = String(req.body?.sessionDate || '').trim();
    const periodNo = Number(req.body?.periodNo || 1);
    const durationMinutes = Number(req.body?.durationMinutes || 60);
    const topicCovered = String(req.body?.topicCovered || '').trim();
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!/^20\d\d-\d\d-\d\d$/.test(sessionDate)) {
      return err(res, 'Valid session date in YYYY-MM-DD format is required.');
    }
    if (!Number.isInteger(periodNo) || periodNo < 1 || periodNo > 12) {
      return err(res, 'Period number must be between 1 and 12.');
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 360) {
      return err(res, 'Duration must be between 1 and 360 minutes (up to 6 hours).');
    }
    if (!entries.length) {
      return err(res, 'Attendance entries are required for students.');
    }

    // Check if current batch is locked
    const latestBatch = q(`
      SELECT id, status, revision_no FROM record_batches
      WHERE subject_offering_id=? AND record_kind='ATTENDANCE'
      ORDER BY revision_no DESC, id DESC LIMIT 1
    `, offering.offering_id);

    if (latestBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestBatch.status)) {
      return err(res, 'Attendance record for this subject is submitted or locked. Editing is disabled.', 403);
    }

    // MANDATORY 6-HOUR (360 MIN) DAILY CEILING ENFORCEMENT
    // 1. Check class-level daily duration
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

    // 2. Check student-level ceiling across all classes
    for (const e of entries) {
      if (['PRESENT', 'LATE'].includes(e.status)) {
        const studentTotal = q(`
          SELECT COALESCE(SUM(ats.duration_minutes), 0) as total
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id=ae.session_id
          JOIN record_batches rb ON rb.id=ats.record_batch_id
          WHERE ae.semester_enrollment_id=? AND ats.session_date=? AND ats.session_status='HELD'
            AND ae.status IN ('PRESENT', 'LATE')
            AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
        `, e.enrollmentId, sessionDate).total;

        if (studentTotal + durationMinutes > 360) {
          return err(res, `Daily attendance limit of 6 hours (360 minutes) exceeded for student on ${sessionDate}. Already recorded: ${studentTotal} minutes.`, 400);
        }
      }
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

        const sr = run(
          'INSERT INTO attendance_sessions(institution_id,record_batch_id,class_group_id,session_date,period_no,duration_minutes,topic_covered) VALUES(1,?,?,?,?,?,?)',
          batchId, offering.class_group_id, sessionDate, periodNo, durationMinutes, topicCovered || null
        );
        const sessionId = Number(sr.lastInsertRowid);

        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId);
          const st = String(e.status || 'PRESENT').toUpperCase();
          if (!enrollment || !['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(st)) {
            throw new Error('Invalid attendance enrollment or status.');
          }
          run(
            'INSERT INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,?,?)',
            sessionId, offering.class_group_id, enrollment, st, req.user.id
          );
        }

        audit(req.user.id, 'ATTENDANCE_RECORDED', 'attendance_session', sessionId, `Recorded ${durationMinutes} mins on ${sessionDate}`);
        return { batchId, sessionId };
      });

      res.status(201).json({ ok: true, ...result });
    } catch (e) {
      return err(res, e.message || 'Unable to record attendance session.');
    }
  });

  // Sub-Tab 2: Assignment Marks
  app.get('/api/faculty/teaching/:offeringId/assignments', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

    let components = all(`
      SELECT id, code, name, max_score, weight, sort_order
      FROM assessment_components
      WHERE scheme_subject_id=? AND kind='ASSIGNMENT'
      ORDER BY sort_order, id
    `, offering.scheme_subject_id);

    // Ensure at least standard assignment components exist
    if (!components.length) {
      run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
           VALUES(1,?,'ASSIGN-1','Assignment 1','ASSIGNMENT',20,0.5,1),(1,?,'ASSIGN-2','Assignment 2','ASSIGNMENT',20,0.5,2)`,
           offering.scheme_subject_id, offering.scheme_subject_id);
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

    const studentRows = students.map(st => {
      const componentScores = {};
      let totalEarned = 0;
      let totalMax = 0;
      for (const comp of components) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === comp.id);
        const score = entry ? Number(entry.score) : null;
        componentScores[comp.id] = score;
        if (score !== null) totalEarned += score;
        totalMax += comp.max_score;
      }
      return {
        ...st,
        scores: componentScores,
        totalEarned: Math.round(totalEarned * 10) / 10,
        totalMax
      };
    });

    res.json({
      offering,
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

    let components = all(`
      SELECT id, code, name, max_score, weight, sort_order
      FROM assessment_components
      WHERE scheme_subject_id=? AND kind='SERIES_EXAM'
      ORDER BY sort_order, id
    `, offering.scheme_subject_id);

    if (!components.length) {
      run(`INSERT OR IGNORE INTO assessment_components(institution_id,scheme_subject_id,code,name,kind,max_score,weight,sort_order)
           VALUES(1,?,'SERIES-1','Series Examination 1','SERIES_EXAM',40,0.5,1),(1,?,'SERIES-2','Series Examination 2','SERIES_EXAM',40,0.5,2)`,
           offering.scheme_subject_id, offering.scheme_subject_id);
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

    const studentRows = students.map(st => {
      const componentScores = {};
      let totalEarned = 0;
      let totalMax = 0;
      for (const comp of components) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === comp.id);
        const score = entry ? Number(entry.score) : null;
        componentScores[comp.id] = score;
        if (score !== null) totalEarned += score;
        totalMax += comp.max_score;
      }
      const normalizedScore = totalMax > 0 ? Math.round((totalEarned / totalMax) * 1000) / 10 : 0;
      return {
        ...st,
        scores: componentScores,
        totalEarned: Math.round(totalEarned * 10) / 10,
        totalMax,
        normalizedScore
      };
    });

    res.json({
      offering,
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
        }

        audit(req.user.id, 'SERIES_MARKS_SAVED', 'record_batch', batchId, `Saved ${entries.length} series marks.`);
      });
      res.json({ ok: true, count: entries.length });
    } catch (e) {
      return err(res, e.message || 'Unable to save series exam marks.');
    }
  });

  // Sub-Tab 4: Total Internal Mark Calculation Sheet
  app.get('/api/faculty/teaching/:offeringId/internal-calculation', auth, requireFaculty, (req, res) => {
    const offeringId = safeInt(req.params.offeringId);
    const offering = verifyAssignedOffering(req.facultyStaffId, offeringId);
    if (!offering) return err(res, 'Subject offering not found in your assignments.', 404);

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

    const scores = latestMarksBatch ? all(`
      SELECT semester_enrollment_id, assessment_component_id, score
      FROM mark_entries
      WHERE record_batch_id=?
    `, latestMarksBatch.id) : [];

    const totalSessions = q(`
      SELECT COUNT(*) as n FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      WHERE rb.subject_offering_id=? AND ats.session_status='HELD'
    `, offering.offering_id).n;

    const totalWeight = components.reduce((acc, c) => acc + Number(c.weight || 0), 0);
    const internalMax = offering.internal_max_marks || 50;

    const matrix = students.map(st => {
      // Attendance percentage
      const attCount = q(`
        SELECT COUNT(*) as n FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        WHERE ae.semester_enrollment_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
          AND ae.status IN ('PRESENT', 'LATE')
      `, st.enrollment_id, offering.offering_id).n;

      const attRate = totalSessions > 0 ? Math.round((attCount / totalSessions) * 1000) / 10 : 100;

      // Assignment totals
      const assignComps = components.filter(c => c.kind === 'ASSIGNMENT');
      let assignEarned = 0;
      let assignMax = 0;
      for (const ac of assignComps) {
        const sc = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === ac.id);
        if (sc) assignEarned += Number(sc.score);
        assignMax += ac.max_score;
      }

      // Series totals
      const seriesComps = components.filter(c => c.kind === 'SERIES_EXAM');
      let seriesEarned = 0;
      let seriesMax = 0;
      for (const sc of seriesComps) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === sc.id);
        if (entry) seriesEarned += Number(entry.score);
        seriesMax += sc.max_score;
      }

      // Other components
      const otherComps = components.filter(c => !['ASSIGNMENT', 'SERIES_EXAM'].includes(c.kind));
      let otherEarned = 0;
      let otherMax = 0;
      for (const oc of otherComps) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === oc.id);
        if (entry) otherEarned += Number(entry.score);
        otherMax += oc.max_score;
      }

      // Weighted total internal mark calculation
      let weightedEarned = 0;
      for (const c of components) {
        const entry = scores.find(s => s.semester_enrollment_id === st.enrollment_id && s.assessment_component_id === c.id);
        const score = entry ? Number(entry.score) : 0;
        weightedEarned += (score / c.max_score) * c.weight;
      }
      const rawCalculated = totalWeight > 0 ? (weightedEarned / totalWeight) * internalMax : (assignEarned + seriesEarned);
      const finalInternalMark = Math.min(internalMax, Math.round(rawCalculated * 10) / 10);

      return {
        ...st,
        totalSessions,
        attendedSessions: attCount,
        attendanceRate: attRate,
        below75: attRate < 75,
        assignmentTotal: Math.round(assignEarned * 10) / 10,
        assignmentMax: assignMax,
        seriesTotal: Math.round(seriesEarned * 10) / 10,
        seriesMax: seriesMax,
        otherTotal: Math.round(otherEarned * 10) / 10,
        otherMax: otherMax,
        finalInternalMark,
        internalMax
      };
    });

    const isSubmitted = (latestMarksBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestMarksBatch.status)) ||
                        (latestAttBatch && ['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(latestAttBatch.status));

    const overallStatus = latestMarksBatch?.status || latestAttBatch?.status || 'DRAFT';
    const returnReason = latestMarksBatch?.return_reason || latestAttBatch?.return_reason || null;

    res.json({
      offering,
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
             COUNT(ae.id) as total_recorded,
             SUM(CASE WHEN ae.status IN ('PRESENT', 'LATE') THEN 1 ELSE 0 END) as attended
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
        actionLabel: 'Review Submissions →'
      });
    }
    if (returnedSubjects > 0) {
      alerts.push({
        id: 'returned-submissions',
        type: 'RETURNED',
        title: 'Returned Revisions Pending',
        message: `${returnedSubjects} subject submission(s) are currently returned to faculty for corrections.`,
        jumpTab: 'submissions',
        actionLabel: 'Inspect Submissions →'
      });
    }
    if (shortageCount > 0) {
      alerts.push({
        id: 'attendance-shortage',
        type: 'ATTENDANCE_SHORTAGE',
        title: 'Attendance Shortage Alert',
        message: `${shortageCount} student(s) currently fall below the university-mandated 75% attendance threshold.`,
        jumpTab: 'submissions',
        actionLabel: 'Check Attendance →'
      });
    }
    if (isPackageReady && packageStatus === 'DRAFT') {
      alerts.push({
        id: 'package-ready',
        type: 'PACKAGE_READY',
        title: 'Class Package Ready for HoD',
        message: 'All curriculum subjects are fully verified. You can now submit the complete class package to the Head of Department.',
        jumpTab: 'submissions',
        actionLabel: 'Submit Package to HoD →'
      });
    }
    if (tutorClass.tutor_progression_allowed) {
      alerts.push({
        id: 'progression-window-open',
        type: 'PROGRESSION_OPEN',
        title: 'Semester Progression Window Enabled',
        message: 'The Head of Department has unlocked semester progression for this class group.',
        jumpTab: 'progression',
        actionLabel: 'Open Progression →'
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

    res.json({ items: students, classGroup: tutorClass });
  });

  // Admit new student
  app.post('/api/faculty/class/students', auth, csrf, requireClassTutor, (req, res) => {
    const tutorClass = req.tutorClass;
    const name = String(req.body?.legalName || '').trim();
    const reg = String(req.body?.registerNumber || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (name.length < 3 || name.length > 160 || !/^[A-Z0-9-]{4,40}$/.test(reg)) {
      return err(res, 'Valid student name (min 3 chars) and register number (alphanumeric, min 4 chars) are required.');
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

    const intake = q(`
      SELECT id FROM intakes
      WHERE institution_id=1 AND program_id=? AND scheme_version_id=? AND admission_open=1 AND status='ACTIVE'
      ORDER BY id DESC LIMIT 1
    `, group.program_id, group.scheme_version_id);

    if (!intake) {
      return err(res, 'No open active admission intake is configured for this programme and scheme version.', 409);
    }

    // Check duplicate register number
    const dupReg = q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='REGISTER_NO' AND value_normalized=? LIMIT 1", reg.toLowerCase());
    if (dupReg) return err(res, `Register number ${reg} is already assigned to an existing student.`, 409);

    const tempPassword = crypto.randomBytes(9).toString('base64url') + '!A1';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(tempPassword, salt, 64).toString('hex');

    try {
      const student = tx(() => {
        const user = run(
          'INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)',
          name, `scrypt$${salt}$${hash}`
        ).lastInsertRowid;

        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'REGISTER_NO',?)", user, reg.toLowerCase());
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'USERNAME',?)", user, reg.toLowerCase());
        if (email) {
          const encEmail = encryptField(email.toLowerCase());
          const blindEmail = hashLookup(email.toLowerCase());
          run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", user, encEmail, blindEmail);
          run("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?", encEmail, blindEmail, user);
        }

        const sp = run('INSERT INTO student_profiles(institution_id,user_id,register_number,legal_name) VALUES(1,?,?,?)', user, reg, name).lastInsertRowid;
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
      return err(res, e.message || 'Unable to complete student admission.');
    }
  });

  // Edit student profile
  app.put('/api/faculty/class/students/:id', auth, csrf, requireClassTutor, (req, res) => {
    const studentId = safeInt(req.params.id);
    const tutorClass = req.tutorClass;
    const name = String(req.body?.legalName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!studentId || name.length < 3) return err(res, 'Valid student name is required.');

    const sp = q(`
      SELECT sp.id, sp.user_id, sp.legal_name, se.id as enrollment_id
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.student_id=sp.id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id
      WHERE sp.id=? AND se.class_group_id=?
    `, studentId, tutorClass.class_group_id);

    if (!sp) return err(res, 'Student record not found in your assigned class.', 404);

    tx(() => {
      run('UPDATE student_profiles SET legal_name=? WHERE id=?', name, studentId);
      run('UPDATE users SET display_name=? WHERE id=?', name, sp.user_id);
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
      }
      audit(req.user.id, 'STUDENT_PROFILE_UPDATED', 'student', studentId, `Updated by Class Tutor: ${name}`);
    });

    res.json({ ok: true, legalName: name });
  });

  // Reset student password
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

    const tempPassword = crypto.randomBytes(9).toString('base64url') + '!A1';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(tempPassword, salt, 64).toString('hex');

    tx(() => {
      run('UPDATE users SET password_hash=?, must_change_password=1, updated_at=? WHERE id=?', `scrypt$${salt}$${hash}`, now(), sp.user_id);
      run('UPDATE web_sessions SET revoked_at=? WHERE user_id=?', now(), sp.user_id);
      audit(req.user.id, 'STUDENT_PASSWORD_RESET', 'student', studentId, 'Password reset by Class Tutor');
    });

    res.json({
      ok: true,
      username: sp.register_number,
      temporaryPassword: tempPassword,
      oneTime: true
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
            WHERE dha.department_id=? AND dha.ends_on IS NULL AND dha.starts_on<=date('now')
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
  app.post('/api/faculty/class/progression/upgrade-batch', auth, csrf, requireClassTutor, (req, res) => {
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

    // Find next semester row in curriculum for this department & program
    const nextSemRow = q(`
      SELECT sem.id as next_sem_id, sem.semester_no, sv.id as scheme_version_id, sc.id as scheme_id, p.id as program_id
      FROM semesters sem
      JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN programs p ON p.id=sc.program_id
      WHERE p.department_id=? AND sem.semester_no=?
      LIMIT 1
    `, batch.department_id, nextSemNo);

    if (!nextSemRow) {
      return err(res, `Target Semester S${nextSemNo} is not configured in the curriculum for this department.`, 400);
    }

    let promotedCount = 0;
    let detainedCount = 0;
    let nextCgId = null;

    tx(() => {
      // Find or create next semester class group
      const existingNextCg = q("SELECT id FROM class_groups WHERE semester_id=? AND section_code=?", nextSemRow.next_sem_id, cg.section_code);
      if (existingNextCg) {
        nextCgId = existingNextCg.id;
        run("UPDATE class_groups SET academic_batch_id=?, batch_code=?, admission_academic_year=? WHERE id=?",
          batch.id, batch.batch_code, batch.admission_academic_year, nextCgId);
      } else {
        const nextCgName = `${tutorClass.department_code || 'Dept'} Semester ${nextSemNo} - ${cg.section_code}`;
        const newCg = run(`
          INSERT INTO class_groups(institution_id, semester_id, academic_year_id, section_code, display_name, status, tutor_progression_allowed, academic_batch_id, batch_code, admission_academic_year)
          VALUES(1, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, ?)
        `, nextSemRow.next_sem_id, cg.academic_year_id, cg.section_code, nextCgName, batch.id, batch.batch_code, batch.admission_academic_year);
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
        `, en.program_enrollment_id, nextSemRow.next_sem_id, cg.academic_year_id, nextCgId);
        promotedCount++;
      }

      // Update academic_batches current_semester and current_class_group_id
      run("UPDATE academic_batches SET current_semester=?, current_class_group_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
        nextSemNo, nextCgId, batch.id);

      // Advance Tutor assignment so tutor continues with their upgraded class cohort
      run("UPDATE class_tutor_assignments SET class_group_id=? WHERE id=?", nextCgId, tutorClass.assignment_id);

      // Lock progression on the completed class group
      run("UPDATE class_groups SET tutor_progression_allowed=0 WHERE id=?", cg.id);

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
        WHERE dha.department_id=? AND dha.ends_on IS NULL AND dha.starts_on<=date('now')
      `, deptInfo.department_id);
      if (hod) {
        notify(hod.user_id, 'PROGRESSION_REQUESTED', 'Progression Request', `Tutor submitted student progression request for ${tutorClass.class_name}.`, reqId);
      }
    }

    audit(req.user.id, 'PROGRESSION_REQUESTED', 'progression_request', reqId, reason);
    res.status(201).json({ ok: true, id: reqId });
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
