-- ============================================================================
-- Migration 016: Unify Dynamic Optional B.Tech Minor Programme Schema
-- Consolidates legacy minor_baskets / minor_basket_subjects and minor_tracks /
-- minor_subjects into a single unified, dynamic schema supporting S1-S8 ranges,
-- subject_type IN ('theory', 'lab', 'project'), and 1-6 hour extra sessions.
-- ============================================================================

-- 1. Back up all existing Minor & Unlock Request tables into TEMP tables
CREATE TEMP TABLE tmp_minor_tracks AS SELECT * FROM minor_tracks;
CREATE TEMP TABLE tmp_minor_subjects AS SELECT * FROM minor_subjects;
CREATE TEMP TABLE tmp_minor_enrollments AS SELECT * FROM minor_enrollments;
CREATE TEMP TABLE tmp_minor_semester_results AS SELECT * FROM minor_semester_results;
CREATE TEMP TABLE tmp_minor_attendance_sessions AS SELECT * FROM minor_attendance_sessions;
CREATE TEMP TABLE tmp_minor_attendance_entries AS SELECT * FROM minor_attendance_entries;
CREATE TEMP TABLE tmp_minor_internal_marks AS SELECT * FROM minor_internal_marks;
CREATE TEMP TABLE tmp_minor_submissions AS SELECT * FROM minor_submissions;
CREATE TEMP TABLE tmp_attendance_unlock_requests AS SELECT * FROM attendance_unlock_requests;

CREATE TEMP TABLE tmp_legacy_baskets AS
SELECT mb.id, mb.institution_id, mb.scheme_id, mb.department_id, mb.basket_code, mb.name, mb.created_at
FROM minor_baskets mb;

CREATE TEMP TABLE tmp_legacy_basket_subjects AS
SELECT mbs.id, mbs.basket_id, mbs.slot_kind, mbs.semester_no, mbs.subject_id, mbs.created_at,
       s.code as subject_code, s.title as subject_title, s.category, s.syllabus_kind,
       s.credits, s.syllabus_json
FROM minor_basket_subjects mbs
JOIN subjects s ON s.id = mbs.subject_id;

-- 2. Drop dependent tables in reverse FK dependency order
DROP TABLE IF EXISTS attendance_unlock_requests;
DROP TABLE IF EXISTS minor_submissions;
DROP TABLE IF EXISTS minor_internal_marks;
DROP TABLE IF EXISTS minor_attendance_entries;
DROP TABLE IF EXISTS minor_attendance_sessions;
DROP TABLE IF EXISTS minor_semester_results;
DROP TABLE IF EXISTS minor_enrollments;
DROP TABLE IF EXISTS minor_subjects;
DROP TABLE IF EXISTS minor_tracks;
DROP TABLE IF EXISTS minor_basket_subjects;
DROP TABLE IF EXISTS minor_baskets;

-- 3. Recreate unified, dynamic Minor Programme & Unlock tables
CREATE TABLE minor_tracks (
  id INTEGER PRIMARY KEY,
  offering_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT,
  track_code TEXT NOT NULL,
  title TEXT NOT NULL,
  start_semester INTEGER NOT NULL CHECK (start_semester BETWEEN 1 AND 8),
  end_semester INTEGER NOT NULL CHECK (end_semester BETWEEN 1 AND 8 AND end_semester >= start_semester),
  weekly_max_hours INTEGER NOT NULL DEFAULT 3 CHECK (weekly_max_hours BETWEEN 1 AND 6),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scheme_id, offering_department_id, track_code)
);

CREATE INDEX idx_minor_tracks_offering_dept ON minor_tracks(offering_department_id, is_active);
CREATE INDEX idx_minor_tracks_scheme_dept ON minor_tracks(scheme_id, offering_department_id);

