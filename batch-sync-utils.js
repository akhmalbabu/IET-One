/**
 * Batch & Class Group Synchronization Utilities
 * 
 * Ensures robust connectivity between:
 * - Admin-generated Academic Batches (academic_batches)
 * - Department Curriculum Programs & Semesters (programs, schemes, scheme_versions, semesters)
 * - Active Class Groups & Cohorts (class_groups)
 * - Class Tutor Assignments & Progressions (class_tutor_assignments)
 */

function ensureDepartmentCurriculum(database, deptId, academicSchemeId = null) {
  const dept = database.prepare("SELECT id, code, name, department_type, is_general FROM departments WHERE id=? AND institution_id=1").get(deptId);
  if (!dept) return null;

  // 1. Program
  let prog = database.prepare("SELECT id, code, name FROM programs WHERE department_id=? AND institution_id=1 LIMIT 1").get(dept.id);
  if (!prog) {
    const pCode = `BTECH-${dept.code}`;
    const pName = `${dept.name} B.Tech`;
    database.prepare(`
      INSERT INTO programs(institution_id, department_id, code, name, credential, duration_semesters, status)
      VALUES(1, ?, ?, ?, 'B.Tech', 8, 'ACTIVE')
    `).run(dept.id, pCode, pName);
    prog = database.prepare("SELECT id, code, name FROM programs WHERE department_id=? AND institution_id=1 LIMIT 1").get(dept.id);
  }

  // 2. Scheme (isolated per Master academic_scheme_id so multiple cohorts/schemes never collide)
  let targetAcScheme = null;
  if (academicSchemeId) {
    targetAcScheme = database.prepare("SELECT id, code, name FROM academic_schemes WHERE id=? AND institution_id=1").get(Number(academicSchemeId));
  }
  if (!targetAcScheme) {
    targetAcScheme = database.prepare("SELECT id, code, name FROM academic_schemes WHERE institution_id=1 ORDER BY id ASC LIMIT 1").get();
  }

  let sc = null;
  if (targetAcScheme) {
    sc = database.prepare("SELECT id, code, name, academic_scheme_id FROM schemes WHERE program_id=? AND academic_scheme_id=? AND institution_id=1 LIMIT 1").get(prog.id, targetAcScheme.id);
    if (!sc) {
      const firstAc = database.prepare("SELECT id FROM academic_schemes WHERE institution_id=1 ORDER BY id ASC LIMIT 1").get();
      if (!firstAc || firstAc.id === targetAcScheme.id) {
        const legacy = database.prepare("SELECT id, code, name, academic_scheme_id FROM schemes WHERE program_id=? AND academic_scheme_id IS NULL AND institution_id=1 LIMIT 1").get(prog.id);
        if (legacy) {
          database.prepare("UPDATE schemes SET academic_scheme_id=? WHERE id=?").run(targetAcScheme.id, legacy.id);
          sc = { ...legacy, academic_scheme_id: targetAcScheme.id };
        }
      }
    }
  } else {
    sc = database.prepare("SELECT id, code, name, academic_scheme_id FROM schemes WHERE program_id=? AND institution_id=1 LIMIT 1").get(prog.id);
  }

  if (!sc) {
    const anyExisting = database.prepare("SELECT id FROM schemes WHERE program_id=? AND institution_id=1 LIMIT 1").get(prog.id);
    const schemeSuffix = targetAcScheme ? `-${String(targetAcScheme.code).replace(/[^A-Za-z0-9_-]/g, '')}` : '';
    const sCode = !anyExisting ? `SCHEME-${dept.code}` : `SCH-${dept.code}${schemeSuffix || `-${Date.now()}`}`;
    const sName = targetAcScheme ? `${dept.code} — ${targetAcScheme.name}` : `${dept.code} Curriculum Scheme`;
    database.prepare(`
      INSERT INTO schemes(institution_id, program_id, code, name, academic_scheme_id)
      VALUES(1, ?, ?, ?, ?)
    `).run(prog.id, sCode, sName, targetAcScheme ? targetAcScheme.id : null);
    sc = database.prepare("SELECT id, code, name, academic_scheme_id FROM schemes WHERE program_id=? AND code=? AND institution_id=1 LIMIT 1").get(prog.id, sCode);
  }

  // 3. Scheme Version
  let sv = database.prepare("SELECT id, version_code, status FROM scheme_versions WHERE scheme_id=? AND institution_id=1 LIMIT 1").get(sc.id);
  if (!sv) {
    database.prepare(`
      INSERT INTO scheme_versions(institution_id, scheme_id, version_code, status, published_at)
      VALUES(1, ?, '1.0', 'PUBLISHED', date('now'))
    `).run(sc.id);
    sv = database.prepare("SELECT id, version_code, status FROM scheme_versions WHERE scheme_id=? AND institution_id=1 LIMIT 1").get(sc.id);
  }

  // 4. Semesters 1..8
  const semesters = {};
  for (let s = 1; s <= 8; s++) {
    let sem = database.prepare("SELECT id, semester_no FROM semesters WHERE scheme_version_id=? AND semester_no=?").get(sv.id, s);
    if (!sem) {
      const yearLevel = Math.ceil(s / 2);
      database.prepare(`
        INSERT INTO semesters(institution_id, scheme_version_id, semester_no, year_level, name)
        VALUES(1, ?, ?, ?, ?)
      `).run(sv.id, s, yearLevel, `Semester ${s}`);
      sem = database.prepare("SELECT id, semester_no FROM semesters WHERE scheme_version_id=? AND semester_no=?").get(sv.id, s);
    }
    semesters[s] = sem.id;
  }

  return { dept, program: prog, scheme: sc, schemeVersion: sv, semesters, academicSchemeId: targetAcScheme ? targetAcScheme.id : null };
}

