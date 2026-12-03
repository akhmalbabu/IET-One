// Centralized Cohort-Based Independent Lifecycle Engine for IET One
const batchSync = require('../batch-sync-utils');

function cohortTermType(semesterNo) {
  return Number(semesterNo) % 2 === 1 ? 'ODD' : 'EVEN';
}

function parseAdmissionYear(ayOrCode) {
  const m = String(ayOrCode || '').match(/(\d{4})/);
  if (m) return Number(m[1]);
  return new Date().getFullYear();
}

function deriveCohortCode(admissionYear) {
  const y = Number(admissionYear);
  const gradShort = String(y + 4).slice(-2);
  return `${y}-${gradShort}`;
}

function deriveAcademicYearCode(startYear) {
  const y = Number(startYear);
  return `${y}-${String(y + 1).slice(-2)}`;
}

function deriveCohortLabel(admissionYear) {
  const y = Number(admissionYear);
  return `B.Tech ${y}–${String(y + 4).slice(-2)}`;
}

function makeHttpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function getOnboardingState(db) {
  let row = db.prepare('SELECT id, initial_onboarding_completed, completed_at, completed_by_user_id FROM app_settings WHERE id = 1').get();
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO app_settings (id, institution_id, initial_onboarding_completed) SELECT 1, 1, 0 WHERE EXISTS (SELECT 1 FROM institutions WHERE id = 1)').run();
    row = db.prepare('SELECT id, initial_onboarding_completed, completed_at, completed_by_user_id FROM app_settings WHERE id = 1').get();
  }
  return row || { id: 1, initial_onboarding_completed: 0, completed_at: null, completed_by_user_id: null };
}

function isOnboardingCompleted(db) {
  return Boolean(getOnboardingState(db).initial_onboarding_completed);
}

function resolveOrCreateAcademicYear(db, input) {
  if (typeof input === 'number' || (typeof input === 'string' && /^\d+$/.test(input.trim()))) {
    const byId = db.prepare("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1").get(Number(input));
    if (byId) return byId;
  }
  const rawCode = String(typeof input === 'object' ? (input?.code || input?.academicYearCode || '') : (input || '')).trim();
  const idHint = typeof input === 'object' ? Number(input?.academicYearId || input?.id || 0) : 0;
  if (idHint) {
    const byId = db.prepare("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1").get(idHint);
    if (byId) return byId;
  }

  let normalizedCode = rawCode;
  const fullRangeMatch = rawCode.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
  if (fullRangeMatch) {
    normalizedCode = `${fullRangeMatch[1]}-${fullRangeMatch[2].slice(-2)}`;
  }
  if (!/^\d{4}-\d{2}$/.test(normalizedCode)) {
    const startYear = parseAdmissionYear(rawCode);
    normalizedCode = deriveAcademicYearCode(startYear);
  }

  let ay = db.prepare("SELECT * FROM academic_years WHERE code = ? AND institution_id = 1 LIMIT 1").get(normalizedCode);
  if (ay) return ay;

  const yearStart = parseAdmissionYear(normalizedCode);
  const startsOn = (typeof input === 'object' && input?.startsOn) ? input.startsOn : `${yearStart}-07-01`;
  const endsOn = (typeof input === 'object' && input?.endsOn) ? input.endsOn : `${yearStart + 1}-06-30`;
  const hasCurrent = db.prepare("SELECT id FROM academic_years WHERE institution_id = 1 AND is_current = 1 LIMIT 1").get();
  const r = db.prepare(`
    INSERT INTO academic_years(institution_id, code, starts_on, ends_on, status, is_current, admission_window_open)
    VALUES(1, ?, ?, ?, 'ACTIVE', ?, 1)
  `).run(normalizedCode, startsOn, endsOn, hasCurrent ? 0 : 1);
  return db.prepare("SELECT * FROM academic_years WHERE id = ?").get(Number(r.lastInsertRowid));
}

function getSemesterRecordForClassGroup(db, classGroupId) {
  if (!classGroupId) return null;
  const cg = db.prepare(`
    SELECT cg.id, cg.semester_id, cg.academic_year_id, cg.status as class_status, cg.academic_batch_id,
           cg.cohort_semester_record_id, sem.semester_no,
           b.cohort_id as batch_cohort_id, b.current_semester as batch_semester
    FROM class_groups cg
    LEFT JOIN semesters sem ON sem.id = cg.semester_id
    LEFT JOIN academic_batches b ON (b.id = cg.academic_batch_id OR b.current_class_group_id = cg.id)
    WHERE cg.id = ? AND cg.institution_id = 1
  `).get(classGroupId);
  if (!cg) return null;

  let csr = null;
  if (cg.cohort_semester_record_id) {
    csr = db.prepare("SELECT * FROM cohort_semester_records WHERE id = ?").get(cg.cohort_semester_record_id);
  }
  const semNo = cg.semester_no || cg.batch_semester || 1;
  if (!csr && cg.batch_cohort_id) {
    csr = db.prepare("SELECT * FROM cohort_semester_records WHERE cohort_id = ? AND semester_no = ?").get(cg.batch_cohort_id, semNo);
  }
  const cohortId = csr?.cohort_id || cg.batch_cohort_id || null;
  const cohort = cohortId ? db.prepare("SELECT * FROM admission_cohorts WHERE id = ?").get(cohortId) : null;
  const ayId = csr?.academic_year_id || cg.academic_year_id;
  const academicYear = ayId ? db.prepare("SELECT * FROM academic_years WHERE id = ?").get(ayId) : null;

  const isArchived = Boolean(
    (csr && csr.status === 'locked_archived') ||
    (cohort && cohort.status === 'graduated') ||
    cg.class_status === 'ARCHIVED'
  );

  return {
    classGroup: cg,
    cohort,
    semesterRecord: csr,
    semesterNo: semNo,
    termType: csr?.term_type || cohortTermType(semNo),
    academicYear,
    isArchived
  };
}

function assertClassGroupMutable(db, classGroupId) {
  const info = getSemesterRecordForClassGroup(db, classGroupId);
  if (info && info.isArchived) {
    throw makeHttpError(403, 'This semester has been closed and archived.');
  }
  return info;
}

function assertOfferingMutable(db, offeringId) {
  if (!offeringId) return null;
  const so = db.prepare(`
    SELECT so.id, so.class_group_id, so.cohort_semester_record_id, csr.status as csr_status
    FROM subject_offerings so
    LEFT JOIN cohort_semester_records csr ON csr.id = so.cohort_semester_record_id
    WHERE so.id = ?
  `).get(offeringId);
  if (!so) return null;
  if (so.csr_status === 'locked_archived') {
    throw makeHttpError(403, 'This semester has been closed and archived.');
  }
  return assertClassGroupMutable(db, so.class_group_id);
}

function assertMinorSubjectMutable(db, minorSubjectId, targetEnrollmentIds = null) {
  if (!minorSubjectId) return;
  const ms = db.prepare("SELECT id, track_id, semester FROM minor_subjects WHERE id = ?").get(minorSubjectId);
  if (!ms) return;

  const enrolled = Array.isArray(targetEnrollmentIds) && targetEnrollmentIds.length
    ? db.prepare(`
        SELECT DISTINCT sp.cohort_id, csr.status as csr_status
        FROM minor_enrollments me
        JOIN student_profiles sp ON sp.id = me.student_id
        LEFT JOIN cohort_semester_records csr ON csr.cohort_id = sp.cohort_id AND csr.semester_no = ?
        WHERE me.track_id = ? AND me.id IN (${targetEnrollmentIds.map(() => '?').join(',')})
      `).all(ms.semester, ms.track_id, ...targetEnrollmentIds)
    : db.prepare(`
        SELECT DISTINCT sp.cohort_id, csr.status as csr_status
        FROM minor_enrollments me
        JOIN student_profiles sp ON sp.id = me.student_id
        LEFT JOIN cohort_semester_records csr ON csr.cohort_id = sp.cohort_id AND csr.semester_no = ?
        WHERE me.track_id = ? AND me.status = 'active'
      `).all(ms.semester, ms.track_id);

  if (!enrolled.length) return;
  const withRecords = enrolled.filter(r => r.csr_status != null);
  if (withRecords.length > 0 && withRecords.every(r => r.csr_status === 'locked_archived')) {
    throw makeHttpError(403, 'This semester has been closed and archived.');
  }
}

