CREATE TABLE IF NOT EXISTS institutions (
 id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata', status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE'))
);
CREATE TABLE IF NOT EXISTS departments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
 code TEXT NOT NULL, name TEXT NOT NULL, is_general INTEGER NOT NULL DEFAULT 0 CHECK(is_general IN (0,1)), status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
 UNIQUE(institution_id,code), UNIQUE(id,institution_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_general_department_per_institution ON departments(institution_id) WHERE is_general=1;
CREATE TABLE IF NOT EXISTS programs (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
 department_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, credential TEXT NOT NULL, duration_semesters INTEGER NOT NULL CHECK(duration_semesters>0), status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT, UNIQUE(department_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS academic_years (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, code TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
 CHECK(ends_on>starts_on), UNIQUE(institution_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS schemes (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, program_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
 FOREIGN KEY(program_id,institution_id) REFERENCES programs(id,institution_id) ON DELETE RESTRICT, UNIQUE(program_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS scheme_versions (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, scheme_id INTEGER NOT NULL, version_code TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('DRAFT','PUBLISHED','RETIRED')), published_at TEXT,
 FOREIGN KEY(scheme_id,institution_id) REFERENCES schemes(id,institution_id) ON DELETE RESTRICT, UNIQUE(scheme_id,version_code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS semesters (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, scheme_version_id INTEGER NOT NULL, semester_no INTEGER NOT NULL CHECK(semester_no BETWEEN 1 AND 16), year_level INTEGER NOT NULL CHECK(year_level>0), name TEXT NOT NULL,
 FOREIGN KEY(scheme_version_id,institution_id) REFERENCES scheme_versions(id,institution_id) ON DELETE RESTRICT, UNIQUE(scheme_version_id,semester_no), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS subjects (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, owning_department_id INTEGER NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL, credits REAL NOT NULL DEFAULT 0 CHECK(credits>=0), status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(owning_department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT, UNIQUE(owning_department_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS scheme_subjects (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, semester_id INTEGER NOT NULL, subject_id INTEGER NOT NULL, is_required INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(semester_id,institution_id) REFERENCES semesters(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(subject_id,institution_id) REFERENCES subjects(id,institution_id) ON DELETE RESTRICT,
 UNIQUE(semester_id,subject_id), UNIQUE(id,semester_id), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS eligible_departments (
 scheme_subject_id INTEGER NOT NULL, department_id INTEGER NOT NULL, institution_id INTEGER NOT NULL,
 FOREIGN KEY(scheme_subject_id,institution_id) REFERENCES scheme_subjects(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT,
 PRIMARY KEY(scheme_subject_id,department_id)
);
CREATE TABLE IF NOT EXISTS assessment_components (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, scheme_subject_id INTEGER NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('ASSIGNMENT','SERIES_EXAM','OTHER')),
 name TEXT NOT NULL, max_score REAL NOT NULL CHECK(max_score>0), weight REAL NOT NULL CHECK(weight>=0), sort_order INTEGER NOT NULL DEFAULT 0, required INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(scheme_subject_id,institution_id) REFERENCES scheme_subjects(id,institution_id) ON DELETE RESTRICT, UNIQUE(scheme_subject_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS admission_categories (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, code TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE', UNIQUE(institution_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS intakes (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, program_id INTEGER NOT NULL, scheme_version_id INTEGER NOT NULL, category_id INTEGER NOT NULL, academic_year_id INTEGER NOT NULL, code TEXT NOT NULL, admission_open INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(program_id,institution_id) REFERENCES programs(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(scheme_version_id,institution_id) REFERENCES scheme_versions(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(category_id,institution_id) REFERENCES admission_categories(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(academic_year_id,institution_id) REFERENCES academic_years(id,institution_id) ON DELETE RESTRICT, UNIQUE(institution_id,code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUSPENDED','DISABLED')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS user_identifiers (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, user_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('USERNAME','EMAIL','EMPLOYEE_NO','REGISTER_NO')),
 value_normalized TEXT NOT NULL, FOREIGN KEY(user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(institution_id,kind,value_normalized)
);
CREATE INDEX IF NOT EXISTS user_identifiers_user_idx ON user_identifiers(user_id);
CREATE TABLE IF NOT EXISTS roles (code TEXT PRIMARY KEY, name TEXT NOT NULL, scope_kind TEXT NOT NULL CHECK(scope_kind IN ('INSTITUTION','DEPARTMENT','CLASS','SELF')));
CREATE TABLE IF NOT EXISTS permissions (code TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS role_permissions (role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT, permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE RESTRICT, PRIMARY KEY(role_code,permission_code));
CREATE TABLE IF NOT EXISTS user_roles (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT,
 department_id INTEGER, class_group_id INTEGER, granted_by INTEGER, starts_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, ends_at TEXT, revoked_at TEXT,
 FOREIGN KEY(user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(granted_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT,
 CHECK(ends_at IS NULL OR ends_at>starts_at)
);
CREATE INDEX IF NOT EXISTS user_roles_scope_idx ON user_roles(institution_id,department_id,class_group_id,role_code);
CREATE TABLE IF NOT EXISTS staff_profiles (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, user_id INTEGER NOT NULL, employee_no TEXT NOT NULL, legal_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(institution_id,user_id), UNIQUE(institution_id,employee_no), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS student_profiles (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, user_id INTEGER NOT NULL, register_number TEXT NOT NULL, legal_name TEXT NOT NULL, preferred_name TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(institution_id,user_id), UNIQUE(institution_id,register_number), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS staff_department_memberships (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, department_id INTEGER NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT, CHECK(ends_on IS NULL OR ends_on>=starts_on)
);
CREATE TABLE IF NOT EXISTS student_program_enrollments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, student_id INTEGER NOT NULL, intake_id INTEGER NOT NULL, program_id INTEGER NOT NULL, scheme_version_id INTEGER NOT NULL, admitted_on TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(student_id,institution_id) REFERENCES student_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(intake_id,institution_id) REFERENCES intakes(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(program_id,institution_id) REFERENCES programs(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(scheme_version_id,institution_id) REFERENCES scheme_versions(id,institution_id) ON DELETE RESTRICT, UNIQUE(id,institution_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_program_enrollment ON student_program_enrollments(student_id) WHERE status='ACTIVE';
CREATE TABLE IF NOT EXISTS class_groups (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, semester_id INTEGER NOT NULL, academic_year_id INTEGER NOT NULL, section_code TEXT NOT NULL, display_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(semester_id,institution_id) REFERENCES semesters(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(academic_year_id,institution_id) REFERENCES academic_years(id,institution_id) ON DELETE RESTRICT,
 UNIQUE(semester_id,academic_year_id,section_code), UNIQUE(id,semester_id), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS semester_enrollments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, program_enrollment_id INTEGER NOT NULL, semester_id INTEGER NOT NULL, academic_year_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL,
 attempt_no INTEGER NOT NULL DEFAULT 1 CHECK(attempt_no>0), status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('PLANNED','ACTIVE','COMPLETED','REPEAT','WITHDRAWN','INCOMPLETE')),
 started_on TEXT NOT NULL, completed_on TEXT, FOREIGN KEY(program_enrollment_id,institution_id) REFERENCES student_program_enrollments(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(class_group_id,semester_id) REFERENCES class_groups(id,semester_id) ON DELETE RESTRICT,
 FOREIGN KEY(academic_year_id,institution_id) REFERENCES academic_years(id,institution_id) ON DELETE RESTRICT,
 UNIQUE(program_enrollment_id,semester_id,attempt_no), UNIQUE(id,class_group_id), UNIQUE(id,institution_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_semester_per_program ON semester_enrollments(program_enrollment_id) WHERE status='ACTIVE';
CREATE INDEX IF NOT EXISTS semester_enrollments_group_idx ON semester_enrollments(class_group_id,status);
CREATE TABLE IF NOT EXISTS subject_offerings (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, semester_id INTEGER NOT NULL, scheme_subject_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE',
 FOREIGN KEY(class_group_id,semester_id) REFERENCES class_groups(id,semester_id) ON DELETE RESTRICT,
 FOREIGN KEY(scheme_subject_id,semester_id) REFERENCES scheme_subjects(id,semester_id) ON DELETE RESTRICT,
 UNIQUE(class_group_id,scheme_subject_id), UNIQUE(id,class_group_id), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS department_head_appointments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, department_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT, appointed_by INTEGER,
 FOREIGN KEY(department_id,institution_id) REFERENCES departments(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(appointed_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, CHECK(ends_on IS NULL OR ends_on>=starts_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_department_head ON department_head_appointments(department_id) WHERE ends_on IS NULL;
CREATE TABLE IF NOT EXISTS class_tutor_assignments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT, assigned_by INTEGER,
 FOREIGN KEY(class_group_id,institution_id) REFERENCES class_groups(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(assigned_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, CHECK(ends_on IS NULL OR ends_on>=starts_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_tutor_per_class ON class_tutor_assignments(class_group_id) WHERE ends_on IS NULL;
CREATE TABLE IF NOT EXISTS faculty_assignments (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, subject_offering_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT, assigned_by INTEGER, is_lead INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(subject_offering_id,institution_id) REFERENCES subject_offerings(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(assigned_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(subject_offering_id,staff_id,starts_on), CHECK(ends_on IS NULL OR ends_on>=starts_on)
);
CREATE INDEX IF NOT EXISTS faculty_assignments_staff_idx ON faculty_assignments(staff_id,ends_on);
CREATE TABLE IF NOT EXISTS attendance_policy_versions (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, version_code TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('DRAFT','PUBLISHED','RETIRED')), max_daily_instruction_minutes INTEGER NOT NULL DEFAULT 360 CHECK(max_daily_instruction_minutes>0), published_at TEXT, UNIQUE(institution_id,version_code), UNIQUE(id,institution_id)
);
CREATE TABLE IF NOT EXISTS attendance_policy_rules (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, policy_version_id INTEGER NOT NULL, category_code TEXT NOT NULL,
 numerator_weight REAL NOT NULL DEFAULT 0 CHECK(numerator_weight>=0), denominator_weight REAL NOT NULL DEFAULT 0 CHECK(denominator_weight>=0), requires_approval INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(policy_version_id,institution_id) REFERENCES attendance_policy_versions(id,institution_id) ON DELETE RESTRICT, UNIQUE(policy_version_id,category_code)
);
CREATE TABLE IF NOT EXISTS record_batches (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, subject_offering_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL,
 record_kind TEXT NOT NULL CHECK(record_kind IN ('ATTENDANCE','MARKS')), revision_no INTEGER NOT NULL CHECK(revision_no>0),
 status TEXT NOT NULL CHECK(status IN ('DRAFT','SUBMITTED_TO_TUTOR','RETURNED_TO_FACULTY','ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE','RETURNED_BY_HOD','APPROVED')),
 created_by_staff_id INTEGER NOT NULL, submitted_at TEXT, supersedes_batch_id INTEGER REFERENCES record_batches(id) ON DELETE RESTRICT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(subject_offering_id,class_group_id) REFERENCES subject_offerings(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by_staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 UNIQUE(subject_offering_id,record_kind,revision_no), UNIQUE(id,class_group_id)
);
CREATE INDEX IF NOT EXISTS record_batches_queue_idx ON record_batches(status,submitted_at);
CREATE TABLE IF NOT EXISTS attendance_sessions (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, record_batch_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL,
 session_date TEXT NOT NULL, period_no INTEGER NOT NULL CHECK(period_no>0), duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 1 AND 360), session_status TEXT NOT NULL DEFAULT 'HELD' CHECK(session_status IN ('HELD','CANCELLED')),
 FOREIGN KEY(record_batch_id,class_group_id) REFERENCES record_batches(id,class_group_id) ON DELETE RESTRICT, UNIQUE(record_batch_id,session_date,period_no), UNIQUE(id,class_group_id)
);
CREATE INDEX IF NOT EXISTS attendance_sessions_day_idx ON attendance_sessions(class_group_id,session_date);
CREATE TABLE IF NOT EXISTS attendance_entries (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, session_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, semester_enrollment_id INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('PRESENT','ABSENT','LATE','EXCUSED')), note TEXT, updated_by INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(session_id,class_group_id) REFERENCES attendance_sessions(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(semester_enrollment_id,class_group_id) REFERENCES semester_enrollments(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(updated_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(session_id,semester_enrollment_id)
);
CREATE TABLE IF NOT EXISTS additional_activity_sessions (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, activity_code TEXT NOT NULL DEFAULT 'UNION_WORK_HOUR', activity_name TEXT NOT NULL,
 session_date TEXT NOT NULL, duration_minutes INTEGER NOT NULL CHECK(duration_minutes>0), status TEXT NOT NULL CHECK(status IN ('DRAFT','SUBMITTED','APPROVED','RETURNED')),
 created_by_staff_id INTEGER NOT NULL, approved_by INTEGER, approved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(class_group_id,institution_id) REFERENCES class_groups(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by_staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(approved_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(id,class_group_id)
);
CREATE TABLE IF NOT EXISTS additional_activity_attendance (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, activity_session_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, semester_enrollment_id INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('PRESENT','ABSENT','EXCUSED')), updated_by INTEGER NOT NULL,
 FOREIGN KEY(activity_session_id,class_group_id) REFERENCES additional_activity_sessions(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(semester_enrollment_id,class_group_id) REFERENCES semester_enrollments(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(updated_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(activity_session_id,semester_enrollment_id)
);
CREATE TABLE IF NOT EXISTS mark_entries (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, record_batch_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, semester_enrollment_id INTEGER NOT NULL,
 assessment_component_id INTEGER NOT NULL, score REAL NOT NULL CHECK(score>=0), entered_by INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(record_batch_id,class_group_id) REFERENCES record_batches(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(semester_enrollment_id,class_group_id) REFERENCES semester_enrollments(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(assessment_component_id,institution_id) REFERENCES assessment_components(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(entered_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(record_batch_id,semester_enrollment_id,assessment_component_id)
);
CREATE TABLE IF NOT EXISTS class_packages (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, revision_no INTEGER NOT NULL CHECK(revision_no>0),
 status TEXT NOT NULL CHECK(status IN ('DRAFT','SUBMITTED_TO_HOD','PARTIALLY_APPROVED','RETURNED','APPROVED')),
 submitted_by_staff_id INTEGER NOT NULL, submitted_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(class_group_id,institution_id) REFERENCES class_groups(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(submitted_by_staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT, UNIQUE(class_group_id,revision_no), UNIQUE(id,class_group_id)
);
CREATE TABLE IF NOT EXISTS class_package_items (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, package_id INTEGER NOT NULL, class_group_id INTEGER NOT NULL, record_batch_id INTEGER NOT NULL,
 hod_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(hod_status IN ('PENDING','APPROVED','RETURNED')), reviewer_user_id INTEGER, review_note TEXT, decided_at TEXT,
 FOREIGN KEY(package_id,class_group_id) REFERENCES class_packages(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(record_batch_id,class_group_id) REFERENCES record_batches(id,class_group_id) ON DELETE RESTRICT,
 FOREIGN KEY(reviewer_user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT, UNIQUE(package_id,record_batch_id)
);
CREATE TABLE IF NOT EXISTS progression_requests (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, program_enrollment_id INTEGER NOT NULL, from_semester_enrollment_id INTEGER NOT NULL,
 target_semester_id INTEGER NOT NULL, target_class_group_id INTEGER, requested_by_staff_id INTEGER NOT NULL, reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','RETURNED','DENIED','CANCELLED')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TEXT, decided_by INTEGER,
 FOREIGN KEY(program_enrollment_id,institution_id) REFERENCES student_program_enrollments(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(from_semester_enrollment_id,institution_id) REFERENCES semester_enrollments(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(target_semester_id,institution_id) REFERENCES semesters(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(target_class_group_id,institution_id) REFERENCES class_groups(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(requested_by_staff_id,institution_id) REFERENCES staff_profiles(id,institution_id) ON DELETE RESTRICT,
 FOREIGN KEY(decided_by,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS audit_events (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, actor_user_id INTEGER, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER,
 reason TEXT, request_id TEXT, before_json TEXT, after_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(actor_user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_events(entity_type,entity_id,created_at);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY, institution_id INTEGER NOT NULL, recipient_user_id INTEGER NOT NULL, event_code TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, related_id INTEGER, read_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(recipient_user_id,institution_id) REFERENCES users(id,institution_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS notification_inbox_idx ON notifications(recipient_user_id,read_at,created_at);
CREATE TABLE IF NOT EXISTS web_sessions (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, csrf_token TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at TEXT NOT NULL, revoked_at TEXT, last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
