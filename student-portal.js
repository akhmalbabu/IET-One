// IET One — Student Portal REST API & Business Logic Layer
// Strictly View-Only institutional records with Pastel-Gradient Bento architecture
// Enforces zero-write boundaries on academic records, provisional vs final transparency, and attendance separation.
const { COLLEGE_PERIODS } = require('./timetable-constants');

module.exports = function attachStudentPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, passwordHash, now, crypto } = ctx;

  // Helper: Get student profile and full academic enrollment
  function getStudent(userId) {
    const student = q(`
      SELECT sp.id as student_id, sp.user_id, sp.register_number, sp.legal_name, sp.preferred_name, sp.status,
             sp.cohort_id, sp.entry_type, sp.academic_status, sp.admission_cohort_year,
             ac2.cohort_code, ac2.label as cohort_label, ac2.expected_graduation_year, ac2.status as cohort_status,
             p.id as program_id, p.code as program_code, p.name as program_name,
             d.id as department_id, d.name as department_name, d.code as department_code,
             sc.id as scheme_id, sc.code as scheme_code, sc.name as scheme_name,
             sv.id as scheme_version_id, sv.version_code,
             i.id as intake_id, i.code as intake_code,
             ac.name as admission_category,
             spe.id as program_enrollment_id, spe.admitted_on,
             se.id as enrollment_id, se.class_group_id, se.semester_id,
             sem.semester_no as current_semester, sem.name as current_semester_name,
             cg.display_name as current_class, cg.section_code,
             ay.code as academic_year,
             tutor_sp.legal_name as tutor_name, tutor_sp.employee_no as tutor_employee_no,
             (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=sp.user_id AND kind='EMAIL' LIMIT 1) as email
      FROM student_profiles sp
      JOIN student_program_enrollments spe ON spe.id = (
        SELECT id FROM student_program_enrollments
        WHERE student_id=sp.id
        ORDER BY CASE WHEN status='ACTIVE' THEN 0 ELSE 1 END, id DESC LIMIT 1
      )
      JOIN programs p ON p.id=spe.program_id
      JOIN departments d ON d.id=p.department_id
      JOIN scheme_versions sv ON sv.id=spe.scheme_version_id
      JOIN schemes sc ON sc.id=sv.scheme_id
      JOIN intakes i ON i.id=spe.intake_id
      LEFT JOIN admission_categories ac ON ac.id=i.category_id
      LEFT JOIN admission_cohorts ac2 ON ac2.id=sp.cohort_id
      LEFT JOIN semester_enrollments se ON se.id = (
        SELECT id FROM semester_enrollments
        WHERE program_enrollment_id=spe.id
        ORDER BY CASE WHEN status='ACTIVE' THEN 0 ELSE 1 END, id DESC LIMIT 1
      )
      LEFT JOIN semesters sem ON sem.id=se.semester_id
      LEFT JOIN class_groups cg ON cg.id=se.class_group_id
      LEFT JOIN academic_years ay ON ay.id=cg.academic_year_id
      LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL AND cta.starts_on<=date('now')
      LEFT JOIN staff_profiles tutor_sp ON tutor_sp.id=cta.staff_id
      WHERE sp.user_id=?
      LIMIT 1
    `, userId);

    if (!student) return null;

    // Fetch master scheme rules
    const scheme = q('SELECT total_credits, activity_points_regular, activity_points_lateral FROM academic_schemes WHERE institution_id=1 LIMIT 1');
    const isLateral = (student.admission_category || '').toUpperCase().includes('LATERAL');
    student.total_credits = scheme?.total_credits || 173;
    student.activity_points_target = isLateral ? (scheme?.activity_points_lateral || 75) : (scheme?.activity_points_regular || 100);

    return student;
  }

  // Middleware: Require Student role and active student profile
  function requireStudent(req, res, next) {
    if (!req.user?.roles?.some(r => r.role_code === 'STUDENT')) {
      return err(res, 'Student authorization required.', 403);
    }
    const student = getStudent(req.user.id);
    if (!student) {
      return err(res, 'Active student academic profile not found.', 404);
    }
    req.student = student;
    next();
  }

  // Helper: Compute student attendance KPIs
  function computeAttendanceKpis(studentId, classGroupId, semesterId) {
    // 1. Regular class sessions
    let sqlSessions = `
      SELECT ats.duration_minutes, ats.start_period, ats.end_period, ae.status, ae.attended_hours, ae.period_mask, rb.status as batch_status
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      WHERE spe.student_id=? AND ats.session_status='HELD'
    `;
    const params = [studentId];
    if (classGroupId) {
      sqlSessions += ' AND ats.class_group_id=?';
      params.push(classGroupId);
    }
    if (semesterId) {
      sqlSessions += ' AND se.semester_id=?';
      params.push(semesterId);
    }

    const sessions = all(sqlSessions, ...params);
    let regularConductedMinutes = 0;
    let regularAttendedMinutes = 0;
    let regularAbsentMinutes = 0;

    for (const s of sessions) {
      const sessionHours = (s.start_period && s.end_period) ? (s.end_period - s.start_period + 1) : Math.max(1, Math.round((s.duration_minutes || 60) / 60));
      const conductedMin = sessionHours * 60;
      regularConductedMinutes += conductedMin;

      const attendedHours = (s.attended_hours !== null && s.attended_hours !== undefined)
        ? Number(s.attended_hours)
        : (['PRESENT', 'LATE'].includes(s.status) ? sessionHours : 0);
      const attendedMin = attendedHours * 60;
      regularAttendedMinutes += attendedMin;
      regularAbsentMinutes += (conductedMin - attendedMin);
    }

    const regularConductedHours = Math.round((regularConductedMinutes / 60) * 10) / 10;
    const regularAttendedHours = Math.round((regularAttendedMinutes / 60) * 10) / 10;
    const regularAbsentHours = Math.round((regularAbsentMinutes / 60) * 10) / 10;

    const regularRate = regularConductedMinutes > 0
      ? Math.round((regularAttendedMinutes / regularConductedMinutes) * 1000) / 10
      : 100;

    // 2. Additional Activity Attendance (strictly separated)
    let sqlActivity = `
      SELECT aas.duration_minutes, aaa.status
      FROM additional_activity_attendance aaa
      JOIN additional_activity_sessions aas ON aas.id=aaa.activity_session_id
      JOIN semester_enrollments se ON se.id=aaa.semester_enrollment_id
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      WHERE spe.student_id=? AND aas.status='APPROVED'
    `;
    const actParams = [studentId];
    if (classGroupId) {
      sqlActivity += ' AND aas.class_group_id=?';
      actParams.push(classGroupId);
    }
    if (semesterId) {
      sqlActivity += ' AND se.semester_id=?';
      actParams.push(semesterId);
    }

    const activities = all(sqlActivity, ...actParams);
    let activityMinutes = 0;
    for (const a of activities) {
      if (['PRESENT', 'LATE'].includes(a.status)) {
        activityMinutes += Number(a.duration_minutes || 0);
      }
    }
    const activityHours = Math.round((activityMinutes / 60) * 10) / 10;

    // Effective policy-adjusted attendance %
    const effectiveAttended = regularAttendedMinutes + activityMinutes;
    const effectiveRate = regularConductedMinutes > 0
      ? Math.min(100, Math.round((effectiveAttended / regularConductedMinutes) * 1000) / 10)
      : regularRate;

    return {
      regularRate,
      rate: regularRate,
      regularConductedHours,
      totalHours: regularConductedHours,
      regularAttendedHours,
      attendedHours: regularAttendedHours,
      regularAbsentHours,
      activityHours,
      effectiveRate,
      below75: regularRate < 75,
      isEligible: regularRate >= 75
    };
  }

  // Helper: Compute student internal marks
  function computeSubjectMarks(student, semesterId) {
    const semId = semesterId || student.semester_id;
    if (!semId) return { subjects: [], overallInternalAverage: 0, isAllApproved: false };

    // Find class_group_id and enrollment_id across all student program enrollments (supports historical archived & cross-scheme records)
    const semEnrollment = q(`
      SELECT se.id, se.class_group_id
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      WHERE spe.student_id=? AND se.semester_id=?
      ORDER BY se.id DESC LIMIT 1
    `, student.student_id, semId);
    const targetClassGroupId = semEnrollment?.class_group_id || student.class_group_id;
    const targetEnrollmentId = semEnrollment?.id || student.enrollment_id;

    // Get offerings for this student's class group & semester
    const offerings = all(`
      SELECT so.id as offering_id, so.class_group_id, s.id as subject_id, s.code as subject_code,
             s.title as subject_title, s.internal_max_marks, s.end_sem_max_marks, s.credits,
             s.category, s.lecture_hours, s.tutorial_hours, s.practical_hours, s.syllabus_kind, s.syllabus_json,
             d.code as handling_dept_code, d.name as handling_dept_name,
             so.servicing_department_id,
             st.legal_name as faculty_name,
             fac_dept.code as faculty_dept_code,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as marks_batch_status,
             (SELECT id FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='MARKS' ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as marks_batch_id,
             (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as att_batch_status
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN departments d ON d.id=s.owning_department_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.is_lead=1
      LEFT JOIN staff_profiles st ON st.id=fa.staff_id
      LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=st.id AND sdm.status='ACTIVE'
      LEFT JOIN departments fac_dept ON fac_dept.id=sdm.department_id
      WHERE so.class_group_id=? AND so.semester_id=? AND so.status='ACTIVE'
      ORDER BY s.code
    `, targetClassGroupId, semId);

    const enrollmentId = targetEnrollmentId;
    let totalInternalMax = 0;
    let totalInternalEarned = 0;
    let allApproved = offerings.length > 0;

    const subjectsList = offerings.map(o => {
      const isApproved = o.marks_batch_status === 'APPROVED' && o.att_batch_status === 'APPROVED';
      if (!isApproved) allApproved = false;

      let isLab = (o.category === 'LAB') ||
                  (Number(o.practical_hours || 0) > 0 && Number(o.lecture_hours || 0) === 0) ||
                  /\b(lab|laboratory|practical|workshop)\b/i.test(o.subject_title || '');

      const components = all(`
        SELECT id, code, name, kind, max_score, weight
        FROM assessment_components
        WHERE scheme_subject_id=(SELECT scheme_subject_id FROM subject_offerings WHERE id=?)
        ORDER BY sort_order, id
      `, o.offering_id);

      const markEntries = o.marks_batch_id ? all(`
        SELECT assessment_component_id, score
        FROM mark_entries
        WHERE record_batch_id=? AND semester_enrollment_id=?
      `, o.marks_batch_id, enrollmentId) : [];

      // Check student_internal_marks table
      const sim = q(`
        SELECT * FROM student_internal_marks
        WHERE (record_batch_id=? OR subject_offering_id=?) AND semester_enrollment_id=?
        ORDER BY id DESC LIMIT 1
      `, o.marks_batch_id || 0, o.offering_id, enrollmentId);

      const internalMax = 50;
      let finalInternalMark = 0;
      let theoryBreakdown = null;
      let labBreakdown = null;

      if (sim) {
        if (sim.is_lab === 1) isLab = true;
        if (isLab) {
          finalInternalMark = Number(sim.total_internal) || 0;
          labBreakdown = {
            practicalRecordViva: sim.lab_practical_record_viva,
            internalExam: sim.lab_internal_exam,
            regularityMark: sim.lab_regularity,
            remarks: sim.lab_remarks || '',
            total: finalInternalMark
          };
        } else {
          finalInternalMark = Number(sim.total_internal) || 0;
          const sArr = [sim.series_1, sim.series_2, sim.series_3].map(v => Number(v) || 0).sort((a, b) => b - a);
          theoryBreakdown = {
            assignment1: sim.assignment_1,
            assignment2: sim.assignment_2,
            finalAssignment: sim.final_assignment,
            series1: sim.series_1,
            series2: sim.series_2,
            series3: sim.series_3,
            bestSeries: [sArr[0], sArr[1]],
            finalSeries: sim.final_series,
            regularityMark: sim.regularity_mark,
            total: finalInternalMark
          };
        }
      } else {
        // Fallback calculation from markEntries
        let assignEarned = 0;
        let assignMax = 0;
        let seriesEarned = 0;
        let seriesMax = 0;
        let otherEarned = 0;
        let otherMax = 0;
        let weightedEarned = 0;
        const totalWeight = components.reduce((acc, c) => acc + Number(c.weight || 0), 0);

        for (const c of components) {
          const entry = markEntries.find(m => m.assessment_component_id === c.id);
          const score = entry ? Number(entry.score) : 0;
          if (c.kind === 'ASSIGNMENT') {
            assignEarned += score;
            assignMax += c.max_score;
          } else if (c.kind === 'SERIES_EXAM') {
            seriesEarned += score;
            seriesMax += c.max_score;
          } else {
            otherEarned += score;
            otherMax += c.max_score;
          }
          weightedEarned += (score / c.max_score) * c.weight;
        }

        const calculated = totalWeight > 0 ? (weightedEarned / totalWeight) * internalMax : (assignEarned + seriesEarned);
        finalInternalMark = Math.min(internalMax, Math.round(calculated * 10) / 10);
      }

      const progressPercent = internalMax > 0 ? Math.round((finalInternalMark / internalMax) * 100) : 0;

      totalInternalMax += internalMax;
      totalInternalEarned += finalInternalMark;

      let parsedSyllabus = null;
      if (o.syllabus_json) {
        try { parsedSyllabus = JSON.parse(o.syllabus_json); } catch {}
      }

      return {
        offeringId: o.offering_id,
        subjectId: o.subject_id,
        code: o.subject_code,
        title: o.subject_title,
        subjectCode: o.subject_code,
        subjectTitle: o.subject_title,
        handlingDeptCode: o.handling_dept_code,
        handlingDeptName: o.handling_dept_name,
        facultyName: o.faculty_name ? ((o.servicing_department_id && o.faculty_dept_code && o.faculty_dept_code !== 'EN') ? `${o.faculty_name} (${o.faculty_dept_code})` : o.faculty_name) : 'Faculty Assigned',
        credits: o.credits,
        category: isLab ? 'LAB' : (o.category || 'THEORY'),
        isLab,
        theoryBreakdown,
        labBreakdown,
        internalMax,
        endSemMax: o.end_sem_max_marks || 100,
        finalInternalMark,
        progressPercent,
        status: isApproved ? 'FINAL_LOCKED' : 'PROVISIONAL',
        statusLabel: isApproved ? 'Final & Locked' : 'Provisional',
        isFinalLocked: isApproved,
        batchStatus: o.marks_batch_status || 'DRAFT',
        marksBatchStatus: o.marks_batch_status || 'DRAFT',
        components,
        markEntries,
        syllabus: parsedSyllabus,
        syllabusKind: o.syllabus_kind
      };
    });

    const overallInternalAverage = totalInternalMax > 0
      ? Math.round((totalInternalEarned / totalInternalMax) * 1000) / 10
      : 0;

    return {
      subjects: subjectsList,
      totalInternalEarned: Math.round(totalInternalEarned * 10) / 10,
      totalInternalMax,
      overallInternalAverage,
      isAllApproved: allApproved
    };
  }

  // --------------------------------------------------------------------------
  // 1. STUDENT WORKSPACE ENDPOINT
  // --------------------------------------------------------------------------
  app.get('/api/student/workspace', auth, requireStudent, (req, res) => {
    const student = req.student;

    // S1–S8 Semester History
    const semesterHistory = all(`
      SELECT sem.id as semester_id, sem.semester_no, sem.name as semester_name,
             se.id as enrollment_id, se.status as enrollment_status,
             cg.display_name as class_name, ay.code as academic_year,
             CASE
               WHEN se.status='COMPLETED' THEN 'Completed & Locked'
               WHEN se.status='ACTIVE' THEN 'Active'
               ELSE 'Upcoming'
             END as display_status
      FROM semesters sem
      LEFT JOIN semester_enrollments se ON se.semester_id=sem.id AND se.program_enrollment_id=?
      LEFT JOIN class_groups cg ON cg.id=se.class_group_id
      LEFT JOIN academic_years ay ON ay.id=cg.academic_year_id
      WHERE sem.scheme_version_id=?
      ORDER BY sem.semester_no
    `, student.program_enrollment_id, student.scheme_version_id);

    const attKpis = computeAttendanceKpis(student.student_id, student.class_group_id, student.semester_id);
    const marksKpis = computeSubjectMarks(student, student.semester_id);

    res.json({
      user: { id: req.user.id, name: req.user.name, roles: req.user.roles },
      studentProfile: student,
      semesterHistory,
      kpis: {
        attendance: attKpis,
        internalScore: {
          average: marksKpis.overallInternalAverage,
          earned: marksKpis.totalInternalEarned,
          max: marksKpis.totalInternalMax,
          isHigh: marksKpis.overallInternalAverage >= 75,
          lockStatus: marksKpis.isAllApproved ? 'Final & Locked' : 'Provisional'
        }
      }
    });
  });

  // --------------------------------------------------------------------------
  // 2. OVERVIEW ENDPOINT (Asymmetric 2-Column Bento Data)
  // --------------------------------------------------------------------------
  app.get('/api/student/overview', auth, requireStudent, (req, res) => {
    const student = req.student;
    const attKpis = computeAttendanceKpis(student.student_id, student.class_group_id, student.semester_id);
    const marksData = computeSubjectMarks(student, student.semester_id);

    // Active month attendance bubble calendar
    const requestedMonth = String(req.query.month || '').trim();
    // Default to latest recorded session month or current ISO month
    const latestDateRow = q(`
      SELECT ats.session_date
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      WHERE se.program_enrollment_id=?
      ORDER BY ats.session_date DESC LIMIT 1
    `, student.program_enrollment_id);

    const targetMonth = requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : (latestDateRow?.session_date ? latestDateRow.session_date.slice(0, 7) : new Date().toISOString().slice(0, 7));

    // Build day map for targetMonth
    const [yearStr, monthStr] = targetMonth.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const daysInMonth = new Date(year, month, 0).getDate();

    // Fetch student's session entries for targetMonth
    const monthSessions = all(`
      SELECT ats.id, ats.session_date, ats.period_no, ats.duration_minutes, ae.status,
             s.code as subject_code, s.title as subject_title, ats.topic_covered
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE se.program_enrollment_id=? AND substr(ats.session_date, 1, 7)=? AND ats.session_status='HELD'
      ORDER BY ats.session_date, ats.period_no
    `, student.program_enrollment_id, targetMonth);

    // Fetch activity attendance for targetMonth
    const monthActivities = all(`
      SELECT aas.id, aas.session_date, aas.activity_name, aas.duration_minutes, aaa.status
      FROM additional_activity_attendance aaa
      JOIN additional_activity_sessions aas ON aas.id=aaa.activity_session_id
      JOIN semester_enrollments se ON se.id=aaa.semester_enrollment_id
      WHERE se.program_enrollment_id=? AND substr(aas.session_date, 1, 7)=? AND aas.status='APPROVED'
    `, student.program_enrollment_id, targetMonth);

    const calendarDays = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dayStr = String(d).padStart(2, '0');
      const dateStr = `${targetMonth}-${dayStr}`;
      const dayOfWeek = new Date(year, month - 1, d).getDay(); // 0 is Sun, 6 is Sat
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      const daySessions = monthSessions.filter(s => s.session_date === dateStr);
      const dayActivity = monthActivities.find(a => a.session_date === dateStr);

      let status = 'NO_CLASS';
      let conductedMinutes = 0;
      let presentMinutes = 0;

      if (isWeekend) {
        status = 'WEEKEND';
      } else if (daySessions.length > 0) {
        const hasAbsent = daySessions.some(s => s.status === 'ABSENT');
        const hasPresent = daySessions.some(s => ['PRESENT', 'LATE'].includes(s.status));
        status = hasAbsent ? 'ABSENT' : (hasPresent ? 'PRESENT' : 'EXCUSED');
        conductedMinutes = daySessions.reduce((acc, s) => acc + (s.duration_minutes || 60), 0);
        presentMinutes = daySessions.filter(s => ['PRESENT', 'LATE'].includes(s.status)).reduce((acc, s) => acc + (s.duration_minutes || 60), 0);
      }

      calendarDays.push({
        day: d,
        date: dateStr,
        dayOfWeek,
        isWeekend,
        status,
        hasActivity: !!dayActivity,
        activityTitle: dayActivity ? dayActivity.activity_name : null,
        activityMinutes: dayActivity ? dayActivity.duration_minutes : 0,
        conductedHours: Math.round((conductedMinutes / 60) * 10) / 10,
        presentHours: Math.round((presentMinutes / 60) * 10) / 10,
        sessionsCount: daySessions.length
      });
    }

    const totalCredits = marksData.subjects.reduce((acc, s) => acc + (s.credits || 0), 0);
    const kpiSummary = {
      internalScore: marksData.overallInternalAverage,
      attendanceRate: attKpis.regularRate !== undefined ? attKpis.regularRate : 100,
      totalCredits: totalCredits > 0 ? totalCredits : 20,
      activeSemesterNo: student.current_semester || 3,
      isEligible: attKpis.isEligible
    };
    const attendedCount = calendarDays.filter(d => d.status === 'PRESENT').length;
    const absentCount = calendarDays.filter(d => d.status === 'ABSENT').length;

    // Minor Programme check (100% separate from regular coursework)
    const minorEnr = q(`
      SELECT me.id as enrollment_id, me.track_id, me.current_minor_semester, me.status, me.stopped_at_semester,
             mt.track_code, mt.title as track_title, mt.start_semester, mt.end_semester, mt.weekly_max_hours,
             d.code as offering_dept_code, d.name as offering_dept_name
      FROM minor_enrollments me
      JOIN minor_tracks mt ON mt.id=me.track_id
      JOIN departments d ON d.id=mt.offering_department_id
      WHERE me.student_id=?
      LIMIT 1
    `, student.student_id);

    let minorProgramme = null;
    if (minorEnr) {
      const minorSubjects = all(`
        SELECT ms.id as subject_id, ms.semester, ms.subject_code, ms.title, ms.subject_type, ms.credits,
               COALESCE(sp.legal_name, u.display_name) as faculty_name,
               d.code as faculty_dept_code,
               mim.a1, mim.a2, mim.a3, mim.s1, mim.s2, mim.s3, mim.practical_score, mim.internal_exam_score,
               mim.regularity_score, mim.total_internal,
               (SELECT status FROM minor_submissions msub WHERE msub.minor_subject_id=ms.id ORDER BY msub.id DESC LIMIT 1) as submission_status,
               msr.exam_status as university_exam_status
        FROM minor_subjects ms
        LEFT JOIN users u ON u.id=ms.faculty_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
        LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
        LEFT JOIN departments d ON d.id=sdm.department_id
        LEFT JOIN minor_internal_marks mim ON mim.minor_subject_id=ms.id AND mim.enrollment_id=?
        LEFT JOIN minor_semester_results msr ON msr.enrollment_id=? AND msr.semester=ms.semester
        WHERE ms.track_id=?
        ORDER BY ms.semester ASC
      `, minorEnr.enrollment_id, minorEnr.enrollment_id, minorEnr.track_id);

      const subjectsWithAttendance = minorSubjects.map(sub => {
        const totalConducted = (q("SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?", sub.subject_id))?.n || 0;
        const attended = (q(`
          SELECT COALESCE(SUM(mas.hours_count), 0) as n
          FROM minor_attendance_entries mae
          JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
          WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
        `, minorEnr.enrollment_id, sub.subject_id))?.n || 0;

        const rate = totalConducted > 0 ? Math.round((attended / totalConducted) * 1000) / 10 : 100;
        const a1 = Number(sub.a1) || 0;
        const a2 = Number(sub.a2) || 0;
        const assignmentScore = (sub.total_internal !== null && sub.total_internal !== undefined)
          ? Math.round(((a1 + a2) / 2.0) * 10) / 10
          : null;
        const seriesArr = [Number(sub.s1) || 0, Number(sub.s2) || 0, Number(sub.s3) || 0].sort((x, y) => y - x);
        const seriesScore = (sub.total_internal !== null && sub.total_internal !== undefined)
          ? Math.round((((seriesArr[0] + seriesArr[1]) / 2.0 / 50.0) * 30.0) * 10) / 10
          : null;
        return {
          ...sub,
          assignment_score: assignmentScore,
          series_score: seriesScore,
          totalConductedHours: totalConducted,
          attendedHours: attended,
          attendancePct: rate,
          lockStatus: sub.submission_status === 'final_locked' ? 'Final & Locked' : 'Provisional'
        };
      });

      minorProgramme = {
        enrollmentId: minorEnr.enrollment_id,
        trackCode: minorEnr.track_code,
        trackTitle: minorEnr.track_title,
        offeringDeptCode: minorEnr.offering_dept_code,
        offeringDeptName: minorEnr.offering_dept_name,
        startSemester: minorEnr.start_semester,
        endSemester: minorEnr.end_semester,
        rangeLabel: `S${minorEnr.start_semester}–S${minorEnr.end_semester}`,
        currentMinorSemester: minorEnr.current_minor_semester,
        status: minorEnr.status,
        stoppedAtSemester: minorEnr.stopped_at_semester,
        weeklyMaxHours: minorEnr.weekly_max_hours,
        subjects: subjectsWithAttendance
      };
    }

    res.json({
      minor_programme: minorProgramme,
      minorProgramme,
      kpi: kpiSummary,
      kpis: {
        internal: {
          earned: marksData.totalInternalEarned,
          max: marksData.totalInternalMax,
          average: marksData.overallInternalAverage,
          isHigh: marksData.overallInternalAverage >= 75,
          lockStatus: marksData.isAllApproved ? 'Final & Locked' : 'Provisional'
        },
        attendance: attKpis
      },
      subjects: marksData.subjects,
      calendar: {
        month: targetMonth,
        days: calendarDays,
        totalDays: daysInMonth,
        attendedCount,
        absentCount
      },
      facultyList: marksData.subjects.map(s => ({
        subjectCode: s.subjectCode,
        subjectTitle: s.subjectTitle,
        handlingDeptCode: s.handlingDeptCode,
        credits: s.credits,
        facultyName: s.facultyName,
        syllabus: s.syllabus,
        syllabusKind: s.syllabusKind
      }))
    });
  });

  // --------------------------------------------------------------------------
  // 3. MY RECORDS ENDPOINT (3 Exact Sub-Tabs: Assignments, Series, Internal)
  // --------------------------------------------------------------------------
  app.get('/api/student/records', auth, requireStudent, (req, res) => {
    const student = req.student;
    const requestedSemesterNo = safeInt(req.query.semesterNo || req.query.semester);

    // Look up target semester (prefer student's actual enrollment so archived semesters across cohorts work too)
    let targetSem = null;
    if (requestedSemesterNo) {
      targetSem = q(`
        SELECT sem.id, sem.semester_no, sem.name, ay.code as academic_year_code,
               csr.term_type, COALESCE(csr.status, CASE WHEN se.status='COMPLETED' THEN 'locked_archived' ELSE 'active' END) as csr_status,
               se.status as enrollment_status, cg.display_name as class_name
        FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        JOIN semesters sem ON sem.id=se.semester_id
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN academic_years ay ON ay.id=cg.academic_year_id
        LEFT JOIN cohort_semester_records csr ON csr.id=cg.cohort_semester_record_id
        WHERE spe.student_id=? AND sem.semester_no=?
        ORDER BY se.id DESC LIMIT 1
      `, student.student_id, requestedSemesterNo) || q(`
        SELECT sem.id, sem.semester_no, sem.name, NULL as academic_year_code,
               CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END as term_type,
               'upcoming' as csr_status, NULL as enrollment_status, NULL as class_name
        FROM semesters sem
        WHERE sem.scheme_version_id=? AND sem.semester_no=?
      `, student.scheme_version_id, requestedSemesterNo);
    }
    if (!targetSem) {
      targetSem = { id: student.semester_id, semester_no: student.current_semester, name: student.current_semester_name, academic_year_code: student.academic_year, csr_status: student.academic_status === 'graduated' ? 'locked_archived' : 'active' };
    }

    const marksData = computeSubjectMarks(student, targetSem.id);

    // 1. Assignments Mark Sub-Tab Data
    const assignmentsList = marksData.subjects.map(s => {
      const assignComps = s.components.filter(c => c.kind === 'ASSIGNMENT');
      const entries = assignComps.map(c => {
        const entry = s.markEntries.find(m => m.assessment_component_id === c.id);
        const score = entry ? Number(entry.score) : 0;
        return {
          componentId: c.id,
          code: c.code,
          name: c.name,
          score,
          maxScore: c.max_score,
          percentage: c.max_score > 0 ? Math.round((score / c.max_score) * 100) : 0
        };
      });

      const totalScore = entries.reduce((acc, e) => acc + e.score, 0);
      const totalMax = entries.reduce((acc, e) => acc + e.maxScore, 0);
      const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

      return {
        subjectCode: s.subjectCode,
        subjectTitle: s.subjectTitle,
        handlingDeptCode: s.handlingDeptCode,
        credits: s.credits,
        status: s.status,
        statusLabel: s.statusLabel,
        isFinalLocked: s.isFinalLocked,
        batchStatus: s.batchStatus,
        entries,
        totalScore: Math.round(totalScore * 10) / 10,
        totalMax,
        percentage
      };
    });

    // 2. Series Exam Marks Sub-Tab Data
    const seriesList = marksData.subjects.map(s => {
      const seriesComps = s.components.filter(c => c.kind === 'SERIES_EXAM');
      const entries = seriesComps.map(c => {
        const entry = s.markEntries.find(m => m.assessment_component_id === c.id);
        const score = entry ? Number(entry.score) : 0;
        return {
          componentId: c.id,
          code: c.code,
          name: c.name,
          score,
          maxScore: c.max_score,
          percentage: c.max_score > 0 ? Math.round((score / c.max_score) * 100) : 0
        };
      });

      const totalScore = entries.reduce((acc, e) => acc + e.score, 0);
      const totalMax = entries.reduce((acc, e) => acc + e.maxScore, 0);
      const normalizedScore = totalMax > 0 ? Math.round((totalScore / totalMax) * 1000) / 10 : 0;

      return {
        subjectCode: s.subjectCode,
        subjectTitle: s.subjectTitle,
        handlingDeptCode: s.handlingDeptCode,
        credits: s.credits,
        status: s.status,
        statusLabel: s.statusLabel,
        isFinalLocked: s.isFinalLocked,
        batchStatus: s.batchStatus,
        entries,
        totalScore: Math.round(totalScore * 10) / 10,
        totalMax,
        normalizedScore
      };
    });

    // 3. Consolidated Internal Mark Calculation Sheet
    const internalList = marksData.subjects.map(s => {
      const assignComps = s.components.filter(c => c.kind === 'ASSIGNMENT');
      const seriesComps = s.components.filter(c => c.kind === 'SERIES_EXAM');
      const otherComps = s.components.filter(c => !['ASSIGNMENT', 'SERIES_EXAM'].includes(c.kind));

      const assignScore = assignComps.reduce((acc, c) => {
        const e = s.markEntries.find(m => m.assessment_component_id === c.id);
        return acc + (e ? Number(e.score) : 0);
      }, 0);

      const seriesScore = seriesComps.reduce((acc, c) => {
        const e = s.markEntries.find(m => m.assessment_component_id === c.id);
        return acc + (e ? Number(e.score) : 0);
      }, 0);

      const otherScore = otherComps.reduce((acc, c) => {
        const e = s.markEntries.find(m => m.assessment_component_id === c.id);
        return acc + (e ? Number(e.score) : 0);
      }, 0);

      return {
        subjectCode: s.subjectCode,
        subjectTitle: s.subjectTitle,
        handlingDeptCode: s.handlingDeptCode,
        credits: s.credits,
        isLab: s.isLab,
        theoryBreakdown: s.theoryBreakdown,
        labBreakdown: s.labBreakdown,
        internalMax: s.internalMax,
        endSemMax: s.endSemMax,
        assignmentScore: s.theoryBreakdown ? (s.theoryBreakdown.finalAssignment ?? 0) : Math.round(assignScore * 10) / 10,
        seriesScore: s.theoryBreakdown ? (s.theoryBreakdown.finalSeries ?? 0) : Math.round(seriesScore * 10) / 10,
        otherScore: s.isLab ? (s.labBreakdown?.practicalRecordViva ?? 0) : (s.theoryBreakdown ? (s.theoryBreakdown.regularityMark ?? 0) : Math.round(otherScore * 10) / 10),
        finalInternalMark: s.finalInternalMark,
        weightedTotal: s.finalInternalMark,
        progressPercent: s.progressPercent,
        status: s.status,
        statusLabel: s.statusLabel,
        isFinalLocked: s.isFinalLocked,
        batchStatus: s.batchStatus
      };
    });

    // Available Semesters S1–S8 enriched with academic year, term, and archive lock metadata
    const availableSemesters = all(`
      SELECT sem.id, sem.semester_no, sem.name,
             COALESCE((
               SELECT 1 FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id LIMIT 1
             ), 0) as is_enrolled,
             (
               SELECT ay2.code FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               JOIN academic_years ay2 ON ay2.id=se2.academic_year_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id ORDER BY se2.id DESC LIMIT 1
             ) as academic_year_code,
             COALESCE((
               SELECT COALESCE(csr2.status, CASE WHEN se2.status='COMPLETED' THEN 'locked_archived' ELSE 'active' END)
               FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               JOIN class_groups cg2 ON cg2.id=se2.class_group_id
               LEFT JOIN cohort_semester_records csr2 ON csr2.id=cg2.cohort_semester_record_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id ORDER BY se2.id DESC LIMIT 1
             ), 'upcoming') as csr_status,
             CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END as term_type
      FROM semesters sem
      WHERE sem.scheme_version_id=?
      ORDER BY sem.semester_no
    `, student.student_id, student.student_id, student.student_id, student.scheme_version_id);

    res.json({
      selectedSemester: targetSem,
      availableSemesters,
      assignments: assignmentsList,
      series: seriesList,
      internal: internalList,
      internals: internalList,
      overallInternalAverage: marksData.overallInternalAverage,
      isAllApproved: marksData.isAllApproved
    });
  });

  // --------------------------------------------------------------------------
  // 4. ATTENDANCE ENDPOINT (3 Exact Sub-Tabs: Day, Month, Sem)
  // --------------------------------------------------------------------------
  app.get('/api/student/attendance', auth, requireStudent, (req, res) => {
    const student = req.student;
    const requestedSemesterNo = safeInt(req.query.semesterNo || req.query.semester);

    let targetSem = null;
    let enrolledRow = null;
    if (requestedSemesterNo) {
      enrolledRow = q(`
        SELECT se.id, se.class_group_id, sem.id as semester_id, sem.semester_no, sem.name,
               ay.code as academic_year_code,
               COALESCE(csr.status, CASE WHEN se.status='COMPLETED' THEN 'locked_archived' ELSE 'active' END) as csr_status
        FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        JOIN semesters sem ON sem.id=se.semester_id
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN academic_years ay ON ay.id=cg.academic_year_id
        LEFT JOIN cohort_semester_records csr ON csr.id=cg.cohort_semester_record_id
        WHERE spe.student_id=? AND sem.semester_no=?
        ORDER BY se.id DESC LIMIT 1
      `, student.student_id, requestedSemesterNo);
      if (enrolledRow) {
        targetSem = { id: enrolledRow.semester_id, semester_no: enrolledRow.semester_no, name: enrolledRow.name, academic_year_code: enrolledRow.academic_year_code, csr_status: enrolledRow.csr_status };
      } else {
        targetSem = q('SELECT id, semester_no, name FROM semesters WHERE scheme_version_id=? AND semester_no=?', student.scheme_version_id, requestedSemesterNo);
      }
    }
    if (!targetSem) {
      targetSem = { id: student.semester_id, semester_no: student.current_semester, name: student.current_semester_name, academic_year_code: student.academic_year, csr_status: student.academic_status === 'graduated' ? 'locked_archived' : 'active' };
    }

    const semEnrollment = enrolledRow || q(`
      SELECT se.id, se.class_group_id FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      WHERE spe.student_id=? AND se.semester_id=? ORDER BY se.id DESC LIMIT 1
    `, student.student_id, targetSem.id);
    const targetClassGroupId = semEnrollment?.class_group_id || student.class_group_id;

    const summaryKpis = computeAttendanceKpis(student.student_id, targetClassGroupId, targetSem.id);

    // Sub-Tab 1: Day Attendance data (?date=YYYY-MM-DD)
    const reqDate = String(req.query.date || '').trim();
    const latestDateRow = q(`
      SELECT ats.session_date
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      WHERE se.program_enrollment_id=?
      ORDER BY ats.session_date DESC LIMIT 1
    `, student.program_enrollment_id);

    const activeDate = reqDate && /^\d{4}-\d{2}-\d{2}$/.test(reqDate)
      ? reqDate
      : (latestDateRow?.session_date || new Date().toISOString().slice(0, 10));

    const classDaySessions = all(`
      SELECT ats.id as session_id, ats.session_date, ats.period_no, ats.start_period, ats.end_period,
             ats.period_slots, ats.duration_minutes, ats.topic_covered,
             s.code as subject_code, s.title as subject_title,
             CASE WHEN st.legal_name IS NOT NULL AND fac_dept.code IS NOT NULL AND so.servicing_department_id IS NOT NULL AND fac_dept.code <> 'EN' THEN st.legal_name || ' (' || fac_dept.code || ')' ELSE st.legal_name END as faculty_name,
             d.code as department_code
      FROM attendance_sessions ats
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN departments d ON d.id=s.owning_department_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.is_lead=1
      LEFT JOIN staff_profiles st ON st.id=fa.staff_id
      LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=st.id AND sdm.status='ACTIVE'
      LEFT JOIN departments fac_dept ON fac_dept.id=sdm.department_id
      WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD'
        AND rb.status NOT IN ('RETURNED_TO_FACULTY', 'RETURNED_BY_HOD')
      ORDER BY ats.start_period, ats.period_no
    `, targetClassGroupId, activeDate);

    // Build the exact 6-period daily grid
    const dayGrid = COLLEGE_PERIODS.map(p => {
      const session = classDaySessions.find(s => {
        const sStart = s.start_period || s.period_no;
        const sEnd = s.end_period || s.period_no;
        return sStart <= p.period && p.period <= sEnd;
      });

      if (!session) {
        return {
          period: p.period,
          label: p.label,
          shortLabel: p.shortLabel,
          timeRange: p.timeRange,
          compactTime: p.compactTime,
          status: 'NOT_CONDUCTED',
          displaySymbol: '—',
          subjectCode: null,
          subjectTitle: null,
          facultyName: null,
          topicCovered: null,
          sessionId: null
        };
      }

      // Check student's entry for this session
      const entry = q(`
        SELECT ae.status, ae.period_mask, ae.attended_hours
        FROM attendance_entries ae
        JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
        WHERE ae.session_id=? AND se.program_enrollment_id=?
      `, session.session_id, student.program_enrollment_id);

      let isAttended = false;
      if (entry) {
        if (entry.period_mask) {
          try {
            const mask = JSON.parse(entry.period_mask);
            if (Array.isArray(mask)) {
              isAttended = mask.includes(p.period);
            } else if (typeof mask === 'object' && mask !== null) {
              isAttended = mask[p.period] === 'PRESENT';
            }
          } catch (_) {
            isAttended = ['PRESENT', 'LATE'].includes(entry.status);
          }
        } else {
          isAttended = ['PRESENT', 'LATE'].includes(entry.status);
        }
      }

      return {
        period: p.period,
        label: p.label,
        shortLabel: p.shortLabel,
        timeRange: p.timeRange,
        compactTime: p.compactTime,
        status: isAttended ? 'PRESENT' : 'ABSENT',
        displaySymbol: isAttended ? '✓' : '',
        subjectCode: session.subject_code,
        subjectTitle: session.subject_title,
        facultyName: session.faculty_name,
        topicCovered: session.topic_covered,
        sessionId: session.session_id
      };
    });

    const daySessions = all(`
      SELECT ats.id as session_id, ats.session_date, ats.period_no, ats.start_period, ats.end_period, ats.duration_minutes,
             ats.topic_covered, ae.status,
             s.code as subject_code, s.title as subject_title,
             st.legal_name as faculty_name, d.code as department_code
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN departments d ON d.id=s.owning_department_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL AND fa.is_lead=1
      LEFT JOIN staff_profiles st ON st.id=fa.staff_id
      WHERE se.program_enrollment_id=? AND ats.session_date=? AND ats.session_status='HELD'
      ORDER BY ats.start_period, ats.period_no
    `, student.program_enrollment_id, activeDate);

    const dayActivity = q(`
      SELECT aas.id, aas.session_date, aas.activity_name, aas.duration_minutes, aaa.status,
             st.legal_name as approved_by_name
      FROM additional_activity_attendance aaa
      JOIN additional_activity_sessions aas ON aas.id=aaa.activity_session_id
      JOIN semester_enrollments se ON se.id=aaa.semester_enrollment_id
      LEFT JOIN staff_profiles st ON st.id=aas.created_by_staff_id
      WHERE se.program_enrollment_id=? AND aas.session_date=? AND aas.status='APPROVED'
      LIMIT 1
    `, student.program_enrollment_id, activeDate);

    const dayConductedHours = dayGrid.filter(p => p.status !== 'NOT_CONDUCTED').length;
    const dayConductedMin = dayConductedHours * 60;
    const dayHours = dayConductedHours;

    // Sub-Tab 2: Month Attendance data (?month=YYYY-MM)
    const reqMonth = String(req.query.month || '').trim();
    const activeMonth = reqMonth && /^\d{4}-\d{2}$/.test(reqMonth)
      ? reqMonth
      : activeDate.slice(0, 7);

    const [yr, mo] = activeMonth.split('-').map(Number);
    const daysInMonth = new Date(yr, mo, 0).getDate();

    const monthSessions = all(`
      SELECT ats.session_date, ats.period_no, ats.start_period, ats.end_period, ats.duration_minutes, ae.status, ae.attended_hours,
             s.code as subject_code, s.title as subject_title
      FROM attendance_entries ae
      JOIN attendance_sessions ats ON ats.id=ae.session_id
      JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
      JOIN record_batches rb ON rb.id=ats.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      WHERE se.program_enrollment_id=? AND substr(ats.session_date,1,7)=? AND ats.session_status='HELD'
    `, student.program_enrollment_id, activeMonth);

    const monthActivities = all(`
      SELECT aas.id, aas.session_date, aas.activity_name, aas.duration_minutes, aaa.status
      FROM additional_activity_attendance aaa
      JOIN additional_activity_sessions aas ON aas.id=aaa.activity_session_id
      JOIN semester_enrollments se ON se.id=aaa.semester_enrollment_id
      WHERE se.program_enrollment_id=? AND substr(aas.session_date,1,7)=? AND aas.status='APPROVED'
    `, student.program_enrollment_id, activeMonth);

    const monthBubbles = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${activeMonth}-${String(d).padStart(2, '0')}`;
      const dow = new Date(yr, mo - 1, d).getDay();
      const isWeekend = dow === 0 || dow === 6;
      const sOnDate = monthSessions.filter(s => s.session_date === dStr);
      const actOnDate = monthActivities.find(a => a.session_date === dStr);

      let st = 'NO_CLASS';
      if (isWeekend) st = 'WEEKEND';
      else if (sOnDate.length > 0) {
        st = sOnDate.some(s => s.status === 'ABSENT' || (s.attended_hours !== null && s.attended_hours === 0)) ? 'ABSENT' : 'PRESENT';
      }

      monthBubbles.push({
        day: d,
        date: dStr,
        dayOfWeek: dow,
        isWeekend,
        status: st,
        hasActivity: !!actOnDate,
        activityTitle: actOnDate ? actOnDate.activity_name : null,
        activityMinutes: actOnDate ? actOnDate.duration_minutes : 0
      });
    }

    // Monthly Subject Summary
    const monthlySubjectSummary = {};
    for (const s of monthSessions) {
      if (!monthlySubjectSummary[s.subject_code]) {
        monthlySubjectSummary[s.subject_code] = {
          code: s.subject_code,
          title: s.subject_title,
          conducted: 0,
          present: 0,
          absent: 0
        };
      }
      const sessionHours = (s.start_period && s.end_period) ? (s.end_period - s.start_period + 1) : Math.max(1, Math.round((s.duration_minutes || 60) / 60));
      const sessionConductedMin = sessionHours * 60;
      const sessionAttendedHours = (s.attended_hours !== null && s.attended_hours !== undefined)
        ? Number(s.attended_hours)
        : (['PRESENT', 'LATE'].includes(s.status) ? sessionHours : 0);
      const sessionAttendedMin = sessionAttendedHours * 60;

      monthlySubjectSummary[s.subject_code].conducted += sessionConductedMin;
      monthlySubjectSummary[s.subject_code].present += sessionAttendedMin;
      monthlySubjectSummary[s.subject_code].absent += (sessionConductedMin - sessionAttendedMin);
    }

    // Sub-Tab 3: Sem Attendance data
    const semOfferings = all(`
      SELECT so.id as offering_id, s.code as subject_code, s.title as subject_title,
             d.code as handling_dept_code
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
      JOIN subjects s ON s.id=ss.subject_id
      JOIN departments d ON d.id=s.owning_department_id
      WHERE so.class_group_id=? AND so.semester_id=? AND so.status='ACTIVE'
      ORDER BY s.code
    `, targetClassGroupId, targetSem.id);

    const semSubjects = semOfferings.map(o => {
      const entries = all(`
        SELECT ats.duration_minutes, ats.start_period, ats.end_period, ae.status, ae.attended_hours
        FROM attendance_entries ae
        JOIN attendance_sessions ats ON ats.id=ae.session_id
        JOIN record_batches rb ON rb.id=ats.record_batch_id
        JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id
        JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
        WHERE spe.student_id=? AND rb.subject_offering_id=? AND ats.session_status='HELD'
      `, student.student_id, o.offering_id);

      let conductedMin = 0;
      let presentMin = 0;
      for (const e of entries) {
        const sessionHours = (e.start_period && e.end_period) ? (e.end_period - e.start_period + 1) : Math.max(1, Math.round((e.duration_minutes || 60) / 60));
        const attendedHours = (e.attended_hours !== null && e.attended_hours !== undefined)
          ? Number(e.attended_hours)
          : (['PRESENT', 'LATE'].includes(e.status) ? sessionHours : 0);
        conductedMin += sessionHours * 60;
        presentMin += attendedHours * 60;
      }

      const conductedHours = Math.round((conductedMin / 60) * 10) / 10;
      const presentHours = Math.round((presentMin / 60) * 10) / 10;
      const regRate = conductedMin > 0 ? Math.round((presentMin / conductedMin) * 1000) / 10 : 100;

      // Activity hours attributed to this class
      const actHours = summaryKpis.activityHours;
      const effRate = conductedMin > 0 ? Math.min(100, Math.round(((presentMin + (actHours * 60)) / conductedMin) * 1000) / 10) : regRate;

      return {
        subjectCode: o.subject_code,
        subjectTitle: o.subject_title,
        handlingDeptCode: o.handling_dept_code,
        conductedHours,
        presentHours,
        regularRate: regRate,
        activityHours: actHours,
        effectiveRate: effRate,
        isEligible: regRate >= 75
      };
    });

    // Semester Activity Attendance Log
    const semActivityLog = all(`
      SELECT aas.id, aas.session_date, aas.activity_name, aas.duration_minutes,
             ROUND(aas.duration_minutes / 60.0, 1) as hours,
             st.legal_name as approved_by_name, aas.approved_at
      FROM additional_activity_attendance aaa
      JOIN additional_activity_sessions aas ON aas.id=aaa.activity_session_id
      JOIN semester_enrollments se ON se.id=aaa.semester_enrollment_id
      LEFT JOIN staff_profiles st ON st.id=aas.created_by_staff_id
      WHERE se.program_enrollment_id=? AND aas.status='APPROVED'
      ORDER BY aas.session_date DESC
    `, student.program_enrollment_id);

    const availableSemesters = all(`
      SELECT sem.id, sem.semester_no, sem.name,
             COALESCE((
               SELECT 1 FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id LIMIT 1
             ), 0) as is_enrolled,
             (
               SELECT ay2.code FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               JOIN academic_years ay2 ON ay2.id=se2.academic_year_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id ORDER BY se2.id DESC LIMIT 1
             ) as academic_year_code,
             COALESCE((
               SELECT COALESCE(csr2.status, CASE WHEN se2.status='COMPLETED' THEN 'locked_archived' ELSE 'active' END)
               FROM semester_enrollments se2
               JOIN student_program_enrollments spe2 ON spe2.id=se2.program_enrollment_id
               JOIN class_groups cg2 ON cg2.id=se2.class_group_id
               LEFT JOIN cohort_semester_records csr2 ON csr2.id=cg2.cohort_semester_record_id
               WHERE spe2.student_id=? AND se2.semester_id=sem.id ORDER BY se2.id DESC LIMIT 1
             ), 'upcoming') as csr_status,
             CASE WHEN sem.semester_no % 2 = 1 THEN 'ODD' ELSE 'EVEN' END as term_type
      FROM semesters sem
      WHERE sem.scheme_version_id=?
      ORDER BY sem.semester_no
    `, student.student_id, student.student_id, student.student_id, student.scheme_version_id);

    res.json({
      summary: summaryKpis,
      selectedSemester: targetSem,
      availableSemesters,
      day: {
        activeDate,
        dailyHours: Number(dayHours.toFixed(1)),
        dailyCeilingExceeded: dayHours > 6,
        periods: dayGrid,
        dayGrid,
        sessions: daySessions,
        activityCredit: dayActivity || null
      },
      month: {
        activeMonth,
        days: monthBubbles,
        subjectSummary: Object.values(monthlySubjectSummary),
        activities: monthActivities
      },
      sem: {
        observedRate: summaryKpis.regularRate,
        rate: summaryKpis.regularRate,
        isEligible: summaryKpis.isEligible,
        totalClassHours: summaryKpis.regularConductedHours,
        totalAttendedHours: summaryKpis.regularAttendedHours,
        totalHours: summaryKpis.regularConductedHours,
        attendedHours: summaryKpis.regularAttendedHours,
        activityHours: summaryKpis.activityHours,
        effectiveRate: summaryKpis.effectiveRate,
        subjects: semSubjects,
        subjectSummary: semSubjects,
        activityLog: semActivityLog,
        activityAttendance: semActivityLog.map(a => ({
          id: a.id,
          sessionDate: a.session_date,
          activityName: a.activity_name,
          durationMinutes: a.duration_minutes,
          hours: a.hours,
          approvedByName: a.approved_by_name,
          approvedAt: a.approved_at
        }))
      }
    });
  });

  // --------------------------------------------------------------------------
  // 5. PROFILE ENDPOINT (Strictly View-Only)
  // --------------------------------------------------------------------------
  app.get('/api/student/profile', auth, requireStudent, (req, res) => {
    const student = req.student;
    const history = all(`
      SELECT sem.id as semester_id, sem.semester_no, sem.name as semester_name,
             se.id as enrollment_id, se.status as enrollment_status,
             cg.display_name as class_name, ay.code as academic_year,
             CASE
               WHEN se.status='COMPLETED' THEN 'Completed & Locked'
               WHEN se.status='ACTIVE' THEN 'Active'
               ELSE 'Upcoming'
             END as display_status
      FROM semesters sem
      LEFT JOIN semester_enrollments se ON se.semester_id=sem.id AND se.program_enrollment_id=?
      LEFT JOIN class_groups cg ON cg.id=se.class_group_id
      LEFT JOIN academic_years ay ON ay.id=cg.academic_year_id
      WHERE sem.scheme_version_id=?
      ORDER BY sem.semester_no
    `, student.program_enrollment_id, student.scheme_version_id);

    const identity = {
      registerNumber: student.register_number,
      legalName: student.legal_name,
      preferredName: student.preferred_name,
      status: student.status,
      email: student.email,
      userId: student.user_id
    };
    const enrollment = {
      programCode: student.program_code,
      programName: student.program_name,
      departmentCode: student.department_code,
      departmentName: student.department_name,
      schemeCode: student.scheme_code,
      versionCode: student.version_code,
      intakeCode: student.intake_code,
      admissionCategory: student.admission_category,
      currentSemester: student.current_semester,
      currentClass: student.current_class,
      academicYear: student.academic_year,
      tutorName: student.tutor_name
    };
    const progressionSnapshot = history.map(h => ({
      semesterNo: h.semester_no,
      semesterName: h.semester_name,
      className: h.class_name,
      academicYear: h.academic_year,
      status: h.enrollment_status || 'PLANNED',
      displayStatus: h.display_status
    }));

    res.json({
      profile: student,
      semesterHistory: history,
      identity,
      enrollment,
      progressionSnapshot,
      note: 'Profile details are strictly view-only and maintained by your Class Tutor and Academic Department.'
    });
  });

  // --------------------------------------------------------------------------
  // 6. NOTIFICATIONS ENDPOINT (Read-Only)
  // --------------------------------------------------------------------------
  app.get('/api/student/notifications', auth, requireStudent, (req, res) => {
    const list = all(`
      SELECT id, event_code, title, body, related_id, created_at, read_at
      FROM notifications
      WHERE recipient_user_id=?
      ORDER BY id DESC LIMIT 20
    `, req.user.id);
    res.json({ items: list });
  });

  // --------------------------------------------------------------------------
  // 7. SECURITY ENDPOINTS (Self-Service Password & Web Sessions)
  // --------------------------------------------------------------------------
  app.get('/api/student/security/sessions', auth, requireStudent, (req, res) => {
    const sessions = all(`
      SELECT id, created_at, expires_at, last_seen_at,
             (id = ?) as is_current
      FROM web_sessions
      WHERE user_id=? AND revoked_at IS NULL
      ORDER BY last_seen_at DESC
    `, req.user.sessionId, req.user.id);

    const mapped = sessions.map(s => ({
      id: s.id,
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      expiresAt: s.expires_at,
      isCurrent: Boolean(s.is_current)
    }));

    res.json({ ok: true, items: mapped, sessions: mapped });
  });

  app.post('/api/student/security/revoke-others', auth, csrf, requireStudent, (req, res) => {
    run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND id<>?', now(), req.user.id, req.user.sessionId);
    audit(req.user.id, 'STUDENT_SESSIONS_REVOKED', 'user', req.user.id, 'Revoked other active web sessions');
    res.json({ ok: true, message: 'All other web sessions successfully signed out.' });
  });

  // --------------------------------------------------------------------------
  // 8. STRICT VIEW-ONLY BOUNDARY GUARDS (Enforce 403 on Any Write Attempts)
  // --------------------------------------------------------------------------
  const forbiddenWrites = [
    '/api/student/records',
    '/api/student/records/*',
    '/api/student/attendance',
    '/api/student/attendance/*',
    '/api/student/profile',
    '/api/student/profile/*'
  ];

  for (const path of forbiddenWrites) {
    app.post(path, auth, (req, res) => err(res, 'Access Forbidden: Student account has strictly view-only permissions.', 403));
    app.put(path, auth, (req, res) => err(res, 'Access Forbidden: Student account has strictly view-only permissions.', 403));
    app.delete(path, auth, (req, res) => err(res, 'Access Forbidden: Student account has strictly view-only permissions.', 403));
  }
};