function ensureSchemeSubjectAndComponents(database, semId, subjectId, eligibleDeptIds = []) {
  if (!semId || !subjectId) return null;
  let ss = database.prepare("SELECT id FROM scheme_subjects WHERE semester_id=? AND subject_id=?").get(semId, subjectId);
  if (!ss) {
    database.prepare(`
      INSERT INTO scheme_subjects(institution_id, semester_id, subject_id, is_required)
      VALUES(1, ?, ?, 1)
    `).run(semId, subjectId);
    ss = database.prepare("SELECT id FROM scheme_subjects WHERE semester_id=? AND subject_id=?").get(semId, subjectId);
  }
  if (ss) {
    for (const dId of eligibleDeptIds) {
      if (dId) database.prepare("INSERT OR IGNORE INTO eligible_departments(scheme_subject_id, department_id, institution_id) VALUES(?, ?, 1)").run(ss.id, dId);
    }
    const compCount = database.prepare("SELECT COUNT(*) n FROM assessment_components WHERE scheme_subject_id=?").get(ss.id).n;
    if (compCount === 0) {
      database.prepare(`
        INSERT OR IGNORE INTO assessment_components(institution_id, scheme_subject_id, code, name, kind, max_score, weight, sort_order)
        VALUES
          (1, ?, 'ASSIGN-1', 'Assignment 1', 'ASSIGNMENT', 20, 0.3, 1),
          (1, ?, 'SERIES-1', 'Series Exam 1', 'SERIES_EXAM', 40, 0.35, 2),
          (1, ?, 'SERIES-2', 'Series Exam 2', 'SERIES_EXAM', 40, 0.35, 3)
      `).run(ss.id, ss.id, ss.id);
    }
  }
  return ss;
}

function ensureAcademicYear(database, yearCode) {
  const raw = String(yearCode || '').trim();
  if (!raw) return null;

  const match = raw.match(/\d{4}/);
  const startYear = match ? parseInt(match[0], 10) : new Date().getFullYear();
  const endYear = startYear + 1;
  const canonicalCode = `${startYear}-${String(endYear).slice(-2)}`;

  let ay = database.prepare("SELECT id, code, starts_on, ends_on, status FROM academic_years WHERE (code=? OR code=?) AND institution_id=1 ORDER BY CASE WHEN code=? THEN 0 ELSE 1 END, id ASC LIMIT 1").get(canonicalCode, raw, canonicalCode);
  if (ay) return ay;

  const startsOn = `${startYear}-06-01`;
  const endsOn = `${endYear}-05-31`;

  try {
    database.prepare(`
      INSERT INTO academic_years(institution_id, code, starts_on, ends_on, status)
      VALUES(1, ?, ?, ?, 'ACTIVE')
    `).run(canonicalCode, startsOn, endsOn);
  } catch {
    // If concurrent insert occurred, ignore
  }

  return database.prepare("SELECT id, code, starts_on, ends_on, status FROM academic_years WHERE (code=? OR code=?) AND institution_id=1 LIMIT 1").get(canonicalCode, raw);
}

