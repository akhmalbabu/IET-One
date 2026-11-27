-- 011_service_subjects_and_staff_requests.sql
-- Cross-Department Service Subjects and HoD-to-HoD Staff Allotment Requests

-- 1. Servicing Department Column on Subject Offerings
ALTER TABLE subject_offerings ADD COLUMN servicing_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL;

-- 2. Staff Allotment Requests Table
CREATE TABLE IF NOT EXISTS staff_allotment_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offering_id INTEGER NOT NULL REFERENCES subject_offerings(id) ON DELETE CASCADE,
  requesting_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  requesting_hod_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  servicing_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'allocated', 'declined', 'cancelled', 'replacement_requested')),
  request_note TEXT,
  response_note TEXT,
  allocated_faculty_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  responded_by_hod_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at TEXT
);

-- 3. Indexes for fast retrieval by requesting / servicing department
CREATE INDEX IF NOT EXISTS idx_staff_req_servicing ON staff_allotment_requests(servicing_department_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_req_requesting ON staff_allotment_requests(requesting_department_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_req_offering ON staff_allotment_requests(offering_id);

-- 4. Partial unique index: at most ONE active ('pending' or 'replacement_requested') request per offering_id at a time
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_staff_request ON staff_allotment_requests(offering_id) WHERE status IN ('pending', 'replacement_requested');
