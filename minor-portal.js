// ============================================================================
// IET ONE — DYNAMIC OPTIONAL B.TECH MINOR PROGRAMME PORTAL
// Unified Source of Truth for Admin, Offering HoD & Teaching Faculty
// Completely isolated from regular 6-period timetable & regular progression
// ============================================================================

const {
  getNowIst,
  isDateInClosedMonth,
  isDateInFuture,
  getMonthlyWindowInfo,
  expireStaleUnlockRequests,
  computeSessionLockState
} = require('./lib/attendance-lock');

const VALID_SUBJECT_TYPES = new Set(['theory', 'lab', 'project']);
const ALLOWED_TRACK_CODE_RE = /^[A-Z0-9_-]{2,30}$/;

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function getIsoWeekKey(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (isNaN(d.getTime())) {
    const today = new Date();
    const day = today.getUTCDay() || 7;
    today.setUTCDate(today.getUTCDate() + 4 - day);
    const yr = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    const wk = Math.ceil((((today - yr) / 86400000) + 1) / 7);
    return `${today.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
  }
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function computeRegularityScore(attPct) {
  if (attPct >= 90) return 5;
  if (attPct >= 85) return 4;
  if (attPct >= 80) return 3;
  if (attPct >= 75) return 2;
  return 0;
}

function normalizeSubjectType(rawType, fallback = 'theory') {
  const v = String(rawType || '').trim().toLowerCase();
  if (VALID_SUBJECT_TYPES.has(v)) return v;
  if (v === 'proj') return 'project';
  return fallback;
}

function computeTheoryComponentScores(markRow) {
  const m = markRow || {};
  const a1 = Number(m.a1) || 0;
  const a2 = Number(m.a2) || 0;
  const assignmentScore = round1((a1 + a2) / 2.0);

  const seriesArr = [Number(m.s1) || 0, Number(m.s2) || 0, Number(m.s3) || 0].sort((x, y) => y - x);
  const bestTwoAvg = (seriesArr[0] + seriesArr[1]) / 2.0;
  const seriesScore = round1((bestTwoAvg / 50.0) * 30.0);
  return { assignmentScore, seriesScore };
}

function computeMinorMarkPayload(subjectType, entry, regularityScore) {
  const e = entry || {};
  const sType = normalizeSubjectType(subjectType);
  let a1 = 0, a2 = 0, a3 = 0, s1 = 0, s2 = 0, s3 = 0;
  let practicalScore = 0, internalExamScore = 0, totalInternal = 0;

  if (sType === 'lab' || sType === 'project') {
    const rawPractical = e.practicalScore !== undefined ? e.practicalScore
      : (e.practical_score !== undefined ? e.practical_score
        : (e.assignmentScore !== undefined ? Number(e.assignmentScore) * 2 : 0));
    const rawInternalExam = e.internalExamScore !== undefined ? e.internalExamScore
      : (e.internal_exam_score !== undefined ? e.internal_exam_score
        : (e.seriesScore !== undefined ? Number(e.seriesScore) * 0.5 : 0));

    practicalScore = Math.min(30, Math.max(0, Number(rawPractical) || 0));
    internalExamScore = Math.min(15, Math.max(0, Number(rawInternalExam) || 0));
    totalInternal = Math.min(50, round1(practicalScore + internalExamScore + regularityScore));
  } else {
    const assignDirect = e.assignmentScore !== undefined ? Number(e.assignmentScore)
      : (e.assignment_score !== undefined ? Number(e.assignment_score) : null);
    const seriesDirect = e.seriesScore !== undefined ? Number(e.seriesScore)
      : (e.series_score !== undefined ? Number(e.series_score) : null);

    let assignAvg = 0;
    if (assignDirect !== null && Number.isFinite(assignDirect)) {
      assignAvg = Math.min(15, Math.max(0, assignDirect));
      // Mirror average into a1 & a2 so reloads preserve exact assignmentScore
      a1 = assignAvg;
      a2 = assignAvg;
    } else {
      a1 = Math.min(15, Math.max(0, Number(e.a1) || 0));
      a2 = Math.min(15, Math.max(0, Number(e.a2) || 0));
      a3 = Math.min(15, Math.max(0, Number(e.a3) || 0));
      assignAvg = (a1 + a2) / 2.0;
    }

    let series30 = 0;
    if (seriesDirect !== null && Number.isFinite(seriesDirect)) {
      series30 = Math.min(30, Math.max(0, seriesDirect));
      // Mirror scaled /50 equivalent into s1 & s2 so reloads preserve exact seriesScore
      const s50 = round1((series30 / 30.0) * 50.0);
      s1 = s50;
      s2 = s50;
    } else {
      s1 = Math.min(50, Math.max(0, Number(e.s1) || 0));
      s2 = Math.min(50, Math.max(0, Number(e.s2) || 0));
      s3 = Math.min(50, Math.max(0, Number(e.s3) || 0));
      const seriesArr = [s1, s2, s3].sort((x, y) => y - x);
      const bestTwoAvg = (seriesArr[0] + seriesArr[1]) / 2.0;
      series30 = (bestTwoAvg / 50.0) * 30.0;
    }

    totalInternal = Math.min(50, round1(assignAvg + series30 + regularityScore));
  }

  return {
    a1, a2, a3, s1, s2, s3,
    practicalScore, internalExamScore, regularityScore, totalInternal
  };
}

module.exports = function attachMinorPortal(app, ctx) {
  const { db, q, all, run, tx, audit, err, safeInt, auth, csrf, roleDept } = ctx;

  function hasRole(user, roleCode) {
    return Boolean(user && Array.isArray(user.roles) && user.roles.some(r => r.role_code === roleCode));
  }

  function isGeneralDept(dept) {
    return !dept || dept.is_general === 1 || dept.department_type === 'GENERAL' || dept.code === 'EN';
  }

  function getBranchHodDept(userId) {
    const deptId = roleDept(userId);
    if (!deptId) return null;
    return q("SELECT id, code, name, department_type, is_general FROM departments WHERE id=? AND status='ACTIVE'", deptId);
  }

  /**
   * Authorizes Institution Admin (for any valid Academic Branch) OR an Academic
   * Branch HoD (strictly restricted to their own assigned branch department).
   */
  function resolveAdminOrHodDept(req, res, explicitDeptId = null) {
    if (hasRole(req.user, 'INSTITUTION_ADMIN')) {
      if (!explicitDeptId) return { isAdmin: true, dept: null };
      const dept = q("SELECT id, code, name, department_type, is_general FROM departments WHERE id=? AND status='ACTIVE'", explicitDeptId);
      if (!dept) {
        err(res, 'Selected offering department not found.', 404);
        return null;
      }
      if (isGeneralDept(dept)) {
        err(res, 'General Department (EN) cannot offer or administer B.Tech Minor tracks.', 403);
        return null;
      }
      return { isAdmin: true, dept };
    }

    if (hasRole(req.user, 'DEPARTMENT_HEAD')) {
      const dept = getBranchHodDept(req.user.id);
      if (!dept) {
        err(res, 'No assigned department found for this Department Head.', 403);
        return null;
      }
      if (isGeneralDept(dept)) {
        err(res, 'General Department (EN) cannot offer or administer B.Tech Minor tracks.', 403);
        return null;
      }
      if (explicitDeptId && explicitDeptId !== dept.id) {
        err(res, 'Minor track does not belong to your department.', 403);
        return null;
      }
      return { isAdmin: false, dept };
    }

    err(res, 'Unauthorized: Admin or Academic Branch HoD access required.', 403);
    return null;
  }

  /**
   * Checks bidirectional Own-Domain & Combined/Supporting Department exclusion.
   * Blocks own branch students AND combined-branch / supporting-branch students
   * in BOTH directions (parent <-> supporting).
   */
  function isExcludedDepartment(studentDeptId, offeringDeptId) {
    if (!studentDeptId || !offeringDeptId) return false;
    if (studentDeptId === offeringDeptId) return true;
    const directSupport = q(
      'SELECT 1 ok FROM department_supporting_departments WHERE department_id=? AND supporting_department_id=?',
      offeringDeptId, studentDeptId
    );
    if (directSupport) return true;
    const reverseSupport = q(
      'SELECT 1 ok FROM department_supporting_departments WHERE department_id=? AND supporting_department_id=?',
      studentDeptId, offeringDeptId
    );
    return Boolean(reverseSupport);
  }

  function getExcludedDepartments(offeringDeptId) {
    return all(`
      SELECT DISTINCT d.id, d.code, d.name
      FROM departments d
      WHERE d.id=?
         OR d.id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
         OR d.id IN (SELECT department_id FROM department_supporting_departments WHERE supporting_department_id=?)
      ORDER BY d.code ASC
    `, offeringDeptId, offeringDeptId, offeringDeptId);
  }

  function checkFacultyAssigned(userId, facultyId) {
    if (!facultyId || !userId) return false;
    if (facultyId === userId) return true;
    const staff = q('SELECT id, user_id FROM staff_profiles WHERE user_id=? OR id=?', userId, userId);
    if (!staff) return false;
    return facultyId === staff.id || facultyId === staff.user_id;
  }

  function verifyTeachingOrManagementAccess(user, sub) {
    if (hasRole(user, 'INSTITUTION_ADMIN')) return true;
    if (checkFacultyAssigned(user.id, sub.faculty_id)) return true;
    if (hasRole(user, 'DEPARTMENT_HEAD')) {
      const hodDept = getBranchHodDept(user.id);
      if (hodDept && !isGeneralDept(hodDept) && hodDept.id === sub.offering_department_id) return true;
    }
    return false;
  }

  function resolveOfferingFaculty(offeringDeptId, facultyParam) {
    if (!facultyParam) return { ok: true, facultyUserId: null };
    const staff = q(`
      SELECT sp.id as staff_id, sp.user_id, sp.legal_name, sp.employee_no
      FROM staff_profiles sp
      JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
      WHERE (sp.id=? OR sp.user_id=?) AND sp.status='ACTIVE'
        AND (
          sdm.department_id=?
          OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
        )
    `, facultyParam, facultyParam, offeringDeptId, offeringDeptId);
    if (!staff) {
      return { ok: false, error: 'Assigned faculty must belong to the offering department or one of its supporting departments.' };
    }
    return { ok: true, facultyUserId: staff.user_id };
  }

  function recalculateSubjectMarks(minorSubjectId, subjectType) {
    const totalConducted = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', minorSubjectId))?.n || 0;
    const rows = all('SELECT id, enrollment_id, a1, a2, a3, s1, s2, s3, practical_score, internal_exam_score FROM minor_internal_marks WHERE minor_subject_id=?', minorSubjectId);
    for (const row of rows) {
      const attended = (q(`
        SELECT COALESCE(SUM(mas.hours_count), 0) as n
        FROM minor_attendance_entries mae
        JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
        WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
      `, row.enrollment_id, minorSubjectId))?.n || 0;
      const rate = totalConducted > 0 ? (attended / totalConducted) * 100 : 100;
      const regScore = computeRegularityScore(rate);
      const computed = computeMinorMarkPayload(subjectType, row, regScore);
      run(`
        UPDATE minor_internal_marks
        SET regularity_score=?, total_internal=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, regScore, computed.totalInternal, row.id);
    }
  }

  function fetchTrackSubjectsWithDetails(trackId) {
    return all(`
      SELECT ms.id, ms.id as item_id, ms.track_id, ms.semester, ms.semester as semester_no,
             ms.catalog_subject_id, COALESCE(ms.catalog_subject_id, ms.id) as subject_id,
             ms.subject_code, ms.title, ms.title as subject_title, ms.subject_type,
             ms.credits, ms.syllabus, ms.faculty_id,
             COALESCE(s.lecture_hours, 3) as lecture_hours,
             COALESCE(s.tutorial_hours, 0) as tutorial_hours,
             COALESCE(s.practical_hours, 0) as practical_hours,
             COALESCE(s.internal_max_marks, 50) as internal_max_marks,
             COALESCE(s.end_sem_max_marks, 100) as end_sem_max_marks,
             COALESCE(sp.legal_name, u.display_name) as faculty_name,
             sp.employee_no as faculty_employee_no,
             fac_dept.code as faculty_dept_code,
             (SELECT status FROM minor_submissions msub WHERE msub.minor_subject_id=ms.id ORDER BY msub.id DESC LIMIT 1) as submission_status
      FROM minor_subjects ms
      LEFT JOIN subjects s ON s.id=ms.catalog_subject_id
      LEFT JOIN users u ON u.id=ms.faculty_id
      LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
      LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
      LEFT JOIN departments fac_dept ON fac_dept.id=sdm.department_id
      WHERE ms.track_id=?
      ORDER BY ms.semester ASC
    `, trackId);
  }

  function buildStudentAttendanceRows(sub, monthlyWindow, requestUserId, submission) {
    const isFinalLocked = Boolean(submission && submission.status === 'final_locked');
    const students = all(`
      SELECT me.id as enrollment_id, sp.id as student_id, sp.register_number, sp.legal_name,
             d.code as home_dept_code, d.code as home_department_code, d.name as home_department_name
      FROM minor_enrollments me
      JOIN student_profiles sp ON sp.id=me.student_id
      JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
      JOIN programs p ON p.id=spe.program_id
      JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
      JOIN class_groups cg ON cg.id=se.class_group_id
      LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
      LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
      LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
      JOIN departments d ON d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
      WHERE me.track_id=? AND me.current_minor_semester=? AND me.status='active'
      ORDER BY d.code ASC, sp.register_number ASC
    `, sub.track_id, sub.semester);

    const sessions = all(`
      SELECT id, session_date, iso_week_key, hours_count, slot_label, topic, created_at
      FROM minor_attendance_sessions
      WHERE minor_subject_id=?
      ORDER BY session_date DESC, id DESC
    `, sub.id);

    const enhancedSessions = sessions.map(s => {
      const entries = all(`
        SELECT mae.id, mae.enrollment_id, mae.student_id, mae.present,
               sp.register_number, sp.legal_name
        FROM minor_attendance_entries mae
        JOIN minor_enrollments me ON me.id=mae.enrollment_id
        JOIN student_profiles sp ON sp.id=me.student_id
        WHERE mae.session_id=?
        ORDER BY sp.register_number ASC
      `, s.id);

      const activeUnlockReq = q(`
        SELECT id, scope, request_type, status, approver_role, approver_department_id,
               reason, review_note, approved_at, expires_at, created_at
        FROM attendance_unlock_requests
        WHERE scope='minor' AND session_id=? AND requested_by_user_id=?
        ORDER BY id DESC LIMIT 1
      `, s.id, requestUserId);

      const lockMeta = computeSessionLockState(s, isFinalLocked, activeUnlockReq, monthlyWindow.currentYearMonth);
      return {
        ...s,
        entries,
        present_count: entries.filter(e => e.present === 1).length,
        total_students: entries.length,
        ...lockMeta
      };
    });

    const totalConductedHours = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', sub.id))?.n || 0;
    const studentStats = students.map(st => {
      const attendedHours = (q(`
        SELECT COALESCE(SUM(mas.hours_count), 0) as n
        FROM minor_attendance_entries mae
        JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
        WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
      `, st.enrollment_id, sub.id))?.n || 0;

      const rate = totalConductedHours > 0 ? round1((attendedHours / totalConductedHours) * 100) : 100;
      const regularityScore = computeRegularityScore(rate);
      return {
        ...st,
        attendedHours,
        attended_hours: attendedHours,
        totalConductedHours,
        conducted_hours: totalConductedHours,
        attendancePct: rate,
        attendance_pct: rate,
        regularityScore,
        regularity_score: regularityScore
      };
    });

    return { students: studentStats, sessions: enhancedSessions, totalConductedHours };
  }

  // --------------------------------------------------------------------------
  // 1. TRACKS & SUBJECTS MANAGEMENT (UNIFIED ADMIN + OFFERING HOD)
  // --------------------------------------------------------------------------

  app.get('/api/minor/tracks', auth, (req, res) => {
    try {
      const requestedDeptId = safeInt(req.query?.departmentId || req.query?.department_id);
      const requestedSchemeId = safeInt(req.query?.schemeId || req.query?.scheme_id);
      const scope = resolveAdminOrHodDept(req, res, requestedDeptId);
      if (!scope) return;

      const conditions = ['1=1'];
      const params = [];
      if (scope.dept) {
        conditions.push('mt.offering_department_id=?');
        params.push(scope.dept.id);
      }
      if (requestedSchemeId) {
        conditions.push('mt.scheme_id=?');
        params.push(requestedSchemeId);
      }

      const tracks = all(`
        SELECT mt.id, mt.offering_department_id, mt.offering_department_id as department_id,
               d.code as offering_department_code, d.name as offering_department_name,
               mt.scheme_id, sc.code as scheme_code, sc.name as scheme_name,
               mt.track_code, mt.track_code as basket_code, mt.title, mt.title as name,
               mt.start_semester, mt.end_semester, mt.weekly_max_hours, mt.is_active,
               mt.created_at, mt.updated_at,
               (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='active') as active_students_count,
               (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='completed') as completed_students_count,
               (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id AND me.status='stopped_failed') as stopped_students_count,
               (SELECT COUNT(*) FROM minor_enrollments me WHERE me.track_id=mt.id) as total_enrolled_count
        FROM minor_tracks mt
        JOIN departments d ON d.id=mt.offering_department_id
        JOIN academic_schemes sc ON sc.id=mt.scheme_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY mt.created_at DESC, mt.id DESC
      `, ...params);

      for (const t of tracks) {
        t.subjects = fetchTrackSubjectsWithDetails(t.id);
        t.totalCredits = t.subjects.reduce((sum, s) => sum + Number(s.credits || 0), 0);
        t.excludedDepartments = getExcludedDepartments(t.offering_department_id);
      }

      const targetDeptId = scope.dept?.id || null;
      const eligibleFaculty = targetDeptId ? all(`
        SELECT sp.id as staff_id, sp.user_id, sp.legal_name, sp.employee_no,
               COALESCE(sp.designation, 'Faculty') as designation,
               d.code as department_code
        FROM staff_profiles sp
        JOIN staff_department_memberships sdm ON sdm.staff_id=sp.id AND sdm.status='ACTIVE'
        JOIN departments d ON d.id=sdm.department_id
        WHERE sp.status='ACTIVE' AND (
          sdm.department_id=?
          OR sdm.department_id IN (SELECT supporting_department_id FROM department_supporting_departments WHERE department_id=?)
        )
        ORDER BY sp.legal_name ASC
      `, targetDeptId, targetDeptId) : [];

      const schemes = all("SELECT id, code, name, total_semesters FROM academic_schemes WHERE institution_id=1 AND status='ACTIVE' ORDER BY code DESC");
      const branchDepartments = all("SELECT id, code, name FROM departments WHERE institution_id=1 AND status='ACTIVE' AND is_general=0 AND COALESCE(department_type,'ACADEMIC_BRANCH')='ACADEMIC_BRANCH' AND code<>'EN' ORDER BY code ASC");
      const excludedDepartments = targetDeptId ? getExcludedDepartments(targetDeptId) : [];

      res.json({ department: scope.dept, tracks, eligibleFaculty, schemes, departments: branchDepartments, excludedDepartments });
    } catch (e) {
      console.error('Get minor tracks error:', e);
      res.status(500).json({ error: 'Failed to load Minor tracks.' });
    }
  });

  app.post('/api/minor/tracks', auth, csrf, (req, res) => {
    try {
      const requestedDeptId = safeInt(req.body?.offeringDepartmentId || req.body?.offering_department_id || req.body?.departmentId);
      const scope = resolveAdminOrHodDept(req, res, hasRole(req.user, 'INSTITUTION_ADMIN') ? requestedDeptId : null);
      if (!scope) return;
      if (!scope.dept) {
        return err(res, 'Select a valid offering academic branch department.', 400);
      }
      const dept = scope.dept;

      const title = String(req.body?.title || req.body?.name || '').trim();
      const trackCode = String(req.body?.trackCode || req.body?.track_code || req.body?.basketCode || '').trim().toUpperCase();
      const schemeId = safeInt(req.body?.schemeId || req.body?.scheme_id);
      const startSemester = safeInt(req.body?.startSemester || req.body?.start_semester);
      const endSemester = safeInt(req.body?.endSemester || req.body?.end_semester);
      const weeklyMaxHoursRaw = safeInt(req.body?.weeklyMaxHours || req.body?.weekly_max_hours);
      const weeklyMaxHours = weeklyMaxHoursRaw ? weeklyMaxHoursRaw : 3;

      if (title.length < 3 || title.length > 120) {
        return err(res, 'Minor Track title must be between 3 and 120 characters.');
      }
      if (!ALLOWED_TRACK_CODE_RE.test(trackCode)) {
        return err(res, 'Minor Track code must be 2–30 uppercase alphanumeric, underscore, or hyphen characters.');
      }
      if (!schemeId || !q("SELECT id FROM academic_schemes WHERE id=? AND institution_id=1 AND status='ACTIVE'", schemeId)) {
        return err(res, 'Please choose a valid active scheme.');
      }
      if (!startSemester || startSemester < 1 || startSemester > 8) {
        return err(res, 'Start semester must be between 1 and 8.');
      }
      if (!endSemester || endSemester < 1 || endSemester > 8) {
        return err(res, 'End semester must be between 1 and 8.');
      }
      if (endSemester < startSemester) {
        return err(res, `End semester (S${endSemester}) cannot be earlier than start semester (S${startSemester}).`, 400);
      }
      if (weeklyMaxHours < 1 || weeklyMaxHours > 6) {
        return err(res, 'Weekly max extra hours must be between 1 and 6 hours.');
      }

      if (q('SELECT id FROM minor_tracks WHERE scheme_id=? AND offering_department_id=? AND track_code=?', schemeId, dept.id, trackCode)) {
        return err(res, `Track code '${trackCode}' already exists for this department and scheme.`, 409);
      }

      const r = run(`
        INSERT INTO minor_tracks (
          offering_department_id, scheme_id, track_code, title, start_semester, end_semester,
          weekly_max_hours, is_active, created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, dept.id, schemeId, trackCode, title, startSemester, endSemester, weeklyMaxHours, req.user.id);

      const trackId = Number(r.lastInsertRowid);
      audit(req.user.id, 'MINOR_TRACK_CREATED', 'minor_track', trackId, `Created Minor Track ${trackCode}: ${title} (S${startSemester}–S${endSemester}, max ${weeklyMaxHours}h/wk)`);

      res.status(201).json({
        id: trackId,
        title,
        trackCode,
        schemeId,
        offeringDepartmentId: dept.id,
        startSemester,
        endSemester,
        weeklyMaxHours,
        message: `Successfully created ${title} (S${startSemester}–S${endSemester}).`
      });
    } catch (e) {
      console.error('Create minor track error:', e);
      res.status(500).json({ error: 'Failed to create Minor track.' });
    }
  });

  app.put('/api/minor/tracks/:id', auth, csrf, (req, res) => {
    try {
      const trackId = safeInt(req.params.id);
      const track = q('SELECT * FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const title = req.body?.title !== undefined || req.body?.name !== undefined
        ? String(req.body?.title ?? req.body?.name).trim()
        : track.title;
      const trackCode = req.body?.trackCode !== undefined || req.body?.track_code !== undefined || req.body?.basketCode !== undefined
        ? String(req.body?.trackCode ?? req.body?.track_code ?? req.body?.basketCode).trim().toUpperCase()
        : track.track_code;
      const schemeId = req.body?.schemeId !== undefined || req.body?.scheme_id !== undefined
        ? safeInt(req.body?.schemeId ?? req.body?.scheme_id)
        : track.scheme_id;
      const startSemester = req.body?.startSemester !== undefined || req.body?.start_semester !== undefined
        ? safeInt(req.body?.startSemester ?? req.body?.start_semester)
        : track.start_semester;
      const endSemester = req.body?.endSemester !== undefined || req.body?.end_semester !== undefined
        ? safeInt(req.body?.endSemester ?? req.body?.end_semester)
        : track.end_semester;
      const weeklyMaxHours = req.body?.weeklyMaxHours !== undefined || req.body?.weekly_max_hours !== undefined
        ? safeInt(req.body?.weeklyMaxHours ?? req.body?.weekly_max_hours)
        : track.weekly_max_hours;
      const isActive = req.body?.isActive !== undefined || req.body?.is_active !== undefined
        ? ((req.body?.isActive ?? req.body?.is_active) ? 1 : 0)
        : track.is_active;

      if (title.length < 3 || title.length > 120) {
        return err(res, 'Minor Track title must be between 3 and 120 characters.');
      }
      if (!ALLOWED_TRACK_CODE_RE.test(trackCode)) {
        return err(res, 'Minor Track code must be 2–30 uppercase alphanumeric, underscore, or hyphen characters.');
      }
      if (!schemeId || !q("SELECT id FROM academic_schemes WHERE id=? AND institution_id=1", schemeId)) {
        return err(res, 'Please choose a valid scheme.');
      }
      if (!startSemester || startSemester < 1 || startSemester > 8 || !endSemester || endSemester < 1 || endSemester > 8 || endSemester < startSemester) {
        return err(res, 'Track start and end semesters must satisfy 1 <= Start <= End <= 8.');
      }
      if (!weeklyMaxHours || weeklyMaxHours < 1 || weeklyMaxHours > 6) {
        return err(res, 'Weekly max extra hours must be between 1 and 6.');
      }

      if (q('SELECT id FROM minor_tracks WHERE scheme_id=? AND offering_department_id=? AND track_code=? AND id<>?', schemeId, track.offering_department_id, trackCode, trackId)) {
        return err(res, `Track code '${trackCode}' already exists in this scheme and department.`, 409);
      }

      // Guard against orphaned subjects or enrollments outside the updated semester window
      const outSubject = q('SELECT semester, subject_code FROM minor_subjects WHERE track_id=? AND (semester < ? OR semester > ?) LIMIT 1', trackId, startSemester, endSemester);
      if (outSubject) {
        return err(res, `Cannot change range to S${startSemester}–S${endSemester} while subject ${outSubject.subject_code} (S${outSubject.semester}) exists outside the range.`, 400);
      }
      const outEnrollment = q("SELECT id, current_minor_semester FROM minor_enrollments WHERE track_id=? AND status IN ('active','completed') AND (current_minor_semester < ? OR current_minor_semester > ?) LIMIT 1", trackId, startSemester, endSemester);
      if (outEnrollment) {
        return err(res, `Cannot narrow track range while student enrollments exist at S${outEnrollment.current_minor_semester}.`, 400);
      }

      run(`
        UPDATE minor_tracks
        SET title=?, track_code=?, scheme_id=?, start_semester=?, end_semester=?, weekly_max_hours=?, is_active=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, title, trackCode, schemeId, startSemester, endSemester, weeklyMaxHours, isActive, trackId);

      audit(req.user.id, 'MINOR_TRACK_UPDATED', 'minor_track', trackId, `Updated Minor Track ${trackCode}: ${title} (S${startSemester}–S${endSemester})`);
      res.json({ ok: true, id: trackId, title, trackCode, startSemester, endSemester, weeklyMaxHours, isActive });
    } catch (e) {
      console.error('Update minor track error:', e);
      res.status(500).json({ error: 'Failed to update Minor track.' });
    }
  });

  app.delete('/api/minor/tracks/:id', auth, csrf, (req, res) => {
    try {
      const trackId = safeInt(req.params.id);
      const track = q('SELECT * FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const hasEnrollment = q('SELECT id FROM minor_enrollments WHERE track_id=? LIMIT 1', trackId);
      if (hasEnrollment) {
        return err(res, 'Cannot delete this Minor track because students are already enrolled. Deactivate it instead.', 400);
      }

      run('DELETE FROM minor_tracks WHERE id=?', trackId);
      audit(req.user.id, 'MINOR_TRACK_DELETED', 'minor_track', trackId, `Deleted Minor Track ${track.track_code}.`);
      res.json({ ok: true });
    } catch (e) {
      console.error('Delete minor track error:', e);
      res.status(500).json({ error: 'Failed to delete Minor track.' });
    }
  });

  app.post('/api/minor/tracks/:trackId/subjects', auth, csrf, (req, res) => {
    try {
      const trackId = safeInt(req.params.trackId);
      const track = q('SELECT id, offering_department_id, start_semester, end_semester, title FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const semester = safeInt(req.body?.semester);
      const catalogSubjectId = safeInt(req.body?.catalogSubjectId || req.body?.catalog_subject_id || req.body?.subjectId);
      let subjectCode = String(req.body?.subjectCode || req.body?.subject_code || '').trim().toUpperCase();
      let title = String(req.body?.title || '').trim();
      let rawType = req.body?.subjectType ?? req.body?.subject_type;
      let credits = safeInt(req.body?.credits);
      let syllabus = req.body?.syllabus !== undefined ? String(req.body.syllabus || '').trim() : null;

      if (catalogSubjectId) {
        const cat = q('SELECT id, code, title, credits, category, syllabus_kind, syllabus_json FROM subjects WHERE id=? AND institution_id=1', catalogSubjectId);
        if (!cat) return err(res, 'Referenced catalog subject not found.', 404);
        if (!subjectCode) subjectCode = String(cat.code || '').trim().toUpperCase();
        if (!title) title = String(cat.title || '').trim();
        if (!credits) credits = Math.min(8, Math.max(1, Math.round(Number(cat.credits) || 4)));
        if (!rawType) {
          const isProj = ['PROJ', 'PROJECT'].includes(String(cat.category || '').toUpperCase()) || title.toLowerCase().includes('project');
          rawType = isProj ? 'project' : (String(cat.syllabus_kind || '').toUpperCase() === 'LAB' ? 'lab' : 'theory');
        }
        if (syllabus === null && cat.syllabus_json) syllabus = cat.syllabus_json;
      }

      const subjectType = normalizeSubjectType(rawType, 'theory');
      credits = Math.min(8, Math.max(1, credits || 4));
      const facultyParam = safeInt(req.body?.facultyId || req.body?.faculty_id || req.body?.staffId);

      // STRICT DYNAMIC SEMESTER RANGE VALIDATION (NO HARDCODING)
      if (!semester || semester < track.start_semester || semester > track.end_semester) {
        return err(res, `Subject semester S${semester} is outside track range (S${track.start_semester}–S${track.end_semester}).`, 400);
      }
      if (subjectCode.length < 2 || subjectCode.length > 20) {
        return err(res, 'Enter a valid subject code.');
      }
      if (title.length < 3 || title.length > 120) {
        return err(res, 'Enter a valid subject title.');
      }

      const facResolved = resolveOfferingFaculty(track.offering_department_id, facultyParam);
      if (!facResolved.ok) return err(res, facResolved.error, 400);

      const existing = q('SELECT id, catalog_subject_id FROM minor_subjects WHERE track_id=? AND semester=?', track.id, semester);
      let subjectId;
      if (existing) {
        run(`
          UPDATE minor_subjects
          SET subject_code=?, title=?, subject_type=?, credits=?, syllabus=?, faculty_id=?,
              catalog_subject_id=COALESCE(?, catalog_subject_id), updated_at=CURRENT_TIMESTAMP
          WHERE id=?
        `, subjectCode, title, subjectType, credits, syllabus || null, facResolved.facultyUserId, catalogSubjectId || null, existing.id);
        subjectId = existing.id;
      } else {
        const r = run(`
          INSERT INTO minor_subjects (
            track_id, semester, catalog_subject_id, subject_code, title, subject_type,
            credits, syllabus, faculty_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, track.id, semester, catalogSubjectId || null, subjectCode, title, subjectType, credits, syllabus || null, facResolved.facultyUserId);
        subjectId = Number(r.lastInsertRowid);
      }

      audit(req.user.id, 'MINOR_SUBJECT_CONFIGURED', 'minor_subject', subjectId,
        `Configured Minor Subject S${semester} [${subjectCode}] ${title} (${subjectType}) for ${track.title}`);

      res.json({
        id: subjectId,
        trackId: track.id,
        semester,
        subjectCode,
        title,
        subjectType,
        credits,
        catalogSubjectId: catalogSubjectId || null,
        facultyUserId: facResolved.facultyUserId,
        message: `Saved Minor Subject for S${semester}.`
      });
    } catch (e) {
      console.error('Configure minor subject error:', e);
      res.status(500).json({ error: 'Failed to configure Minor subject.' });
    }
  });

  app.put('/api/minor/subjects/:subjectId', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.subjectId);
      const existing = q(`
        SELECT ms.*, mt.offering_department_id, mt.start_semester, mt.end_semester, mt.title as track_title
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE ms.id=?
      `, subjectId);
      if (!existing) return err(res, 'Minor subject not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, existing.offering_department_id);
      if (!scope) return;

      const semester = req.body?.semester !== undefined ? safeInt(req.body.semester) : existing.semester;
      const subjectCode = req.body?.subjectCode !== undefined || req.body?.subject_code !== undefined
        ? String(req.body.subjectCode ?? req.body.subject_code).trim().toUpperCase()
        : existing.subject_code;
      const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
      const subjectType = req.body?.subjectType !== undefined || req.body?.subject_type !== undefined
        ? normalizeSubjectType(req.body.subjectType ?? req.body.subject_type, existing.subject_type)
        : existing.subject_type;
      const credits = req.body?.credits !== undefined ? Math.min(8, Math.max(1, safeInt(req.body.credits) || existing.credits)) : existing.credits;
      const syllabus = req.body?.syllabus !== undefined ? String(req.body.syllabus || '').trim() : existing.syllabus;

      if (!semester || semester < existing.start_semester || semester > existing.end_semester) {
        return err(res, `Subject semester S${semester} is outside track range (S${existing.start_semester}–S${existing.end_semester}).`, 400);
      }
      if (subjectCode.length < 2 || subjectCode.length > 20 || title.length < 3 || title.length > 120) {
        return err(res, 'Enter a valid subject code and title.', 400);
      }
      if (semester !== existing.semester && q('SELECT id FROM minor_subjects WHERE track_id=? AND semester=? AND id<>?', existing.track_id, semester, subjectId)) {
        return err(res, `Another Minor subject is already mapped to Semester S${semester} in this track.`, 409);
      }

      let facultyUserId = existing.faculty_id;
      if (req.body?.facultyId !== undefined || req.body?.faculty_id !== undefined || req.body?.staffId !== undefined) {
        const fp = safeInt(req.body?.facultyId ?? req.body?.faculty_id ?? req.body?.staffId);
        const facResolved = resolveOfferingFaculty(existing.offering_department_id, fp);
        if (!facResolved.ok) return err(res, facResolved.error, 400);
        facultyUserId = facResolved.facultyUserId;
      }

      run(`
        UPDATE minor_subjects
        SET semester=?, subject_code=?, title=?, subject_type=?, credits=?, syllabus=?, faculty_id=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, semester, subjectCode, title, subjectType, credits, syllabus || null, facultyUserId, subjectId);

      audit(req.user.id, 'MINOR_SUBJECT_UPDATED', 'minor_subject', subjectId,
        `Updated Minor Subject S${semester} [${subjectCode}] ${title}`);

      res.json({ ok: true, id: subjectId, semester, subjectCode, title, subjectType, credits, facultyUserId });
    } catch (e) {
      console.error('Update minor subject error:', e);
      res.status(500).json({ error: 'Failed to update Minor subject.' });
    }
  });

  app.put('/api/minor/subjects/:subjectId/faculty', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.subjectId);
      const existing = q(`
        SELECT ms.id, ms.subject_code, mt.offering_department_id
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE ms.id=?
      `, subjectId);
      if (!existing) return err(res, 'Minor subject not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, existing.offering_department_id);
      if (!scope) return;

      const facultyParam = safeInt(req.body?.facultyId ?? req.body?.faculty_id ?? req.body?.staffId);
      const facResolved = resolveOfferingFaculty(existing.offering_department_id, facultyParam);
      if (!facResolved.ok) return err(res, facResolved.error, 400);

      run('UPDATE minor_subjects SET faculty_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', facResolved.facultyUserId, subjectId);
      audit(req.user.id, 'MINOR_FACULTY_ASSIGNED', 'minor_subject', subjectId,
        `Updated faculty assignment for Minor ${existing.subject_code}`);
      res.json({ ok: true, subjectId, facultyUserId: facResolved.facultyUserId });
    } catch (e) {
      console.error('Assign minor faculty error:', e);
      res.status(500).json({ error: 'Failed to assign faculty to Minor subject.' });
    }
  });

  app.delete('/api/minor/subjects/:subjectId', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.subjectId);
      const existing = q(`
        SELECT ms.id, ms.subject_code, ms.semester, mt.offering_department_id
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE ms.id=?
      `, subjectId);
      if (!existing) return err(res, 'Minor subject not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, existing.offering_department_id);
      if (!scope) return;

      const hasData = q('SELECT 1 ok FROM minor_attendance_sessions WHERE minor_subject_id=? LIMIT 1', subjectId)
        || q('SELECT 1 ok FROM minor_internal_marks WHERE minor_subject_id=? LIMIT 1', subjectId)
        || q('SELECT 1 ok FROM minor_submissions WHERE minor_subject_id=? LIMIT 1', subjectId);
      if (hasData) {
        return err(res, 'Cannot remove this Minor subject because attendance, marks, or submissions already exist.', 400);
      }

      run('DELETE FROM minor_subjects WHERE id=?', subjectId);
      audit(req.user.id, 'MINOR_SUBJECT_REMOVED', 'minor_subject', subjectId,
        `Removed Minor subject S${existing.semester} [${existing.subject_code}]`);
      res.json({ ok: true });
    } catch (e) {
      console.error('Delete minor subject error:', e);
      res.status(500).json({ error: 'Failed to remove Minor subject.' });
    }
  });

  // --------------------------------------------------------------------------
  // 2. DYNAMIC ENROLLMENT & BIDIRECTIONAL OWN-DOMAIN LOCK
  // --------------------------------------------------------------------------

  app.get(['/api/minor/tracks/:trackId/eligible-students', '/api/minor/eligible-students'], auth, (req, res) => {
    try {
      const trackId = safeInt(req.params.trackId || req.query.track_id || req.query.trackId);
      const track = q('SELECT id, offering_department_id, start_semester, end_semester, title FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const rawStudents = all(`
        SELECT sp.id as id, sp.id as student_id, sp.user_id, sp.register_number, sp.legal_name,
               COALESCE(b.department_id, tutor_sdm.department_id, p.department_id) as department_id,
               d.code as department_code, d.name as department_name,
               sem.semester_no as current_semester,
               cg.display_name as class_name
        FROM student_profiles sp
        JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
        JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
        LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
        JOIN programs p ON p.id=spe.program_id
        JOIN departments d ON d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
        WHERE sem.semester_no=?
          AND sp.status='ACTIVE'
          AND NOT EXISTS (
            SELECT 1 FROM minor_enrollments me
            WHERE me.student_id=sp.id
              AND me.status IN ('active', 'stopped_failed', 'completed')
          )
        ORDER BY d.code ASC, sp.register_number ASC
      `, track.start_semester);

      const eligible = rawStudents.filter(s => !isExcludedDepartment(s.department_id, track.offering_department_id));
      const excludedDepartments = getExcludedDepartments(track.offering_department_id);

      res.json({
        track,
        startSemester: track.start_semester,
        excludedDepartments,
        excludedDeptCodes: excludedDepartments.map(d => d.code),
        students: eligible,
        eligibleStudents: eligible
      });
    } catch (e) {
      console.error('Get eligible students error:', e);
      res.status(500).json({ error: 'Failed to load eligible students.' });
    }
  });

  app.post('/api/minor/enrollments', auth, csrf, (req, res) => {
    try {
      const trackId = safeInt(req.body?.trackId || req.body?.track_id);
      const studentParam = safeInt(req.body?.studentId || req.body?.student_id || req.body?.userId);

      const track = q('SELECT id, offering_department_id, start_semester, end_semester, title FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const student = q(`
        SELECT sp.id as student_id, sp.user_id, sp.register_number, sp.legal_name,
               COALESCE(b.department_id, tutor_sdm.department_id, p.department_id) as department_id,
               d.code as department_code, d.name as department_name,
               sem.semester_no as current_semester
        FROM student_profiles sp
        JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
        JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
        JOIN class_groups cg ON cg.id=se.class_group_id
        JOIN semesters sem ON sem.id=cg.semester_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
        LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
        JOIN programs p ON p.id=spe.program_id
        JOIN departments d ON d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
        WHERE (sp.id=? OR sp.user_id=?) AND sp.status='ACTIVE'
        ORDER BY CASE WHEN sp.id=? THEN 0 ELSE 1 END
        LIMIT 1
      `, studentParam, studentParam, studentParam);

      if (!student) return err(res, 'Student profile not found or inactive.', 404);

      if (student.current_semester !== track.start_semester) {
        return err(res, `Only Semester S${track.start_semester} students can newly enroll in this Minor track. Student is in S${student.current_semester}.`, 400);
      }

      if (isExcludedDepartment(student.department_id, track.offering_department_id)) {
        return err(res, `Students from ${student.department_code} cannot enroll in a Minor offered by their own or combined/supporting department.`, 400);
      }

      const existingEnrollment = q(`
        SELECT id, track_id, status FROM minor_enrollments
        WHERE student_id=? AND status IN ('active', 'stopped_failed', 'completed')
      `, student.student_id);
      if (existingEnrollment) {
        return err(res, 'Student is already enrolled in a Minor Track.', 400);
      }

      const r = run(`
        INSERT INTO minor_enrollments (
          student_id, track_id, current_minor_semester, status, enrolled_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, 'active', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `, student.student_id, track.id, track.start_semester, req.user.id);

      const enrollmentId = Number(r.lastInsertRowid);
      audit(req.user.id, 'MINOR_STUDENT_ENROLLED', 'minor_enrollment', enrollmentId,
        `Enrolled student ${student.legal_name} (${student.register_number}, ${student.department_code}) into ${track.title} at S${track.start_semester}`);

      res.status(201).json({
        id: enrollmentId,
        enrollmentId,
        studentId: student.student_id,
        trackId: track.id,
        currentMinorSemester: track.start_semester,
        status: 'active',
        message: `Successfully enrolled ${student.legal_name} into ${track.title}.`
      });
    } catch (e) {
      console.error('Enroll student in minor error:', e);
      res.status(500).json({ error: 'Failed to enroll student in Minor.' });
    }
  });

  app.get('/api/minor/tracks/:trackId/roster', auth, (req, res) => {
    try {
      const trackId = safeInt(req.params.trackId);
      const track = q('SELECT id, offering_department_id, start_semester, end_semester, title, track_code FROM minor_tracks WHERE id=?', trackId);
      if (!track) return err(res, 'Minor track not found.', 404);

      const scope = resolveAdminOrHodDept(req, res, track.offering_department_id);
      if (!scope) return;

      const roster = all(`
        SELECT me.id as id, me.id as enrollment_id, me.student_id, me.current_minor_semester, me.status, me.stopped_at_semester,
               me.created_at, me.updated_at,
               sp.register_number, sp.legal_name,
               d.code as department_code, d.code as home_department_code, d.name as home_department_name
        FROM minor_enrollments me
        JOIN student_profiles sp ON sp.id=me.student_id
        JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
        JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
        JOIN class_groups cg ON cg.id=se.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
        LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
        JOIN programs p ON p.id=spe.program_id
        JOIN departments d ON d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
        WHERE me.track_id=?
        ORDER BY me.current_minor_semester ASC, sp.register_number ASC
      `, track.id);

      for (const row of roster) {
        row.results = all(`
          SELECT semester, exam_status, remarks, updated_at
          FROM minor_semester_results
          WHERE enrollment_id=?
          ORDER BY semester ASC
        `, row.enrollment_id);

        const curSub = q('SELECT id FROM minor_subjects WHERE track_id=? AND semester=?', track.id, row.current_minor_semester);
        if (curSub) {
          const totalConducted = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', curSub.id))?.n || 0;
          const attended = (q(`
            SELECT COALESCE(SUM(mas.hours_count), 0) as n
            FROM minor_attendance_entries mae
            JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
            WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
          `, row.enrollment_id, curSub.id))?.n || 0;
          const attPct = totalConducted > 0 ? round1((attended / totalConducted) * 100) : 100;
          const mark = q('SELECT total_internal FROM minor_internal_marks WHERE minor_subject_id=? AND enrollment_id=?', curSub.id, row.enrollment_id);
          row.extra_hours = attended;
          row.conducted_hours = totalConducted;
          row.attendance_pct = attPct;
          row.total_internal = mark ? mark.total_internal : null;
        } else {
          row.extra_hours = 0;
          row.conducted_hours = 0;
          row.attendance_pct = null;
          row.total_internal = null;
        }
      }

      res.json({ track, roster });
    } catch (e) {
      console.error('Get minor roster error:', e);
      res.status(500).json({ error: 'Failed to load Minor roster.' });
    }
  });

  // --------------------------------------------------------------------------
  // 3. DYNAMIC UNIVERSITY EXAM PROGRESSION GATE (PASS / FAIL)
  // --------------------------------------------------------------------------

  app.post('/api/minor/enrollments/:enrollmentId/exam-result', auth, csrf, (req, res) => {
    try {
      const enrollmentId = safeInt(req.params.enrollmentId);
      const enrollment = q(`
        SELECT me.id, me.student_id, me.track_id, me.current_minor_semester, me.status, me.stopped_at_semester,
               mt.start_semester, mt.end_semester, mt.title as track_title, mt.offering_department_id,
               sp.legal_name, sp.register_number
        FROM minor_enrollments me
        JOIN minor_tracks mt ON mt.id=me.track_id
        JOIN student_profiles sp ON sp.id=me.student_id
        WHERE me.id=?
      `, enrollmentId);

      if (!enrollment) return err(res, 'Minor enrollment not found.', 404);
      const scope = resolveAdminOrHodDept(req, res, enrollment.offering_department_id);
      if (!scope) return;

      if (enrollment.status === 'stopped_failed') {
        return err(res, `Minor discontinued at S${enrollment.stopped_at_semester || enrollment.current_minor_semester} due to university exam result.`, 400);
      }
      if (enrollment.status === 'completed') {
        return err(res, 'Minor has already been completed.', 400);
      }

      const semester = safeInt(req.body?.semester);
      const rawStatus = String(req.body?.examStatus || req.body?.exam_status || req.body?.result || '').toLowerCase();
      const examStatus = rawStatus.startsWith('pass') ? 'passed' : (rawStatus.startsWith('fail') ? 'failed' : rawStatus);
      const remarks = String(req.body?.remarks || req.body?.notes || '').trim();

      if (semester !== enrollment.current_minor_semester) {
        return err(res, `Exam result semester must match current active Minor semester (S${enrollment.current_minor_semester}).`, 400);
      }
      if (!['passed', 'failed'].includes(examStatus)) {
        return err(res, "Exam status must be 'passed' or 'failed'.", 400);
      }

      tx(() => {
        run(`
          INSERT INTO minor_semester_results (enrollment_id, semester, exam_status, remarks, updated_by_user_id, updated_at)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(enrollment_id, semester) DO UPDATE SET
            exam_status=excluded.exam_status,
            remarks=excluded.remarks,
            updated_by_user_id=excluded.updated_by_user_id,
            updated_at=CURRENT_TIMESTAMP
        `, enrollment.id, semester, examStatus, remarks || null, req.user.id);

        if (examStatus === 'passed') {
          if (semester < enrollment.end_semester) {
            run(`
              UPDATE minor_enrollments
              SET current_minor_semester=?, status='active', updated_at=CURRENT_TIMESTAMP
              WHERE id=?
            `, semester + 1, enrollment.id);
            audit(req.user.id, 'MINOR_PROGRESSED', 'minor_enrollment', enrollment.id,
              `Student ${enrollment.legal_name} passed Minor S${semester} -> Advanced to S${semester + 1}`);
          } else {
            run(`
              UPDATE minor_enrollments
              SET status='completed', updated_at=CURRENT_TIMESTAMP
              WHERE id=?
            `, enrollment.id);
            audit(req.user.id, 'MINOR_COMPLETED', 'minor_enrollment', enrollment.id,
              `Student ${enrollment.legal_name} successfully completed ${enrollment.track_title} at S${semester}`);
          }
        } else {
          run(`
            UPDATE minor_enrollments
            SET status='stopped_failed', stopped_at_semester=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, semester, enrollment.id);
          audit(req.user.id, 'MINOR_DISCONTINUED', 'minor_enrollment', enrollment.id,
            `Student ${enrollment.legal_name} failed University Exam in Minor S${semester} -> Discontinued at S${semester}`);
        }
      });

      const updated = q('SELECT current_minor_semester, status, stopped_at_semester FROM minor_enrollments WHERE id=?', enrollment.id);
      res.json({
        ok: true,
        enrollmentId: enrollment.id,
        semester,
        examStatus,
        status: updated.status,
        newStatus: updated.status,
        advancedToSemester: updated.current_minor_semester,
        currentMinorSemester: updated.current_minor_semester,
        message: examStatus === 'passed'
          ? (updated.status === 'completed' ? 'Minor Programme successfully completed!' : `Advanced to Minor Semester S${updated.current_minor_semester}.`)
          : `Minor discontinued at S${semester} due to university exam result.`
      });
    } catch (e) {
      console.error('Update minor exam result error:', e);
      res.status(500).json({ error: 'Failed to record Minor exam result.' });
    }
  });

  // --------------------------------------------------------------------------
  // 4. TEACHING WORKSPACE, EXTRA-HOURS ATTENDANCE & WEEKLY CAP
  // --------------------------------------------------------------------------

  app.get('/api/minor/subjects/:minorSubjectId/workspace', auth, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q(`
        SELECT ms.id, ms.track_id, ms.semester, ms.subject_code, ms.title, ms.subject_type,
               ms.credits, ms.syllabus, ms.faculty_id,
               mt.title as track_title, mt.track_code, mt.start_semester, mt.end_semester,
               mt.weekly_max_hours, mt.offering_department_id,
               d.code as offering_dept_code, d.name as offering_dept_name,
               COALESCE(sp.legal_name, u.display_name) as faculty_name
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        JOIN departments d ON d.id=mt.offering_department_id
        LEFT JOIN users u ON u.id=ms.faculty_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
        WHERE ms.id=?
      `, subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, sub)) {
        return err(res, 'Unauthorized access to Minor subject workspace.', 403);
      }

      expireStaleUnlockRequests(db);
      const monthlyWindow = getMonthlyWindowInfo();
      const activeDate = String(req.query.date || getNowIst().toISOString().slice(0, 10)).slice(0, 10);
      const currentWeekKey = getIsoWeekKey(activeDate);
      const weeklyHoursUsed = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=? AND iso_week_key=?', sub.id, currentWeekKey))?.n || 0;
      const submission = q("SELECT id, status, review_note, submitted_at, reviewed_at FROM minor_submissions WHERE minor_subject_id=? AND record_type='combined'", sub.id);
      const isFinalLocked = Boolean(submission && submission.status === 'final_locked');

      const { students: baseStudents, sessions, totalConductedHours } = buildStudentAttendanceRows(sub, monthlyWindow, req.user.id, submission);
      const students = baseStudents.map(st => {
        const m = q('SELECT a1, a2, a3, s1, s2, s3, practical_score, internal_exam_score, regularity_score, total_internal FROM minor_internal_marks WHERE minor_subject_id=? AND enrollment_id=?', sub.id, st.enrollment_id) || {};
        const comp = computeTheoryComponentScores(m);
        return {
          ...st,
          a1: m.a1 ?? 0,
          a2: m.a2 ?? 0,
          a3: m.a3 ?? 0,
          s1: m.s1 ?? 0,
          s2: m.s2 ?? 0,
          s3: m.s3 ?? 0,
          assignmentScore: comp.assignmentScore,
          assignment_score: comp.assignmentScore,
          seriesScore: comp.seriesScore,
          series_score: comp.seriesScore,
          practicalScore: m.practical_score ?? 0,
          practical_score: m.practical_score ?? 0,
          internalExamScore: m.internal_exam_score ?? 0,
          internal_exam_score: m.internal_exam_score ?? 0,
          totalInternal: m.total_internal ?? st.regularityScore,
          total_internal: m.total_internal ?? st.regularityScore
        };
      });

      res.json({
        subject: sub,
        currentWeekKey,
        weeklyHoursUsed,
        weeklyMaxHours: sub.weekly_max_hours,
        totalConductedHours,
        students,
        sessions,
        submission: submission ? { ...submission, review_notes: submission.review_note } : { status: 'draft' },
        submissionStatus: submission?.status || 'draft',
        isLocked: isFinalLocked,
        monthlyWindow
      });
    } catch (e) {
      console.error('Get minor workspace error:', e);
      res.status(500).json({ error: 'Failed to load Minor workspace.' });
    }
  });

  app.get('/api/minor/subjects/:minorSubjectId/attendance', auth, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q(`
        SELECT ms.id, ms.track_id, ms.semester, ms.subject_code, ms.title, ms.subject_type,
               ms.faculty_id, mt.title as track_title, mt.start_semester, mt.end_semester,
               mt.weekly_max_hours, mt.offering_department_id,
               d.code as offering_dept_code, d.name as offering_dept_name,
               COALESCE(sp.legal_name, u.display_name) as faculty_name
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        JOIN departments d ON d.id=mt.offering_department_id
        LEFT JOIN users u ON u.id=ms.faculty_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
        WHERE ms.id=?
      `, subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, sub)) {
        return err(res, 'Unauthorized: You are not assigned to this Minor subject.', 403);
      }

      expireStaleUnlockRequests(db);
      const monthlyWindow = getMonthlyWindowInfo();
      const nowIso = getNowIst().toISOString();

      const activeDate = String(req.query.date || nowIso.slice(0, 10)).slice(0, 10);
      const currentWeekKey = getIsoWeekKey(activeDate);

      const weeklyHoursUsed = (q(`
        SELECT COALESCE(SUM(hours_count), 0) as n
        FROM minor_attendance_sessions
        WHERE minor_subject_id=? AND iso_week_key=?
      `, sub.id, currentWeekKey))?.n || 0;

      const submission = q("SELECT id, status, review_note, submitted_at, reviewed_at FROM minor_submissions WHERE minor_subject_id=? AND record_type='combined'", sub.id);
      const isFinalLocked = Boolean(submission && submission.status === 'final_locked');

      const { students, sessions, totalConductedHours } = buildStudentAttendanceRows(sub, monthlyWindow, req.user.id, submission);

      const approvedBackdatedRequests = all(`
        SELECT id, scope, request_type, minor_subject_id, target_date, target_start_hour, target_end_hour, target_hours_count,
               status, approver_role, reason, review_note, approved_at, expires_at
        FROM attendance_unlock_requests
        WHERE scope='minor' AND minor_subject_id=? AND request_type='backdated_entry'
          AND requested_by_user_id=? AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
        ORDER BY id DESC
      `, sub.id, req.user.id, nowIso);

      res.json({
        subject: sub,
        currentWeekKey,
        weeklyHoursUsed,
        weeklyMaxHours: sub.weekly_max_hours,
        totalConductedHours,
        sessions,
        students,
        submission: submission ? { ...submission, review_notes: submission.review_note } : { status: 'draft' },
        submissionStatus: submission?.status || 'draft',
        isLocked: isFinalLocked,
        monthlyWindow,
        approvedBackdatedRequests
      });
    } catch (e) {
      console.error('Get minor attendance error:', e);
      res.status(500).json({ error: 'Failed to load Minor attendance.' });
    }
  });

  app.post('/api/minor/subjects/:minorSubjectId/attendance', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q(`
        SELECT ms.id, ms.track_id, ms.semester, ms.subject_code, ms.title, ms.subject_type,
               ms.faculty_id, mt.title as track_title, mt.weekly_max_hours, mt.offering_department_id
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE ms.id=?
      `, subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);

      if (!verifyTeachingOrManagementAccess(req.user, sub)) {
        return err(res, 'Unauthorized: You are not assigned to this Minor subject.', 403);
      }

      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, sub.id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const subLocked = q("SELECT id FROM minor_submissions WHERE minor_subject_id=? AND status='final_locked'", sub.id);
      if (subLocked) {
        return err(res, 'Minor records for this subject are Final & Locked. Editing is disabled.', 403);
      }

      const sessionDate = String(req.body?.sessionDate || '').trim();
      const hoursCount = safeInt(req.body?.hoursCount || req.body?.hours || 1);
      const slotLabel = String(req.body?.slotLabel ?? req.body?.timeSlot ?? 'After-Class Extra Hour').trim();
      const topic = String(req.body?.topic ?? req.body?.topicCovered ?? '').trim();
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

      if (!/^20\d\d-\d\d-\d\d$/.test(sessionDate)) {
        return err(res, 'Valid session date in YYYY-MM-DD format is required.', 400);
      }
      if (isDateInFuture(sessionDate)) {
        return err(res, 'Cannot record attendance for future dates.', 400);
      }
      if (!hoursCount || hoursCount < 1 || hoursCount > 6) {
        return err(res, 'Extra-hours session count must be between 1 and 6 hours.', 400);
      }

      let backdatedUnlockReq = null;
      if (isDateInClosedMonth(sessionDate)) {
        const nowIso = getNowIst().toISOString();
        backdatedUnlockReq = q(`
          SELECT id, status, expires_at FROM attendance_unlock_requests
          WHERE scope='minor' AND minor_subject_id=? AND request_type='backdated_entry'
            AND target_date=? AND requested_by_user_id=?
            AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
          ORDER BY id DESC LIMIT 1
        `, sub.id, sessionDate, req.user.id, nowIso);

        if (!backdatedUnlockReq) {
          return err(res, 'Attendance for closed months is locked. Request backdated unlock approval from Offering HoD.', 403);
        }
      }

      const isoWeekKey = getIsoWeekKey(sessionDate);
      const recordedInWeek = (q(`
        SELECT COALESCE(SUM(hours_count), 0) as n
        FROM minor_attendance_sessions
        WHERE minor_subject_id=? AND iso_week_key=?
      `, sub.id, isoWeekKey))?.n || 0;

      if (recordedInWeek + hoursCount > sub.weekly_max_hours) {
        return err(res, `Minor attendance cannot exceed ${sub.weekly_max_hours} extra hours per week. (Recorded: ${recordedInWeek}h, attempting: ${hoursCount}h in week ${isoWeekKey}).`, 400);
      }

      const activeEnrollments = all(`
        SELECT me.id as enrollment_id, me.student_id
        FROM minor_enrollments me
        WHERE me.track_id=? AND me.current_minor_semester=? AND me.status='active'
      `, sub.track_id, sub.semester);

      if (!activeEnrollments.length) {
        return err(res, 'No active students enrolled in this Minor semester.', 400);
      }

      const sessionId = tx(() => {
        const sr = run(`
          INSERT INTO minor_attendance_sessions (
            minor_subject_id, session_date, iso_week_key, hours_count, slot_label, topic, recorded_by_user_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `, sub.id, sessionDate, isoWeekKey, hoursCount, slotLabel || null, topic || null, req.user.id);
        const sid = Number(sr.lastInsertRowid);

        for (const enr of activeEnrollments) {
          const entry = entries.find(e => safeInt(e.enrollmentId) === enr.enrollment_id || safeInt(e.studentId) === enr.student_id);
          const isPresent = (entry && (entry.present === 1 || entry.present === true || entry.status === 'PRESENT')) ? 1 : 0;

          run(`
            INSERT INTO minor_attendance_entries (session_id, enrollment_id, student_id, present)
            VALUES (?, ?, ?, ?)
          `, sid, enr.enrollment_id, enr.student_id, isPresent);
        }

        recalculateSubjectMarks(sub.id, sub.subject_type);

        if (backdatedUnlockReq) {
          run(`
            UPDATE attendance_unlock_requests
            SET status='consumed', consumed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, backdatedUnlockReq.id);
        }

        audit(req.user.id, 'MINOR_ATTENDANCE_LOGGED', 'minor_attendance_session', sid,
          `Logged ${hoursCount} extra hours for Minor ${sub.subject_code} on ${sessionDate} (${isoWeekKey})${backdatedUnlockReq ? ` (Backdated Unlock #${backdatedUnlockReq.id})` : ''}`);

        return sid;
      });

      res.status(200).json({
        ok: true,
        sessionId,
        sessionDate,
        isoWeekKey,
        hoursCount,
        weeklyHoursUsed: recordedInWeek + hoursCount,
        weeklyMaxHours: sub.weekly_max_hours,
        message: `Successfully logged ${hoursCount} extra hours for ${sessionDate}.`
      });
    } catch (e) {
      console.error('Log minor attendance error:', e);
      res.status(500).json({ error: 'Failed to record Minor attendance.' });
    }
  });

  app.get('/api/minor/attendance-sessions/:sessionId', auth, (req, res) => {
    try {
      expireStaleUnlockRequests(db);
      const sessionId = safeInt(req.params.sessionId);
      const session = q(`
        SELECT mas.id, mas.minor_subject_id, mas.session_date, mas.iso_week_key,
               mas.hours_count, mas.slot_label, mas.topic, mas.created_at,
               ms.track_id, ms.semester, ms.subject_code, ms.title as subject_title,
               ms.faculty_id, mt.title as track_title, mt.weekly_max_hours, mt.offering_department_id
        FROM minor_attendance_sessions mas
        JOIN minor_subjects ms ON ms.id=mas.minor_subject_id
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE mas.id=?
      `, sessionId);

      if (!session) return err(res, 'Minor attendance session not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, session)) {
        return err(res, 'Unauthorized access to this Minor attendance session.', 403);
      }

      const entries = all(`
        SELECT mae.id, mae.enrollment_id, mae.student_id, mae.present,
               sp.register_number, sp.legal_name
        FROM minor_attendance_entries mae
        JOIN minor_enrollments me ON me.id=mae.enrollment_id
        JOIN student_profiles sp ON sp.id=me.student_id
        WHERE mae.session_id=?
        ORDER BY sp.register_number ASC
      `, sessionId);

      const subLocked = q("SELECT id, status FROM minor_submissions WHERE minor_subject_id=? AND status='final_locked'", session.minor_subject_id);
      const monthlyWindow = getMonthlyWindowInfo();

      const activeUnlockReq = q(`
        SELECT id, scope, request_type, status, approver_role, approver_department_id,
               reason, review_note, approved_at, expires_at, created_at
        FROM attendance_unlock_requests
        WHERE scope='minor' AND session_id=? AND requested_by_user_id=?
        ORDER BY id DESC LIMIT 1
      `, sessionId, req.user.id);

      const lockMeta = computeSessionLockState(session, !!subLocked, activeUnlockReq, monthlyWindow.currentYearMonth);

      res.json({
        session: {
          ...session,
          entries,
          ...lockMeta
        },
        monthlyWindow
      });
    } catch (e) {
      console.error('Get minor session error:', e);
      res.status(500).json({ error: 'Failed to load Minor session.' });
    }
  });

  app.put(['/api/minor/subjects/:minorSubjectId/attendance/:sessionId', '/api/minor/attendance-sessions/:sessionId'], auth, csrf, (req, res) => {
    try {
      const sessionId = safeInt(req.params.sessionId);
      const session = q(`
        SELECT mas.id, mas.minor_subject_id, mas.session_date, mas.iso_week_key,
               mas.hours_count, mas.slot_label, mas.topic,
               ms.track_id, ms.semester, ms.subject_code, ms.title as subject_title, ms.subject_type,
               ms.faculty_id, mt.title as track_title, mt.weekly_max_hours, mt.offering_department_id
        FROM minor_attendance_sessions mas
        JOIN minor_subjects ms ON ms.id=mas.minor_subject_id
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE mas.id=?
      `, sessionId);

      if (!session) return err(res, 'Minor attendance session not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, session)) {
        return err(res, 'Unauthorized to edit this Minor attendance session.', 403);
      }

      const subLocked = q("SELECT id FROM minor_submissions WHERE minor_subject_id=? AND status='final_locked'", session.minor_subject_id);
      if (subLocked) {
        return err(res, 'Minor records for this subject are Final & Locked. Editing is disabled.', 403);
      }
      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, session.minor_subject_id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const sessionDate = String(req.body?.sessionDate || session.session_date).trim();
      if (isDateInFuture(sessionDate)) {
        return err(res, 'Cannot set session date in the future.', 400);
      }

      let editUnlockReq = null;
      if (isDateInClosedMonth(session.session_date)) {
        const nowIso = getNowIst().toISOString();
        editUnlockReq = q(`
          SELECT id, status, expires_at FROM attendance_unlock_requests
          WHERE scope='minor' AND session_id=? AND requested_by_user_id=?
            AND status='approved' AND (expires_at IS NULL OR expires_at > ?)
          ORDER BY id DESC LIMIT 1
        `, session.id, req.user.id, nowIso);

        if (!editUnlockReq) {
          return err(res, 'Attendance for closed months is locked. Request unlock approval from Offering HoD.', 403);
        }
        if (sessionDate !== session.session_date) {
          return err(res, 'Cannot change session date on unlocked past-month sessions.', 400);
        }
      }

      const hoursCount = safeInt(req.body?.hoursCount || req.body?.hours || session.hours_count);
      const slotLabel = String(req.body?.slotLabel ?? req.body?.timeSlot ?? session.slot_label ?? 'After-Class Extra Hour').trim();
      const topic = String(req.body?.topic ?? req.body?.topicCovered ?? session.topic ?? '').trim();
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

      if (!/^20\d\d-\d\d-\d\d$/.test(sessionDate)) {
        return err(res, 'Valid session date in YYYY-MM-DD format is required.', 400);
      }
      if (!hoursCount || hoursCount < 1 || hoursCount > 6) {
        return err(res, 'Extra-hours session count must be between 1 and 6 hours.', 400);
      }

      const isoWeekKey = getIsoWeekKey(sessionDate);
      const recordedInWeek = (q(`
        SELECT COALESCE(SUM(hours_count), 0) as n
        FROM minor_attendance_sessions
        WHERE minor_subject_id=? AND iso_week_key=? AND id<>?
      `, session.minor_subject_id, isoWeekKey, sessionId))?.n || 0;

      if (recordedInWeek + hoursCount > session.weekly_max_hours) {
        return err(res, `Minor attendance cannot exceed ${session.weekly_max_hours} extra hours per week. (Recorded: ${recordedInWeek}h, attempting: ${hoursCount}h in week ${isoWeekKey}).`, 400);
      }

      const prevEntries = all(`
        SELECT mae.enrollment_id, mae.present, sp.register_number
        FROM minor_attendance_entries mae
        JOIN minor_enrollments me ON me.id=mae.enrollment_id
        JOIN student_profiles sp ON sp.id=me.student_id
        WHERE mae.session_id=?
      `, sessionId);
      const prevMap = new Map(prevEntries.map(p => [p.enrollment_id, { present: p.present, reg: p.register_number }]));
      const diffs = [];

      tx(() => {
        if (editUnlockReq) {
          run(`
            UPDATE attendance_unlock_requests
            SET status='consumed', consumed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, editUnlockReq.id);
        }

        run(`
          UPDATE minor_attendance_sessions
          SET session_date=?, iso_week_key=?, hours_count=?, slot_label=?, topic=?
          WHERE id=?
        `, sessionDate, isoWeekKey, hoursCount, slotLabel || null, topic || null, sessionId);

        if (entries.length > 0) {
          for (const e of entries) {
            const enrollmentId = safeInt(e.enrollmentId);
            const studentId = safeInt(e.studentId);
            if (!enrollmentId) continue;
            const enrRow = q('SELECT student_id FROM minor_enrollments WHERE id=?', enrollmentId);
            if (!enrRow) continue;
            const isPresent = (e.present === 1 || e.present === true || e.status === 'PRESENT') ? 1 : 0;
            const prev = prevMap.get(enrollmentId);
            if (prev && prev.present !== isPresent) {
              diffs.push(`${prev.reg}: ${prev.present ? 'P' : 'A'} -> ${isPresent ? 'P' : 'A'}`);
            }
            run(`
              INSERT OR REPLACE INTO minor_attendance_entries (session_id, enrollment_id, student_id, present)
              VALUES (?, ?, ?, ?)
            `, sessionId, enrollmentId, enrRow.student_id || studentId, isPresent);
          }
        }

        recalculateSubjectMarks(session.minor_subject_id, session.subject_type);

        const diffSummary = diffs.length > 0 ? ` Diffs: ${diffs.join(', ')}` : '';
        audit(req.user.id, 'MINOR_ATTENDANCE_UPDATED', 'minor_attendance_session', sessionId,
          `Updated Minor session (${hoursCount}h) on ${sessionDate}.${diffSummary}${editUnlockReq ? ` (Unlock #${editUnlockReq.id})` : ''}`);
      });

      res.json({ ok: true, sessionId, sessionDate, hoursCount, isoWeekKey });
    } catch (e) {
      console.error('Update minor attendance error:', e);
      res.status(500).json({ error: e.message || 'Failed to update Minor attendance.' });
    }
  });

  app.delete(['/api/minor/subjects/:minorSubjectId/attendance/:sessionId', '/api/minor/attendance-sessions/:sessionId'], auth, csrf, (req, res) => {
    try {
      const sessionId = safeInt(req.params.sessionId);
      const session = q(`
        SELECT mas.id, mas.minor_subject_id, mas.session_date, mas.hours_count,
               ms.track_id, ms.semester, ms.subject_code, ms.subject_type, ms.faculty_id, mt.offering_department_id
        FROM minor_attendance_sessions mas
        JOIN minor_subjects ms ON ms.id=mas.minor_subject_id
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE mas.id=?
      `, sessionId);

      if (!session) return err(res, 'Minor attendance session not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, session)) {
        return err(res, 'Unauthorized to delete this Minor attendance session.', 403);
      }

      const subLocked = q("SELECT id FROM minor_submissions WHERE minor_subject_id=? AND status='final_locked'", session.minor_subject_id);
      if (subLocked) {
        return err(res, 'Minor records for this subject are Final & Locked. Deletion is disabled.', 403);
      }
      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, session.minor_subject_id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      if (isDateInClosedMonth(session.session_date)) {
        return err(res, 'Attendance sessions in closed previous months cannot be deleted.', 403);
      }

      tx(() => {
        run('DELETE FROM minor_attendance_entries WHERE session_id=?', sessionId);
        run('DELETE FROM minor_attendance_sessions WHERE id=?', sessionId);
        recalculateSubjectMarks(session.minor_subject_id, session.subject_type);

        audit(req.user.id, 'MINOR_ATTENDANCE_DELETED', 'minor_attendance_session', sessionId,
          `Revoked Minor session on ${session.session_date} for ${session.subject_code}`);
      });

      res.json({ ok: true, sessionId, deleted: true });
    } catch (e) {
      console.error('Delete minor attendance error:', e);
      res.status(500).json({ error: e.message || 'Failed to delete Minor attendance.' });
    }
  });

  // --------------------------------------------------------------------------
  // 5. MINOR INTERNAL MARKS (/50) & HOD APPROVAL
  // --------------------------------------------------------------------------

  app.get('/api/minor/subjects/:minorSubjectId/marks', auth, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q(`
        SELECT ms.id, ms.track_id, ms.semester, ms.subject_code, ms.title, ms.subject_type, ms.credits,
               ms.faculty_id, mt.title as track_title, mt.track_code, mt.start_semester, mt.end_semester,
               mt.offering_department_id, d.code as offering_dept_code, d.name as offering_dept_name,
               COALESCE(sp.legal_name, u.display_name) as faculty_name
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        JOIN departments d ON d.id=mt.offering_department_id
        LEFT JOIN users u ON u.id=ms.faculty_id
        LEFT JOIN staff_profiles sp ON (sp.user_id=ms.faculty_id OR sp.id=ms.faculty_id)
        WHERE ms.id=?
      `, subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);
      if (!verifyTeachingOrManagementAccess(req.user, sub)) {
        return err(res, 'Unauthorized access to Minor marks.', 403);
      }

      const students = all(`
        SELECT me.id as enrollment_id, sp.id as student_id, sp.register_number, sp.legal_name,
               d.code as home_dept_code, d.code as home_department_code
        FROM minor_enrollments me
        JOIN student_profiles sp ON sp.id=me.student_id
        JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE'
        JOIN programs p ON p.id=spe.program_id
        JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE'
        JOIN class_groups cg ON cg.id=se.class_group_id
        LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
        LEFT JOIN class_tutor_assignments cta ON cta.class_group_id=cg.id AND cta.ends_on IS NULL
        LEFT JOIN staff_department_memberships tutor_sdm ON tutor_sdm.staff_id=cta.staff_id AND tutor_sdm.status='ACTIVE'
        JOIN departments d ON d.id=COALESCE(b.department_id, tutor_sdm.department_id, p.department_id)
        WHERE me.track_id=? AND me.current_minor_semester=? AND me.status='active'
        ORDER BY d.code ASC, sp.register_number ASC
      `, sub.track_id, sub.semester);

      const totalConducted = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', sub.id))?.n || 0;

      const marks = students.map(st => {
        const attended = (q(`
          SELECT COALESCE(SUM(mas.hours_count), 0) as n
          FROM minor_attendance_entries mae
          JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
          WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
        `, st.enrollment_id, sub.id))?.n || 0;

        const attPct = totalConducted > 0 ? round1((attended / totalConducted) * 100) : 100;
        const regScore = computeRegularityScore(attPct);

        const m = q('SELECT a1, a2, a3, s1, s2, s3, practical_score, internal_exam_score, regularity_score, total_internal FROM minor_internal_marks WHERE minor_subject_id=? AND enrollment_id=?', sub.id, st.enrollment_id) || {};
        const comp = computeTheoryComponentScores(m);
        const practicalScore = m.practical_score ?? 0;
        const internalExamScore = m.internal_exam_score ?? 0;

        return {
          ...st,
          attendedHours: attended,
          totalConductedHours: totalConducted,
          attended_hours: attended,
          conducted_hours: totalConducted,
          attendancePct: attPct,
          attendance_pct: attPct,
          regularityScore: regScore,
          regularity_score: regScore,
          assignmentScore: comp.assignmentScore,
          assignment_score: comp.assignmentScore,
          seriesScore: comp.seriesScore,
          series_score: comp.seriesScore,
          a1: m.a1 ?? 0,
          a2: m.a2 ?? 0,
          a3: m.a3 ?? 0,
          s1: m.s1 ?? 0,
          s2: m.s2 ?? 0,
          s3: m.s3 ?? 0,
          practicalScore,
          practical_score: practicalScore,
          internalExamScore,
          internal_exam_score: internalExamScore,
          totalInternal: m.total_internal ?? regScore,
          total_internal: m.total_internal ?? regScore
        };
      });

      const submission = q("SELECT id, status, review_note, submitted_at, reviewed_at FROM minor_submissions WHERE minor_subject_id=? AND record_type='combined'", sub.id);
      const isFinalLocked = Boolean(submission && submission.status === 'final_locked');

      res.json({
        subject: sub,
        students: marks,
        submission: submission ? { ...submission, review_notes: submission.review_note } : { status: 'draft' },
        submissionStatus: submission?.status || 'draft',
        isLocked: isFinalLocked
      });
    } catch (e) {
      console.error('Get minor marks error:', e);
      res.status(500).json({ error: 'Failed to load Minor marks.' });
    }
  });

  app.post('/api/minor/subjects/:minorSubjectId/marks', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q('SELECT ms.id, ms.track_id, ms.semester, ms.subject_type, ms.faculty_id, mt.offering_department_id FROM minor_subjects ms JOIN minor_tracks mt ON mt.id=ms.track_id WHERE ms.id=?', subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);

      if (!verifyTeachingOrManagementAccess(req.user, sub)) {
        return err(res, 'Unauthorized to save Minor marks.', 403);
      }

      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, sub.id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const existingSubmission = q("SELECT id, status FROM minor_submissions WHERE minor_subject_id=? AND record_type='combined'", sub.id);
      if (existingSubmission && existingSubmission.status === 'final_locked') {
        return err(res, 'Minor records for this subject are Final & Locked. Editing is disabled.', 400);
      }
      if (existingSubmission && existingSubmission.status === 'submitted_to_offering_hod' && !hasRole(req.user, 'DEPARTMENT_HEAD') && !hasRole(req.user, 'INSTITUTION_ADMIN')) {
        return err(res, 'Marks are currently submitted for Offering HoD review. Wait for review or return.', 400);
      }

      const entries = Array.isArray(req.body?.entries) ? req.body.entries : (Array.isArray(req.body?.marks) ? req.body.marks : []);
      if (!entries.length) return err(res, 'No student mark entries provided.');

      const totalConducted = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', sub.id))?.n || 0;

      tx(() => {
        for (const e of entries) {
          const enrollmentId = safeInt(e.enrollmentId);
          if (!enrollmentId) continue;

          const enr = q('SELECT id, student_id FROM minor_enrollments WHERE id=? AND track_id=?', enrollmentId, sub.track_id);
          if (!enr) continue;

          const attended = (q(`
            SELECT COALESCE(SUM(mas.hours_count), 0) as n
            FROM minor_attendance_entries mae
            JOIN minor_attendance_sessions mas ON mas.id=mae.session_id
            WHERE mae.enrollment_id=? AND mas.minor_subject_id=? AND mae.present=1
          `, enrollmentId, sub.id))?.n || 0;

          const attPct = totalConducted > 0 ? (attended / totalConducted) * 100 : 100;
          const regularityScore = computeRegularityScore(attPct);
          const computed = computeMinorMarkPayload(sub.subject_type, e, regularityScore);

          run(`
            INSERT INTO minor_internal_marks (
              minor_subject_id, enrollment_id, student_id, a1, a2, a3, s1, s2, s3,
              practical_score, internal_exam_score, regularity_score, total_internal, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(minor_subject_id, enrollment_id) DO UPDATE SET
              a1=excluded.a1, a2=excluded.a2, a3=excluded.a3,
              s1=excluded.s1, s2=excluded.s2, s3=excluded.s3,
              practical_score=excluded.practical_score,
              internal_exam_score=excluded.internal_exam_score,
              regularity_score=excluded.regularity_score,
              total_internal=excluded.total_internal,
              updated_at=CURRENT_TIMESTAMP
          `, sub.id, enrollmentId, enr.student_id, computed.a1, computed.a2, computed.a3, computed.s1, computed.s2, computed.s3, computed.practicalScore, computed.internalExamScore, regularityScore, computed.totalInternal);
        }

        audit(req.user.id, 'MINOR_MARKS_SAVED', 'minor_subject', sub.id, `Saved Minor internal marks for subject ${sub.id}`);
      });

      res.json({ ok: true, message: 'Minor internal marks saved successfully.' });
    } catch (e) {
      console.error('Save minor marks error:', e);
      res.status(500).json({ error: 'Failed to save Minor internal marks.' });
    }
  });

  app.post('/api/minor/subjects/:minorSubjectId/submit', auth, csrf, (req, res) => {
    try {
      const subjectId = safeInt(req.params.minorSubjectId);
      const sub = q(`
        SELECT ms.id, ms.track_id, ms.faculty_id, mt.title as track_title, mt.offering_department_id
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE ms.id=?
      `, subjectId);
      if (!sub) return err(res, 'Minor subject not found.', 404);

      const isAssigned = checkFacultyAssigned(req.user.id, sub.faculty_id);
      if (!isAssigned && !hasRole(req.user, 'INSTITUTION_ADMIN')) {
        return err(res, 'Only the assigned Minor faculty can submit records to HoD.', 403);
      }

      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, sub.id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      run(`
        INSERT INTO minor_submissions (minor_subject_id, record_type, status, submitted_by_user_id, submitted_at)
        VALUES (?, 'combined', 'submitted_to_offering_hod', ?, CURRENT_TIMESTAMP)
        ON CONFLICT(minor_subject_id, record_type) DO UPDATE SET
          status='submitted_to_offering_hod',
          submitted_by_user_id=excluded.submitted_by_user_id,
          submitted_at=CURRENT_TIMESTAMP,
          review_note=NULL
      `, sub.id, req.user.id);

      audit(req.user.id, 'MINOR_SUBMITTED_TO_HOD', 'minor_subject', sub.id,
        `Submitted Minor records for ${sub.track_title} to Offering Department Head.`);

      res.json({ ok: true, status: 'submitted_to_offering_hod', message: 'Successfully submitted Minor records to Department Head.' });
    } catch (e) {
      console.error('Submit minor error:', e);
      res.status(500).json({ error: 'Failed to submit Minor records.' });
    }
  });

  app.get('/api/minor/submissions', auth, (req, res) => {
    try {
      const requestedDeptId = safeInt(req.query?.departmentId || req.query?.department_id);
      const scope = resolveAdminOrHodDept(req, res, requestedDeptId);
      if (!scope) return;

      const filterClause = scope.dept ? 'WHERE mt.offering_department_id=?' : '';
      const filterParams = scope.dept ? [scope.dept.id] : [];

      const submissions = all(`
        SELECT msub.id, msub.minor_subject_id, msub.record_type, msub.status, msub.submitted_at, msub.reviewed_at, msub.review_note,
               ms.semester, ms.subject_code, ms.title as subject_title, ms.subject_type,
               mt.id as track_id, mt.title as track_title, mt.track_code, mt.offering_department_id,
               d.code as offering_dept_code,
               COALESCE(u_sub.display_name, u_fac.display_name, 'Assigned Faculty') as faculty_name,
               u_sub.display_name as submitted_by_name,
               (SELECT COUNT(DISTINCT mae.enrollment_id) FROM minor_attendance_entries mae JOIN minor_attendance_sessions mas ON mas.id=mae.session_id WHERE mas.minor_subject_id=ms.id) as attendance_records_count,
               (SELECT COUNT(*) FROM minor_internal_marks mim WHERE mim.minor_subject_id=ms.id) as marks_count
        FROM minor_submissions msub
        JOIN minor_subjects ms ON ms.id=msub.minor_subject_id
        JOIN minor_tracks mt ON mt.id=ms.track_id
        JOIN departments d ON d.id=mt.offering_department_id
        LEFT JOIN users u_sub ON u_sub.id=msub.submitted_by_user_id
        LEFT JOIN users u_fac ON u_fac.id=ms.faculty_id
        ${filterClause}
        ORDER BY
          CASE msub.status
            WHEN 'submitted_to_offering_hod' THEN 1
            WHEN 'returned' THEN 2
            WHEN 'draft' THEN 3
            ELSE 4
          END ASC, msub.submitted_at DESC
      `, ...filterParams);

      res.json({ submissions });
    } catch (e) {
      console.error('Get minor submissions error:', e);
      res.status(500).json({ error: 'Failed to load Minor submissions.' });
    }
  });

  app.post('/api/minor/submissions/:id/review', auth, csrf, (req, res) => {
    try {
      const subId = safeInt(req.params.id);
      const sub = q(`
        SELECT msub.id, msub.minor_subject_id, msub.status, mt.offering_department_id, ms.subject_code, mt.title as track_title
        FROM minor_submissions msub
        JOIN minor_subjects ms ON ms.id=msub.minor_subject_id
        JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE msub.id=?
      `, subId);

      if (!sub) return err(res, 'Minor submission not found.', 404);
      const scope = resolveAdminOrHodDept(req, res, sub.offering_department_id);
      if (!scope) return;

      try {
        require('./lib/cohort-lifecycle').assertMinorSubjectMutable(db, sub.minor_subject_id);
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const rawAction = String(req.body?.action || req.body?.decision || '').trim().toLowerCase();
      const action = (rawAction === 'final_locked' || rawAction === 'approve' || rawAction === 'approved') ? 'final_locked'
                   : (rawAction === 'returned' || rawAction === 'reject' || rawAction === 'rejected' || rawAction === 'return') ? 'returned'
                   : rawAction;
      const reviewNote = String(req.body?.reviewNote || req.body?.notes || req.body?.reason || '').trim();

      if (action === 'final_locked') {
        run(`
          UPDATE minor_submissions
          SET status='final_locked', reviewed_by_hod_id=?, review_note=?, reviewed_at=CURRENT_TIMESTAMP
          WHERE id=?
        `, req.user.id, reviewNote || 'Approved and Final Locked by Department Head.', sub.id);

        audit(req.user.id, 'MINOR_FINAL_LOCKED', 'minor_submission', sub.id,
          `Final & Locked Minor records for ${sub.subject_code} (${sub.track_title})`);

        return res.json({ ok: true, status: 'final_locked', message: 'Minor records successfully Approved and Final & Locked.' });
      } else if (action === 'returned') {
        if (!reviewNote) {
          return err(res, 'Please provide a reason note when returning Minor records.', 400);
        }
        run(`
          UPDATE minor_submissions
          SET status='returned', reviewed_by_hod_id=?, review_note=?, reviewed_at=CURRENT_TIMESTAMP
          WHERE id=?
        `, req.user.id, reviewNote, sub.id);

        audit(req.user.id, 'MINOR_RETURNED', 'minor_submission', sub.id,
          `Returned Minor records for ${sub.subject_code} to faculty with note: ${reviewNote}`);

        return res.json({ ok: true, status: 'returned', message: 'Minor records returned to faculty for revision.' });
      } else {
        return err(res, "Invalid review action. Must be 'final_locked' or 'returned'.", 400);
      }
    } catch (e) {
      console.error('Review minor submission error:', e);
      res.status(500).json({ error: 'Failed to process Minor review.' });
    }
  });
};
