-- Migration 004: HoD Portal Enhancements
-- Progression permission toggle on class_groups, staff designation, and performance indexes

ALTER TABLE class_groups ADD COLUMN tutor_progression_allowed INTEGER NOT NULL DEFAULT 0 CHECK(tutor_progression_allowed IN (0,1));
ALTER TABLE staff_profiles ADD COLUMN designation TEXT NOT NULL DEFAULT 'Assistant Professor';

CREATE INDEX IF NOT EXISTS idx_cg_progression ON class_groups(tutor_progression_allowed);
CREATE INDEX IF NOT EXISTS idx_staff_designation ON staff_profiles(designation);
CREATE INDEX IF NOT EXISTS idx_so_class_status ON subject_offerings(class_group_id, status);
CREATE INDEX IF NOT EXISTS idx_fa_staff_active ON faculty_assignments(staff_id, ends_on);
CREATE INDEX IF NOT EXISTS idx_cpi_pkg_hod_status ON class_package_items(package_id, hod_status);
