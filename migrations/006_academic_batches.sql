-- Migration 006: Department-Based First-Year Academic Year Generation & Batch Lifecycle
-- Admin generates S1 admission cohorts for Academic Branches; Semester upgradation is driven by Class Tutor under HoD approval

CREATE TABLE IF NOT EXISTS academic_batches (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  admission_academic_year TEXT NOT NULL,
  batch_code TEXT NOT NULL,
  batch_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  starting_semester INTEGER NOT NULL DEFAULT 1 CHECK(starting_semester = 1),
  current_semester INTEGER NOT NULL DEFAULT 1 CHECK(current_semester BETWEEN 1 AND 8),
  current_class_group_id INTEGER,
  start_date TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'GRADUATED', 'INACTIVE')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scheme_id, department_id, admission_academic_year, section),
  UNIQUE(institution_id, batch_code)
);

CREATE INDEX IF NOT EXISTS academic_batches_dept_idx ON academic_batches(department_id, status);
CREATE INDEX IF NOT EXISTS academic_batches_scheme_idx ON academic_batches(scheme_id);

ALTER TABLE class_groups ADD COLUMN academic_batch_id INTEGER REFERENCES academic_batches(id) ON DELETE SET NULL;
ALTER TABLE class_groups ADD COLUMN batch_code TEXT;
ALTER TABLE class_groups ADD COLUMN admission_academic_year TEXT;
