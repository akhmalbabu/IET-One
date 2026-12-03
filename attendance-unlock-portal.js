// ============================================================================
// IET ONE — ATTENDANCE UNLOCK REQUESTS PORTAL
// Handles faculty unlock requests for closed previous month attendance
// Strict approver routing (Batch HoD or Escalation to Principal if HoD is teacher)
// Single-use 24-hour expiration window
// ============================================================================

const {
  getNowIst,
  getIstInfo,
  isDateInClosedMonth,
  isDateInFuture,
  expireStaleUnlockRequests
} = require('./lib/attendance-lock');

module.exports = function attachAttendanceUnlockPortal(app, ctx) {
  const { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, roleDept } = ctx;

  // --------------------------------------------------------------------------
  // 1. SUBMIT & CANCEL UNLOCK REQUEST (FACULTY / TEACHER)
  // --------------------------------------------------------------------------

  // POST /api/attendance-unlock-requests
  app.post('/api/attendance-unlock-requests', auth, csrf, (req, res) => {
    try {
      expireStaleUnlockRequests(db);

      const scope = String(req.body?.scope || 'regular').toLowerCase();
      try {
        const cohortLifecycle = require('./lib/cohort-lifecycle');
        if (scope === 'minor') {
          let mSubId = safeInt(req.body?.minorSubjectId);
          if (!mSubId && req.body?.sessionId) {
            mSubId = q('SELECT minor_subject_id FROM minor_attendance_sessions WHERE id=?', safeInt(req.body.sessionId))?.minor_subject_id;
          }
          if (mSubId) cohortLifecycle.assertMinorSubjectMutable(db, mSubId);
        } else {
          let offId = safeInt(req.body?.offeringId);
          if (!offId && req.body?.sessionId) {
            offId = q('SELECT rb.subject_offering_id FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE ats.id=?', safeInt(req.body.sessionId))?.subject_offering_id;
          }
          if (offId) cohortLifecycle.assertOfferingMutable(db, offId);
        }
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }
      const requestType = String(req.body?.requestType || req.body?.request_type || 'edit_session').toLowerCase();
      const reason = String(req.body?.reason || '').trim();

      if (!['regular', 'minor'].includes(scope)) {
        return err(res, "Scope must be 'regular' or 'minor'.", 400);
      }
      if (!['edit_session', 'backdated_entry'].includes(requestType)) {
        return err(res, "Request type must be 'edit_session' or 'backdated_entry'.", 400);
      }
      if (reason.length < 8) {
        return err(res, 'Please provide a clear justification reason (min 8 characters).', 400);
      }

      let targetDate = '';
      let targetStartHour = null;
      let targetEndHour = null;
      let targetHoursCount = null;
      let offeringId = null;
      let minorSubjectId = null;
      let sessionId = null;
      let targetDeptId = null;

      if (scope === 'regular') {
        if (requestType === 'edit_session') {
          sessionId = safeInt(req.body?.sessionId || req.body?.session_id);
          if (!sessionId) return err(res, 'Valid session ID is required for editing.', 400);

          const session = q(`
            SELECT ats.id, ats.session_date, ats.start_period, ats.end_period, ats.class_group_id,
                   so.id as offering_id, fa.staff_id, sp.user_id as faculty_user_id,
                   rb.status as batch_status,
                   COALESCE(b.department_id, p.department_id) as batch_dept_id
            FROM attendance_sessions ats
            JOIN record_batches rb ON rb.id=ats.record_batch_id
            JOIN subject_offerings so ON so.id=rb.subject_offering_id
            LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL
            LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
            JOIN class_groups cg ON cg.id=ats.class_group_id
            LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
            LEFT JOIN semesters sem ON sem.id=cg.semester_id
            LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
            LEFT JOIN schemes sc ON sc.id=sv.scheme_id
            LEFT JOIN programs p ON p.id=sc.program_id
            WHERE ats.id=?
          `, sessionId);

          if (!session) return err(res, 'Attendance session not found.', 404);

          const facultyStaff = q("SELECT id FROM staff_profiles WHERE user_id=?", req.user.id);
          const isAssigned = session.faculty_user_id === req.user.id || (facultyStaff && session.staff_id === facultyStaff.id) || req.user.role === 'INSTITUTION_ADMIN';
          if (!isAssigned) {
            return err(res, 'You are not the assigned teacher for this session.', 403);
          }

          if (['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(session.batch_status)) {
            return err(res, 'Cannot unlock attendance records that are already final approved.', 400);
          }

          offeringId = session.offering_id;
          targetDate = session.session_date;
          targetStartHour = session.start_period;
          targetEndHour = session.end_period;
          targetDeptId = session.batch_dept_id;
        } else {
          // backdated_entry
          offeringId = safeInt(req.body?.offeringId || req.body?.offering_id);
          targetDate = String(req.body?.targetDate || req.body?.target_date || '').trim();
          targetStartHour = safeInt(req.body?.targetStartHour || req.body?.startPeriod || req.body?.periodNo || 1);
          targetEndHour = safeInt(req.body?.targetEndHour || req.body?.endPeriod || targetStartHour);

          if (!offeringId) return err(res, 'Subject offering ID is required.', 400);
          if (!/^20\d\d-\d\d-\d\d$/.test(targetDate)) {
            return err(res, 'Valid target date (YYYY-MM-DD) is required.', 400);
          }
          if (targetStartHour < 1 || targetStartHour > 6 || targetEndHour < targetStartHour || targetEndHour > 6) {
            return err(res, 'Target periods must be between 1 and 6.', 400);
          }

          const offering = q(`
            SELECT so.id as offering_id, so.class_group_id,
                   fa.staff_id, sp.user_id as faculty_user_id,
                   COALESCE(b.department_id, p.department_id) as batch_dept_id,
                   (SELECT status FROM record_batches rb WHERE rb.subject_offering_id=so.id AND rb.record_kind='ATTENDANCE' ORDER BY rb.revision_no DESC, rb.id DESC LIMIT 1) as batch_status
            FROM subject_offerings so
            LEFT JOIN faculty_assignments fa ON fa.subject_offering_id=so.id AND fa.ends_on IS NULL
            LEFT JOIN staff_profiles sp ON sp.id=fa.staff_id
            JOIN class_groups cg ON cg.id=so.class_group_id
            LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
            LEFT JOIN semesters sem ON sem.id=cg.semester_id
            LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
            LEFT JOIN schemes sc ON sc.id=sv.scheme_id
            LEFT JOIN programs p ON p.id=sc.program_id
            WHERE so.id=?
          `, offeringId);

          if (!offering) return err(res, 'Subject offering not found.', 404);

          const facultyStaff = q("SELECT id FROM staff_profiles WHERE user_id=?", req.user.id);
          const isAssigned = offering.faculty_user_id === req.user.id || (facultyStaff && offering.staff_id === facultyStaff.id) || req.user.role === 'INSTITUTION_ADMIN';
          if (!isAssigned) {
            return err(res, 'You are not the assigned teacher for this subject offering.', 403);
          }

          if (['SUBMITTED_TO_TUTOR', 'ACCEPTED_BY_TUTOR', 'IN_HOD_PACKAGE', 'APPROVED'].includes(offering.batch_status)) {
            return err(res, 'Cannot unlock attendance records that are already final approved.', 400);
          }

          targetDeptId = offering.batch_dept_id;
        }
      } else {
        // scope === 'minor'
        if (requestType === 'edit_session') {
          sessionId = safeInt(req.body?.sessionId || req.body?.session_id);
          if (!sessionId) return err(res, 'Valid Minor session ID is required.', 400);

          const session = q(`
            SELECT mas.id, mas.minor_subject_id, mas.session_date, mas.hours_count,
                   ms.faculty_id, mt.offering_department_id,
                   (SELECT status FROM minor_submissions msub WHERE msub.minor_subject_id=ms.id ORDER BY msub.id DESC LIMIT 1) as submission_status
            FROM minor_attendance_sessions mas
            JOIN minor_subjects ms ON ms.id=mas.minor_subject_id
            JOIN minor_tracks mt ON mt.id=ms.track_id
            WHERE mas.id=?
          `, sessionId);

          if (!session) return err(res, 'Minor attendance session not found.', 404);

          const facultyStaff = q("SELECT id, user_id FROM staff_profiles WHERE user_id=? OR id=?", req.user.id, req.user.id);
          const isAssigned = session.faculty_id === req.user.id || (facultyStaff && (session.faculty_id === facultyStaff.id || session.faculty_id === facultyStaff.user_id)) || req.user.role === 'INSTITUTION_ADMIN';
          if (!isAssigned) {
            return err(res, 'You are not assigned to this Minor subject.', 403);
          }

          if (session.submission_status === 'final_locked') {
            return err(res, 'Minor records for this subject are Final & Locked. Unlock cannot be requested.', 400);
          }

          minorSubjectId = session.minor_subject_id;
          targetDate = session.session_date;
          targetHoursCount = session.hours_count;
          targetDeptId = session.offering_department_id;
        } else {
          // minor backdated_entry
          minorSubjectId = safeInt(req.body?.minorSubjectId || req.body?.minor_subject_id);
          targetDate = String(req.body?.targetDate || req.body?.target_date || '').trim();
          targetHoursCount = safeInt(req.body?.targetHoursCount || req.body?.hoursCount || 1);

          if (!minorSubjectId) return err(res, 'Minor subject ID is required.', 400);
          if (!/^20\d\d-\d\d-\d\d$/.test(targetDate)) {
            return err(res, 'Valid target date (YYYY-MM-DD) is required.', 400);
          }
          if (targetHoursCount < 1 || targetHoursCount > 3) {
            return err(res, 'Target hours count must be between 1 and 3.', 400);
          }

          const sub = q(`
            SELECT ms.id, ms.faculty_id, mt.offering_department_id,
                   (SELECT status FROM minor_submissions msub WHERE msub.minor_subject_id=ms.id ORDER BY msub.id DESC LIMIT 1) as submission_status
            FROM minor_subjects ms
            JOIN minor_tracks mt ON mt.id=ms.track_id
            WHERE ms.id=?
          `, minorSubjectId);

          if (!sub) return err(res, 'Minor subject not found.', 404);

          const facultyStaff = q("SELECT id, user_id FROM staff_profiles WHERE user_id=? OR id=?", req.user.id, req.user.id);
          const isAssigned = sub.faculty_id === req.user.id || (facultyStaff && (sub.faculty_id === facultyStaff.id || sub.faculty_id === facultyStaff.user_id)) || req.user.role === 'INSTITUTION_ADMIN';
          if (!isAssigned) {
            return err(res, 'You are not assigned to this Minor subject.', 403);
          }

          if (sub.submission_status === 'final_locked') {
            return err(res, 'Minor records for this subject are Final & Locked. Unlock cannot be requested.', 400);
          }

          targetDeptId = sub.offering_department_id;
        }
      }

      // Verify targetDate is strictly in a closed previous month
      if (!isDateInClosedMonth(targetDate)) {
        return err(res, 'Unlock requests are only valid for closed previous months. Current month attendance is already editable.', 400);
      }
      if (isDateInFuture(targetDate)) {
        return err(res, 'Cannot request unlock for future dates.', 400);
      }

      // Check for existing active requests on same target
      if (requestType === 'edit_session') {
        const existingActive = q(`
          SELECT id, status, expires_at FROM attendance_unlock_requests
          WHERE scope=? AND session_id=? AND status IN ('pending', 'approved')
        `, scope, sessionId);
        if (existingActive) {
          return err(res, `An active unlock request is already ${existingActive.status} for this session.`, 409);
        }
      } else {
        if (scope === 'regular') {
          const existingActive = q(`
            SELECT id, status FROM attendance_unlock_requests
            WHERE scope='regular' AND offering_id=? AND target_date=? AND target_start_hour=? AND status IN ('pending', 'approved')
          `, offeringId, targetDate, targetStartHour);
          if (existingActive) {
            return err(res, `An active backdated unlock request is already ${existingActive.status} for this date and period.`, 409);
          }
        } else {
          const existingActive = q(`
            SELECT id, status FROM attendance_unlock_requests
            WHERE scope='minor' AND minor_subject_id=? AND target_date=? AND status IN ('pending', 'approved')
          `, minorSubjectId, targetDate);
          if (existingActive) {
            return err(res, `An active backdated unlock request is already ${existingActive.status} for this date.`, 409);
          }
        }
      }

      // STRICT APPROVER ROUTING (ZERO SELF-APPROVAL)
      let approverRole = 'hod';
      let approverDeptId = targetDeptId;

      const targetDept = q("SELECT id, hod_user_id FROM departments WHERE id=?", targetDeptId);
      const isTargetDeptHod = (targetDept && targetDept.hod_user_id === req.user.id) ||
        !!q("SELECT 1 FROM user_roles WHERE user_id=? AND role_code='DEPARTMENT_HEAD' AND department_id=?", req.user.id, targetDeptId);

      if (isTargetDeptHod) {
        // HoD is teaching their own department's class -> Escalate strictly to Principal
        approverRole = 'principal';
        approverDeptId = null;
      }

      const r = run(`
        INSERT INTO attendance_unlock_requests (
          scope, request_type, offering_id, minor_subject_id, session_id,
          target_date, target_start_hour, target_end_hour, target_hours_count,
          requested_by_user_id, approver_role, approver_department_id,
          reason, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `, scope, requestType, offeringId, minorSubjectId, sessionId,
         targetDate, targetStartHour, targetEndHour, targetHoursCount,
         req.user.id, approverRole, approverDeptId, reason);

      const requestId = Number(r.lastInsertRowid);
      audit(req.user.id, 'ATTENDANCE_UNLOCK_REQUESTED', 'attendance_unlock_request', requestId,
        `Submitted ${requestType} unlock request for ${targetDate} (${scope}) routed to ${approverRole.toUpperCase()}`);

      res.status(201).json({
        ok: true,
        id: requestId,
        status: 'pending',
        scope,
        requestType,
        targetDate,
        approverRole,
        message: `Unlock request submitted to ${approverRole === 'principal' ? 'Principal' : 'Department Head'}.`
      });
    } catch (e) {
      console.error('Submit attendance unlock request error:', e);
      res.status(500).json({ error: 'Failed to submit attendance unlock request.' });
    }
  });

  // POST /api/attendance-unlock-requests/:id/cancel
  app.post('/api/attendance-unlock-requests/:id/cancel', auth, csrf, (req, res) => {
    try {
      const id = safeInt(req.params.id);
      const request = q("SELECT id, requested_by_user_id, status FROM attendance_unlock_requests WHERE id=?", id);
      if (!request) return err(res, 'Unlock request not found.', 404);

      if (request.requested_by_user_id !== req.user.id && req.user.role !== 'INSTITUTION_ADMIN') {
        return err(res, 'Unauthorized: You can only cancel your own requests.', 403);
      }
      if (request.status !== 'pending') {
        return err(res, `Cannot cancel request in '${request.status}' status.`, 400);
      }

      run("UPDATE attendance_unlock_requests SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE id=?", id);
      audit(req.user.id, 'ATTENDANCE_UNLOCK_CANCELLED', 'attendance_unlock_request', id, 'Cancelled attendance unlock request.');

      res.json({ ok: true, id, status: 'cancelled', message: 'Unlock request cancelled.' });
    } catch (e) {
      console.error('Cancel unlock request error:', e);
      res.status(500).json({ error: 'Failed to cancel unlock request.' });
    }
  });

  // --------------------------------------------------------------------------
  // 2. HOD APPROVAL & REVIEW ENDPOINTS
  // --------------------------------------------------------------------------

  // GET /api/hod/attendance-unlock-requests
  app.get('/api/hod/attendance-unlock-requests', auth, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      expireStaleUnlockRequests(db);
      const hodDeptId = roleDept(req.user.id);
      if (!hodDeptId) return err(res, 'No assigned department found for this Department Head.', 403);

      const requests = all(`
        SELECT aur.*,
               u_req.display_name as requester_name,
               sp_req.legal_name as requester_legal_name,
               sp_req.employee_no as requester_employee_no,
               s.code as subject_code, s.title as subject_title,
               cg.display_name as class_name,
               ms.subject_code as minor_subject_code, ms.title as minor_subject_title,
               mt.title as minor_track_title
        FROM attendance_unlock_requests aur
        JOIN users u_req ON u_req.id=aur.requested_by_user_id
        LEFT JOIN staff_profiles sp_req ON sp_req.user_id=u_req.id
        LEFT JOIN subject_offerings so ON so.id=aur.offering_id
        LEFT JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        LEFT JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN minor_subjects ms ON ms.id=aur.minor_subject_id
        LEFT JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE aur.approver_role='hod' AND aur.approver_department_id=?
        ORDER BY 
          CASE aur.status 
            WHEN 'pending' THEN 1 
            WHEN 'approved' THEN 2 
            ELSE 3 
          END ASC, aur.created_at DESC
      `, hodDeptId);

      const pendingCount = (q(`
        SELECT COUNT(*) as n 
        FROM attendance_unlock_requests 
        WHERE approver_role='hod' AND approver_department_id=? AND status='pending'
      `, hodDeptId))?.n || 0;

      res.json({ requests, items: requests, pending_count: pendingCount });
    } catch (e) {
      console.error('Get HoD unlock requests error:', e);
      res.status(500).json({ error: 'Failed to load attendance unlock requests.' });
    }
  });

  // POST /api/hod/attendance-unlock-requests/:id/approve
  app.post('/api/hod/attendance-unlock-requests/:id/approve', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const id = safeInt(req.params.id);
      const hodDeptId = roleDept(req.user.id);
      if (!hodDeptId) return err(res, 'No assigned department found.', 403);

      const request = q("SELECT * FROM attendance_unlock_requests WHERE id=?", id);
      if (!request) return err(res, 'Unlock request not found.', 404);

      if (request.approver_role !== 'hod' || request.approver_department_id !== hodDeptId) {
        return err(res, 'Unauthorized: This unlock request belongs to another department or requires Principal approval.', 403);
      }
      if (request.status !== 'pending') {
        return err(res, `Cannot approve request in '${request.status}' status.`, 400);
      }
      try {
        const cohortLifecycle = require('./lib/cohort-lifecycle');
        if (request.scope === 'minor' && request.minor_subject_id) {
          cohortLifecycle.assertMinorSubjectMutable(db, request.minor_subject_id);
        } else if (request.offering_id) {
          cohortLifecycle.assertOfferingMutable(db, request.offering_id);
        }
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const now = getNowIst();
      const approvedAt = now.toISOString();
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
      const reviewNote = String(req.body?.reviewNote || req.body?.notes || '').trim() || null;

      run(`
        UPDATE attendance_unlock_requests
        SET status='approved',
            reviewed_by_user_id=?,
            review_note=?,
            approved_at=?,
            expires_at=?,
            updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, req.user.id, reviewNote, approvedAt, expiresAt, id);

      audit(req.user.id, 'ATTENDANCE_UNLOCK_APPROVED', 'attendance_unlock_request', id,
        `Approved 24h unlock for ${request.target_date} (${request.scope})`);

      res.json({
        ok: true,
        id,
        status: 'approved',
        approvedAt,
        expires_at: expiresAt,
        message: 'Unlock approved for a single edit within 24 hours.'
      });
    } catch (e) {
      console.error('Approve unlock request error:', e);
      res.status(500).json({ error: 'Failed to approve unlock request.' });
    }
  });

  // POST /api/hod/attendance-unlock-requests/:id/reject
  app.post('/api/hod/attendance-unlock-requests/:id/reject', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
    try {
      const id = safeInt(req.params.id);
      const hodDeptId = roleDept(req.user.id);
      if (!hodDeptId) return err(res, 'No assigned department found.', 403);

      const request = q("SELECT * FROM attendance_unlock_requests WHERE id=?", id);
      if (!request) return err(res, 'Unlock request not found.', 404);

      if (request.approver_role !== 'hod' || request.approver_department_id !== hodDeptId) {
        return err(res, 'Unauthorized: This unlock request belongs to another department.', 403);
      }
      if (request.status !== 'pending') {
        return err(res, `Cannot reject request in '${request.status}' status.`, 400);
      }
      try {
        const cohortLifecycle = require('./lib/cohort-lifecycle');
        if (request.scope === 'minor' && request.minor_subject_id) {
          cohortLifecycle.assertMinorSubjectMutable(db, request.minor_subject_id);
        } else if (request.offering_id) {
          cohortLifecycle.assertOfferingMutable(db, request.offering_id);
        }
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const reviewNote = String(req.body?.reviewNote || req.body?.reason || req.body?.notes || '').trim();
      if (reviewNote.length < 4) {
        return err(res, 'Please provide a clear rejection reason note (min 4 characters).', 400);
      }

      run(`
        UPDATE attendance_unlock_requests
        SET status='rejected',
            reviewed_by_user_id=?,
            review_note=?,
            updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, req.user.id, reviewNote, id);

      audit(req.user.id, 'ATTENDANCE_UNLOCK_REJECTED', 'attendance_unlock_request', id,
        `Rejected unlock request: ${reviewNote}`);

      res.json({ ok: true, id, status: 'rejected', message: 'Unlock request rejected.' });
    } catch (e) {
      console.error('Reject unlock request error:', e);
      res.status(500).json({ error: 'Failed to reject unlock request.' });
    }
  });

  // --------------------------------------------------------------------------
  // 3. PRINCIPAL APPROVAL & REVIEW ENDPOINTS (ESCALATED HOD SELF-APPROVALS)
  // --------------------------------------------------------------------------

  // GET /api/principal/attendance-unlock-requests
  app.get('/api/principal/attendance-unlock-requests', auth, requireRole('PRINCIPAL'), (req, res) => {
    try {
      expireStaleUnlockRequests(db);

      const requests = all(`
        SELECT aur.*,
               u_req.display_name as requester_name,
               sp_req.legal_name as requester_legal_name,
               sp_req.employee_no as requester_employee_no,
               d_req.code as requester_dept_code,
               d_req.name as requester_dept_name,
               s.code as subject_code, s.title as subject_title,
               cg.display_name as class_name,
               ms.subject_code as minor_subject_code, ms.title as minor_subject_title,
               mt.title as minor_track_title
        FROM attendance_unlock_requests aur
        JOIN users u_req ON u_req.id=aur.requested_by_user_id
        LEFT JOIN staff_profiles sp_req ON sp_req.user_id=u_req.id
        LEFT JOIN staff_department_memberships sdm ON sdm.staff_id=sp_req.id AND sdm.status='ACTIVE'
        LEFT JOIN departments d_req ON d_req.id=sdm.department_id
        LEFT JOIN subject_offerings so ON so.id=aur.offering_id
        LEFT JOIN class_groups cg ON cg.id=so.class_group_id
        LEFT JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id
        LEFT JOIN subjects s ON s.id=ss.subject_id
        LEFT JOIN minor_subjects ms ON ms.id=aur.minor_subject_id
        LEFT JOIN minor_tracks mt ON mt.id=ms.track_id
        WHERE aur.approver_role='principal'
        ORDER BY 
          CASE aur.status 
            WHEN 'pending' THEN 1 
            WHEN 'approved' THEN 2 
            ELSE 3 
          END ASC, aur.created_at DESC
      `);

      const pendingCount = (q(`
        SELECT COUNT(*) as n 
        FROM attendance_unlock_requests 
        WHERE approver_role='principal' AND status='pending'
      `))?.n || 0;

      res.json({ requests, items: requests, pending_count: pendingCount });
    } catch (e) {
      console.error('Get Principal unlock requests error:', e);
      res.status(500).json({ error: 'Failed to load Principal attendance unlock requests.' });
    }
  });

  // POST /api/principal/attendance-unlock-requests/:id/approve
  app.post('/api/principal/attendance-unlock-requests/:id/approve', auth, csrf, requireRole('PRINCIPAL'), (req, res) => {
    try {
      const id = safeInt(req.params.id);
      const request = q("SELECT * FROM attendance_unlock_requests WHERE id=?", id);
      if (!request) return err(res, 'Unlock request not found.', 404);

      if (request.approver_role !== 'principal') {
        return err(res, 'Unauthorized: This request must be reviewed by the Department Head.', 403);
      }
      if (request.status !== 'pending') {
        return err(res, `Cannot approve request in '${request.status}' status.`, 400);
      }
      try {
        const cohortLifecycle = require('./lib/cohort-lifecycle');
        if (request.scope === 'minor' && request.minor_subject_id) {
          cohortLifecycle.assertMinorSubjectMutable(db, request.minor_subject_id);
        } else if (request.offering_id) {
          cohortLifecycle.assertOfferingMutable(db, request.offering_id);
        }
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const now = getNowIst();
      const approvedAt = now.toISOString();
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
      const reviewNote = String(req.body?.reviewNote || req.body?.notes || '').trim() || null;

      run(`
        UPDATE attendance_unlock_requests
        SET status='approved',
            reviewed_by_user_id=?,
            review_note=?,
            approved_at=?,
            expires_at=?,
            updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, req.user.id, reviewNote, approvedAt, expiresAt, id);

      audit(req.user.id, 'ATTENDANCE_UNLOCK_APPROVED', 'attendance_unlock_request', id,
        `Principal approved 24h HoD unlock for ${request.target_date}`);

      res.json({
        ok: true,
        id,
        status: 'approved',
        approvedAt,
        expires_at: expiresAt,
        message: 'Principal approved unlock for a single edit within 24 hours.'
      });
    } catch (e) {
      console.error('Principal approve unlock error:', e);
      res.status(500).json({ error: 'Failed to approve unlock request.' });
    }
  });

  // POST /api/principal/attendance-unlock-requests/:id/reject
  app.post('/api/principal/attendance-unlock-requests/:id/reject', auth, csrf, requireRole('PRINCIPAL'), (req, res) => {
    try {
      const id = safeInt(req.params.id);
      const request = q("SELECT * FROM attendance_unlock_requests WHERE id=?", id);
      if (!request) return err(res, 'Unlock request not found.', 404);

      if (request.approver_role !== 'principal') {
        return err(res, 'Unauthorized: This request must be reviewed by the Department Head.', 403);
      }
      if (request.status !== 'pending') {
        return err(res, `Cannot reject request in '${request.status}' status.`, 400);
      }
      try {
        const cohortLifecycle = require('./lib/cohort-lifecycle');
        if (request.scope === 'minor' && request.minor_subject_id) {
          cohortLifecycle.assertMinorSubjectMutable(db, request.minor_subject_id);
        } else if (request.offering_id) {
          cohortLifecycle.assertOfferingMutable(db, request.offering_id);
        }
      } catch (archErr) {
        return err(res, archErr.message, archErr.status || 403);
      }

      const reviewNote = String(req.body?.reviewNote || req.body?.reason || req.body?.notes || '').trim();
      if (reviewNote.length < 4) {
        return err(res, 'Please provide a clear rejection reason note (min 4 characters).', 400);
      }

      run(`
        UPDATE attendance_unlock_requests
        SET status='rejected',
            reviewed_by_user_id=?,
            review_note=?,
            updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `, req.user.id, reviewNote, id);

      audit(req.user.id, 'ATTENDANCE_UNLOCK_REJECTED', 'attendance_unlock_request', id,
        `Principal rejected HoD unlock request: ${reviewNote}`);

      res.json({ ok: true, id, status: 'rejected', message: 'Unlock request rejected.' });
    } catch (e) {
      console.error('Principal reject unlock error:', e);
      res.status(500).json({ error: 'Failed to reject unlock request.' });
    }
  });

  // --------------------------------------------------------------------------
  // TEST HOOK: SET / RESET CLOCK (STRICTLY NODE_ENV === 'test')
  // --------------------------------------------------------------------------
  if (process.env.NODE_ENV === 'test') {
    app.post('/api/test/clock', (req, res) => {
      const { setTestClock, resetTestClock, getIstInfo } = require('./lib/attendance-lock');
      if (req.body?.reset) {
        resetTestClock();
      } else if (req.body?.clock) {
        setTestClock(req.body.clock);
      }
      res.json({ ok: true, ist: getIstInfo() });
    });
  }
};
