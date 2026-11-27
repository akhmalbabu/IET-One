-- Migration 003: Principal Portal Enhancements
-- HOD Assignment History, Notes, One-time Password Requirement, and Indexes

ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE department_head_appointments ADD COLUMN notes TEXT;

-- Create hod_assignments view over department_head_appointments for convenient querying
CREATE VIEW IF NOT EXISTS hod_assignments AS
  SELECT dha.id,
         dha.institution_id,
         dha.department_id,
         dha.staff_id,
         dha.starts_on,
         dha.ends_on,
         dha.appointed_by,
         dha.notes,
         CASE WHEN dha.ends_on IS NULL THEN 1 ELSE 0 END AS is_active
  FROM department_head_appointments dha;

CREATE INDEX IF NOT EXISTS idx_dha_department_active ON department_head_appointments(department_id, ends_on);
CREATE INDEX IF NOT EXISTS idx_dha_staff ON department_head_appointments(staff_id);
CREATE INDEX IF NOT EXISTS idx_cta_staff_active ON class_tutor_assignments(staff_id, ends_on);
