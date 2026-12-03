-- 015: Cohort-Based Independent Lifecycle Architecture
-- Supports Day-1 multi-year onboarding, staggered Odd/Even progression per cohort,
-- strict 1 Odd + 1 Even cap per academic year, annual S1/S3 admission gates,
-- independent S8 graduation, and immutable historical semester archives.

ALTER TABLE academic_years ADD COLUMN is_current INTEGER NOT NULL DEFAULT 0 CHECK(is_current IN (0, 1));
ALTER TABLE academic_years ADD COLUMN admission_window_open INTEGER NOT NULL DEFAULT 1 CHECK(admission_window_open IN (0, 1));
ALTER TABLE academic_years ADD COLUMN s1_admission_closed_at TEXT;
ALTER TABLE academic_years ADD COLUMN s3_lateral_closed_at TEXT;
ALTER TABLE academic_schemes ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0, 1));

CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  institution_id INTEGER NOT NULL DEFAULT 1 REFERENCES institutions(id) ON DELETE CASCADE,
  initial_onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK(initial_onboarding_completed IN (0, 1)),
  completed_at TEXT,
  completed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO app_settings (id, institution_id, initial_onboarding_completed)
SELECT 1, id, 0 FROM institutions WHERE id = 1;

CREATE TABLE IF NOT EXISTS admission_cohorts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL DEFAULT 1 REFERENCES institutions(id) ON DELETE CASCADE,
  cohort_code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  admission_year INTEGER NOT NULL,
  expected_graduation_year INTEGER NOT NULL,
  entry_academic_year_id INTEGER NOT NULL REFERENCES academic_years(id),
  current_academic_year_id INTEGER NOT NULL REFERENCES academic_years(id),
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id),
  initial_semester INTEGER NOT NULL DEFAULT 1 CHECK(initial_semester BETWEEN 1 AND 8),
  current_semester INTEGER NOT NULL DEFAULT 1 CHECK(current_semester BETWEEN 1 AND 8),
  admission_window_open INTEGER NOT NULL DEFAULT 1 CHECK(admission_window_open IN (0, 1)),
  s1_admission_closed_at TEXT,
  s3_lateral_closed_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'graduated', 'archived')),
  graduated_at TEXT,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_admission_cohorts_ay_status ON admission_cohorts(current_academic_year_id, status);
CREATE INDEX IF NOT EXISTS idx_admission_cohorts_scheme ON admission_cohorts(scheme_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_s1_cohort_per_ay ON admission_cohorts(entry_academic_year_id) WHERE initial_semester = 1 AND status != 'archived';

CREATE TABLE IF NOT EXISTS cohort_semester_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL DEFAULT 1 REFERENCES institutions(id) ON DELETE CASCADE,
  cohort_id INTEGER NOT NULL REFERENCES admission_cohorts(id) ON DELETE CASCADE,
  semester_no INTEGER NOT NULL CHECK(semester_no BETWEEN 1 AND 8),
  academic_year_id INTEGER NOT NULL REFERENCES academic_years(id),
  term_type TEXT NOT NULL CHECK(term_type IN ('ODD', 'EVEN')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'locked_archived')),
  started_on TEXT,
  closed_at TEXT,
  closed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(cohort_id, semester_no),
  UNIQUE(cohort_id, academic_year_id, term_type)
);

CREATE INDEX IF NOT EXISTS idx_csr_cohort_status ON cohort_semester_records(cohort_id, status);
CREATE INDEX IF NOT EXISTS idx_csr_ay_sem ON cohort_semester_records(academic_year_id, semester_no);

CREATE TABLE IF NOT EXISTS student_status_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL DEFAULT 1 REFERENCES institutions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  from_cohort_id INTEGER REFERENCES admission_cohorts(id) ON DELETE SET NULL,
  to_cohort_id INTEGER REFERENCES admission_cohorts(id) ON DELETE SET NULL,
  from_semester_no INTEGER,
  to_semester_no INTEGER,
  event_type TEXT NOT NULL CHECK(event_type IN ('YEAR_BACK', 'DISCONTINUED', 'RE_ADMISSION', 'GRADUATED', 'LATERAL_ENTRY')),
  reason TEXT NOT NULL,
  actor_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sse_student ON student_status_events(student_id, created_at);

ALTER TABLE schemes ADD COLUMN academic_scheme_id INTEGER REFERENCES academic_schemes(id) ON DELETE SET NULL;
ALTER TABLE academic_batches ADD COLUMN cohort_id INTEGER REFERENCES admission_cohorts(id) ON DELETE SET NULL;
ALTER TABLE academic_batches ADD COLUMN graduated_at TEXT;

ALTER TABLE student_profiles ADD COLUMN cohort_id INTEGER REFERENCES admission_cohorts(id) ON DELETE SET NULL;
ALTER TABLE student_profiles ADD COLUMN entry_type TEXT NOT NULL DEFAULT 'regular' CHECK(entry_type IN ('regular', 'lateral', 'readmitted'));
ALTER TABLE student_profiles ADD COLUMN academic_status TEXT NOT NULL DEFAULT 'active' CHECK(academic_status IN ('active', 'year_back', 'discontinued', 'graduated'));
ALTER TABLE student_profiles ADD COLUMN admission_cohort_year TEXT;

ALTER TABLE class_groups ADD COLUMN cohort_semester_record_id INTEGER REFERENCES cohort_semester_records(id) ON DELETE SET NULL;
ALTER TABLE subject_offerings ADD COLUMN cohort_semester_record_id INTEGER REFERENCES cohort_semester_records(id) ON DELETE SET NULL;

-- Ensure one current active Academic Year is flagged
UPDATE academic_years
SET is_current = 1
WHERE id = (
  SELECT id FROM academic_years
  WHERE institution_id = 1 AND status = 'ACTIVE'
  ORDER BY CASE WHEN code = '2026-27' THEN 0 ELSE 1 END, code DESC, id ASC
  LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM academic_years WHERE institution_id = 1 AND is_current = 1);

-- Link existing per-program schemes to matching Master Academic Schemes
UPDATE schemes
SET academic_scheme_id = COALESCE(
  (SELECT id FROM academic_schemes WHERE institution_id = 1 AND (schemes.code = academic_schemes.code OR schemes.name LIKE '%' || academic_schemes.code || '%') LIMIT 1),
  (SELECT id FROM academic_schemes WHERE institution_id = 1 ORDER BY id ASC LIMIT 1)
)
WHERE academic_scheme_id IS NULL;

-- Backfill existing lateral-entry and graduated students
UPDATE student_profiles
SET entry_type = 'lateral'
WHERE id IN (
  SELECT spe.student_id
  FROM student_program_enrollments spe
  JOIN intakes i ON i.id = spe.intake_id
  JOIN admission_categories ac ON ac.id = i.category_id
  WHERE ac.code = 'LATERAL'
);

UPDATE student_profiles
SET academic_status = 'graduated'
WHERE UPPER(status) = 'GRADUATED';
