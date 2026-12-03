-- ============================================================================
-- Migration 013: Monthly Rolling Attendance Lock & Unlock Requests
-- Supports both Regular 6-Period Timetable and Minor Extra-Hours Attendance
-- ============================================================================

CREATE TABLE IF NOT EXISTS attendance_unlock_requests (
  id INTEGER PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('regular', 'minor')),
  request_type TEXT NOT NULL CHECK (request_type IN ('edit_session', 'backdated_entry')),
  offering_id INTEGER REFERENCES subject_offerings(id) ON DELETE CASCADE,
  minor_subject_id INTEGER REFERENCES minor_subjects(id) ON DELETE CASCADE,
  session_id INTEGER,
  target_date TEXT NOT NULL,
  target_start_hour INTEGER CHECK (target_start_hour IS NULL OR target_start_hour BETWEEN 1 AND 6),
  target_end_hour INTEGER CHECK (target_end_hour IS NULL OR target_end_hour BETWEEN 1 AND 6),
  target_hours_count INTEGER CHECK (target_hours_count IS NULL OR target_hours_count BETWEEN 1 AND 3),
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

CREATE INDEX IF NOT EXISTS idx_aur_status ON attendance_unlock_requests(status);
CREATE INDEX IF NOT EXISTS idx_aur_approver ON attendance_unlock_requests(approver_role, approver_department_id, status);
CREATE INDEX IF NOT EXISTS idx_aur_requester ON attendance_unlock_requests(requested_by_user_id, status);
CREATE INDEX IF NOT EXISTS idx_aur_session ON attendance_unlock_requests(scope, session_id, status);

-- Partial unique indexes ensuring at most one active (pending or approved) request per target
CREATE UNIQUE INDEX IF NOT EXISTS idx_aur_unique_active_session 
ON attendance_unlock_requests(scope, session_id) 
WHERE session_id IS NOT NULL AND status IN ('pending', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS idx_aur_unique_active_regular_backdated 
ON attendance_unlock_requests(scope, offering_id, target_date, target_start_hour) 
WHERE request_type='backdated_entry' AND scope='regular' AND status IN ('pending', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS idx_aur_unique_active_minor_backdated 
ON attendance_unlock_requests(scope, minor_subject_id, target_date) 
WHERE request_type='backdated_entry' AND scope='minor' AND status IN ('pending', 'approved');
