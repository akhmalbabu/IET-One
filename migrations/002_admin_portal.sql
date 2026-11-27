-- Migration 002: Admin Portal Enhancement
-- Master Schemes, Curriculum Mapping, Elective Slots, Minor Baskets, and Principal Appointments

ALTER TABLE departments ADD COLUMN department_type TEXT NOT NULL DEFAULT 'ACADEMIC_BRANCH' CHECK(department_type IN ('ACADEMIC_BRANCH','GENERAL'));
UPDATE departments SET department_type = 'GENERAL' WHERE is_general = 1;

ALTER TABLE subjects ADD COLUMN category TEXT NOT NULL DEFAULT 'PCC';
ALTER TABLE subjects ADD COLUMN lecture_hours REAL NOT NULL DEFAULT 3;
ALTER TABLE subjects ADD COLUMN tutorial_hours REAL NOT NULL DEFAULT 0;
ALTER TABLE subjects ADD COLUMN practical_hours REAL NOT NULL DEFAULT 0;
ALTER TABLE subjects ADD COLUMN internal_max_marks REAL NOT NULL DEFAULT 50;
ALTER TABLE subjects ADD COLUMN end_sem_max_marks REAL NOT NULL DEFAULT 100;
ALTER TABLE subjects ADD COLUMN syllabus_kind TEXT NOT NULL DEFAULT 'THEORY' CHECK(syllabus_kind IN ('THEORY','LAB'));
ALTER TABLE subjects ADD COLUMN syllabus_json TEXT;

CREATE TABLE IF NOT EXISTS academic_schemes (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  total_semesters INTEGER NOT NULL DEFAULT 8 CHECK(total_semesters BETWEEN 1 AND 16),
  max_duration_years INTEGER NOT NULL DEFAULT 6 CHECK(max_duration_years >= 1),
  total_credits REAL NOT NULL DEFAULT 173 CHECK(total_credits >= 0),
  activity_points_regular INTEGER NOT NULL DEFAULT 100 CHECK(activity_points_regular >= 0),
  activity_points_lateral INTEGER NOT NULL DEFAULT 75 CHECK(activity_points_lateral >= 0),
  activity_credits INTEGER NOT NULL DEFAULT 1 CHECK(activity_credits >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

CREATE TABLE IF NOT EXISTS scheme_curriculum (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  semester_no INTEGER NOT NULL CHECK(semester_no BETWEEN 1 AND 8),
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scheme_id, department_id, semester_no, subject_id)
);
CREATE INDEX IF NOT EXISTS scheme_curriculum_lookup_idx ON scheme_curriculum(scheme_id, department_id, semester_no);

CREATE TABLE IF NOT EXISTS elective_slots (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  semester_no INTEGER NOT NULL CHECK(semester_no IN (6, 7, 8)),
  slot_code TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'PEC' CHECK(category IN ('PEC','OEC')),
  lecture_hours REAL NOT NULL DEFAULT 3,
  tutorial_hours REAL NOT NULL DEFAULT 0,
  practical_hours REAL NOT NULL DEFAULT 0,
  credits REAL NOT NULL DEFAULT 3,
  internal_max_marks REAL NOT NULL DEFAULT 50,
  end_sem_max_marks REAL NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scheme_id, department_id, semester_no, slot_code)
);
CREATE INDEX IF NOT EXISTS elective_slots_lookup_idx ON elective_slots(scheme_id, department_id, semester_no);

CREATE TABLE IF NOT EXISTS elective_slot_options (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  elective_slot_id INTEGER NOT NULL REFERENCES elective_slots(id) ON DELETE CASCADE,
  option_letter TEXT NOT NULL CHECK(option_letter IN ('A','B','C','D','E','F')),
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(elective_slot_id, option_letter),
  UNIQUE(elective_slot_id, subject_id)
);
CREATE INDEX IF NOT EXISTS elective_slot_options_slot_idx ON elective_slot_options(elective_slot_id);

CREATE TABLE IF NOT EXISTS minor_baskets (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  scheme_id INTEGER NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  basket_code TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scheme_id, department_id, basket_code)
);
CREATE INDEX IF NOT EXISTS minor_baskets_lookup_idx ON minor_baskets(scheme_id, department_id);

CREATE TABLE IF NOT EXISTS minor_basket_subjects (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  basket_id INTEGER NOT NULL REFERENCES minor_baskets(id) ON DELETE CASCADE,
  slot_kind TEXT NOT NULL CHECK(slot_kind IN ('S4_THEORY','S5_THEORY','S6_THEORY','S7_PROJECT')),
  semester_no INTEGER NOT NULL CHECK(semester_no IN (4, 5, 6, 7)),
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(basket_id, slot_kind),
  UNIQUE(basket_id, subject_id)
);
CREATE INDEX IF NOT EXISTS minor_basket_subjects_basket_idx ON minor_basket_subjects(basket_id);

CREATE TABLE IF NOT EXISTS principal_appointments (
  id INTEGER PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  staff_id INTEGER REFERENCES staff_profiles(id) ON DELETE RESTRICT,
  appointed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  appointed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  relieved_at TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','RELIEVED')),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS principal_appointments_status_idx ON principal_appointments(institution_id, status);
