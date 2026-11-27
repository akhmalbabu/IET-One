-- Migration 005: Faculty Portal Enhancements
-- Adds topic_covered to attendance_sessions and return_reason to record_batches

ALTER TABLE attendance_sessions ADD COLUMN topic_covered TEXT;
ALTER TABLE record_batches ADD COLUMN return_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_att_sess_topic ON attendance_sessions(class_group_id, session_date);
CREATE INDEX IF NOT EXISTS idx_rb_return_reason ON record_batches(status, return_reason);