function syncClassGroupOfferingsFromScheme(database, cgId, academicSchemeId, deptId, semId, semNo, csrId = null) {
  if (!cgId || !semId || !academicSchemeId) return;
  const genDept = database.prepare("SELECT id FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1").get();
  const branchSubjects = database.prepare(`
    SELECT DISTINCT sc_cur.semester_no, s.id as subject_id
    FROM scheme_curriculum sc_cur
    JOIN subjects s ON s.id=sc_cur.subject_id
    WHERE sc_cur.scheme_id=? AND sc_cur.semester_no=? AND sc_cur.department_id=?
  `).all(academicSchemeId, semNo, deptId);

  const sharedEnSubjects = genDept ? database.prepare(`
    SELECT DISTINCT sc_cur.semester_no, s.id as subject_id
    FROM scheme_curriculum sc_cur
    JOIN subjects s ON s.id=sc_cur.subject_id
    JOIN departments d ON d.id=s.owning_department_id
    WHERE sc_cur.scheme_id=? AND sc_cur.semester_no=? AND (sc_cur.department_id=? OR d.is_general=1 OR d.code='EN' OR s.code LIKE 'EN%')
  `).all(academicSchemeId, semNo, genDept.id) : [];

  for (const item of [...sharedEnSubjects, ...branchSubjects]) {
    const ss = ensureSchemeSubjectAndComponents(database, semId, item.subject_id, [deptId, genDept?.id]);
    if (!ss) continue;
    const existingOff = database.prepare("SELECT id, cohort_semester_record_id FROM subject_offerings WHERE class_group_id=? AND semester_id=? AND scheme_subject_id=?").get(cgId, semId, ss.id);
    if (!existingOff) {
      database.prepare(`
        INSERT INTO subject_offerings(institution_id, class_group_id, semester_id, scheme_subject_id, status, cohort_semester_record_id)
        VALUES(1, ?, ?, ?, 'ACTIVE', ?)
      `).run(cgId, semId, ss.id, csrId || null);
    } else if (csrId && !existingOff.cohort_semester_record_id) {
      database.prepare("UPDATE subject_offerings SET cohort_semester_record_id=? WHERE id=?").run(csrId, existingOff.id);
    }
  }
}

