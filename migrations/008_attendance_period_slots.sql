-- Migration 008: 6-Period College Timetable Tick-Mark Attendance Register
-- Adds start_period (1..6), end_period (1..6), period_slots, and per-student period_mask / attended_hours

-- 1. Attendance Sessions period slot columns
ALTER TABLE attendance_sessions ADD COLUMN start_period INTEGER DEFAULT 1;
ALTER TABLE attendance_sessions ADD COLUMN end_period INTEGER DEFAULT 1;
ALTER TABLE attendance_sessions ADD COLUMN period_slots TEXT;

-- 2. Attendance Entries per-period mask & attended hour count
ALTER TABLE attendance_entries ADD COLUMN period_mask TEXT;
ALTER TABLE attendance_entries ADD COLUMN attended_hours INTEGER DEFAULT 1;

-- 3. Populate existing rows for backwards compatibility
UPDATE attendance_sessions 
SET start_period = CASE WHEN period_no BETWEEN 1 AND 6 THEN period_no ELSE 1 END,
    end_period = CASE WHEN period_no BETWEEN 1 AND 6 THEN period_no ELSE 1 END,
    period_slots = '[' || (CASE WHEN period_no BETWEEN 1 AND 6 THEN period_no ELSE 1 END) || ']'
WHERE start_period IS NULL OR period_slots IS NULL;

UPDATE attendance_entries
SET attended_hours = CASE WHEN status IN ('PRESENT', 'LATE') THEN 1 ELSE 0 END,
    period_mask = CASE WHEN status IN ('PRESENT', 'LATE') THEN '[1]' ELSE '[]' END
WHERE attended_hours IS NULL OR period_mask IS NULL;
