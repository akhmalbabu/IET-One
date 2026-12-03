-- 010_supporting_departments_and_hod_charge.sql
-- Interdisciplinary / Combined Departments and HoD-in-Charge Architecture

-- 1. Supporting / Parent Departments Join Table
CREATE TABLE IF NOT EXISTS department_supporting_departments (
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  supporting_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (department_id, supporting_department_id),
  CHECK (department_id <> supporting_department_id)
);

CREATE INDEX IF NOT EXISTS idx_dept_supporting_dept ON department_supporting_departments(supporting_department_id);

-- 2. Add hod_user_id to departments table
ALTER TABLE departments ADD COLUMN hod_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- 3. Backfill active HoD user IDs into departments
UPDATE departments 
SET hod_user_id = (
  SELECT sp.user_id 
  FROM department_head_appointments dha 
  JOIN staff_profiles sp ON sp.id = dha.staff_id 
  WHERE dha.department_id = departments.id 
    AND dha.ends_on IS NULL 
  ORDER BY dha.id DESC 
  LIMIT 1
)
WHERE hod_user_id IS NULL;

-- 4. Partial unique index: one active HoD charge per user across the institution
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_hod_user ON departments(hod_user_id) WHERE hod_user_id IS NOT NULL;