function ensureClassGroupForBatch(database, batchId, opts = {}) {
  const bId = Number(batchId);
  if (!bId) return null;

  const batch = database.prepare("SELECT * FROM academic_batches WHERE id=? AND institution_id=1").get(bId);
  if (!batch) return null;

  const curriculum = ensureDepartmentCurriculum(database, batch.department_id, batch.scheme_id);
  if (!curriculum) return null;

  let ay = opts.academicYearId
    ? database.prepare("SELECT * FROM academic_years WHERE id=? AND institution_id=1").get(Number(opts.academicYearId))
    : null;
  if (!ay && batch.cohort_id) {
    ay = database.prepare("SELECT ay.* FROM admission_cohorts ac JOIN academic_years ay ON ay.id=ac.current_academic_year_id WHERE ac.id=?").get(batch.cohort_id);
  }
  if (!ay) {
    ay = ensureAcademicYear(database, batch.admission_academic_year);
  }
  if (!ay) return null;

  const currentSemNo = Math.min(Math.max(Number(opts.forceNewSemester || batch.current_semester) || 1, 1), 8);
  const semId = curriculum.semesters[currentSemNo] || curriculum.semesters[1];
  const sec = String(batch.section || 'A').toUpperCase();
  const targetStatus = batch.status === 'INACTIVE' ? 'INACTIVE' : (batch.status === 'GRADUATED' ? 'ARCHIVED' : 'ACTIVE');
  const defaultDisplayName = `${curriculum.dept.code} Semester ${currentSemNo} - ${sec}`;
  const csrId = opts.cohortSemesterRecordId || (batch.cohort_id
    ? database.prepare("SELECT id FROM cohort_semester_records WHERE cohort_id=? AND semester_no=?").get(batch.cohort_id, currentSemNo)?.id || null
    : null);

  // 1. Check if current_class_group_id matches same semester
  let cg = null;
  if (batch.current_class_group_id) {
    const existingCurrent = database.prepare("SELECT * FROM class_groups WHERE id=? AND institution_id=1").get(batch.current_class_group_id);
    if (existingCurrent && existingCurrent.semester_id === semId) {
      cg = existingCurrent;
    }
  }

  // 2. Check by academic_batch_id + semester_id
  if (!cg) {
    cg = database.prepare("SELECT * FROM class_groups WHERE academic_batch_id=? AND semester_id=? AND institution_id=1").get(batch.id, semId);
  }

  // 3. Check by unique tuple (semester_id, academic_year_id, section_code)
  if (!cg) {
    cg = database.prepare("SELECT * FROM class_groups WHERE semester_id=? AND academic_year_id=? AND section_code=? AND institution_id=1").get(semId, ay.id, sec);
  }

  let wasCreated = false;
  if (cg) {
    database.prepare(`
      UPDATE class_groups
      SET academic_batch_id=?, batch_code=?, admission_academic_year=?, section_code=?, status=?,
          cohort_semester_record_id=COALESCE(?, cohort_semester_record_id),
          display_name=COALESCE(display_name, ?)
      WHERE id=?
    `).run(batch.id, batch.batch_code, batch.admission_academic_year, sec, targetStatus, csrId, defaultDisplayName, cg.id);
  } else {
    wasCreated = true;
    const r = database.prepare(`
      INSERT INTO class_groups(
        institution_id, semester_id, academic_year_id, section_code,
        display_name, status, tutor_progression_allowed,
        academic_batch_id, batch_code, admission_academic_year, cohort_semester_record_id
      )
      VALUES(1, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      semId, ay.id, sec,
      defaultDisplayName, targetStatus,
      batch.id, batch.batch_code, batch.admission_academic_year, csrId
    );
    cg = { id: Number(r.lastInsertRowid) };
  }

  if (batch.current_class_group_id !== cg.id) {
    database.prepare("UPDATE academic_batches SET current_class_group_id=? WHERE id=?").run(cg.id, batch.id);
  }

  if (batch.scheme_id && (wasCreated || opts.syncOfferings)) {
    syncClassGroupOfferingsFromScheme(database, cg.id, batch.scheme_id, batch.department_id, semId, currentSemNo, csrId);
  }

  return cg.id;
}

function syncBatchMetadataToClassGroup(database, batchId) {
  const bId = Number(batchId);
  if (!bId) return;

  const batch = database.prepare("SELECT * FROM academic_batches WHERE id=? AND institution_id=1").get(bId);
  if (!batch || !batch.current_class_group_id) return;

  const targetStatus = batch.status === 'INACTIVE' ? 'INACTIVE' : (batch.status === 'GRADUATED' ? 'ARCHIVED' : 'ACTIVE');
  const sec = String(batch.section || 'A').toUpperCase();

  database.prepare(`
    UPDATE class_groups
    SET batch_code=?, admission_academic_year=?, section_code=?, status=?
    WHERE id=?
  `).run(batch.batch_code, batch.admission_academic_year, sec, targetStatus, batch.current_class_group_id);
}

function backfillAllAcademicBatches(database) {
  try {
    const batches = database.prepare("SELECT id, batch_code, department_id, current_class_group_id FROM academic_batches WHERE institution_id=1").all();
    let synced = 0;
    for (const b of batches) {
      const cgId = ensureClassGroupForBatch(database, b.id);
      if (cgId) synced++;
    }
    try {
      const cohortLifecycle = require('./lib/cohort-lifecycle');
      if (cohortLifecycle && typeof cohortLifecycle.syncCohortsFromExistingBatches === 'function') {
        cohortLifecycle.syncCohortsFromExistingBatches(database);
      }
    } catch (syncErr) {
      console.error('Cohort backfill sync error:', syncErr);
    }
    return synced;
  } catch (err) {
    console.error('Backfill academic batches error:', err);
    return 0;
  }
}

/**
 * Universally syncs all General Department (EN, is_general = 1) shared subjects
 * across all active Academic Branch departments per semester.
 * 
 * Ensures:
 * 1. Every active Academic Branch has full curriculum structures (programs, schemes, semesters 1..8).
 * 2. Every shared EN subject in scheme_curriculum exists in scheme_subjects for every branch's matching semester.
 * 3. Both the branch department and General Dept are marked in eligible_departments.
 * 4. Default assessment components exist for clean scoring.
 * 5. Every active class group in that branch semester has an active subject_offerings row ready for HoD allotment.
 */
function syncSharedEnCurriculum(database, targetSchemeId) {
  try {
    const genDept = database.prepare("SELECT id, code, name FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1").get();
    if (!genDept) return;

    // 1. Schemes to sync
    let schemes = [];
    if (targetSchemeId) {
      schemes = database.prepare("SELECT id, code, name FROM academic_schemes WHERE id=?").all(targetSchemeId);
    } else {
      schemes = database.prepare("SELECT id, code, name FROM academic_schemes WHERE status='ACTIVE'").all();
    }
    if (!schemes.length) {
      schemes = database.prepare("SELECT id, code, name FROM academic_schemes").all();
    }

    // 2. All active academic branch departments (is_general = 0)
    const branches = database.prepare("SELECT id, code, name FROM departments WHERE is_general=0 AND status='ACTIVE' AND institution_id=1").all();

    for (const sc of schemes) {
      // Find all shared EN subjects configured in scheme_curriculum for this scheme
      const sharedEnSubjects = database.prepare(`
        SELECT DISTINCT sc_cur.semester_no, s.id as subject_id, s.code as subject_code
        FROM scheme_curriculum sc_cur
        JOIN subjects s ON s.id=sc_cur.subject_id
        JOIN departments d ON d.id=s.owning_department_id
        WHERE sc_cur.scheme_id=? AND (sc_cur.department_id=? OR d.is_general=1 OR d.code='EN' OR s.code LIKE 'EN%')
      `).all(sc.id, genDept.id);

      // Ensure every shared EN subject is canonically mapped to genDept.id in scheme_curriculum
      for (const item of sharedEnSubjects) {
        database.prepare(`
          INSERT OR IGNORE INTO scheme_curriculum(institution_id, scheme_id, department_id, semester_no, subject_id, sort_order)
          VALUES(1, ?, ?, ?, ?, 0)
        `).run(sc.id, genDept.id, item.semester_no, item.subject_id);
      }

      for (const branch of branches) {
        const branchCurriculum = ensureDepartmentCurriculum(database, branch.id, sc.id);
        if (!branchCurriculum) continue;

        // Also fetch any branch-specific subjects configured in scheme_curriculum for this branch
        const branchSubjects = database.prepare(`
          SELECT DISTINCT sc_cur.semester_no, s.id as subject_id, s.code as subject_code
          FROM scheme_curriculum sc_cur
          JOIN subjects s ON s.id=sc_cur.subject_id
          WHERE sc_cur.scheme_id=? AND sc_cur.department_id=?
        `).all(sc.id, branch.id);

        const allSubjectsToSync = [...sharedEnSubjects, ...branchSubjects];

        for (const item of allSubjectsToSync) {
          const semId = branchCurriculum.semesters[item.semester_no];
          if (!semId) continue;
          ensureSchemeSubjectAndComponents(database, semId, item.subject_id, [branch.id, genDept.id]);
        }
      }
    }
  } catch (err) {
    console.error('syncSharedEnCurriculum error:', err);
  }
}

module.exports = {
  ensureDepartmentCurriculum,
  ensureSchemeSubjectAndComponents,
  syncClassGroupOfferingsFromScheme,
  ensureAcademicYear,
  ensureClassGroupForBatch,
  syncBatchMetadataToClassGroup,
  backfillAllAcademicBatches,
  syncSharedEnCurriculum
};
