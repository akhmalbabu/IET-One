-- 009_internal_mark_calculations.sql
-- Theory vs Lab Exact 50-Mark Internal Assessment System

CREATE TABLE IF NOT EXISTS subject_assessment_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL DEFAULT 1,
  subject_offering_id INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK(item_type IN ('ASSIGNMENT', 'SEMINAR', 'CASE_STUDY', 'QUIZ', 'SERIES_EXAM', 'LAB_PRACTICAL', 'LAB_INTERNAL_EXAM', 'OTHER')),
  slot_number INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  max_marks REAL NOT NULL DEFAULT 15.0,
  due_date TEXT,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(subject_offering_id) REFERENCES subject_offerings(id) ON DELETE CASCADE,
  UNIQUE(subject_offering_id, item_type, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_assessment_items_offering ON subject_assessment_items(subject_offering_id);

CREATE TABLE IF NOT EXISTS student_internal_marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL DEFAULT 1,
  record_batch_id INTEGER NOT NULL,
  subject_offering_id INTEGER NOT NULL,
  semester_enrollment_id INTEGER NOT NULL,
  is_lab INTEGER NOT NULL DEFAULT 0,
  -- Theory Breakdown (out of 50)
  assignment_1 REAL DEFAULT NULL,
  assignment_2 REAL DEFAULT NULL,
  series_1 REAL DEFAULT NULL,
  series_2 REAL DEFAULT NULL,
  series_3 REAL DEFAULT NULL,
  regularity_mark REAL DEFAULT NULL,
  final_assignment REAL DEFAULT NULL,
  final_series REAL DEFAULT NULL,
  -- Lab Breakdown (out of 50)
  lab_practical_record_viva REAL DEFAULT NULL,
  lab_internal_exam REAL DEFAULT NULL,
  lab_regularity REAL DEFAULT NULL,
  lab_remarks TEXT,
  -- Total Internal Mark (out of 50)
  total_internal REAL NOT NULL DEFAULT 0,
  updated_by INTEGER,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(record_batch_id) REFERENCES record_batches(id) ON DELETE CASCADE,
  FOREIGN KEY(subject_offering_id) REFERENCES subject_offerings(id) ON DELETE CASCADE,
  FOREIGN KEY(semester_enrollment_id) REFERENCES semester_enrollments(id) ON DELETE CASCADE,
  FOREIGN KEY(updated_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(record_batch_id, semester_enrollment_id)
);

CREATE INDEX IF NOT EXISTS idx_internal_marks_offering ON student_internal_marks(subject_offering_id, semester_enrollment_id);
CREATE INDEX IF NOT EXISTS idx_internal_marks_batch ON student_internal_marks(record_batch_id);
