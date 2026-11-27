-- Migration 012: Dynamic Optional B.Tech Minor Programme Module (100% Separate & Dynamic)
-- Enforces zero coupling with regular 6-period timetable, zero regular progression interference

CREATE TABLE IF NOT EXISTS minor_tracks (
  id INTEGER PRIMARY KEY,
  offering_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES schemes(id) ON DELETE RESTRICT,
  track_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  start_semester INTEGER NOT NULL CHECK (start_semester BETWEEN 1 AND 8),
  end_semester INTEGER NOT NULL CHECK (end_semester BETWEEN 1 AND 8 AND end_semester >= start_semester),
  weekly_max_hours INTEGER NOT NULL DEFAULT 3 CHECK (weekly_max_hours BETWEEN 1 AND 6),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_minor_tracks_offering_dept ON minor_tracks(offering_department_id, is_active);

CREATE TABLE IF NOT EXISTS minor_subjects (
  id INTEGER PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES minor_tracks(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  subject_code TEXT NOT NULL,
  title TEXT NOT NULL,
  subject_type TEXT NOT NULL DEFAULT 'theory' CHECK (subject_type IN ('theory', 'lab')),
  credits INTEGER NOT NULL DEFAULT 4,
  syllabus TEXT,
  faculty_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(track_id, semester)
);

CREATE INDEX IF NOT EXISTS idx_minor_subjects_faculty ON minor_subjects(faculty_id);

CREATE TABLE IF NOT EXISTS minor_enrollments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL,
  track_id INTEGER NOT NULL REFERENCES minor_tracks(id) ON DELETE RESTRICT,
  cohort_academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
  current_minor_semester INTEGER NOT NULL CHECK (current_minor_semester BETWEEN 1 AND 8),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped_failed', 'completed', 'withdrawn')),
  stopped_at_semester INTEGER NULL CHECK (stopped_at_semester BETWEEN 1 AND 8),
  enrolled_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id)
);

CREATE INDEX IF NOT EXISTS idx_minor_enrollments_track ON minor_enrollments(track_id, current_minor_semester, status);

CREATE TABLE IF NOT EXISTS minor_semester_results (
  id INTEGER PRIMARY KEY,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  exam_status TEXT NOT NULL DEFAULT 'pending' CHECK (exam_status IN ('pending', 'passed', 'failed')),
  remarks TEXT,
  updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(enrollment_id, semester)
);

CREATE TABLE IF NOT EXISTS minor_attendance_sessions (
  id INTEGER PRIMARY KEY,
  minor_subject_id INTEGER NOT NULL REFERENCES minor_subjects(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  iso_week_key TEXT NOT NULL,
  hours_count INTEGER NOT NULL CHECK (hours_count BETWEEN 1 AND 3),
  slot_label TEXT,
  topic TEXT,
  recorded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_minor_att_subject_week ON minor_attendance_sessions(minor_subject_id, iso_week_key);

CREATE TABLE IF NOT EXISTS minor_attendance_entries (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES minor_attendance_sessions(id) ON DELETE CASCADE,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL,
  present INTEGER NOT NULL CHECK (present IN (0, 1)),
  UNIQUE(session_id, enrollment_id)
);

CREATE INDEX IF NOT EXISTS idx_minor_att_entries_enrollment ON minor_attendance_entries(enrollment_id, present);

CREATE TABLE IF NOT EXISTS minor_internal_marks (
  id INTEGER PRIMARY KEY,
  minor_subject_id INTEGER NOT NULL REFERENCES minor_subjects(id) ON DELETE CASCADE,
  enrollment_id INTEGER NOT NULL REFERENCES minor_enrollments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL,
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

CREATE TABLE IF NOT EXISTS minor_submissions (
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