function ensureIntakeForClassGroup(db, classGroupId, entryType = 'regular') {
  const cg = db.prepare(`
    SELECT cg.id, cg.academic_year_id, sem.scheme_version_id, sc.program_id
    FROM class_groups cg
    JOIN semesters sem ON sem.id = cg.semester_id
    JOIN scheme_versions sv ON sv.id = sem.scheme_version_id
    JOIN schemes sc ON sc.id = sv.scheme_id
    WHERE cg.id = ? AND cg.institution_id = 1
  `).get(classGroupId);
  if (!cg) return null;

  const wantedCat = entryType === 'lateral' ? 'LATERAL' : 'REGULAR';
  let cat = db.prepare("SELECT id, code FROM admission_categories WHERE institution_id = 1 AND UPPER(code) = ? LIMIT 1").get(wantedCat);
  if (!cat && wantedCat === 'REGULAR') {
    cat = db.prepare("SELECT id, code FROM admission_categories WHERE institution_id = 1 AND UPPER(code) != 'LATERAL' ORDER BY id ASC LIMIT 1").get();
  }
  if (!cat) {
    const label = wantedCat === 'LATERAL' ? 'Lateral Entry' : 'Regular Admission';
    const r = db.prepare("INSERT INTO admission_categories(institution_id, code, name, status) VALUES(1, ?, ?, 'ACTIVE')").run(wantedCat, label);
    cat = { id: Number(r.lastInsertRowid), code: wantedCat };
  }

  let intake = db.prepare(`
    SELECT id, admission_open FROM intakes
    WHERE institution_id = 1 AND program_id = ? AND scheme_version_id = ? AND category_id = ? AND academic_year_id = ?
    LIMIT 1
  `).get(cg.program_id, cg.scheme_version_id, cat.id, cg.academic_year_id);

  if (!intake) {
    // Respect an explicitly closed intake for this programme, scheme, and category
    const anyExistingForSemScheme = db.prepare(`
      SELECT id, admission_open FROM intakes
      WHERE institution_id = 1 AND program_id = ? AND scheme_version_id = ? AND category_id = ? AND status = 'ACTIVE'
      ORDER BY id DESC LIMIT 1
    `).get(cg.program_id, cg.scheme_version_id, cat.id);
    if (anyExistingForSemScheme) {
      return anyExistingForSemScheme.admission_open === 1 ? anyExistingForSemScheme.id : null;
    }

    const code = `INT-${cg.program_id}-${cg.scheme_version_id}-${cat.id}-${cg.academic_year_id}`;
    const r = db.prepare(`
      INSERT INTO intakes(institution_id, program_id, scheme_version_id, category_id, academic_year_id, code, admission_open, status)
      VALUES(1, ?, ?, ?, ?, ?, 1, 'ACTIVE')
    `).run(cg.program_id, cg.scheme_version_id, cat.id, cg.academic_year_id, code);
    return Number(r.lastInsertRowid);
  }

  return intake.admission_open === 1 ? intake.id : null;
}

function getAdmissionGateStatus(db, classGroupId) {
  const info = getSemesterRecordForClassGroup(db, classGroupId);
  const onboarded = isOnboardingCompleted(db);
  if (!info) {
    return { allowed: true, onboarded, reason: null, forcedEntryType: null };
  }
  if (info.isArchived) {
    return {
      allowed: false,
      onboarded,
      isArchived: true,
      semesterNo: info.semesterNo,
      cohort: info.cohort,
      reason: 'This semester has been closed and archived.'
    };
  }
  const semNo = info.semesterNo;
  const cohort = info.cohort;
  const ay = info.academicYear;

  if (!onboarded) {
    return {
      allowed: true,
      onboarded: false,
      mode: 'DAY1_ONBOARDING',
      semesterNo: semNo,
      cohort,
      academicYear: ay,
      forcedEntryType: semNo === 3 ? 'lateral' : null,
      reason: null
    };
  }

  if (semNo === 1) {
    const ayOpen = ay ? (ay.admission_window_open === 1 && !ay.s1_admission_closed_at) : true;
    const cohortOpen = cohort ? (cohort.current_semester === 1 && cohort.admission_window_open === 1 && !cohort.s1_admission_closed_at && cohort.status === 'active') : true;
    if (!ayOpen || !cohortOpen) {
      return {
        allowed: false,
        onboarded: true,
        semesterNo: 1,
        cohort,
        academicYear: ay,
        reason: 'S1 Fresh admission gate is closed for this academic year or cohort.'
      };
    }
    return { allowed: true, onboarded: true, mode: 'S1_FRESH', semesterNo: 1, cohort, academicYear: ay, forcedEntryType: 'regular', reason: null };
  }

  if (semNo === 3) {
    const ayOpen = ay ? (ay.admission_window_open === 1 && !ay.s3_lateral_closed_at) : true;
    const cohortOpen = cohort ? (cohort.current_semester === 3 && cohort.admission_window_open === 1 && !cohort.s3_lateral_closed_at && cohort.status === 'active') : true;
    if (!ayOpen || !cohortOpen) {
      return {
        allowed: false,
        onboarded: true,
        semesterNo: 3,
        cohort,
        academicYear: ay,
        reason: 'S3 Lateral Entry admission gate is closed for this academic year or cohort.'
      };
    }
    return { allowed: true, onboarded: true, mode: 'S3_LATERAL', semesterNo: 3, cohort, academicYear: ay, forcedEntryType: 'lateral', reason: null };
  }

  return {
    allowed: false,
    onboarded: true,
    semesterNo: semNo,
    cohort,
    academicYear: ay,
    reason: `Direct admission to Semester S${semNo} is locked after initial onboarding. Admissions are strictly limited to open S1 Fresh or S3 Lateral Entry windows (or Admin Re-Admission).`
  };
}

function checkStudentAdmissionGate(db, { classGroupId, requestedEntryType = 'regular', adminOverride = false, actorIsAdmin = false }) {
  const gate = getAdmissionGateStatus(db, classGroupId);
  if (gate.isArchived) {
    throw makeHttpError(403, 'This semester has been closed and archived.');
  }
  if (gate.allowed) {
    const entryType = gate.forcedEntryType || (requestedEntryType === 'lateral' ? 'lateral' : 'regular');
    return { ...gate, entryType };
  }
  if (adminOverride && actorIsAdmin) {
    return { ...gate, allowed: true, entryType: 'readmitted' };
  }
  throw makeHttpError(403, gate.reason || 'Student admission is not permitted for this class group.');
}