CREATE TABLE minor_subjects (
  id INTEGER PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES minor_tracks(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  catalog_subject_id INTEGER NULL REFERENCES subjects(id) ON DELETE SET NULL,
  subject_code TEXT NOT NULL,
  title TEXT NOT NULL,
  subject_type TEXT NOT NULL DEFAULT 'theory' CHECK (subject_type IN ('theory', 'lab', 'project')),
  credits INTEGER NOT NULL DEFAULT 4 CHECK (credits BETWEEN 1 AND 8),
  syllabus TEXT,
  faculty_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(track_id, semester)
);

CREATE INDEX idx_minor_subjects_faculty ON minor_subjects(faculty_id);
CREATE INDEX idx_minor_subjects_catalog ON minor_subjects(catalog_subject_id);

CREATE TABLE minor_enrollments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE RESTRICT,
  track_id INTEGER NOT NULL REFERENCES minor_tracks(id) ON DELETE RESTRICT,
  cohort_academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
  current_minor_semester INTEGER NOT NULL CHECK (current_minor_semester BETWEEN 1 AND 8),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped_failed', 'completed', 'withdrawn')),
  stopped_at_semester INTEGER NULL CHECK (stopped_at_semester BETWEEN 1 AND 8),
  enrolled_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX idx_minor_enrollments_unique_student ON minor_enrollments(student_id)
  WHERE status IN ('active', 'completed', 'stopped_failed');
CREATE INDEX idx_minor_enrollments_track ON minor_enrollments(track_id, current_minor_semester, status);

CREATE TABLE minor_semester_results (
  id INTEGER PRIMARY KEY,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  exam_status TEXT NOT NULL DEFAULT 'pending' CHECK (exam_status IN ('pending', 'passed', 'failed')),
  remarks TEXT,
  updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(enrollment_id, semester)
);

CREATE TABLE minor_attendance_sessions (
  id INTEGER PRIMARY KEY,
  minor_subject_id INTEGER NOT NULL REFERENCES minor_subjects(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  iso_week_key TEXT NOT NULL,
  hours_count INTEGER NOT NULL CHECK (hours_count BETWEEN 1 AND 6),
  slot_label TEXT,
  topic TEXT,
  recorded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_minor_att_subject_week ON minor_attendance_sessions(minor_subject_id, iso_week_key);

CREATE TABLE minor_attendance_entries (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES minor_attendance_sessions(id) ON DELETE CASCADE,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  present INTEGER NOT NULL CHECK (present IN (0, 1)),
  UNIQUE(session_id, enrollment_id)
);

CREATE INDEX idx_minor_att_entries_enrollment ON minor_attendance_entries(enrollment_id, present);

CREATE TABLE minor_internal_marks (
  id INTEGER PRIMARY KEY,
  minor_subject_id INTEGER NOT NULL REFERENCES minor_subjects(id) ON DELETE CASCADE,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  a1 REAL DEFAULT 0,
  a2 REAL DEFAULT 0,
  a3 REAL DEFAULT 0,
  s1 REAL DEFAULT 0,
  s2 REAL DEFAULT 0,
  s3 REAL DEFAULT 0,
  practical_score REAL DEFAULT 0,
  internal_exam_score REAL DEFAULT 0,
  regularity_score REAL DEFAULT 0,
  total_internal REAL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(minor_subject_id, enrollment_id)
);

CREATE TABLE minor_submissions (
  id INTEGER PRIMARY KEY,
  minor_subject_id INTEGER NOT NULL REFERENCES minor_subjects(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL DEFAULT 'combined' CHECK (record_type IN ('attendance', 'marks', 'combined')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted_to_offering_hod', 'returned', 'final_locked')),
  submitted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by_hod_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  submitted_at TEXT,
  reviewed_at TEXT,
  UNIQUE(minor_subject_id, record_type)
);

CREATE TABLE attendance_unlock_requests (
  id INTEGER PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('regular', 'minor')),
  request_type TEXT NOT NULL CHECK (request_type IN ('edit_session', 'backdated_entry')),
  offering_id INTEGER REFERENCES subject_offerings(id) ON DELETE CASCADE,
  minor_subject_id INTEGER REFERENCES minor_subjects(id) ON DELETE CASCADE,
  session_id INTEGER,
  target_date TEXT NOT NULL,
  target_start_hour INTEGER CHECK (target_start_hour IS NULL OR target_start_hour BETWEEN 1 AND 6),
  target_end_hour INTEGER CHECK (target_end_hour IS NULL OR target_end_hour BETWEEN 1 AND 6),
  target_hours_count INTEGER CHECK (target_hours_count IS NULL OR target_hours_count BETWEEN 1 AND 6),
  requested_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approver_role TEXT NOT NULL CHECK (approver_role IN ('hod', 'principal')),
  approver_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'consumed', 'expired', 'cancelled')) DEFAULT 'pending',
  reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  approved_at TEXT,
  expires_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_aur_status ON attendance_unlock_requests(status);
CREATE INDEX idx_aur_approver ON attendance_unlock_requests(approver_role, approver_department_id, status);
CREATE INDEX idx_aur_requester ON attendance_unlock_requests(requested_by_user_id, status);
CREATE INDEX idx_aur_session ON attendance_unlock_requests(scope, session_id, status);

CREATE UNIQUE INDEX idx_aur_unique_active_session
ON attendance_unlock_requests(scope, session_id)
WHERE session_id IS NOT NULL AND status IN ('pending', 'approved');

CREATE UNIQUE INDEX idx_aur_unique_active_regular_backdated
ON attendance_unlock_requests(scope, offering_id, target_date, target_start_hour)
WHERE request_type='backdated_entry' AND scope='regular' AND status IN ('pending', 'approved');

CREATE UNIQUE INDEX idx_aur_unique_active_minor_backdated
ON attendance_unlock_requests(scope, minor_subject_id, target_date)
WHERE request_type='backdated_entry' AND scope='minor' AND status IN ('pending', 'approved');

-- 4. Restore existing rows cleanly
INSERT INTO minor_tracks (
  id, offering_department_id, scheme_id, track_code, title,
  start_semester, end_semester, weekly_max_hours, is_active, created_at, updated_at
)
SELECT
  t.id,
  t.offering_department_id,
  COALESCE(
    (SELECT sc.id FROM academic_schemes sc WHERE sc.id = t.scheme_id),
    (SELECT sc.id FROM academic_schemes sc ORDER BY sc.id ASC LIMIT 1)
  ),
  t.track_code,
  t.title,
  t.start_semester,
  t.end_semester,
  t.weekly_max_hours,
  t.is_active,
  t.created_at,
  t.created_at
FROM tmp_minor_tracks t
WHERE EXISTS (SELECT 1 FROM departments d WHERE d.id = t.offering_department_id)
  AND EXISTS (SELECT 1 FROM academic_schemes);

INSERT INTO minor_subjects (
  id, track_id, semester, catalog_subject_id, subject_code, title,
  subject_type, credits, syllabus, faculty_id, created_at, updated_at
)
SELECT
  ms.id,
  ms.track_id,
  ms.semester,
  (SELECT s.id FROM subjects s WHERE UPPER(s.code) = UPPER(ms.subject_code) LIMIT 1),
  ms.subject_code,
  ms.title,
  ms.subject_type,
  CASE WHEN ms.credits < 1 THEN 1 WHEN ms.credits > 8 THEN 8 ELSE ms.credits END,
  ms.syllabus,
  ms.faculty_id,
  ms.created_at,
  ms.created_at
FROM tmp_minor_subjects ms
WHERE EXISTS (SELECT 1 FROM minor_tracks mt WHERE mt.id = ms.track_id);

INSERT INTO minor_enrollments (
  id, student_id, track_id, cohort_academic_year_id, current_minor_semester,
  status, stopped_at_semester, enrolled_by_user_id, created_at, updated_at
)
SELECT
  me.id,
  sp.id,
  me.track_id,
  me.cohort_academic_year_id,
  me.current_minor_semester,
  me.status,
  me.stopped_at_semester,
  me.enrolled_by_user_id,
  me.created_at,
  me.updated_at
FROM tmp_minor_enrollments me
JOIN student_profiles sp ON (sp.id = me.student_id OR sp.user_id = me.student_id)
WHERE EXISTS (SELECT 1 FROM minor_tracks mt WHERE mt.id = me.track_id);

INSERT INTO minor_semester_results (
  id, enrollment_id, semester, exam_status, remarks, updated_by_user_id, updated_at
)
SELECT
  r.id, r.enrollment_id, r.semester, r.exam_status, r.remarks, r.updated_by_user_id, r.updated_at
FROM tmp_minor_semester_results r
WHERE EXISTS (SELECT 1 FROM minor_enrollments me WHERE me.id = r.enrollment_id);

INSERT INTO minor_attendance_sessions (
  id, minor_subject_id, session_date, iso_week_key, hours_count, slot_label, topic, recorded_by_user_id, created_at
)
SELECT
  s.id, s.minor_subject_id, s.session_date, s.iso_week_key, s.hours_count, s.slot_label, s.topic, s.recorded_by_user_id, s.created_at
FROM tmp_minor_attendance_sessions s
WHERE EXISTS (SELECT 1 FROM minor_subjects ms WHERE ms.id = s.minor_subject_id);

INSERT INTO minor_attendance_entries (id, session_id, enrollment_id, student_id, present)
SELECT
  e.id, e.session_id, e.enrollment_id, me.student_id, e.present
FROM tmp_minor_attendance_entries e
JOIN minor_enrollments me ON me.id = e.enrollment_id
WHERE EXISTS (SELECT 1 FROM minor_attendance_sessions s WHERE s.id = e.session_id);

INSERT INTO minor_internal_marks (
  id, minor_subject_id, enrollment_id, student_id, a1, a2, a3, s1, s2, s3,
  practical_score, internal_exam_score, regularity_score, total_internal, updated_at
)
SELECT
  m.id, m.minor_subject_id, m.enrollment_id, me.student_id, m.a1, m.a2, m.a3, m.s1, m.s2, m.s3,
  m.practical_score, m.internal_exam_score, m.regularity_score, m.total_internal, m.updated_at
FROM tmp_minor_internal_marks m
JOIN minor_enrollments me ON me.id = m.enrollment_id
WHERE EXISTS (SELECT 1 FROM minor_subjects ms WHERE ms.id = m.minor_subject_id);

INSERT INTO minor_submissions (
  id, minor_subject_id, record_type, status, submitted_by_user_id, reviewed_by_hod_id,
  review_note, submitted_at, reviewed_at
)
SELECT
  sub.id, sub.minor_subject_id, sub.record_type, sub.status, sub.submitted_by_user_id, sub.reviewed_by_hod_id,
  sub.review_note, sub.submitted_at, sub.reviewed_at
FROM tmp_minor_submissions sub
WHERE EXISTS (SELECT 1 FROM minor_subjects ms WHERE ms.id = sub.minor_subject_id);

INSERT INTO attendance_unlock_requests (
  id, scope, request_type, offering_id, minor_subject_id, session_id, target_date,
  target_start_hour, target_end_hour, target_hours_count, requested_by_user_id,
  approver_role, approver_department_id, reason, status, reviewed_by_user_id,
  review_note, approved_at, expires_at, consumed_at, created_at, updated_at
)
SELECT
  aur.id, aur.scope, aur.request_type, aur.offering_id, aur.minor_subject_id, aur.session_id, aur.target_date,
  aur.target_start_hour, aur.target_end_hour, aur.target_hours_count, aur.requested_by_user_id,
  aur.approver_role, aur.approver_department_id, aur.reason, aur.status, aur.reviewed_by_user_id,
  aur.review_note, aur.approved_at, aur.expires_at, aur.consumed_at, aur.created_at, aur.updated_at
FROM tmp_attendance_unlock_requests aur;

-- 5. Migrate legacy minor_baskets & minor_basket_subjects into unified minor_tracks & minor_subjects
INSERT OR IGNORE INTO minor_tracks (
  offering_department_id, scheme_id, track_code, title,
  start_semester, end_semester, weekly_max_hours, is_active, created_at, updated_at
)
SELECT
  lb.department_id,
  lb.scheme_id,
  UPPER(TRIM(lb.basket_code)),
  TRIM(lb.name),
  COALESCE((SELECT MIN(lbs.semester_no) FROM tmp_legacy_basket_subjects lbs WHERE lbs.basket_id = lb.id), 4),
  CASE
    WHEN (SELECT MAX(lbs.semester_no) FROM tmp_legacy_basket_subjects lbs WHERE lbs.basket_id = lb.id) IS NULL THEN 7
    ELSE (SELECT MAX(lbs.semester_no) FROM tmp_legacy_basket_subjects lbs WHERE lbs.basket_id = lb.id)
  END,
  3,
  1,
  lb.created_at,
  lb.created_at
FROM tmp_legacy_baskets lb
WHERE EXISTS (SELECT 1 FROM departments d WHERE d.id = lb.department_id)
  AND EXISTS (SELECT 1 FROM academic_schemes sc WHERE sc.id = lb.scheme_id);

INSERT OR IGNORE INTO minor_subjects (
  track_id, semester, catalog_subject_id, subject_code, title,
  subject_type, credits, syllabus, faculty_id, created_at, updated_at
)
SELECT
  mt.id,
  lbs.semester_no,
  lbs.subject_id,
  UPPER(TRIM(lbs.subject_code)),
  TRIM(lbs.subject_title),
  CASE
    WHEN UPPER(COALESCE(lbs.category, '')) IN ('PROJ', 'PROJECT')
      OR UPPER(COALESCE(lbs.slot_kind, '')) LIKE '%PROJECT%'
      OR LOWER(lbs.subject_title) LIKE '%project%' THEN 'project'
    WHEN UPPER(COALESCE(lbs.syllabus_kind, '')) = 'LAB' THEN 'lab'
    ELSE 'theory'
  END,
  CASE
    WHEN CAST(ROUND(COALESCE(lbs.credits, 4)) AS INTEGER) < 1 THEN 1
    WHEN CAST(ROUND(COALESCE(lbs.credits, 4)) AS INTEGER) > 8 THEN 8
    ELSE CAST(ROUND(COALESCE(lbs.credits, 4)) AS INTEGER)
  END,
  lbs.syllabus_json,
  NULL,
  lbs.created_at,
  lbs.created_at
FROM tmp_legacy_basket_subjects lbs
JOIN tmp_legacy_baskets lb ON lb.id = lbs.basket_id
JOIN minor_tracks mt
  ON mt.scheme_id = lb.scheme_id
 AND mt.offering_department_id = lb.department_id
 AND mt.track_code = UPPER(TRIM(lb.basket_code));

-- 6. Clean up TEMP tables
DROP TABLE IF EXISTS tmp_legacy_basket_subjects;
DROP TABLE IF EXISTS tmp_legacy_baskets;
DROP TABLE IF EXISTS tmp_attendance_unlock_requests;
DROP TABLE IF EXISTS tmp_minor_submissions;
DROP TABLE IF EXISTS tmp_minor_internal_marks;
DROP TABLE IF EXISTS tmp_minor_attendance_entries;
DROP TABLE IF EXISTS tmp_minor_attendance_sessions;
DROP TABLE IF EXISTS tmp_minor_semester_results;
DROP TABLE IF EXISTS tmp_minor_enrollments;
DROP TABLE IF EXISTS tmp_minor_subjects;
DROP TABLE IF EXISTS tmp_minor_tracks;