function syncCohortForBatch(db, batchId) {
  const b = db.prepare(`
    SELECT b.*, s.id as valid_scheme_id
    FROM academic_batches b
    LEFT JOIN academic_schemes s ON s.id = b.scheme_id
    WHERE b.id = ?
  `).get(batchId);
  if (!b) return null;

  const admYear = parseAdmissionYear(b.admission_academic_year);
  const cohortCode = deriveCohortCode(admYear);
  const expectedGrad = admYear + 4;
  const entryAyCode = deriveAcademicYearCode(admYear);
  const entryAy = resolveOrCreateAcademicYear(db, entryAyCode);

  const cg = b.current_class_group_id
    ? db.prepare("SELECT id, semester_id, academic_year_id, cohort_semester_record_id FROM class_groups WHERE id = ?").get(b.current_class_group_id)
    : null;
  const currentAy = (cg?.academic_year_id && db.prepare("SELECT * FROM academic_years WHERE id = ?").get(cg.academic_year_id))
    || db.prepare("SELECT * FROM academic_years WHERE institution_id = 1 AND is_current = 1 LIMIT 1").get()
    || entryAy;

  const schemeId = b.valid_scheme_id || db.prepare("SELECT id FROM academic_schemes WHERE institution_id = 1 ORDER BY id ASC LIMIT 1").get()?.id;
  if (!schemeId) return null;

  let cohort = db.prepare("SELECT * FROM admission_cohorts WHERE cohort_code = ? AND institution_id = 1").get(cohortCode);
  const desiredStatus = b.status === 'GRADUATED' ? 'graduated' : (b.status === 'INACTIVE' ? 'archived' : 'active');
  const semNo = Math.min(8, Math.max(1, Number(b.current_semester || 1)));

  if (!cohort) {
    // Check if entryAy already has an S1 cohort (e.g. only possible if another cohort took S1 in that AY)
    const conflictS1 = db.prepare("SELECT id FROM admission_cohorts WHERE entry_academic_year_id = ? AND initial_semester = 1 AND status != 'archived' LIMIT 1").get(entryAy.id);
    const initialSem = (conflictS1 || semNo > 1) ? semNo : 1;
    const s1ClosedAt = semNo > 1 ? new Date().toISOString() : null;
    const s3ClosedAt = semNo > 3 ? new Date().toISOString() : null;

    const r = db.prepare(`
      INSERT INTO admission_cohorts(
        institution_id, cohort_code, label, admission_year, expected_graduation_year,
        entry_academic_year_id, current_academic_year_id, scheme_id,
        initial_semester, current_semester, admission_window_open,
        s1_admission_closed_at, s3_lateral_closed_at, status, created_by_user_id
      ) VALUES(1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      cohortCode, deriveCohortLabel(admYear), admYear, expectedGrad,
      entryAy.id, currentAy.id, schemeId,
      initialSem, semNo, s1ClosedAt, s3ClosedAt, desiredStatus, b.created_by || null
    );
    cohort = db.prepare("SELECT * FROM admission_cohorts WHERE id = ?").get(Number(r.lastInsertRowid));
  }

  if (b.cohort_id !== cohort.id) {
    db.prepare("UPDATE academic_batches SET cohort_id = ? WHERE id = ?").run(cohort.id, b.id);
  }

  // Ensure cohort_semester_records row exists for semNo
  let csr = db.prepare("SELECT * FROM cohort_semester_records WHERE cohort_id = ? AND semester_no = ?").get(cohort.id, semNo);
  if (!csr) {
    const termType = cohortTermType(semNo);
    const conflictTermAy = db.prepare("SELECT id, academic_year_id FROM cohort_semester_records WHERE cohort_id = ? AND academic_year_id = ? AND term_type = ?").get(cohort.id, currentAy.id, termType);
    const targetAyId = conflictTermAy ? entryAy.id : currentAy.id;
    const conflictAgain = db.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id = ? AND academic_year_id = ? AND term_type = ?").get(cohort.id, targetAyId, termType);
    if (!conflictAgain) {
      const csrStatus = desiredStatus === 'graduated' ? 'locked_archived' : 'active';
      const r = db.prepare(`
        INSERT INTO cohort_semester_records(institution_id, cohort_id, semester_no, academic_year_id, term_type, status, started_on)
        VALUES(1, ?, ?, ?, ?, ?, ?)
      `).run(cohort.id, semNo, targetAyId, termType, csrStatus, b.start_date || currentAy.starts_on);
      csr = db.prepare("SELECT * FROM cohort_semester_records WHERE id = ?").get(Number(r.lastInsertRowid));
    }
  }

  if (cg && csr) {
    if (!cg.cohort_semester_record_id) {
      db.prepare("UPDATE class_groups SET cohort_semester_record_id = ? WHERE id = ?").run(csr.id, cg.id);
    }
    db.prepare("UPDATE subject_offerings SET cohort_semester_record_id = ? WHERE class_group_id = ? AND cohort_semester_record_id IS NULL").run(csr.id, cg.id);
  }

  // Link any enrolled students in this batch's class_groups
  db.prepare(`
    UPDATE student_profiles
    SET cohort_id = COALESCE(cohort_id, ?),
        admission_cohort_year = COALESCE(admission_cohort_year, ?)
    WHERE id IN (
      SELECT DISTINCT spe.student_id
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
      JOIN class_groups cg2 ON cg2.id = se.class_group_id
      WHERE cg2.academic_batch_id = ? OR cg2.id = ?
    )
  `).run(cohort.id, cohort.cohort_code, b.id, b.current_class_group_id || 0);

  return { cohort, semesterRecord: csr };
}

function syncCohortsFromExistingBatches(db) {
  const batches = db.prepare("SELECT id FROM academic_batches WHERE institution_id = 1 ORDER BY id ASC").all();
  for (const b of batches) {
    syncCohortForBatch(db, b.id);
  }
}

function createCohortWithBranchBatches(db, {
  cohortCode,
  label,
  admissionYear,
  entryAcademicYearId,
  currentAcademicYearId,
  schemeId,
  initialSemester = 1,
  currentSemester = 1,
  section = 'A',
  startDate = null,
  admissionWindowOpen = 1,
  actorUserId = null,
  departmentIds = null
}) {
  const admYear = Number(admissionYear);
  const code = cohortCode || deriveCohortCode(admYear);
  const cohortLabel = label || deriveCohortLabel(admYear);
  const expectedGrad = admYear + 4;
  const initSem = Number(initialSemester);
  const currSem = Number(currentSemester);

  if (!Number.isInteger(admYear) || admYear < 2015 || admYear > 2100) {
    throw makeHttpError(400, 'Invalid admission year.');
  }
  if (!Number.isInteger(initSem) || initSem < 1 || initSem > 8 || !Number.isInteger(currSem) || currSem < 1 || currSem > 8) {
    throw makeHttpError(400, 'Semester must be between 1 and 8.');
  }

  const scheme = db.prepare("SELECT * FROM academic_schemes WHERE id = ? AND institution_id = 1").get(schemeId);
  if (!scheme) throw makeHttpError(400, 'Selected Master Scheme was not found.');

  const duplicateCohort = db.prepare("SELECT id FROM admission_cohorts WHERE cohort_code = ? AND institution_id = 1").get(code);
  if (duplicateCohort) {
    throw makeHttpError(409, `Cohort ${code} already exists.`);
  }

  if (initSem === 1) {
    const existingS1 = db.prepare(`
      SELECT id, cohort_code FROM admission_cohorts
      WHERE institution_id = 1 AND entry_academic_year_id = ? AND initial_semester = 1 AND status != 'archived'
      LIMIT 1
    `).get(entryAcademicYearId);
    if (existingS1) {
      throw makeHttpError(409, `Only one S1 entry cohort is allowed per academic year (${existingS1.cohort_code} already exists for this academic year).`);
    }
  }

  const entryAy = db.prepare("SELECT * FROM academic_years WHERE id = ?").get(entryAcademicYearId);
  const currentAy = db.prepare("SELECT * FROM academic_years WHERE id = ?").get(currentAcademicYearId || entryAcademicYearId);
  if (!entryAy || !currentAy) throw makeHttpError(400, 'Academic year not found.');

  const termType = cohortTermType(currSem);
  const s1Closed = currSem > 1 ? new Date().toISOString() : null;
  const s3Closed = currSem > 3 ? new Date().toISOString() : null;

  const cohortInsert = db.prepare(`
    INSERT INTO admission_cohorts(
      institution_id, cohort_code, label, admission_year, expected_graduation_year,
      entry_academic_year_id, current_academic_year_id, scheme_id,
      initial_semester, current_semester, admission_window_open,
      s1_admission_closed_at, s3_lateral_closed_at, status, created_by_user_id
    ) VALUES(1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    code, cohortLabel, admYear, expectedGrad,
    entryAy.id, currentAy.id, scheme.id,
    initSem, currSem, admissionWindowOpen ? 1 : 0,
    s1Closed, s3Closed, actorUserId || null
  );
  const cohortId = Number(cohortInsert.lastInsertRowid);

  const csrInsert = db.prepare(`
    INSERT INTO cohort_semester_records(
      institution_id, cohort_id, semester_no, academic_year_id, term_type, status, started_on
    ) VALUES(1, ?, ?, ?, ?, 'active', ?)
  `).run(cohortId, currSem, currentAy.id, termType, startDate || currentAy.starts_on);
  const csrId = Number(csrInsert.lastInsertRowid);

  let depts = db.prepare(`
    SELECT id, code, name FROM departments
    WHERE institution_id = 1 AND status = 'ACTIVE' AND is_general = 0 AND department_type = 'ACADEMIC_BRANCH'
    ORDER BY id ASC
  `).all();
  if (Array.isArray(departmentIds) && departmentIds.length > 0) {
    const allowedSet = new Set(departmentIds.map(Number));
    depts = depts.filter(d => allowedSet.has(d.id));
  }

  const createdBatches = [];
  for (const dept of depts) {
    const batchCode = `${dept.code}-${admYear}`;
    const existingBatch = db.prepare("SELECT id FROM academic_batches WHERE batch_code = ? AND institution_id = 1").get(batchCode);
    if (existingBatch) continue;

    const batchName = `${dept.code} ${admYear} Batch`;
    const rBatch = db.prepare(`
      INSERT INTO academic_batches(
        institution_id, scheme_id, department_id, admission_academic_year,
        batch_code, batch_name, section, starting_semester, current_semester,
        cohort_id, start_date, status, created_by
      ) VALUES(1, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'ACTIVE', ?)
    `).run(
      scheme.id, dept.id, entryAy.code, batchCode, batchName, section, currSem,
      cohortId, startDate || currentAy.starts_on, actorUserId || null
    );
    const batchId = Number(rBatch.lastInsertRowid);
    const classGroupId = batchSync.ensureClassGroupForBatch(db, batchId, {
      academicYearId: currentAy.id,
      cohortSemesterRecordId: csrId
    });
    if (classGroupId) {
      ensureIntakeForClassGroup(db, classGroupId, currSem === 3 ? 'lateral' : 'regular');
    }
    createdBatches.push({ batchId, departmentCode: dept.code, batchCode, classGroupId });
  }

  return {
    cohort: db.prepare("SELECT * FROM admission_cohorts WHERE id = ?").get(cohortId),
    semesterRecord: db.prepare("SELECT * FROM cohort_semester_records WHERE id = ?").get(csrId),
    batches: createdBatches
  };
}

function provisionMultiYearOnboarding(db, { cohorts, actorUserId, completeOnboardingAfter = false }) {
  if (isOnboardingCompleted(db)) {
    throw makeHttpError(403, 'Initial multi-year onboarding has already been completed and locked.');
  }
  if (!Array.isArray(cohorts) || cohorts.length === 0) {
    throw makeHttpError(400, 'At least one cohort must be provided for Day-1 onboarding.');
  }

  const currentAy = db.prepare("SELECT * FROM academic_years WHERE institution_id = 1 AND is_current = 1 LIMIT 1").get()
    || db.prepare("SELECT * FROM academic_years WHERE institution_id = 1 AND status = 'ACTIVE' ORDER BY id DESC LIMIT 1").get();
  if (!currentAy) throw makeHttpError(400, 'No active academic year found.');

  const results = [];
  for (const item of cohorts) {
    const admYear = parseAdmissionYear(item.admissionYear || item.cohortCode);
    const currSem = Number(item.currentSemester || item.semesterNo || 1);
    const schemeId = Number(item.schemeId);
    const targetCurrentAy = item.currentAcademicYearId
      ? db.prepare("SELECT * FROM academic_years WHERE id = ?").get(Number(item.currentAcademicYearId))
      : currentAy;
    const entryAyCode = item.entryAcademicYearCode || deriveAcademicYearCode(admYear);
    const entryAy = currSem === 1
      ? targetCurrentAy
      : resolveOrCreateAcademicYear(db, entryAyCode);

    const created = createCohortWithBranchBatches(db, {
      cohortCode: item.cohortCode || deriveCohortCode(admYear),
      label: item.label || deriveCohortLabel(admYear),
      admissionYear: admYear,
      entryAcademicYearId: entryAy.id,
      currentAcademicYearId: targetCurrentAy.id,
      schemeId,
      initialSemester: currSem,
      currentSemester: currSem,
      section: String(item.section || 'A').trim().toUpperCase() || 'A',
      startDate: item.startDate || targetCurrentAy.starts_on,
      admissionWindowOpen: item.admissionWindowOpen !== undefined ? (item.admissionWindowOpen ? 1 : 0) : (currSem === 1 || currSem === 3 ? 1 : 0),
      actorUserId,
      departmentIds: item.departmentIds
    });
    results.push(created);
  }

  if (completeOnboardingAfter) {
    db.prepare(`
      UPDATE app_settings
      SET initial_onboarding_completed = 1, completed_at = CURRENT_TIMESTAMP, completed_by_user_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(actorUserId || null);
  }

  return results;
}

function getCohortReadiness(db, cohortId) {
  const cohort = db.prepare(`
    SELECT ac.*, sch.code as scheme_code, sch.name as scheme_name,
           cur_ay.code as current_academic_year_code, entry_ay.code as entry_academic_year_code
    FROM admission_cohorts ac
    JOIN academic_schemes sch ON sch.id = ac.scheme_id
    JOIN academic_years cur_ay ON cur_ay.id = ac.current_academic_year_id
    JOIN academic_years entry_ay ON entry_ay.id = ac.entry_academic_year_id
    WHERE ac.id = ? AND ac.institution_id = 1
  `).get(cohortId);
  if (!cohort) return null;

  const activeRecord = db.prepare(`
    SELECT * FROM cohort_semester_records
    WHERE cohort_id = ? AND semester_no = ?
  `).get(cohort.id, cohort.current_semester);

  const branches = db.prepare(`
    SELECT b.id as batch_id, b.batch_code, b.section, b.current_class_group_id, b.status as batch_status,
           d.id as department_id, d.code as department_code, d.name as department_name,
           cg.display_name as class_name,
           (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id = b.current_class_group_id AND se.status = 'ACTIVE') as student_count,
           (SELECT cp.status FROM class_packages cp WHERE cp.class_group_id = b.current_class_group_id ORDER BY cp.revision_no DESC LIMIT 1) as package_status,
           (SELECT COUNT(*) FROM subject_offerings so WHERE so.class_group_id = b.current_class_group_id AND so.status = 'ACTIVE') as subject_count,
           (SELECT COUNT(*) FROM subject_offerings so WHERE so.class_group_id = b.current_class_group_id AND so.status = 'ACTIVE'
             AND EXISTS (SELECT 1 FROM record_batches rb WHERE rb.subject_offering_id = so.id AND rb.status = 'APPROVED')) as finalized_subject_count,
           (SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id = cta.staff_id WHERE cta.class_group_id = b.current_class_group_id AND cta.ends_on IS NULL LIMIT 1) as tutor_name
    FROM academic_batches b
    JOIN departments d ON d.id = b.department_id
    LEFT JOIN class_groups cg ON cg.id = b.current_class_group_id
    WHERE b.cohort_id = ? AND b.status = 'ACTIVE'
    ORDER BY d.code ASC, b.section ASC
  `).all(cohort.id);

  const students = db.prepare(`
    SELECT sp.id as student_id, sp.register_number, sp.legal_name, sp.entry_type, sp.academic_status,
           se.id as enrollment_id, se.class_group_id, d.code as department_code, d.name as department_name,
           cg.display_name as class_name
    FROM semester_enrollments se
    JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
    JOIN student_profiles sp ON sp.id = spe.student_id
    JOIN class_groups cg ON cg.id = se.class_group_id
    LEFT JOIN academic_batches b ON (b.id = cg.academic_batch_id OR b.current_class_group_id = cg.id)
    JOIN departments d ON d.id = b.department_id
    WHERE b.cohort_id = ? AND se.status = 'ACTIVE'
    ORDER BY d.code ASC, sp.register_number ASC
  `).all(cohort.id);

  const currentTerm = cohortTermType(cohort.current_semester);
  const canGraduate = cohort.status === 'active' && cohort.current_semester === 8;
  const needsNewAyForTransition = cohort.current_semester < 8 && currentTerm === 'EVEN';

  const allAys = db.prepare("SELECT id, code, starts_on, ends_on, status, is_current FROM academic_years WHERE institution_id = 1 AND status = 'ACTIVE' ORDER BY code DESC").all();
  const availableTargetAcademicYears = needsNewAyForTransition
    ? allAys.filter(ay => ay.id !== cohort.current_academic_year_id &&
        !db.prepare("SELECT 1 FROM cohort_semester_records WHERE cohort_id = ? AND academic_year_id = ? AND term_type = 'ODD'").get(cohort.id, ay.id))
    : allAys;

  const nonLockedBranches = branches.filter(br => br.package_status !== 'APPROVED').length;
  const semesterHistory = db.prepare(`
    SELECT csr.*, ay.code as academic_year_code
    FROM cohort_semester_records csr
    JOIN academic_years ay ON ay.id = csr.academic_year_id
    WHERE csr.cohort_id = ?
    ORDER BY csr.semester_no ASC
  `).all(cohort.id);

  return {
    cohort,
    activeRecord,
    currentTerm,
    nextSemester: cohort.current_semester < 8 ? cohort.current_semester + 1 : null,
    nextTerm: cohort.current_semester < 8 ? cohortTermType(cohort.current_semester + 1) : null,
    canTransition: cohort.status === 'active' && cohort.current_semester < 8,
    canGraduate,
    needsNewAyForTransition,
    availableTargetAcademicYears,
    branches,
    nonLockedBranches,
    allPackagesApproved: branches.length > 0 && nonLockedBranches === 0,
    students,
    semesterHistory
  };
}

function transitionCohort(db, {
  cohortId,
  targetAcademicYearId = null,
  nextStartDate = null,
  holdbackStudentIds = [],
  discontinuedStudentIds = [],
  reason = '',
  actorUserId
}) {
  const cohort = db.prepare("SELECT * FROM admission_cohorts WHERE id = ? AND institution_id = 1").get(cohortId);
  if (!cohort) throw makeHttpError(404, 'Cohort not found.');
  if (cohort.status !== 'active') throw makeHttpError(400, `Cohort ${cohort.cohort_code} is ${cohort.status} and cannot transition semesters.`);
  if (cohort.current_semester >= 8) {
    throw makeHttpError(400, `Cohort ${cohort.cohort_code} is already in Semester 8. Use Graduation Archive instead of semester transition.`);
  }

  const fromSem = cohort.current_semester;
  const toSem = fromSem + 1;
  const fromTerm = cohortTermType(fromSem);
  const toTerm = cohortTermType(toSem);
  const currentAy = db.prepare("SELECT * FROM academic_years WHERE id = ?").get(cohort.current_academic_year_id);

  let targetAyId = targetAcademicYearId ? Number(targetAcademicYearId) : cohort.current_academic_year_id;
  if (fromTerm === 'EVEN') {
    if (!targetAcademicYearId || targetAyId === cohort.current_academic_year_id) {
      throw makeHttpError(400, `Even-to-Odd transition (S${fromSem} to S${toSem}) cannot occur inside the same Academic Year (${currentAy?.code}). Open or select the next Academic Year first (1 Odd + 1 Even cap per Academic Year).`);
    }
  }
  const targetAy = db.prepare("SELECT * FROM academic_years WHERE id = ? AND institution_id = 1 AND status = 'ACTIVE'").get(targetAyId);
  if (!targetAy) throw makeHttpError(400, 'Target academic year must be active.');

  if (fromTerm === 'EVEN' && currentAy && parseAdmissionYear(targetAy.code) <= parseAdmissionYear(currentAy.code)) {
    throw makeHttpError(400, `Even-to-Odd transition (S${fromSem} to S${toSem}) requires a newer Academic Year than ${currentAy.code} (1 Odd + 1 Even cap per Academic Year).`);
  }

  const termConflict = db.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id = ? AND academic_year_id = ? AND term_type = ?").get(cohort.id, targetAy.id, toTerm);
  if (termConflict) {
    throw makeHttpError(400, `Cohort ${cohort.cohort_code} has already completed an ${toTerm} semester in Academic Year ${targetAy.code} (1 Odd + 1 Even cap).`);
  }

  const holdbackSet = new Set((holdbackStudentIds || []).map(Number).filter(Boolean));
  const discontinuedSet = new Set((discontinuedStudentIds || []).map(Number).filter(Boolean));
  const transitionNote = String(reason || `Cohort promoted S${fromSem} -> S${toSem}`).trim();
  const startedOn = nextStartDate || new Date().toISOString().slice(0, 10);

  // 1. Archive current semester record
  const oldCsr = db.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id = ? AND semester_no = ?").get(cohort.id, fromSem);
  if (oldCsr) {
    db.prepare(`
      UPDATE cohort_semester_records
      SET status = 'locked_archived', closed_at = CURRENT_TIMESTAMP, closed_by_user_id = ?, notes = ?
      WHERE id = ?
    `).run(actorUserId, transitionNote, oldCsr.id);
  }

  // 2. Auto-close admission gates upon leaving S1 or S3
  let nextS1ClosedAt = cohort.s1_admission_closed_at;
  let nextS3ClosedAt = cohort.s3_lateral_closed_at;
  if (fromSem === 1 && !nextS1ClosedAt) {
    nextS1ClosedAt = new Date().toISOString();
    db.prepare("UPDATE academic_years SET s1_admission_closed_at = COALESCE(s1_admission_closed_at, CURRENT_TIMESTAMP) WHERE id = ?").run(cohort.current_academic_year_id);
  }
  if (fromSem === 3 && !nextS3ClosedAt) {
    nextS3ClosedAt = new Date().toISOString();
    db.prepare("UPDATE academic_years SET s3_lateral_closed_at = COALESCE(s3_lateral_closed_at, CURRENT_TIMESTAMP) WHERE id = ?").run(cohort.current_academic_year_id);
  }

  // 3. Create or activate next cohort_semester_records row
  let newCsr = db.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id = ? AND semester_no = ?").get(cohort.id, toSem);
  let newCsrId;
  if (newCsr) {
    db.prepare(`
      UPDATE cohort_semester_records
      SET academic_year_id = ?, term_type = ?, status = 'active', started_on = COALESCE(started_on, ?), closed_at = NULL, closed_by_user_id = NULL, notes = ?
      WHERE id = ?
    `).run(targetAy.id, toTerm, startedOn, transitionNote, newCsr.id);
    newCsrId = newCsr.id;
  } else {
    const rNewCsr = db.prepare(`
      INSERT INTO cohort_semester_records(institution_id, cohort_id, semester_no, academic_year_id, term_type, status, started_on, notes)
      VALUES(1, ?, ?, ?, ?, 'active', ?, ?)
    `).run(cohort.id, toSem, targetAy.id, toTerm, startedOn, transitionNote);
    newCsrId = Number(rNewCsr.lastInsertRowid);
  }

  // 4. Advance cohort row
  db.prepare(`
    UPDATE admission_cohorts
    SET current_semester = ?, current_academic_year_id = ?,
        s1_admission_closed_at = ?, s3_lateral_closed_at = ?,
        admission_window_open = CASE WHEN ? IN (1, 3) THEN 1 ELSE admission_window_open END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(toSem, targetAy.id, nextS1ClosedAt, nextS3ClosedAt, toSem, cohort.id);

  // 5. Advance each branch batch, create new class_group & offerings, promote/hold/discontinue students
  const batches = db.prepare("SELECT * FROM academic_batches WHERE cohort_id = ? AND status = 'ACTIVE'").all(cohort.id);
  let promotedCount = 0;
  let heldBackCount = 0;
  let discontinuedCount = 0;

  for (const batch of batches) {
    const oldCgId = batch.current_class_group_id;
    db.prepare("UPDATE academic_batches SET current_semester = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(toSem, batch.id);

    const activeTutor = oldCgId
      ? db.prepare("SELECT staff_id FROM class_tutor_assignments WHERE class_group_id = ? AND ends_on IS NULL LIMIT 1").get(oldCgId)
      : null;

    if (oldCgId) {
      db.prepare("UPDATE class_groups SET status = 'ARCHIVED', tutor_progression_allowed = 0 WHERE id = ?").run(oldCgId);
      db.prepare("UPDATE class_tutor_assignments SET ends_on = date('now') WHERE class_group_id = ? AND ends_on IS NULL").run(oldCgId);
    }

    const newCgId = batchSync.ensureClassGroupForBatch(db, batch.id, {
      academicYearId: targetAy.id,
      cohortSemesterRecordId: newCsrId,
      forceNewSemester: toSem
    });
    const newCg = db.prepare("SELECT id, semester_id, academic_year_id FROM class_groups WHERE id = ?").get(newCgId);

    if (activeTutor && newCg) {
      db.prepare(`
        INSERT OR IGNORE INTO class_tutor_assignments(institution_id, class_group_id, staff_id, starts_on, assigned_by)
        VALUES(1, ?, ?, date('now'), ?)
      `).run(newCg.id, activeTutor.staff_id, actorUserId);
    }
    if (toSem === 3 && newCg) {
      ensureIntakeForClassGroup(db, newCg.id, 'lateral');
    }

    if (oldCgId && newCg) {
      const activeEnrollments = db.prepare(`
        SELECT se.id as enrollment_id, se.program_enrollment_id, spe.student_id
        FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
        WHERE se.class_group_id = ? AND se.status = 'ACTIVE'
      `).all(oldCgId);

      for (const en of activeEnrollments) {
        db.prepare("UPDATE semester_enrollments SET status = 'COMPLETED', completed_on = date('now') WHERE id = ?").run(en.enrollment_id);

        if (discontinuedSet.has(en.student_id)) {
          db.prepare("UPDATE student_profiles SET academic_status = 'discontinued', status = 'INACTIVE' WHERE id = ?").run(en.student_id);
          db.prepare("UPDATE student_program_enrollments SET status = 'WITHDRAWN' WHERE id = ?").run(en.program_enrollment_id);
          db.prepare(`
            INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, to_cohort_id, from_semester_no, to_semester_no, event_type, reason, actor_user_id)
            VALUES(1, ?, ?, NULL, ?, NULL, 'DISCONTINUED', ?, ?)
          `).run(en.student_id, cohort.id, fromSem, transitionNote, actorUserId);
          discontinuedCount++;
        } else if (holdbackSet.has(en.student_id)) {
          db.prepare("UPDATE student_profiles SET academic_status = 'year_back' WHERE id = ?").run(en.student_id);
          db.prepare(`
            INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, to_cohort_id, from_semester_no, to_semester_no, event_type, reason, actor_user_id)
            VALUES(1, ?, ?, NULL, ?, NULL, 'YEAR_BACK', ?, ?)
          `).run(en.student_id, cohort.id, fromSem, transitionNote, actorUserId);
          heldBackCount++;
        } else {
          const maxAtt = db.prepare("SELECT COALESCE(MAX(attempt_no), 0) as n FROM semester_enrollments WHERE program_enrollment_id = ? AND semester_id = ?").get(en.program_enrollment_id, newCg.semester_id)?.n || 0;
          db.prepare(`
            INSERT INTO semester_enrollments(institution_id, program_enrollment_id, semester_id, academic_year_id, class_group_id, attempt_no, status, started_on)
            VALUES(1, ?, ?, ?, ?, ?, 'ACTIVE', ?)
          `).run(en.program_enrollment_id, newCg.semester_id, newCg.academic_year_id, newCg.id, maxAtt + 1, startedOn);
          promotedCount++;
        }
      }
    }
  }

  return {
    cohortId: cohort.id,
    cohortCode: cohort.cohort_code,
    fromSemester: fromSem,
    toSemester: toSem,
    targetAcademicYearCode: targetAy.code,
    semesterRecordId: newCsrId,
    promotedCount,
    heldBackCount,
    discontinuedCount
  };
}

function graduateCohort(db, {
  cohortId,
  holdbackStudentIds = [],
  discontinuedStudentIds = [],
  reason = '',
  actorUserId
}) {
  const cohort = db.prepare("SELECT * FROM admission_cohorts WHERE id = ? AND institution_id = 1").get(cohortId);
  if (!cohort) throw makeHttpError(404, 'Cohort not found.');
  if (cohort.status !== 'active') throw makeHttpError(400, `Cohort ${cohort.cohort_code} is already ${cohort.status}.`);
  if (cohort.current_semester !== 8) {
    throw makeHttpError(400, `Only cohorts currently in Semester 8 can graduate (current semester: S${cohort.current_semester}).`);
  }

  const holdbackSet = new Set((holdbackStudentIds || []).map(Number).filter(Boolean));
  const discontinuedSet = new Set((discontinuedStudentIds || []).map(Number).filter(Boolean));
  const gradNote = String(reason || `Graduated B.Tech Cohort ${cohort.cohort_code}`).trim();

  const csr = db.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id = ? AND semester_no = 8").get(cohort.id);
  if (csr) {
    db.prepare(`
      UPDATE cohort_semester_records
      SET status = 'locked_archived', closed_at = CURRENT_TIMESTAMP, closed_by_user_id = ?, notes = ?
      WHERE id = ?
    `).run(actorUserId, gradNote, csr.id);
  }

  const batches = db.prepare("SELECT * FROM academic_batches WHERE cohort_id = ? AND status = 'ACTIVE'").all(cohort.id);
  let graduatedCount = 0;
  let heldBackCount = 0;
  let discontinuedCount = 0;

  for (const batch of batches) {
    if (batch.current_class_group_id) {
      db.prepare("UPDATE class_groups SET status = 'ARCHIVED', tutor_progression_allowed = 0 WHERE id = ?").run(batch.current_class_group_id);
      db.prepare("UPDATE class_tutor_assignments SET ends_on = date('now') WHERE class_group_id = ? AND ends_on IS NULL").run(batch.current_class_group_id);

      const activeEnrollments = db.prepare(`
        SELECT se.id as enrollment_id, se.program_enrollment_id, spe.student_id
        FROM semester_enrollments se
        JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
        WHERE se.class_group_id = ? AND se.status = 'ACTIVE'
      `).all(batch.current_class_group_id);

      for (const en of activeEnrollments) {
        db.prepare("UPDATE semester_enrollments SET status = 'COMPLETED', completed_on = date('now') WHERE id = ?").run(en.enrollment_id);

        if (discontinuedSet.has(en.student_id)) {
          db.prepare("UPDATE student_profiles SET academic_status = 'discontinued', status = 'INACTIVE' WHERE id = ?").run(en.student_id);
          db.prepare("UPDATE student_program_enrollments SET status = 'WITHDRAWN' WHERE id = ?").run(en.program_enrollment_id);
          db.prepare(`
            INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, from_semester_no, event_type, reason, actor_user_id)
            VALUES(1, ?, ?, 8, 'DISCONTINUED', ?, ?)
          `).run(en.student_id, cohort.id, gradNote, actorUserId);
          discontinuedCount++;
        } else if (holdbackSet.has(en.student_id)) {
          db.prepare("UPDATE student_profiles SET academic_status = 'year_back' WHERE id = ?").run(en.student_id);
          db.prepare(`
            INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, from_semester_no, event_type, reason, actor_user_id)
            VALUES(1, ?, ?, 8, 'YEAR_BACK', ?, ?)
          `).run(en.student_id, cohort.id, gradNote, actorUserId);
          heldBackCount++;
        } else {
          db.prepare("UPDATE student_profiles SET academic_status = 'graduated', status = 'GRADUATED' WHERE id = ?").run(en.student_id);
          db.prepare("UPDATE student_program_enrollments SET status = 'COMPLETED' WHERE id = ?").run(en.program_enrollment_id);
          db.prepare(`
            INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, from_semester_no, event_type, reason, actor_user_id)
            VALUES(1, ?, ?, 8, 'GRADUATED', ?, ?)
          `).run(en.student_id, cohort.id, gradNote, actorUserId);
          graduatedCount++;
        }
      }
    }
    db.prepare("UPDATE academic_batches SET status = 'GRADUATED', graduated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(batch.id);
  }

  db.prepare(`
    UPDATE admission_cohorts
    SET status = 'graduated', graduated_at = CURRENT_TIMESTAMP, admission_window_open = 0, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(cohort.id);

  return {
    cohortId: cohort.id,
    cohortCode: cohort.cohort_code,
    graduatedCount,
    heldBackCount,
    discontinuedCount
  };
}

function reAdmitStudentToCohort(db, { studentId, targetCohortId, targetDepartmentId = null, reason, actorUserId }) {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 4) {
    throw makeHttpError(400, 'A clear administrative reason (minimum 4 characters) is required for Year-Back Re-Admission.');
  }
  const student = db.prepare("SELECT * FROM student_profiles WHERE id = ? AND institution_id = 1").get(studentId);
  if (!student) throw makeHttpError(404, 'Student not found.');
  if (!['year_back', 'discontinued'].includes(student.academic_status)) {
    throw makeHttpError(400, `Only students with Year-Back or Discontinued status can be re-admitted (current: ${student.academic_status}).`);
  }

  const targetCohort = db.prepare("SELECT * FROM admission_cohorts WHERE id = ? AND institution_id = 1 AND status = 'active'").get(targetCohortId);
  if (!targetCohort) throw makeHttpError(404, 'Active target cohort not found.');

  const prevPe = db.prepare("SELECT * FROM student_program_enrollments WHERE student_id = ? ORDER BY id DESC LIMIT 1").get(student.id);
  const deptId = targetDepartmentId
    ? Number(targetDepartmentId)
    : (prevPe ? db.prepare("SELECT department_id FROM programs WHERE id = ?").get(prevPe.program_id)?.department_id : null);
  if (!deptId) throw makeHttpError(400, 'Target branch department is required for re-admission.');

  const targetBatch = db.prepare(`
    SELECT b.*, cg.id as cg_id, cg.semester_id, cg.academic_year_id, sem.scheme_version_id, sc.program_id
    FROM academic_batches b
    JOIN class_groups cg ON cg.id = b.current_class_group_id
    JOIN semesters sem ON sem.id = cg.semester_id
    JOIN scheme_versions sv ON sv.id = sem.scheme_version_id
    JOIN schemes sc ON sc.id = sv.scheme_id
    WHERE b.cohort_id = ? AND b.department_id = ? AND b.status = 'ACTIVE'
    LIMIT 1
  `).get(targetCohort.id, deptId);
  if (!targetBatch) {
    throw makeHttpError(404, `No active branch class found in cohort ${targetCohort.cohort_code} for department #${deptId}.`);
  }

  const gate = getSemesterRecordForClassGroup(db, targetBatch.cg_id);
  if (gate?.isArchived) {
    throw makeHttpError(403, 'This semester has been closed and archived.');
  }

  // Close any stale active semester_enrollment
  db.prepare(`
    UPDATE semester_enrollments SET status = 'COMPLETED', completed_on = date('now')
    WHERE status = 'ACTIVE' AND program_enrollment_id IN (SELECT id FROM student_program_enrollments WHERE student_id = ?)
  `).run(student.id);

  let peId;
  if (prevPe && prevPe.scheme_version_id === targetBatch.scheme_version_id && prevPe.program_id === targetBatch.program_id) {
    if (prevPe.status !== 'ACTIVE') {
      db.prepare("UPDATE student_program_enrollments SET status = 'WITHDRAWN' WHERE student_id = ? AND status = 'ACTIVE'").run(student.id);
      db.prepare("UPDATE student_program_enrollments SET status = 'ACTIVE' WHERE id = ?").run(prevPe.id);
    }
    peId = prevPe.id;
  } else {
    db.prepare("UPDATE student_program_enrollments SET status = 'WITHDRAWN' WHERE student_id = ? AND status = 'ACTIVE'").run(student.id);
    const intakeId = ensureIntakeForClassGroup(db, targetBatch.cg_id, 'regular');
    const rPe = db.prepare(`
      INSERT INTO student_program_enrollments(institution_id, student_id, intake_id, program_id, scheme_version_id, admitted_on, status)
      VALUES(1, ?, ?, ?, ?, date('now'), 'ACTIVE')
    `).run(student.id, intakeId, targetBatch.program_id, targetBatch.scheme_version_id);
    peId = Number(rPe.lastInsertRowid);
  }

  const maxAtt = db.prepare("SELECT COALESCE(MAX(attempt_no), 0) as n FROM semester_enrollments WHERE program_enrollment_id = ? AND semester_id = ?").get(peId, targetBatch.semester_id)?.n || 0;
  const rSe = db.prepare(`
    INSERT INTO semester_enrollments(institution_id, program_enrollment_id, semester_id, academic_year_id, class_group_id, attempt_no, status, started_on)
    VALUES(1, ?, ?, ?, ?, ?, 'ACTIVE', date('now'))
  `).run(peId, targetBatch.semester_id, targetBatch.academic_year_id, targetBatch.cg_id, maxAtt + 1);

  const prevCohortId = student.cohort_id;
  db.prepare(`
    UPDATE student_profiles
    SET cohort_id = ?, entry_type = 'readmitted', academic_status = 'active', status = 'ACTIVE', admission_cohort_year = ?
    WHERE id = ?
  `).run(targetCohort.id, targetCohort.cohort_code, student.id);

  db.prepare(`
    INSERT INTO student_status_events(institution_id, student_id, from_cohort_id, to_cohort_id, to_semester_no, event_type, reason, actor_user_id)
    VALUES(1, ?, ?, ?, ?, 'RE_ADMISSION', ?, ?)
  `).run(student.id, prevCohortId, targetCohort.id, targetCohort.current_semester, cleanReason, actorUserId);

  return {
    studentId: student.id,
    enrollmentId: Number(rSe.lastInsertRowid),
    targetCohortCode: targetCohort.cohort_code,
    targetSemester: targetCohort.current_semester,
    classGroupId: targetBatch.cg_id
  };
}

function listAlumniArchive(db, { departmentId = null, schemeId = null, graduationYear = null, cohortId = null, search = '' } = {}) {
  const params = [];
  let where = `WHERE sp.institution_id = 1 AND sp.academic_status IN ('graduated', 'discontinued')`;
  if (departmentId) {
    where += ` AND d.id = ?`;
    params.push(Number(departmentId));
  }
  if (schemeId) {
    where += ` AND ac.scheme_id = ?`;
    params.push(Number(schemeId));
  }
  if (graduationYear) {
    where += ` AND ac.expected_graduation_year = ?`;
    params.push(Number(graduationYear));
  }
  if (cohortId) {
    where += ` AND ac.id = ?`;
    params.push(Number(cohortId));
  }
  if (search && search.trim()) {
    const qStr = `%${search.trim().toLowerCase()}%`;
    where += ` AND (LOWER(sp.register_number) LIKE ? OR LOWER(sp.legal_name) LIKE ?)`;
    params.push(qStr, qStr);
  }

  const students = db.prepare(`
    SELECT sp.id as student_id, sp.register_number, sp.legal_name, sp.entry_type, sp.academic_status,
           sp.admission_cohort_year, ac.id as cohort_id, ac.cohort_code, ac.label as cohort_label,
           ac.admission_year, ac.expected_graduation_year, ac.graduated_at,
           sch.id as scheme_id, sch.code as scheme_code, sch.name as scheme_name,
           d.id as department_id, d.code as department_code, d.name as department_name,
           (SELECT COUNT(DISTINCT se.id) FROM semester_enrollments se JOIN student_program_enrollments spe2 ON spe2.id = se.program_enrollment_id WHERE spe2.student_id = sp.id) as semesters_completed
    FROM student_profiles sp
    LEFT JOIN admission_cohorts ac ON ac.id = sp.cohort_id
    LEFT JOIN academic_schemes sch ON sch.id = ac.scheme_id
    JOIN student_program_enrollments spe ON spe.id = (
      SELECT id FROM student_program_enrollments WHERE student_id = sp.id ORDER BY id DESC LIMIT 1
    )
    JOIN programs p ON p.id = spe.program_id
    JOIN departments d ON d.id = p.department_id
    ${where}
    ORDER BY COALESCE(ac.expected_graduation_year, 0) DESC, d.code ASC, sp.register_number ASC
  `).all(...params);

  const graduatedCohorts = db.prepare(`
    SELECT ac.*, sch.code as scheme_code, sch.name as scheme_name,
           (SELECT COUNT(*) FROM student_profiles sp WHERE sp.cohort_id = ac.id AND sp.academic_status = 'graduated') as alumni_count
    FROM admission_cohorts ac
    JOIN academic_schemes sch ON sch.id = ac.scheme_id
    WHERE ac.institution_id = 1 AND ac.status = 'graduated'
    ORDER BY ac.expected_graduation_year DESC
  `).all();

  return { students, graduatedCohorts };
}

function getAlumniStudentTranscript(db, studentId, restrictDeptId = null) {
  const student = db.prepare(`
    SELECT sp.*, ac.cohort_code, ac.label as cohort_label, ac.admission_year, ac.expected_graduation_year, ac.graduated_at,
           sch.code as scheme_code, sch.name as scheme_name,
           d.id as department_id, d.code as department_code, d.name as department_name,
           p.name as program_name, p.code as program_code
    FROM student_profiles sp
    LEFT JOIN admission_cohorts ac ON ac.id = sp.cohort_id
    LEFT JOIN academic_schemes sch ON sch.id = ac.scheme_id
    JOIN student_program_enrollments spe ON spe.id = (SELECT id FROM student_program_enrollments WHERE student_id = sp.id ORDER BY id DESC LIMIT 1)
    JOIN programs p ON p.id = spe.program_id
    JOIN departments d ON d.id = p.department_id
    WHERE sp.id = ? AND sp.institution_id = 1
  `).get(studentId);
  if (!student) return null;
  if (restrictDeptId && student.department_id !== Number(restrictDeptId)) {
    throw makeHttpError(403, 'This student record belongs to another department.');
  }

  const enrollments = db.prepare(`
    SELECT se.id as enrollment_id, se.class_group_id, se.status as enrollment_status,
           se.started_on, se.completed_on,
           sem.semester_no, sem.name as semester_name,
           ay.code as academic_year_code,
           cg.display_name as class_name,
           csr.term_type, csr.status as record_status
    FROM semester_enrollments se
    JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
    JOIN semesters sem ON sem.id = se.semester_id
    JOIN academic_years ay ON ay.id = se.academic_year_id
    JOIN class_groups cg ON cg.id = se.class_group_id
    LEFT JOIN cohort_semester_records csr ON csr.id = cg.cohort_semester_record_id
    WHERE spe.student_id = ?
    ORDER BY sem.semester_no ASC, se.attempt_no ASC
  `).all(student.id);

  const semesters = enrollments.map(en => {
    const subjects = db.prepare(`
      SELECT so.id as offering_id, s.code as subject_code, s.title as subject_title, s.credits,
             COALESCE(s.syllabus_kind, CASE WHEN s.category = 'LAB' THEN 'LAB' ELSE 'THEORY' END) as subject_type,
             sim.total_internal as final_internal_mark,
             (
               SELECT COALESCE(SUM(COALESCE(ats.end_period - ats.start_period + 1, ROUND(ats.duration_minutes / 60.0, 1))), 0)
               FROM attendance_sessions ats
               JOIN record_batches rb ON rb.id = ats.record_batch_id
               WHERE rb.subject_offering_id = so.id AND ats.session_status = 'HELD'
             ) as total_sessions,
             (
               SELECT COALESCE(SUM(COALESCE(ae.attended_hours, CASE WHEN ae.status IN ('PRESENT','LATE') THEN COALESCE(ats.end_period - ats.start_period + 1, 1) ELSE 0 END)), 0)
               FROM attendance_entries ae
               JOIN attendance_sessions ats ON ats.id = ae.session_id
               JOIN record_batches rb ON rb.id = ats.record_batch_id
               WHERE ae.semester_enrollment_id = ? AND rb.subject_offering_id = so.id AND ats.session_status = 'HELD'
             ) as attended_sessions
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id = so.scheme_subject_id
      JOIN subjects s ON s.id = ss.subject_id
      LEFT JOIN student_internal_marks sim ON sim.subject_offering_id = so.id AND sim.semester_enrollment_id = ?
      WHERE so.class_group_id = ? AND so.status = 'ACTIVE'
      ORDER BY s.code ASC
    `).all(en.enrollment_id, en.enrollment_id, en.class_group_id).map(r => ({
      ...r,
      attendance_percentage: r.total_sessions > 0 ? Math.round((r.attended_sessions / r.total_sessions) * 1000) / 10 : null
    }));

    return { ...en, subjects };
  });

  const events = db.prepare("SELECT * FROM student_status_events WHERE student_id = ? ORDER BY id ASC").all(student.id);
  return { student, semesters, events };
}

module.exports = {
  cohortTermType,
  parseAdmissionYear,
  deriveCohortCode,
  deriveAcademicYearCode,
  deriveCohortLabel,
  getOnboardingState,
  isOnboardingCompleted,
  resolveOrCreateAcademicYear,
  getSemesterRecordForClassGroup,
  assertClassGroupMutable,
  assertOfferingMutable,
  assertMinorSubjectMutable,
  ensureIntakeForClassGroup,
  getAdmissionGateStatus,
  checkStudentAdmissionGate,
  syncCohortForBatch,
  syncCohortsFromExistingBatches,
  createCohortWithBranchBatches,
  provisionMultiYearOnboarding,
  getCohortReadiness,
  transitionCohort,
  graduateCohort,
  reAdmitStudentToCohort,
  listAlumniArchive,
  getAlumniStudentTranscript
};
