const fs = require('node:fs');
const path = require('node:path');

// Safely load .env if present
try {
  if (typeof process.loadEnvFile === 'function') {
    const envPath = path.resolve(__dirname, '.env');
    if (fs.existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
} catch {
  // Ignore
}

const express = require('express');
const crypto = require('node:crypto');
const { db } = require('./db');
const { encryptField, decryptField, hashLookup, passwordHash, passwordOk, hashToken, DEFAULT_DEV_SECRET, DEFAULT_ACCOUNT_PASSWORD } = require('./crypto-utils');
const attachAdminPortal = require('./admin-portal');
const attachPrincipalPortal = require('./principal-portal');
const attachHodPortal = require('./hod-portal');
const attachFacultyPortal = require('./faculty-portal');
const attachStudentPortal = require('./student-portal');
const attachMinorPortal = require('./minor-portal');
const attachAttendanceUnlockPortal = require('./attendance-unlock-portal');
const attachPrintPortal = require('./print-portal');

const app = express();
const port = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET || DEFAULT_DEV_SECRET;
const sameSitePolicy = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();

function isSecureConnection(req) {
  const host = (req.hostname || req.headers.host || '').split(':')[0].toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || req.ip === '127.0.0.1' || req.ip === '::1';
  if (isLocal) return false;
  return isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https');
}

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  if (isSecureConnection(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'self';"
  );
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: isProd ? '1h' : 0 }));
const q = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const now = () => new Date().toISOString();
const audit = (userId, action, type, id, reason = '', before = null, after = null) => run('INSERT INTO audit_events(institution_id,actor_user_id,action,entity_type,entity_id,reason,before_json,after_json) VALUES(1,?,?,?,?,?,?,?)', userId, action, type, id, reason, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
const notify = (userId, code, title, body, relatedId = null) => run('INSERT INTO notifications(institution_id,recipient_user_id,event_code,title,body,related_id) VALUES(1,?,?,?,?,?)', userId, code, title, body, relatedId);
function tokenHash(t) { return hashToken(t); }
function cookie(req, name) { const raw = req.headers.cookie || ''; for (const part of raw.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return decodeURIComponent(v.join('=')); } return null; }
const attempts = new Map();
function auth(req, res, next) {
  const token = cookie(req, 'iet_sid'); if (!token) return res.status(401).json({ error: 'Sign in required.' });
  const s = q(`SELECT ws.id session_id,ws.csrf_token,ws.expires_at,u.id,u.institution_id,u.display_name,u.status,u.must_change_password
    FROM web_sessions ws JOIN users u ON u.id=ws.user_id WHERE ws.token_hash=? AND ws.revoked_at IS NULL`, tokenHash(token));
  if (!s || s.status !== 'ACTIVE' || s.expires_at < now()) { if (s) run('UPDATE web_sessions SET revoked_at=? WHERE id=?', now(), s.session_id); res.clearCookie('iet_sid', { httpOnly: true, sameSite: sameSitePolicy, secure: isSecureConnection(req), path: '/' }); return res.status(401).json({ error: 'Session expired. Sign in again.' }); }
  const staff = staffId(s.id);
  const homeDept = staff ? q("SELECT department_id FROM staff_department_memberships WHERE staff_id=? AND status='ACTIVE' LIMIT 1", staff)?.department_id : null;
  const hodDept = roleDept(s.id);
  req.user = { id: s.id, institutionId: s.institution_id, name: s.display_name, must_change_password: s.must_change_password, sessionId: s.session_id, csrf: s.csrf_token, homeDepartmentId: homeDept || null, hodDepartmentId: hodDept || null, roles: all(`SELECT role_code,department_id,class_group_id FROM user_roles WHERE user_id=? AND revoked_at IS NULL AND starts_at<=? AND (ends_at IS NULL OR ends_at>?)
    ORDER BY CASE role_code
      WHEN 'INSTITUTION_ADMIN' THEN 1
      WHEN 'PRINCIPAL' THEN 2
      WHEN 'DEPARTMENT_HEAD' THEN 3
      WHEN 'CLASS_TUTOR' THEN 4
      WHEN 'FACULTY' THEN 5
      WHEN 'STUDENT' THEN 6
      ELSE 7
    END ASC`, s.id, now(), now()) };
  run('UPDATE web_sessions SET last_seen_at=? WHERE id=?', now(), s.session_id); next();
}
function csrf(req, res, next) { if (req.get('x-csrf-token') !== req.user.csrf) return res.status(403).json({ error: 'Request verification failed. Refresh and retry.' }); next(); }
function requireRole(role) {
  return (req, res, next) => {
    if (req.user.roles.some(x => x.role_code === role)) return next();
    if (role === 'CLASS_TUTOR') {
      const staff = staffId(req.user.id);
      const tutorClass = staff && q("SELECT class_group_id FROM class_tutor_assignments WHERE staff_id=? AND ends_on IS NULL ORDER BY id DESC LIMIT 1", staff);
      if (tutorClass) return next();
    }
    if (role === 'FACULTY') {
      if (req.user.roles.some(x => x.role_code === 'CLASS_TUTOR')) return next();
      const staff = staffId(req.user.id);
      if (staff) return next();
    }
    return res.status(403).json({ error: 'You do not have permission for this action.' });
  };
}
function staffId(userId) { return q('SELECT id FROM staff_profiles WHERE user_id=? AND status=\'ACTIVE\'', userId)?.id; }
function roleDept(userId, role = 'DEPARTMENT_HEAD') {
  if (role === 'DEPARTMENT_HEAD') {
    const dept = q("SELECT id as department_id FROM departments WHERE hod_user_id=? AND status='ACTIVE' LIMIT 1", userId);
    if (dept?.department_id) return dept.department_id;
  }
  return reqRole(userId, role)?.department_id;
}
function reqRole(userId, role) {
  if (role === 'DEPARTMENT_HEAD') {
    const dept = q("SELECT id as department_id FROM departments WHERE hod_user_id=? AND status='ACTIVE' LIMIT 1", userId);
    if (dept?.department_id) return dept;
  }
  const staff = staffId(userId);
  if (role === 'DEPARTMENT_HEAD' && staff) {
    const appt = q("SELECT department_id FROM department_head_appointments WHERE staff_id=? AND ends_on IS NULL ORDER BY id DESC LIMIT 1", staff);
    if (appt?.department_id) return appt;
  }
  if (role === 'CLASS_TUTOR' && staff) {
    const appt = q("SELECT class_group_id FROM class_tutor_assignments WHERE staff_id=? AND ends_on IS NULL ORDER BY id DESC LIMIT 1", staff);
    if (appt?.class_group_id) return appt;
  }
  return q("SELECT department_id,class_group_id FROM user_roles WHERE user_id=? AND role_code=? AND revoked_at IS NULL AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?) LIMIT 1", userId, role, now(), now());
}
function err(res, error, status = 400) { return res.status(status).json({ error }); }
function safeInt(v) { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; }
function validDate(v) { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v; }
function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
const loginLimiter = new Map();
app.get('/api/health', (req, res) => { try { q('SELECT 1 AS ok'); res.json({ status: 'ok', database: 'connected' }); } catch { res.status(503).json({ status: 'degraded', database: 'unavailable' }); } });
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));
app.get(/^\/(?:login|portal(?:\/.*)?)$/, (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));
app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase(); const password = String(req.body?.password || '');
  if (!username || !password || username.length > 240 || password.length > 200) return err(res, 'Enter your username and password.', 400);
  const ip = req.ip || 'unknown'; const key = `${ip}:${username}`; const windowMs = 15 * 60 * 1000; let state = loginLimiter.get(key) || { count: 0, at: Date.now() }; if (Date.now() - state.at > windowMs) state = { count: 0, at: Date.now() };
  if (state.count >= 12) return err(res, 'Too many sign-in attempts. Try again later.', 429);
  const blind = hashLookup(username);
  const row = q(`SELECT u.id,u.institution_id,u.password_hash,u.status FROM user_identifiers i JOIN users u ON u.id=i.user_id
   WHERE i.institution_id=1 AND (
     (i.kind IN ('USERNAME','EMPLOYEE_NO','REGISTER_NO') AND i.value_normalized=?)
     OR (i.kind='EMAIL' AND (i.blind_hash=? OR i.value_normalized=?))
   ) LIMIT 1`, username, blind, username);
  if (!row || row.status !== 'ACTIVE' || !passwordOk(password, row.password_hash)) { state.count++; loginLimiter.set(key, state); return err(res, 'Invalid username or password.', 401); }
  loginLimiter.delete(key); const raw = crypto.randomBytes(32).toString('base64url'); const csrfToken = crypto.randomBytes(24).toString('base64url'); const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  run('INSERT INTO web_sessions(user_id,token_hash,csrf_token,expires_at) VALUES(?,?,?,?)', row.id, tokenHash(raw), csrfToken, expires);
  res.cookie('iet_sid', raw, { httpOnly: true, sameSite: sameSitePolicy, secure: isSecureConnection(req), path: '/', maxAge: 8 * 60 * 60 * 1000 }); res.json({ ok: true });
});
app.post('/api/auth/logout', auth, csrf, (req, res) => { run('UPDATE web_sessions SET revoked_at=? WHERE id=?', now(), req.user.sessionId); res.clearCookie('iet_sid', { httpOnly: true, sameSite: sameSitePolicy, secure: isSecureConnection(req), path: '/' }); res.json({ ok: true }); });
app.get(['/api/me', '/api/auth/me'], auth, (req, res) => res.json({ user: { id: req.user.id, name: req.user.name, roles: req.user.roles, must_change_password: req.user.must_change_password }, csrfToken: req.user.csrf }));
app.post('/api/auth/password', auth, csrf, (req, res) => {
  const old = String(req.body?.currentPassword || ''), next = String(req.body?.newPassword || ''); if (next.length < 12 || next.length > 200) return err(res, 'New password must be at least 12 characters.');
  const row = q('SELECT password_hash FROM users WHERE id=?', req.user.id); if (!passwordOk(old, row.password_hash)) return err(res, 'Current password is incorrect.', 401);
  const nextHash = passwordHash(next); run('UPDATE users SET password_hash=?,must_change_password=0,updated_at=? WHERE id=?', nextHash, now(), req.user.id);
  run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND id<>?', now(), req.user.id, req.user.sessionId); audit(req.user.id, 'PASSWORD_CHANGED', 'user', req.user.id); res.json({ ok: true });
});
function getWorkspace(user) {
  const codes = user.roles.map(x => x.role_code); const workspace = { user: { id: user.id, name: user.name, roles: user.roles }, stats: {}, departments: [], offerings: [], batches: [], packages: [], students: [], records: [], components: [], notifications: all('SELECT id,event_code,title,body,read_at,created_at FROM notifications WHERE recipient_user_id=? ORDER BY id DESC LIMIT 10', user.id) };
  workspace.stats.students = q('SELECT COUNT(*) n FROM student_profiles WHERE institution_id=1 AND status=\'ACTIVE\'').n;
  workspace.stats.departments = q('SELECT COUNT(*) n FROM departments WHERE institution_id=1 AND status=\'ACTIVE\'').n;
  workspace.stats.pending = q('SELECT COUNT(*) n FROM record_batches WHERE status IN (\'SUBMITTED_TO_TUTOR\',\'IN_HOD_PACKAGE\')').n;
  if (codes.includes('INSTITUTION_ADMIN')) {
    const allDepts = all('SELECT id,code,name,is_general,department_type,status,hod_user_id FROM departments WHERE institution_id=1 ORDER BY is_general DESC, name');
    const supportingLinks = all('SELECT dsd.department_id, dsd.supporting_department_id, d.code, d.name FROM department_supporting_departments dsd JOIN departments d ON d.id=dsd.supporting_department_id');
    for (const d of allDepts) {
      d.supporting_departments = supportingLinks.filter(x => x.department_id === d.id).map(x => ({ id: x.supporting_department_id, code: x.code, name: x.name }));
      d.supporting_department_ids = d.supporting_departments.map(x => x.id);
    }
    workspace.departments = allDepts;
    workspace.subjects = all('SELECT s.id,s.code,s.title,s.credits,s.status,s.category,s.lecture_hours,s.tutorial_hours,s.practical_hours,s.internal_max_marks,s.end_sem_max_marks,s.syllabus_kind,s.syllabus_json,d.name department,d.code department_code FROM subjects s JOIN departments d ON d.id=s.owning_department_id WHERE s.institution_id=1 ORDER BY s.code');
    workspace.users = all(`SELECT u.id,u.display_name,u.status,group_concat(ur.role_code, ' · ') roles FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id AND ur.revoked_at IS NULL WHERE u.institution_id=1 GROUP BY u.id ORDER BY u.display_name`);
    workspace.audit = all('SELECT a.action,a.entity_type,a.entity_id,a.reason,a.created_at,u.display_name actor_name FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.institution_id=1 ORDER BY a.id DESC LIMIT 30');
    workspace.programs = all('SELECT p.id,p.code,p.name,p.credential,p.duration_semesters,p.department_id,d.name department_name,p.status FROM programs p JOIN departments d ON d.id=p.department_id WHERE p.institution_id=1 ORDER BY p.name');
    workspace.schemes = all('SELECT sc.id,sc.program_id,sc.code,sc.name,p.code program_code,p.name program_name FROM schemes sc JOIN programs p ON p.id=sc.program_id WHERE sc.institution_id=1 ORDER BY p.code,sc.code');
    workspace.schemeVersions = all('SELECT sv.id,sv.scheme_id,sv.version_code,sv.status,sc.code scheme_code,sc.program_id,p.code program_code FROM scheme_versions sv JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id WHERE sv.institution_id=1 ORDER BY sc.code,sv.id DESC');
    workspace.semesters = all('SELECT sem.id,sem.scheme_version_id,sem.semester_no,sem.year_level,sem.name,sv.version_code,sv.status version_status,sc.code scheme_code,sc.program_id,p.code program_code FROM semesters sem JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id WHERE sem.institution_id=1 ORDER BY p.code,sc.code,sv.id,sem.semester_no');
    workspace.academicYears = all('SELECT id,code,starts_on,ends_on,status FROM academic_years WHERE institution_id=1 ORDER BY starts_on DESC');
    workspace.admissionCategories = all('SELECT id,code,name,status FROM admission_categories WHERE institution_id=1 ORDER BY name');
    workspace.intakes = all('SELECT i.id,i.code,i.admission_open,i.status,p.code program_code,sv.version_code,ac.name category,ay.code academic_year FROM intakes i JOIN programs p ON p.id=i.program_id JOIN scheme_versions sv ON sv.id=i.scheme_version_id JOIN admission_categories ac ON ac.id=i.category_id JOIN academic_years ay ON ay.id=i.academic_year_id WHERE i.institution_id=1 ORDER BY i.id DESC');
    workspace.adminClassGroups = all("SELECT cg.id,cg.display_name,cg.section_code,sem.semester_no,ay.code academic_year,p.code program_code,COUNT(se.id) student_count FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id JOIN academic_years ay ON ay.id=cg.academic_year_id LEFT JOIN semester_enrollments se ON se.class_group_id=cg.id AND se.status='ACTIVE' WHERE cg.institution_id=1 GROUP BY cg.id ORDER BY p.code,sem.semester_no,cg.section_code");
    workspace.adminSchemeSubjects = all('SELECT ss.id,ss.semester_id,sem.semester_no,s.code subject_code,s.title subject_title,sv.version_code,sv.status version_status,sc.code scheme_code,COUNT(ac.id) component_count FROM scheme_subjects ss JOIN semesters sem ON sem.id=ss.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN subjects s ON s.id=ss.subject_id LEFT JOIN assessment_components ac ON ac.scheme_subject_id=ss.id WHERE ss.institution_id=1 GROUP BY ss.id ORDER BY sc.code,sv.version_code,sem.semester_no,s.code');
    workspace.adminStudents = all(`SELECT sp.id,sp.register_number,sp.legal_name,sp.status,p.code program_code,sem.semester_no,cg.display_name class_name FROM student_profiles sp LEFT JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE' LEFT JOIN programs p ON p.id=spe.program_id LEFT JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE' LEFT JOIN semesters sem ON sem.id=se.semester_id LEFT JOIN class_groups cg ON cg.id=se.class_group_id WHERE sp.institution_id=1 ORDER BY sp.register_number`);

    const activeSchemesCount = q("SELECT COUNT(*) n FROM academic_schemes WHERE status='ACTIVE'").n;
    const academicBranchesCount = q("SELECT COUNT(*) n FROM departments WHERE department_type='ACADEMIC_BRANCH' AND status='ACTIVE'").n;
    const generalDept = q("SELECT id, code, name, is_general, department_type, status FROM departments WHERE is_general=1 LIMIT 1");
    const activePrincipal = q(`SELECT pa.id, pa.user_id, pa.staff_id, u.display_name name, ui.value_normalized username,
      (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) email,
      pa.appointed_at, pa.status, u.status user_status, st.employee_no, decrypt(pa.notes) notes
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
      LEFT JOIN staff_profiles st ON st.id=pa.staff_id
      WHERE pa.status='ACTIVE' LIMIT 1`);
    const totalStaffCount = q("SELECT COUNT(*) n FROM staff_profiles WHERE status='ACTIVE'").n;
    const totalStudentsCount = q("SELECT COUNT(*) n FROM student_profiles WHERE status='ACTIVE'").n;
    const recentAuditCount = q("SELECT COUNT(*) n FROM audit_events").n;
    const mappedCurriculumCount = q("SELECT COUNT(*) n FROM scheme_curriculum").n;

    workspace.adminOverview = {
      kpis: {
        activeSchemes: activeSchemesCount,
        academicBranches: academicBranchesCount,
        generalDept: generalDept ? { id: generalDept.id, code: generalDept.code, name: generalDept.name } : null,
        activePrincipal: activePrincipal ? { name: activePrincipal.name, username: activePrincipal.username, appointedAt: activePrincipal.appointed_at } : null,
        totalStaff: totalStaffCount,
        totalStudents: totalStudentsCount,
        recentAuditCount: recentAuditCount
      },
      readiness: {
        activeScheme: activeSchemesCount > 0,
        departmentsReady: academicBranchesCount > 0 && !!generalDept && generalDept.status === 'ACTIVE',
        curriculumMapped: mappedCurriculumCount > 0,
        principalAppointed: !!activePrincipal,
        allReady: activeSchemesCount > 0 && academicBranchesCount > 0 && !!generalDept && generalDept.status === 'ACTIVE' && mappedCurriculumCount > 0 && !!activePrincipal
      },
      latestAudit: all(`SELECT a.id, a.action, a.entity_type, a.entity_id, a.reason, a.created_at,
        u.display_name actor_name,
        (SELECT role_code FROM user_roles WHERE user_id=a.actor_user_id AND revoked_at IS NULL LIMIT 1) actor_role
        FROM audit_events a
        LEFT JOIN users u ON u.id=a.actor_user_id
        ORDER BY a.id DESC LIMIT 5`)
    };

    workspace.academicSchemes = all(`SELECT sc.*,
      (SELECT COUNT(DISTINCT subject_id) FROM scheme_curriculum WHERE scheme_id=sc.id) mapped_subjects_count
      FROM academic_schemes sc ORDER BY sc.code`);
    workspace.principalActive = activePrincipal || null;
    workspace.principalHistory = all(`SELECT pa.id, pa.user_id, u.display_name name, ui.value_normalized username,
      st.employee_no, pa.appointed_at, pa.relieved_at, pa.status, decrypt(pa.notes) notes
      FROM principal_appointments pa
      JOIN users u ON u.id=pa.user_id
      LEFT JOIN user_identifiers ui ON ui.user_id=u.id AND ui.kind='USERNAME'
      LEFT JOIN staff_profiles st ON st.id=pa.staff_id
      ORDER BY pa.id DESC`);
    workspace.generalDept = generalDept || null;
    workspace.allAccounts = all(`SELECT u.id, u.display_name, u.status, u.created_at,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='USERNAME' LIMIT 1) username,
      (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL' LIMIT 1) email,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='EMPLOYEE_NO' LIMIT 1) employee_no,
      (SELECT value_normalized FROM user_identifiers WHERE user_id=u.id AND kind='REGISTER_NO' LIMIT 1) register_number,
      (SELECT group_concat(role_code, ', ') FROM user_roles WHERE user_id=u.id AND revoked_at IS NULL) roles,
      (SELECT d.name FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id JOIN staff_profiles sp ON sp.id=sdm.staff_id WHERE sp.user_id=u.id AND sdm.status='ACTIVE' LIMIT 1) department_name
      FROM users u WHERE u.institution_id=1 ORDER BY u.id DESC`);
  }
  if (codes.includes('PRINCIPAL')) {
    workspace.departments = all(`SELECT d.id,d.code,d.name,COUNT(DISTINCT sp.id) student_count,
      SUM(CASE WHEN rb.status='IN_HOD_PACKAGE' THEN 1 ELSE 0 END) pending_records
      FROM departments d LEFT JOIN programs p ON p.department_id=d.id LEFT JOIN student_program_enrollments spe ON spe.program_id=p.id AND spe.status='ACTIVE'
      LEFT JOIN student_profiles sp ON sp.id=spe.student_id LEFT JOIN class_groups cg ON cg.id IN(SELECT class_group_id FROM semester_enrollments se JOIN student_program_enrollments x ON x.id=se.program_enrollment_id WHERE x.program_id=p.id)
      LEFT JOIN record_batches rb ON rb.class_group_id=cg.id WHERE d.institution_id=1 GROUP BY d.id ORDER BY d.name`);
    workspace.staff = all(`SELECT st.id,st.employee_no,st.legal_name,u.id user_id,dha.department_id,d.name department
      FROM staff_profiles st JOIN users u ON u.id=st.user_id LEFT JOIN department_head_appointments dha ON dha.staff_id=st.id AND dha.ends_on IS NULL
      LEFT JOIN departments d ON d.id=dha.department_id WHERE st.institution_id=1 ORDER BY st.legal_name`);

    workspace.principalClassMonitor = all(`SELECT cg.id,cg.display_name,sem.semester_no,p.code program_code,COUNT(DISTINCT CASE WHEN se.status='ACTIVE' THEN se.id END) student_count,(SELECT st.legal_name FROM class_tutor_assignments cta JOIN staff_profiles st ON st.id=cta.staff_id WHERE cta.class_group_id=cg.id AND cta.ends_on IS NULL ORDER BY cta.id DESC LIMIT 1) tutor_name FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id LEFT JOIN semester_enrollments se ON se.class_group_id=cg.id WHERE cg.institution_id=1 GROUP BY cg.id ORDER BY p.code,sem.semester_no,cg.display_name`);
    workspace.principalApprovalReport = all('SELECT record_kind,status,COUNT(*) record_count FROM record_batches WHERE institution_id=1 GROUP BY record_kind,status ORDER BY record_kind,status');
    workspace.principalAttendanceTrend = all(`SELECT substr(ats.session_date,1,7) month,COUNT(ae.id) recorded,SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) attended,SUM(CASE WHEN ae.status='ABSENT' THEN 1 ELSE 0 END) absent,SUM(CASE WHEN ae.status='EXCUSED' THEN 1 ELSE 0 END) excused,ROUND(100.0*SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)/NULLIF(SUM(CASE WHEN ae.status<>'EXCUSED' THEN 1 ELSE 0 END),0),1) observed_rate FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id=ae.session_id JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE rb.record_kind='ATTENDANCE' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='ATTENDANCE' AND r2.status='APPROVED') AND ats.session_status='HELD' GROUP BY substr(ats.session_date,1,7) ORDER BY month`);
    workspace.principalMarksReport = all(`SELECT d.code department_code,s.code subject_code,s.title subject_title,sem.semester_no,COUNT(me.id) scored_components,ROUND(AVG(100.0*me.score/ac.max_score),1) component_average FROM mark_entries me JOIN record_batches rb ON rb.id=me.record_batch_id JOIN assessment_components ac ON ac.id=me.assessment_component_id JOIN semester_enrollments se ON se.id=me.semester_enrollment_id JOIN semesters sem ON sem.id=se.semester_id JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN schemes sc ON sc.id=(SELECT sc2.id FROM scheme_versions sv2 JOIN schemes sc2 ON sc2.id=sv2.scheme_id JOIN semesters sm2 ON sm2.scheme_version_id=sv2.id WHERE sm2.id=sem.id) JOIN programs p ON p.id=sc.program_id JOIN departments d ON d.id=p.department_id WHERE rb.record_kind='MARKS' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='MARKS' AND r2.status='APPROVED') GROUP BY d.id,s.id,sem.id ORDER BY d.code,sem.semester_no,s.code`);
  }
  const hod = reqRole(user.id, 'DEPARTMENT_HEAD');
  if (hod?.department_id) {
    workspace.hodDepartmentId = hod.department_id; workspace.departments = all('SELECT id,code,name,is_general,department_type FROM departments WHERE id=?', hod.department_id); workspace.department = q('SELECT id,code,name,is_general,department_type FROM departments WHERE id=?', hod.department_id);
    const staff = staffId(user.id);
    const homeDept = staff ? q("SELECT d.id, d.code, d.name FROM staff_department_memberships sdm JOIN departments d ON d.id=sdm.department_id WHERE sdm.staff_id=? AND sdm.status='ACTIVE' LIMIT 1", staff) : null;
    const isInCharge = Boolean(homeDept && homeDept.id !== hod.department_id);
    if (workspace.department) {
      workspace.department.is_in_charge = isInCharge ? 1 : 0;
      workspace.department.home_department_code = isInCharge ? homeDept.code : null;
      workspace.department.home_department_name = isInCharge ? homeDept.name : null;
    }
    workspace.isGeneral = workspace.department?.is_general === 1 || workspace.department?.code === 'EN'; workspace.isGeneralHod = workspace.isGeneral; workspace.classGroups = all(`SELECT cg.id,cg.display_name,cg.semester_id,sem.semester_no FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id WHERE p.department_id=? AND cg.status='ACTIVE' ORDER BY sem.semester_no,cg.display_name`, hod.department_id); workspace.schemeSubjects = all(`SELECT ss.id,ss.semester_id,sem.semester_no,s.code,s.title FROM scheme_subjects ss JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=ss.semester_id WHERE s.owning_department_id=? ORDER BY sem.semester_no,s.code`, hod.department_id); workspace.staffDirectory = all(`SELECT st.id,st.employee_no,st.legal_name,dm.department_id,d.name department FROM staff_profiles st JOIN staff_department_memberships dm ON dm.staff_id=st.id JOIN departments d ON d.id=dm.department_id WHERE st.institution_id=1 AND st.status='ACTIVE' AND dm.status='ACTIVE' ORDER BY st.legal_name`); workspace.hodOfferings = all(`SELECT so.id,cg.display_name class_name,s.code,s.title,sem.semester_no FROM subject_offerings so JOIN class_groups cg ON cg.id=so.class_group_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=so.semester_id WHERE so.status='ACTIVE' AND s.owning_department_id=? ORDER BY sem.semester_no,s.code`, hod.department_id); workspace.hodProgressions = all(`SELECT pr.id,pr.reason,pr.status,sp.legal_name,sp.register_number,sem.semester_no from_semester,pr.target_semester_id,ts.semester_no target_semester,cg.display_name class_name FROM progression_requests pr JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id JOIN student_profiles sp ON sp.id=spe.student_id JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id JOIN semesters sem ON sem.id=se.semester_id JOIN semesters ts ON ts.id=pr.target_semester_id JOIN class_groups cg ON cg.id=se.class_group_id JOIN programs p ON p.id=spe.program_id WHERE p.department_id=? AND pr.status='PENDING' ORDER BY pr.created_at`, hod.department_id);
    workspace.packages = all(`SELECT cpi.id item_id,cpi.hod_status,cpi.review_note,cp.id package_id,cp.status package_status,
      rb.id batch_id,rb.record_kind,rb.status batch_status,so.id offering_id,s.code subject_code,s.title subject_title,cg.display_name class_name,
      st.legal_name faculty_name
      FROM class_package_items cpi JOIN class_packages cp ON cp.id=cpi.package_id JOIN record_batches rb ON rb.id=cpi.record_batch_id
      JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id
      JOIN class_groups cg ON cg.id=cp.class_group_id JOIN programs p ON p.id=(SELECT program_id FROM schemes sc JOIN scheme_versions sv ON sv.scheme_id=sc.id JOIN semesters sem ON sem.scheme_version_id=sv.id WHERE sem.id=cg.semester_id LIMIT 1)
      JOIN departments d ON d.id=p.department_id JOIN staff_profiles st ON st.id=rb.created_by_staff_id
      WHERE d.id=? AND cp.status IN ('SUBMITTED_TO_HOD','PARTIALLY_APPROVED','RETURNED') AND cpi.hod_status='PENDING' ORDER BY cp.id,cpi.id`, hod.department_id);
    workspace.currentTutors = all(`SELECT cta.id,cg.id class_group_id,cg.display_name,sem.semester_no,st.id staff_id,st.employee_no,st.legal_name FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id JOIN semesters sem ON sem.id=cg.semester_id JOIN schemes sc ON sc.id=(SELECT sc2.id FROM scheme_versions sv2 JOIN schemes sc2 ON sc2.id=sv2.scheme_id JOIN semesters sm2 ON sm2.scheme_version_id=sv2.id WHERE sm2.id=sem.id) JOIN programs p ON p.id=sc.program_id JOIN staff_profiles st ON st.id=cta.staff_id WHERE p.department_id=? AND cta.ends_on IS NULL ORDER BY sem.semester_no,cg.display_name`, hod.department_id);
    workspace.hodApprovalReport = all(`SELECT rb.record_kind,rb.status,COUNT(*) record_count FROM record_batches rb JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN schemes sc ON sc.id=(SELECT sc2.id FROM scheme_versions sv2 JOIN schemes sc2 ON sc2.id=sv2.scheme_id JOIN semesters sm2 ON sm2.scheme_version_id=sv2.id WHERE sm2.id=so.semester_id) JOIN programs p ON p.id=sc.program_id WHERE p.department_id=? GROUP BY rb.record_kind,rb.status ORDER BY rb.record_kind,rb.status`, hod.department_id);
    workspace.hodAttendanceTrend = all(`SELECT substr(ats.session_date,1,7) month,COUNT(ae.id) recorded,SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) attended,SUM(CASE WHEN ae.status='ABSENT' THEN 1 ELSE 0 END) absent,SUM(CASE WHEN ae.status='EXCUSED' THEN 1 ELSE 0 END) excused,ROUND(100.0*SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)/NULLIF(SUM(CASE WHEN ae.status<>'EXCUSED' THEN 1 ELSE 0 END),0),1) observed_rate FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id=ae.session_id JOIN record_batches rb ON rb.id=ats.record_batch_id JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN schemes sc ON sc.id=(SELECT sc2.id FROM scheme_versions sv2 JOIN schemes sc2 ON sc2.id=sv2.scheme_id JOIN semesters sm2 ON sm2.scheme_version_id=sv2.id WHERE sm2.id=so.semester_id) JOIN programs p ON p.id=sc.program_id WHERE p.department_id=? AND rb.record_kind='ATTENDANCE' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='ATTENDANCE' AND r2.status='APPROVED') AND ats.session_status='HELD' GROUP BY substr(ats.session_date,1,7) ORDER BY month`, hod.department_id);
    workspace.hodMarksReport = all(`SELECT s.code subject_code,s.title subject_title,sem.semester_no,COUNT(me.id) scored_components,ROUND(AVG(100.0*me.score/ac.max_score),1) component_average FROM mark_entries me JOIN record_batches rb ON rb.id=me.record_batch_id JOIN assessment_components ac ON ac.id=me.assessment_component_id JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=so.semester_id JOIN schemes sc ON sc.id=(SELECT sc2.id FROM scheme_versions sv2 JOIN schemes sc2 ON sc2.id=sv2.scheme_id JOIN semesters sm2 ON sm2.scheme_version_id=sv2.id WHERE sm2.id=sem.id) JOIN programs p ON p.id=sc.program_id WHERE p.department_id=? AND rb.record_kind='MARKS' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='MARKS' AND r2.status='APPROVED') GROUP BY s.id,sem.id ORDER BY sem.semester_no,s.code`, hod.department_id);

  }
  const fac = staffId(user.id);
  let activeTutorClass = null;
  if (fac) {
    activeTutorClass = q(`SELECT cta.id,cta.class_group_id,cg.display_name class_name,sem.semester_no,p.code program_code,d.code department_code,cg.tutor_progression_allowed FROM class_tutor_assignments cta JOIN class_groups cg ON cg.id=cta.class_group_id JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id JOIN departments d ON d.id=p.department_id WHERE cta.staff_id=? AND cta.ends_on IS NULL LIMIT 1`, fac);
    workspace.isClassTutor = !!activeTutorClass;
    workspace.tutorClass = activeTutorClass || null;
    if (activeTutorClass) workspace.tutorClassId = activeTutorClass.class_group_id;
    workspace.offerings = all(`SELECT so.id offering_id,so.class_group_id,cg.display_name class_name,s.code subject_code,s.title subject_title,sem.semester_no,
      COALESCE(b.department_id, p.department_id) as department_id,
      d.code as department_code, d.name as department_name,
      so.servicing_department_id,
      serv_d.code as servicing_department_code,
      CASE WHEN so.servicing_department_id IS NOT NULL AND so.servicing_department_id <> COALESCE(b.department_id, p.department_id) THEN 1 ELSE 0 END as is_service_class,
      (SELECT COUNT(*) FROM semester_enrollments se WHERE se.class_group_id=cg.id AND se.status='ACTIVE') student_count
      FROM faculty_assignments fa JOIN subject_offerings so ON so.id=fa.subject_offering_id JOIN class_groups cg ON cg.id=so.class_group_id
      JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=so.semester_id
      LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id)
      LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id
      LEFT JOIN schemes sc ON sc.id=sv.scheme_id
      LEFT JOIN programs p ON p.id=sc.program_id
      LEFT JOIN departments d ON d.id=COALESCE(b.department_id, p.department_id)
      LEFT JOIN departments serv_d ON serv_d.id=so.servicing_department_id
      WHERE fa.staff_id=? AND fa.ends_on IS NULL AND so.status='ACTIVE' ORDER BY sem.semester_no,s.code`, fac);
    workspace.batches = all(`SELECT rb.id,rb.record_kind,rb.status,rb.revision_no,s.title subject_title,cg.display_name class_name,rb.created_at
      FROM record_batches rb JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN class_groups cg ON cg.id=rb.class_group_id
      WHERE rb.created_by_staff_id=? ORDER BY rb.id DESC LIMIT 25`, fac);
  }
  const tutor = reqRole(user.id, 'CLASS_TUTOR');
  const tutorGroupId = activeTutorClass?.class_group_id || tutor?.class_group_id;
  if (tutorGroupId) {
    workspace.tutorClassId = tutorGroupId;
    workspace.isClassTutor = true;
    workspace.students = all(`SELECT se.id enrollment_id,sp.register_number,sp.legal_name,u.display_name,se.status
      FROM semester_enrollments se JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id JOIN student_profiles sp ON sp.id=spe.student_id JOIN users u ON u.id=sp.user_id
      WHERE se.class_group_id=? ORDER BY sp.register_number`, tutorGroupId);
    workspace.batches = all(`SELECT rb.id,rb.record_kind,rb.status,rb.revision_no,s.title subject_title,cg.display_name class_name,st.legal_name faculty_name
      FROM record_batches rb JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN class_groups cg ON cg.id=rb.class_group_id JOIN staff_profiles st ON st.id=rb.created_by_staff_id
      WHERE rb.class_group_id=? AND rb.status IN ('SUBMITTED_TO_TUTOR','ACCEPTED_BY_TUTOR','RETURNED_BY_HOD') ORDER BY rb.id`, tutorGroupId);
    workspace.progressions = all(`SELECT pr.id,pr.reason,pr.status,sp.legal_name,sp.register_number,fromsem.semester_no from_semester
      FROM progression_requests pr JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id JOIN student_profiles sp ON sp.id=spe.student_id
      JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id JOIN semesters fromsem ON fromsem.id=se.semester_id
      WHERE se.class_group_id=? ORDER BY pr.id DESC`, tutorGroupId);
  }
  if (codes.includes('STUDENT')) {
    const sp = q('SELECT id FROM student_profiles WHERE user_id=?', user.id); if (sp) {
      workspace.studentProfile = q(`SELECT sp.id,sp.register_number,sp.legal_name,sp.preferred_name,sp.status,p.code program_code,p.name program_name,d.name department_name,sc.code scheme_code,sv.version_code,i.code intake_code,sem.semester_no current_semester,cg.display_name current_class FROM student_profiles sp JOIN student_program_enrollments spe ON spe.student_id=sp.id AND spe.status='ACTIVE' JOIN programs p ON p.id=spe.program_id JOIN departments d ON d.id=p.department_id JOIN scheme_versions sv ON sv.id=spe.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN intakes i ON i.id=spe.intake_id LEFT JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.status='ACTIVE' LEFT JOIN semesters sem ON sem.id=se.semester_id LEFT JOIN class_groups cg ON cg.id=se.class_group_id WHERE sp.id=?`, sp.id); workspace.semesterHistory = all(`SELECT sem.semester_no,sem.name,MAX(se.status) enrollment_status,MAX(cg.display_name) class_name,MAX(ay.code) academic_year FROM student_program_enrollments spe JOIN semesters sem ON sem.scheme_version_id=spe.scheme_version_id LEFT JOIN semester_enrollments se ON se.program_enrollment_id=spe.id AND se.semester_id=sem.id LEFT JOIN class_groups cg ON cg.id=se.class_group_id LEFT JOIN academic_years ay ON ay.id=se.academic_year_id WHERE spe.student_id=? GROUP BY sem.id ORDER BY sem.semester_no`, sp.id); workspace.attendanceBySemester = all(`SELECT sem.semester_no,COUNT(ae.id) recorded,SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) attended,SUM(CASE WHEN ae.status='ABSENT' THEN 1 ELSE 0 END) absent,SUM(CASE WHEN ae.status='EXCUSED' THEN 1 ELSE 0 END) excused,ROUND(100.0*SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)/NULLIF(SUM(CASE WHEN ae.status<>'EXCUSED' THEN 1 ELSE 0 END),0),1) observed_rate FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id=ae.session_id JOIN record_batches rb ON rb.id=ats.record_batch_id JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id JOIN semesters sem ON sem.id=se.semester_id WHERE spe.student_id=? AND rb.record_kind='ATTENDANCE' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='ATTENDANCE' AND r2.status='APPROVED') AND ats.session_status='HELD' GROUP BY sem.semester_no ORDER BY sem.semester_no`, sp.id); workspace.attendanceByMonth = all(`SELECT substr(ats.session_date,1,7) month,COUNT(ae.id) recorded,SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) attended,SUM(CASE WHEN ae.status='ABSENT' THEN 1 ELSE 0 END) absent,SUM(CASE WHEN ae.status='EXCUSED' THEN 1 ELSE 0 END) excused,ROUND(100.0*SUM(CASE WHEN ae.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)/NULLIF(SUM(CASE WHEN ae.status<>'EXCUSED' THEN 1 ELSE 0 END),0),1) observed_rate FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id=ae.session_id JOIN record_batches rb ON rb.id=ats.record_batch_id JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id WHERE spe.student_id=? AND rb.record_kind='ATTENDANCE' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='ATTENDANCE' AND r2.status='APPROVED') AND ats.session_status='HELD' GROUP BY substr(ats.session_date,1,7) ORDER BY month`, sp.id); workspace.internalTotals = all(`SELECT sem.semester_no,s.code subject_code,s.title subject_title,ROUND(100.0*SUM(me.score/ac.max_score*ac.weight)/NULLIF((SELECT SUM(ac2.weight) FROM assessment_components ac2 WHERE ac2.scheme_subject_id=ss.id),0),2) weighted_total,rb.status FROM mark_entries me JOIN record_batches rb ON rb.id=me.record_batch_id JOIN assessment_components ac ON ac.id=me.assessment_component_id JOIN semester_enrollments se ON se.id=me.semester_enrollment_id JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=se.semester_id WHERE spe.student_id=? AND rb.record_kind='MARKS' AND rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind='MARKS' AND r2.status='APPROVED') GROUP BY sem.id,s.id,ss.id ORDER BY sem.semester_no,s.code`, sp.id); workspace.records = all(`SELECT DISTINCT rb.id batch_id,rb.record_kind,rb.status,rb.revision_no,s.code subject_code,s.title subject_title,sem.semester_no
      FROM semester_enrollments se JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
      JOIN subject_offerings so ON so.class_group_id=se.class_group_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id
      JOIN semesters sem ON sem.id=se.semester_id JOIN record_batches rb ON rb.subject_offering_id=so.id
      WHERE spe.student_id=? AND (
       (rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status='APPROVED'))
       OR (rb.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE') AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE')))
      ) ORDER BY sem.semester_no,s.code,rb.record_kind`, sp.id);
      workspace.marks = all(`SELECT me.score,ac.name component,ac.max_score,rb.status,s.title subject_title,sem.semester_no
       FROM mark_entries me JOIN record_batches rb ON rb.id=me.record_batch_id JOIN assessment_components ac ON ac.id=me.assessment_component_id
       JOIN semester_enrollments se ON se.id=me.semester_enrollment_id JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
       JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id JOIN semesters sem ON sem.id=se.semester_id
       WHERE spe.student_id=? AND ((rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status='APPROVED')) OR (rb.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE') AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE')))) ORDER BY sem.semester_no,s.title,ac.sort_order`, sp.id);
      workspace.attendance = all(`SELECT ats.session_date,ats.duration_minutes,ae.status,s.title subject_title,rb.status record_status
       FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id=ae.session_id JOIN record_batches rb ON rb.id=ats.record_batch_id
       JOIN semester_enrollments se ON se.id=ae.semester_enrollment_id JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id
       JOIN subject_offerings so ON so.id=rb.subject_offering_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id
       WHERE spe.student_id=? AND ((rb.status='APPROVED' AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status='APPROVED')) OR (rb.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE') AND rb.revision_no=(SELECT MAX(r2.revision_no) FROM record_batches r2 WHERE r2.subject_offering_id=rb.subject_offering_id AND r2.record_kind=rb.record_kind AND r2.status IN ('ACCEPTED_BY_TUTOR','IN_HOD_PACKAGE')))) ORDER BY ats.session_date DESC LIMIT 50`, sp.id);
    }
  }
  return workspace;
}
app.get('/api/workspace', auth, (req, res) => res.json(getWorkspace(req.user)));
app.post('/api/admin/students/:id/correction', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const id = safeInt(req.params.id), name = String(req.body?.legalName || '').trim(), reason = String(req.body?.reason || '').trim(), student = id && q('SELECT id,legal_name FROM student_profiles WHERE id=? AND institution_id=1', id); if (!student || name.length < 3 || name.length > 160 || reason.length < 8 || reason.length > 300) return err(res, 'Enter a valid corrected name and an explanation of at least 8 characters.'); const before = { legalName: student.legal_name }; tx(() => { run('UPDATE student_profiles SET legal_name=? WHERE id=? AND institution_id=1', name, id); run('UPDATE users SET display_name=?,updated_at=? WHERE id=(SELECT user_id FROM student_profiles WHERE id=?)', name, now(), id); audit(req.user.id, 'STUDENT_NAME_CORRECTED', 'student', id, reason, before, { legalName: name }); }); res.json({ ok: true }); });
app.post('/api/admin/departments/:id/status', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
  const id = safeInt(req.params.id), status = String(req.body?.status || '').toUpperCase(), department = id && q('SELECT id,status,is_general,code,department_type FROM departments WHERE id=? AND institution_id=1', id);
  if (!department || !['ACTIVE', 'INACTIVE'].includes(status)) return err(res, 'Department or status is invalid.');
  if (status === 'INACTIVE' && (department.is_general === 1 || department.code === 'EN' || department.department_type === 'GENERAL')) return err(res, 'General Department is system-protected and cannot be deactivated.', 403);
  if (status === 'INACTIVE' && (q("SELECT id FROM programs WHERE department_id=? AND status='ACTIVE' LIMIT 1", id) || q("SELECT id FROM subjects WHERE owning_department_id=? AND status='ACTIVE' LIMIT 1", id))) return err(res, 'Deactivate active programmes and subjects before deactivating this department.', 409);
  run('UPDATE departments SET status=? WHERE id=?', status, id);
  audit(req.user.id, 'DEPARTMENT_STATUS_CHANGED', 'department', id, status);
  res.json({ ok: true, status });
});
app.post('/api/admin/subjects/:id/status', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const id = safeInt(req.params.id), status = String(req.body?.status || ''), subject = id && q('SELECT id,status FROM subjects WHERE id=? AND institution_id=1', id); if (!subject || !['ACTIVE', 'INACTIVE'].includes(status)) return err(res, 'Subject or status is invalid.'); if (status === 'INACTIVE' && q('SELECT id FROM scheme_subjects WHERE subject_id=? LIMIT 1', id)) return err(res, 'This subject is linked to a scheme and cannot be deactivated.', 409); run('UPDATE subjects SET status=? WHERE id=?', status, id); audit(req.user.id, 'SUBJECT_STATUS_CHANGED', 'subject', id, status); res.json({ ok: true, status }); });
app.post('/api/admin/users/:id/status', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const id = safeInt(req.params.id), status = String(req.body?.status || ''), target = id && q('SELECT id,status FROM users WHERE id=? AND institution_id=1', id); if (!target || !['ACTIVE', 'DISABLED'].includes(status)) return err(res, 'Account or status is invalid.'); if (id === req.user.id && status === 'DISABLED') return err(res, 'You cannot disable your own active session.', 409); if (status === 'DISABLED' && q("SELECT 1 FROM user_roles WHERE user_id=? AND role_code='INSTITUTION_ADMIN' AND revoked_at IS NULL", id) && q("SELECT COUNT(*) n FROM user_roles WHERE role_code='INSTITUTION_ADMIN' AND revoked_at IS NULL").n <= 1) return err(res, 'The last active institution administrator cannot be disabled.', 409); tx(() => { run('UPDATE users SET status=?,updated_at=? WHERE id=?', status, now(), id); if (status === 'DISABLED') run('UPDATE web_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), id); audit(req.user.id, 'USER_STATUS_CHANGED', 'user', id, status); }); res.json({ ok: true, status }); });
app.get('/api/classes/:id/roster', auth, (req, res) => {
  const id = safeInt(req.params.id);
  if (!id) return err(res, 'Invalid class.');
  const userStaff = staffId(req.user.id);
  const isAssignedTeacher = userStaff && q('SELECT 1 ok FROM faculty_assignments fa JOIN subject_offerings so ON so.id=fa.subject_offering_id WHERE fa.staff_id=? AND so.class_group_id=? AND fa.ends_on IS NULL', userStaff, id);
  const isClassTutor = req.user.roles.some(x => x.role_code === 'CLASS_TUTOR' && x.class_group_id === id);
  const isDeptHod = req.user.roles.some(x => x.role_code === 'DEPARTMENT_HEAD' && x.department_id && q('SELECT 1 FROM class_groups cg LEFT JOIN academic_batches b ON (b.id=cg.academic_batch_id OR b.current_class_group_id=cg.id) LEFT JOIN semesters sem ON sem.id=cg.semester_id LEFT JOIN scheme_versions sv ON sv.id=sem.scheme_version_id LEFT JOIN schemes sc ON sc.id=sv.scheme_id LEFT JOIN programs p ON p.id=sc.program_id WHERE cg.id=? AND (p.department_id=? OR b.department_id=?)', id, x.department_id, x.department_id));
  const isElevated = req.user.roles.some(x => x.role_code === 'INSTITUTION_ADMIN' || x.role_code === 'PRINCIPAL');
  const allowed = !!(isClassTutor || isAssignedTeacher || isDeptHod || isElevated);
  if (!allowed) return err(res, 'Class is outside your assignments.', 403);
  res.json({ items: all(`SELECT se.id enrollment_id,sp.register_number,sp.legal_name FROM semester_enrollments se JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id JOIN student_profiles sp ON sp.id=spe.student_id WHERE se.class_group_id=? AND se.status='ACTIVE' ORDER BY sp.register_number`, id) });
});
app.get('/api/offerings/:id/components', auth, (req, res) => {
  const id = safeInt(req.params.id);
  const staff = staffId(req.user.id);
  const so = id && q('SELECT id,scheme_subject_id,class_group_id FROM subject_offerings WHERE id=? AND institution_id=1', id);
  if (!so) return err(res, 'Offering not found.', 404);
  const isAssignedTeacher = staff && assignedOffering(staff, id);
  const isClassTutor = req.user.roles.some(x => x.role_code === 'CLASS_TUTOR' && x.class_group_id === so.class_group_id);
  const isDeptHod = req.user.roles.some(x => x.role_code === 'DEPARTMENT_HEAD');
  const isElevated = req.user.roles.some(x => x.role_code === 'INSTITUTION_ADMIN' || x.role_code === 'PRINCIPAL');
  const authorized = !!(isAssignedTeacher || isClassTutor || isDeptHod || isElevated);
  if (!authorized) return err(res, 'Offering is outside your assignments.', 403);
  res.json({ items: all('SELECT id,code,name,max_score,weight,sort_order FROM assessment_components WHERE scheme_subject_id=? ORDER BY sort_order', so.scheme_subject_id) });
});
app.get('/api/offerings/:id/mark-preview', auth, (req, res) => {
  const id = safeInt(req.params.id), staff = staffId(req.user.id), offering = id && q("SELECT so.id,so.class_group_id,so.scheme_subject_id,cg.display_name class_name,sem.semester_no,s.code subject_code,s.title subject_title FROM subject_offerings so JOIN class_groups cg ON cg.id=so.class_group_id JOIN semesters sem ON sem.id=so.semester_id JOIN scheme_subjects ss ON ss.id=so.scheme_subject_id JOIN subjects s ON s.id=ss.subject_id WHERE so.id=? AND so.status='ACTIVE'", id);
  if (!offering || !assignedOffering(staff, id)) return err(res, 'Offering not found in your active assignments.', 404);
  const components = all('SELECT id,code,name,max_score,weight,sort_order FROM assessment_components WHERE scheme_subject_id=? ORDER BY sort_order,id', offering.scheme_subject_id), batch = q("SELECT id,status,revision_no FROM record_batches WHERE subject_offering_id=? AND record_kind='MARKS' ORDER BY revision_no DESC LIMIT 1", id), roster = all("SELECT se.id enrollment_id,sp.register_number,sp.legal_name FROM semester_enrollments se JOIN student_program_enrollments spe ON spe.id=se.program_enrollment_id JOIN student_profiles sp ON sp.id=spe.student_id WHERE se.class_group_id=? AND se.status='ACTIVE' ORDER BY sp.register_number", offering.class_group_id), scores = batch ? all('SELECT semester_enrollment_id,assessment_component_id,score FROM mark_entries WHERE record_batch_id=?', batch.id) : [], weightTotal = components.reduce((n, c) => n + Number(c.weight), 0), items = roster.map(student => { const studentScores = scores.filter(x => x.semester_enrollment_id === student.enrollment_id); const details = components.map(c => { const x = studentScores.find(v => v.assessment_component_id === c.id); return { component: c.name, score: x ? Number(x.score) : null, maxScore: Number(c.max_score), weight: Number(c.weight) } }); const earned = details.reduce((n, d) => n + (d.score === null ? 0 : d.score / d.maxScore * d.weight), 0); return { registerNumber: student.register_number, name: student.legal_name, components: details, weightedTotal: weightTotal ? Math.round(10000 * earned / weightTotal) / 100 : null, enteredComponents: studentScores.length, componentCount: components.length }; });
  res.json({ offering: { className: offering.class_name, semesterNo: offering.semester_no, subjectCode: offering.subject_code, subjectTitle: offering.subject_title }, batch: batch ? { status: batch.status, revisionNo: batch.revision_no } : null, components: components.map(c => ({ name: c.name, maxScore: c.max_score, weight: c.weight })), items });
});
app.get('/api/notifications', auth, (req, res) => res.json({ items: all('SELECT id,event_code,title,body,read_at,created_at FROM notifications WHERE recipient_user_id=? ORDER BY id DESC LIMIT 50', req.user.id) }));
app.post('/api/notifications/:id/read', auth, csrf, (req, res) => { run('UPDATE notifications SET read_at=? WHERE id=? AND recipient_user_id=?', now(), safeInt(req.params.id), req.user.id); res.json({ ok: true }); });
app.post('/api/admin/departments', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase(), name = String(req.body?.name || '').trim();
  const departmentType = String(req.body?.departmentType || 'ACADEMIC_BRANCH').toUpperCase() === 'GENERAL' ? 'GENERAL' : 'ACADEMIC_BRANCH';
  const isGeneral = departmentType === 'GENERAL' ? 1 : 0;
  if (!/^[A-Z0-9-]{2,20}$/.test(code) || name.length < 2 || name.length > 120) return err(res, 'Enter a valid department code and name.');
  if (isGeneral && q("SELECT id FROM departments WHERE is_general=1 AND institution_id=1 LIMIT 1")) return err(res, 'A General Department already exists in this institution.');

  const rawSupportingIds = Array.isArray(req.body?.supportingDepartmentIds) ? req.body.supportingDepartmentIds.map(x => safeInt(x)).filter(Boolean) : [];
  if (isGeneral && rawSupportingIds.length > 0) {
    return err(res, 'General Department cannot have supporting departments.');
  }

  try {
    const newDeptId = tx(() => {
      const r = run('INSERT INTO departments(institution_id,code,name,is_general,department_type) VALUES(1,?,?,?,?)', code, name, isGeneral, departmentType);
      const id = Number(r.lastInsertRowid);
      if (rawSupportingIds.length > 0) {
        for (const sId of rawSupportingIds) {
          if (sId === id) continue;
          const sup = q("SELECT id, is_general, department_type, status FROM departments WHERE id=? AND institution_id=1", sId);
          if (sup && sup.status === 'ACTIVE' && sup.is_general === 0 && sup.department_type === 'ACADEMIC_BRANCH') {
            run("INSERT OR IGNORE INTO department_supporting_departments(department_id, supporting_department_id) VALUES(?, ?)", id, sId);
          }
        }
      }
      audit(req.user.id, 'DEPARTMENT_CREATED', 'department', id, '');
      return id;
    });
    res.status(201).json({ id: newDeptId });
  } catch (e) { return err(res, 'Department code is already in use.'); }
});
app.post('/api/admin/subjects', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
  const dept = safeInt(req.body?.departmentId), code = String(req.body?.code || '').trim().toUpperCase(), title = String(req.body?.title || '').trim(), credits = Number(req.body?.credits || 0);
  const category = String(req.body?.category || 'PCC').trim().toUpperCase();
  const lectureHours = Number(req.body?.lectureHours ?? 3), tutorialHours = Number(req.body?.tutorialHours ?? 0), practicalHours = Number(req.body?.practicalHours ?? 0);
  const internalMax = Number(req.body?.internalMaxMarks ?? 50), endSemMax = Number(req.body?.endSemMaxMarks ?? 100);
  const syllabusKind = String(req.body?.syllabusKind || (category === 'LAB' ? 'LAB' : 'THEORY')).toUpperCase();
  const syllabus = req.body?.syllabus ? JSON.stringify(req.body.syllabus) : null;
  if (!dept || !q('SELECT id FROM departments WHERE id=? AND institution_id=1', dept) || !/^[-A-Z0-9\s]{2,20}$/.test(code) || title.length < 3 || title.length > 160 || !Number.isFinite(credits) || credits < 0 || credits > 30) return err(res, 'Check the subject fields.');
  try {
    const r = run('INSERT INTO subjects(institution_id,owning_department_id,code,title,credits,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json) VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?)',
      dept, code, title, credits, category, lectureHours, tutorialHours, practicalHours, internalMax, endSemMax, syllabusKind, syllabus);
    audit(req.user.id, 'SUBJECT_CREATED', 'subject', Number(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch { return err(res, 'Subject code is already in use for this department.'); }
});
app.post('/api/admin/programs', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const departmentId = safeInt(req.body?.departmentId), code = String(req.body?.code || '').trim().toUpperCase(), name = String(req.body?.name || '').trim(), credential = String(req.body?.credential || '').trim(), duration = Number(req.body?.durationSemesters); if (!departmentId || !q("SELECT id FROM departments WHERE id=? AND institution_id=1 AND status='ACTIVE'", departmentId) || !/^[-A-Z0-9]{2,24}$/.test(code) || name.length < 4 || name.length > 160 || credential.length < 2 || credential.length > 40 || !Number.isInteger(duration) || duration < 2 || duration > 16) return err(res, 'Check the programme fields.'); try { const r = run('INSERT INTO programs(institution_id,department_id,code,name,credential,duration_semesters) VALUES(1,?,?,?,?,?)', departmentId, code, name, credential, duration); audit(req.user.id, 'PROGRAM_CREATED', 'program', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) }); } catch { return err(res, 'Programme code is already in use for this department.'); } });
app.post('/api/admin/schemes', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const programId = safeInt(req.body?.programId), code = String(req.body?.code || '').trim().toUpperCase(), name = String(req.body?.name || '').trim(); if (!programId || !q("SELECT id FROM programs WHERE id=? AND institution_id=1 AND status='ACTIVE'", programId) || !/^[-A-Z0-9]{2,24}$/.test(code) || name.length < 3 || name.length > 160) return err(res, 'Check the scheme fields.'); try { const r = run('INSERT INTO schemes(institution_id,program_id,code,name) VALUES(1,?,?,?)', programId, code, name); audit(req.user.id, 'SCHEME_CREATED', 'scheme', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) }); } catch { return err(res, 'Scheme code is already used by this programme.'); } });
app.post('/api/admin/scheme-versions', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const schemeId = safeInt(req.body?.schemeId), versionCode = String(req.body?.versionCode || '').trim(); const scheme = schemeId && q('SELECT sc.id,p.duration_semesters FROM schemes sc JOIN programs p ON p.id=sc.program_id WHERE sc.id=? AND sc.institution_id=1', schemeId); if (!scheme || ! /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/.test(versionCode)) return err(res, 'Choose a scheme and valid version code.'); try { const id = tx(() => { const v = run("INSERT INTO scheme_versions(institution_id,scheme_id,version_code,status) VALUES(1,?,?,'DRAFT')", schemeId, versionCode); const versionId = Number(v.lastInsertRowid); for (let n = 1; n <= scheme.duration_semesters; n++)run('INSERT INTO semesters(institution_id,scheme_version_id,semester_no,year_level,name) VALUES(1,?,?,?,?)', versionId, n, Math.ceil(n / 2), `Semester ${n}`); audit(req.user.id, 'SCHEME_VERSION_CREATED', 'scheme_version', versionId); return versionId; }); res.status(201).json({ id, semesters: scheme.duration_semesters }); } catch { return err(res, 'Version code is already used by this scheme.'); } });
app.post('/api/admin/scheme-subjects', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const semesterId = safeInt(req.body?.semesterId), subjectId = safeInt(req.body?.subjectId); const semester = semesterId && q("SELECT sem.id,sem.semester_no,sv.status FROM semesters sem JOIN scheme_versions sv ON sv.id=sem.scheme_version_id WHERE sem.id=? AND sem.institution_id=1", semesterId); const subject = subjectId && q("SELECT id,owning_department_id FROM subjects WHERE id=? AND institution_id=1 AND status='ACTIVE'", subjectId); if (!semester || semester.status !== 'DRAFT' || !subject) return err(res, 'Choose a draft-version semester and active subject.'); try { const id = tx(() => { const x = run('INSERT INTO scheme_subjects(institution_id,semester_id,subject_id) VALUES(1,?,?)', semesterId, subjectId); const ssId = Number(x.lastInsertRowid); run('INSERT INTO eligible_departments(scheme_subject_id,department_id,institution_id) VALUES(?,?,1)', ssId, subject.owning_department_id); if (semester.semester_no <= 5) { const general = q("SELECT id FROM departments WHERE institution_id=1 AND is_general=1 AND status='ACTIVE'"); if (general && general.id !== subject.owning_department_id) run('INSERT INTO eligible_departments(scheme_subject_id,department_id,institution_id) VALUES(?,?,1)', ssId, general.id); } audit(req.user.id, 'SCHEME_SUBJECT_ADDED', 'scheme_subject', ssId); return ssId; }); res.status(201).json({ id }); } catch { return err(res, 'This subject is already mapped to that semester.'); } });
app.post('/api/admin/assessment-components', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const schemeSubjectId = safeInt(req.body?.schemeSubjectId), code = String(req.body?.code || '').trim().toUpperCase(), name = String(req.body?.name || '').trim(), kind = String(req.body?.kind || '').toUpperCase(), maxScore = Number(req.body?.maxScore), weight = Number(req.body?.weight), sortOrder = Number(req.body?.sortOrder || 1); const target = schemeSubjectId && q("SELECT ss.id,sv.status FROM scheme_subjects ss JOIN semesters sem ON sem.id=ss.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id WHERE ss.id=? AND ss.institution_id=1", schemeSubjectId); if (!target || target.status !== 'DRAFT' || !/^[-A-Z0-9]{2,24}$/.test(code) || name.length < 2 || name.length > 100 || !['ASSIGNMENT', 'SERIES_EXAM', 'OTHER'].includes(kind) || !Number.isFinite(maxScore) || maxScore <= 0 || !Number.isFinite(weight) || weight < 0 || weight > 1 || !Number.isInteger(sortOrder) || sortOrder < 1 || sortOrder > 50) return err(res, 'Check assessment component fields; weight must be between 0 and 1.'); try { const r = run('INSERT INTO assessment_components(institution_id,scheme_subject_id,code,kind,name,max_score,weight,sort_order) VALUES(1,?,?,?,?,?,?,?)', schemeSubjectId, code, kind, name, maxScore, weight, sortOrder); audit(req.user.id, 'ASSESSMENT_COMPONENT_CREATED', 'assessment_component', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) }); } catch { return err(res, 'Component code is already used for this subject.'); } });
app.post('/api/admin/scheme-versions/:id/publish', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const id = safeInt(req.params.id), version = id && q('SELECT sv.id,sv.status,p.duration_semesters FROM scheme_versions sv JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id WHERE sv.id=? AND sv.institution_id=1', id); if (!version || version.status !== 'DRAFT') return err(res, 'Only draft scheme versions can be published.'); const semesterCount = q('SELECT COUNT(*) n FROM semesters WHERE scheme_version_id=?', id).n, missingSemester = q('SELECT sem.id FROM semesters sem LEFT JOIN scheme_subjects ss ON ss.semester_id=sem.id WHERE sem.scheme_version_id=? GROUP BY sem.id HAVING COUNT(ss.id)=0 LIMIT 1', id), missingComponent = q('SELECT ss.id FROM scheme_subjects ss LEFT JOIN assessment_components ac ON ac.scheme_subject_id=ss.id WHERE ss.semester_id IN (SELECT id FROM semesters WHERE scheme_version_id=?) GROUP BY ss.id HAVING COUNT(ac.id)=0 LIMIT 1', id); if (semesterCount !== version.duration_semesters || missingSemester || missingComponent) return err(res, 'Every configured semester needs at least one subject, and every subject needs at least one assessment component.', 409); run("UPDATE scheme_versions SET status='PUBLISHED',published_at=? WHERE id=? AND status='DRAFT'", now(), id); audit(req.user.id, 'SCHEME_VERSION_PUBLISHED', 'scheme_version', id); res.json({ ok: true, status: 'PUBLISHED' }); });
app.post('/api/admin/academic-years', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
  const code = String(req.body?.code || '').trim();
  const startsOn = String(req.body?.startsOn || '').trim();
  const endsOn = String(req.body?.endsOn || '').trim();
  const setAsCurrent = req.body?.setAsCurrent !== false;
  if (!/^\d{4}-\d{2}$/.test(code) || !validDate(startsOn) || !validDate(endsOn) || startsOn >= endsOn) {
    return err(res, 'Enter a valid academic-year code and date range.');
  }
  try {
    const newId = tx(() => {
      if (setAsCurrent) run("UPDATE academic_years SET is_current = 0 WHERE institution_id = 1");
      const r = run(
        "INSERT INTO academic_years(institution_id,code,starts_on,ends_on,status,is_current,admission_window_open) VALUES(1,?,?,?,'ACTIVE',?,1)",
        code, startsOn, endsOn, setAsCurrent ? 1 : 0
      );
      const createdId = Number(r.lastInsertRowid);
      audit(req.user.id, 'ACADEMIC_YEAR_CREATED', 'academic_year', createdId, `Created academic year ${code}`);
      return createdId;
    });
    const ay = q('SELECT * FROM academic_years WHERE id = ?', newId);
    res.status(201).json({ id: newId, ...ay });
  } catch {
    return err(res, 'Academic-year code is already in use.');
  }
});
app.post('/api/admin/admission-categories', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const code = String(req.body?.code || '').trim().toUpperCase(), name = String(req.body?.name || '').trim(); if (!/^[-A-Z0-9]{2,20}$/.test(code) || name.length < 3 || name.length > 100) return err(res, 'Enter a valid admission category.'); try { const r = run('INSERT INTO admission_categories(institution_id,code,name) VALUES(1,?,?)', code, name); audit(req.user.id, 'ADMISSION_CATEGORY_CREATED', 'admission_category', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) }); } catch { return err(res, 'Admission category code is already in use.'); } });
app.post('/api/admin/intakes', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const programId = safeInt(req.body?.programId), versionId = safeInt(req.body?.schemeVersionId), categoryId = safeInt(req.body?.categoryId), yearId = safeInt(req.body?.academicYearId), code = String(req.body?.code || '').trim().toUpperCase(), open = req.body?.admissionOpen === true ? 1 : 0; const eligible = programId && versionId && q("SELECT 1 ok FROM schemes sc JOIN scheme_versions sv ON sv.scheme_id=sc.id JOIN programs p ON p.id=sc.program_id WHERE p.id=? AND sv.id=? AND sv.status='PUBLISHED'", programId, versionId); if (!programId || !versionId || !categoryId || !yearId || !eligible || !q("SELECT id FROM admission_categories WHERE id=? AND institution_id=1 AND status='ACTIVE'", categoryId) || !q("SELECT id FROM academic_years WHERE id=? AND institution_id=1 AND status='ACTIVE'", yearId) || !/^[-A-Z0-9]{3,30}$/.test(code)) return err(res, 'Choose a matching programme, published scheme, active category/year, and valid intake code.'); try { const r = run('INSERT INTO intakes(institution_id,program_id,scheme_version_id,category_id,academic_year_id,code,admission_open) VALUES(1,?,?,?,?,?,?)', programId, versionId, categoryId, yearId, code, open); audit(req.user.id, 'INTAKE_CREATED', 'intake', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid), admissionOpen: !!open }); } catch { return err(res, 'Intake code is already in use.'); } });
app.post('/api/admin/intakes/:id/admissions', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const id = safeInt(req.params.id), open = req.body?.admissionOpen; if (!id || typeof open !== 'boolean' || !q("SELECT id FROM intakes WHERE id=? AND institution_id=1 AND status='ACTIVE'", id)) return err(res, 'Intake or admission state is invalid.'); run('UPDATE intakes SET admission_open=? WHERE id=?', open ? 1 : 0, id); audit(req.user.id, 'INTAKE_ADMISSIONS_CHANGED', 'intake', id, open ? 'OPEN' : 'CLOSED'); res.json({ ok: true, admissionOpen: open }); });
app.post('/api/admin/class-groups', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => { const semesterId = safeInt(req.body?.semesterId), yearId = safeInt(req.body?.academicYearId), section = String(req.body?.sectionCode || '').trim().toUpperCase(), name = String(req.body?.displayName || '').trim(); const semester = semesterId && q("SELECT sem.id FROM semesters sem JOIN scheme_versions sv ON sv.id=sem.scheme_version_id WHERE sem.id=? AND sem.institution_id=1 AND sv.status='PUBLISHED'", semesterId); if (!semester || !yearId || !q("SELECT id FROM academic_years WHERE id=? AND institution_id=1 AND status='ACTIVE'", yearId) || !/^[-A-Z0-9]{1,8}$/.test(section) || name.length < 3 || name.length > 120) return err(res, 'Choose a published semester, active academic year, and valid class group details.'); try { const r = run('INSERT INTO class_groups(institution_id,semester_id,academic_year_id,section_code,display_name) VALUES(1,?,?,?,?)', semesterId, yearId, section, name); audit(req.user.id, 'CLASS_GROUP_CREATED', 'class_group', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) }); } catch { return err(res, 'A class group already exists for that semester, year, and section.'); } });
app.post('/api/principal/department-heads', auth, csrf, requireRole('PRINCIPAL'), (req, res) => {
  const departmentId = safeInt(req.body?.departmentId), staff = safeInt(req.body?.staffId); if (!departmentId || !staff) return err(res, 'Choose a department and staff member.');
  if (!q('SELECT id FROM departments WHERE id=? AND institution_id=1', departmentId) || !q("SELECT id FROM staff_profiles WHERE id=? AND institution_id=1 AND status='ACTIVE'", staff)) return err(res, 'Department or staff member was not found.');
  const activeTutor = q("SELECT id FROM class_tutor_assignments WHERE staff_id=? AND ends_on IS NULL", staff);
  if (activeTutor) return err(res, 'Cannot appoint this faculty member as HOD: they are currently assigned as an active Class Tutor. A staff member cannot hold both HOD and Class Tutor roles simultaneously.', 400);
  try { tx(() => {
    run('UPDATE department_head_appointments SET ends_on=? WHERE department_id=? AND ends_on IS NULL', now().slice(0, 10), departmentId);
    run('UPDATE user_roles SET revoked_at=? WHERE role_code=\'DEPARTMENT_HEAD\' AND department_id=? AND revoked_at IS NULL', now(), departmentId);
    run('INSERT INTO department_head_appointments(institution_id,department_id,staff_id,starts_on,appointed_by) VALUES(1,?,?,?,?)', departmentId, staff, now().slice(0, 10), req.user.id);
    const s = q('SELECT user_id FROM staff_profiles WHERE id=?', staff);
    run('INSERT INTO user_roles(institution_id,user_id,role_code,department_id,granted_by) VALUES(1,?,\'DEPARTMENT_HEAD\',?,?)', s.user_id, departmentId, req.user.id);
    run('UPDATE departments SET hod_user_id=NULL WHERE hod_user_id=?', s.user_id);
    run('UPDATE departments SET hod_user_id=? WHERE id=?', s.user_id, departmentId);
    audit(req.user.id, 'HOD_APPOINTED', 'department', departmentId);
  }); res.json({ ok: true }); } catch { return err(res, 'Unable to assign this HOD. Check that the department has no conflicting appointment.'); }
});
function assignedOffering(staff, offeringId) {
  return q(`SELECT so.id,so.class_group_id,so.scheme_subject_id,so.semester_id FROM faculty_assignments fa JOIN subject_offerings so ON so.id=fa.subject_offering_id
 WHERE fa.staff_id=? AND fa.subject_offering_id=? AND fa.ends_on IS NULL AND so.status='ACTIVE'`, staff, offeringId);
}
app.post('/api/faculty/batches', auth, csrf, requireRole('FACULTY'), (req, res) => {
  const staff = staffId(req.user.id), offeringId = safeInt(req.body?.offeringId), kind = String(req.body?.kind || '').toUpperCase(), entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!staff || !offeringId || !['ATTENDANCE', 'MARKS'].includes(kind) || !entries.length || entries.length > 120) return err(res, 'Select an assigned subject and provide valid entries.');
  const offering = assignedOffering(staff, offeringId); if (!offering) return err(res, 'You are not assigned to this subject offering.', 403);
  try {
    const id = tx(() => {
      const rev = (q('SELECT COALESCE(MAX(revision_no),0)+1 n FROM record_batches WHERE subject_offering_id=? AND record_kind=?', offeringId, kind)).n;
      const r = run('INSERT INTO record_batches(institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id) VALUES(1,?,?,?,?,\'DRAFT\',?)', offeringId, offering.class_group_id, kind, rev, staff); const batch = Number(r.lastInsertRowid);
      if (kind === 'ATTENDANCE') {
        const date = String(req.body?.sessionDate || ''); const period = Number(req.body?.periodNo || 1); const minutes = Number(req.body?.durationMinutes || 60);
        if (!/^20\d\d-\d\d-\d\d$/.test(date) || !Number.isInteger(period) || period < 1 || period > 12 || !Number.isInteger(minutes) || minutes < 1 || minutes > 360) throw new Error('Invalid session date, period, or duration.');
        const policy = q("SELECT max_daily_instruction_minutes FROM attendance_policy_versions WHERE institution_id=1 AND status='PUBLISHED' ORDER BY id DESC LIMIT 1")?.max_daily_instruction_minutes || 360;
        const total = q("SELECT COALESCE(SUM(duration_minutes),0) n FROM attendance_sessions ats JOIN record_batches rb ON rb.id=ats.record_batch_id WHERE ats.class_group_id=? AND ats.session_date=? AND ats.session_status='HELD' AND rb.status NOT IN ('RETURNED_TO_FACULTY','RETURNED_BY_HOD')", offering.class_group_id, date).n;
        if (total + minutes > policy) throw new Error(`Daily class limit exceeded (${policy} minutes).`);
        const sr = run('INSERT INTO attendance_sessions(institution_id,record_batch_id,class_group_id,session_date,period_no,duration_minutes) VALUES(1,?,?,?,?,?)', batch, offering.class_group_id, date, period, minutes); const session = Number(sr.lastInsertRowid);
        for (const e of entries) { const enrollment = safeInt(e.enrollmentId); if (!enrollment || !q('SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=? AND status=\'ACTIVE\'', enrollment, offering.class_group_id)) throw new Error('One or more students are not in your assigned class.'); if (!['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(e.status)) throw new Error('Attendance status is invalid.'); run('INSERT INTO attendance_entries(institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,?,?)', session, offering.class_group_id, enrollment, e.status, req.user.id); }
      } else {
        for (const e of entries) {
          const enrollment = safeInt(e.enrollmentId), component = safeInt(e.componentId), score = Number(e.score); if (!enrollment || !component || !Number.isFinite(score) || score < 0) throw new Error('Mark entry is invalid.');
          if (!q('SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=? AND status=\'ACTIVE\'', enrollment, offering.class_group_id)) throw new Error('One or more students are not in your assigned class.');
          const c = q('SELECT max_score FROM assessment_components WHERE id=? AND scheme_subject_id=?', component, offering.scheme_subject_id); if (!c || score > c.max_score) throw new Error('A mark exceeds the configured component maximum.');
          run('INSERT INTO mark_entries(institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by) VALUES(1,?,?,?,?,?,?)', batch, offering.class_group_id, enrollment, component, score, req.user.id);
        }
      }
      audit(req.user.id, 'BATCH_CREATED', 'record_batch', batch); return batch;
    }); res.status(201).json({ id });
  } catch (e) { return err(res, e.message || 'Unable to create the record batch.'); }
});
app.post('/api/faculty/batches/:id/submit', auth, csrf, requireRole('FACULTY'), (req, res) => {
  const id = safeInt(req.params.id), staff = staffId(req.user.id); const b = id && q('SELECT * FROM record_batches WHERE id=?', id); if (!b || b.created_by_staff_id !== staff || !assignedOffering(staff, b.subject_offering_id)) return err(res, 'Record batch not found in your assignments.', 404);
  if (!['DRAFT', 'RETURNED_TO_FACULTY'].includes(b.status)) return err(res, 'This batch cannot be submitted in its current state.');
  tx(() => { run('UPDATE record_batches SET status=\'SUBMITTED_TO_TUTOR\',submitted_at=? WHERE id=?', now(), id); const tutor = q(`SELECT sp.user_id FROM class_tutor_assignments a JOIN staff_profiles sp ON sp.id=a.staff_id WHERE a.class_group_id=? AND a.ends_on IS NULL`, b.class_group_id); if (tutor) notify(tutor.user_id, 'RECORD_SUBMITTED', 'Subject records submitted', 'Faculty submitted a record batch for tutor review.', id); audit(req.user.id, 'BATCH_SUBMITTED', 'record_batch', id); }); res.json({ ok: true });
});
app.post('/api/tutor/batches/:id/review', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const id = safeInt(req.params.id), decision = String(req.body?.decision || ''), reason = String(req.body?.reason || '').trim(), b = id && q('SELECT * FROM record_batches WHERE id=?', id), tutor = reqRole(req.user.id, 'CLASS_TUTOR');
  if (!b || !tutor?.class_group_id || b.class_group_id !== tutor.class_group_id) return err(res, 'Record batch is outside your assigned class.', 403);
  if (b.status !== 'SUBMITTED_TO_TUTOR') return err(res, 'Only submitted batches can be reviewed.'); if (!['ACCEPT', 'RETURN'].includes(decision) || (decision === 'RETURN' && reason.length < 4)) return err(res, 'Choose accept or provide a meaningful return reason.');
  const status = decision === 'ACCEPT' ? 'ACCEPTED_BY_TUTOR' : 'RETURNED_TO_FACULTY'; tx(() => { run('UPDATE record_batches SET status=? WHERE id=?', status, id); const user = q('SELECT user_id FROM staff_profiles WHERE id=?', b.created_by_staff_id); notify(user.user_id, decision === 'ACCEPT' ? 'RECORD_ACCEPTED' : 'RECORD_RETURNED', decision === 'ACCEPT' ? 'Tutor accepted records' : 'Tutor returned records', reason || 'Your subject records were accepted.', id); audit(req.user.id, `TUTOR_${decision}`, 'record_batch', id, reason); }); res.json({ ok: true, status });
});
app.post('/api/tutor/packages', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const tutor = reqRole(req.user.id, 'CLASS_TUTOR'); if (!tutor?.class_group_id) return err(res, 'No class is assigned to this tutor.', 403); const group = tutor.class_group_id;
  const offerings = all('SELECT id FROM subject_offerings WHERE class_group_id=? AND status=\'ACTIVE\'', group); if (!offerings.length) return err(res, 'This class has no active subject offerings.');
  const ids = []; for (const o of offerings) { for (const kind of ['ATTENDANCE', 'MARKS']) { const b = q('SELECT id,status FROM record_batches WHERE subject_offering_id=? AND record_kind=? ORDER BY revision_no DESC LIMIT 1', o.id, kind); if (!b || !['ACCEPTED_BY_TUTOR', 'APPROVED'].includes(b.status)) return err(res, 'Class package is incomplete: each active subject needs accepted attendance and marks.', 409); ids.push(b); } }
  try { const id = tx(() => { const rev = q('SELECT COALESCE(MAX(revision_no),0)+1 n FROM class_packages WHERE class_group_id=?', group).n; const r = run('INSERT INTO class_packages(institution_id,class_group_id,revision_no,status,submitted_by_staff_id) VALUES(1,?,?,\'DRAFT\',?)', group, rev, staffId(req.user.id)); const packageId = Number(r.lastInsertRowid); for (const b of ids) run('INSERT INTO class_package_items(institution_id,package_id,class_group_id,record_batch_id,hod_status) VALUES(1,?,?,?,?)', packageId, group, b.id, b.status === 'APPROVED' ? 'APPROVED' : 'PENDING'); audit(req.user.id, 'PACKAGE_CREATED', 'class_package', packageId); return packageId; }); res.status(201).json({ id }); } catch { return err(res, 'Unable to create the package.'); }
});
app.post('/api/tutor/packages/:id/submit', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const id = safeInt(req.params.id), t = reqRole(req.user.id, 'CLASS_TUTOR'), p = id && q('SELECT * FROM class_packages WHERE id=?', id); if (!p || !t?.class_group_id || p.class_group_id !== t.class_group_id) return err(res, 'Package is outside your assigned class.', 403); if (p.status !== 'DRAFT') return err(res, 'Package is not a draft.');
  tx(() => { run('UPDATE class_packages SET status=\'SUBMITTED_TO_HOD\',submitted_at=? WHERE id=?', now(), id); run("UPDATE record_batches SET status='IN_HOD_PACKAGE' WHERE id IN (SELECT record_batch_id FROM class_package_items WHERE package_id=? AND hod_status='PENDING') AND status='ACCEPTED_BY_TUTOR'", id); const hod = reqRoleFromStaffDepartment(p.class_group_id); if (hod) notify(hod.user_id, 'PACKAGE_SUBMITTED', 'Class package submitted', 'A complete class package is ready for HOD review.', id); audit(req.user.id, 'PACKAGE_SUBMITTED', 'class_package', id); }); res.json({ ok: true });
});
function reqRoleFromStaffDepartment(groupId) { const info = q(`SELECT d.id department_id FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id JOIN departments d ON d.id=p.department_id WHERE cg.id=?`, groupId); if (!info) return null; return q("SELECT u.id user_id FROM department_head_appointments dha JOIN staff_profiles sp ON sp.id=dha.staff_id JOIN users u ON u.id=sp.user_id WHERE dha.department_id=? AND dha.ends_on IS NULL", info.department_id); }
app.post('/api/hod/items/:id/decision', auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
  const itemId = safeInt(req.params.id), decision = String(req.body?.decision || ''), reason = String(req.body?.reason || '').trim(); if (!itemId || !['APPROVE', 'RETURN'].includes(decision) || (decision === 'RETURN' && reason.length < 4)) return err(res, 'Choose approve or provide a meaningful return reason.');
  const item = q(`SELECT cpi.id,cpi.hod_status,cpi.package_id,cp.class_group_id,cp.status package_status,rb.id batch_id,rb.status batch_status,rb.created_by_staff_id,so.id offering_id,p.department_id
 FROM class_package_items cpi JOIN class_packages cp ON cp.id=cpi.package_id JOIN record_batches rb ON rb.id=cpi.record_batch_id JOIN subject_offerings so ON so.id=rb.subject_offering_id
 JOIN class_groups cg ON cg.id=cp.class_group_id JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id JOIN programs p ON p.id=sc.program_id WHERE cpi.id=?`, itemId);
  if (!item || item.department_id !== roleDept(req.user.id)) return err(res, 'Approval item is outside your department.', 403); if (item.package_status !== 'SUBMITTED_TO_HOD' && item.package_status !== 'PARTIALLY_APPROVED') return err(res, 'Package is not awaiting review.'); if (item.hod_status !== 'PENDING') return err(res, 'This item already has a decision.');
  const hs = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED', bs = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED_BY_HOD';
  tx(() => { run('UPDATE class_package_items SET hod_status=?,reviewer_user_id=?,review_note=?,decided_at=? WHERE id=?', hs, req.user.id, reason || null, now(), itemId); run('UPDATE record_batches SET status=? WHERE id=?', bs, item.batch_id); const pending = q("SELECT COUNT(*) n FROM class_package_items WHERE package_id=? AND hod_status='PENDING'", item.package_id).n; const returned = q("SELECT COUNT(*) n FROM class_package_items WHERE package_id=? AND hod_status='RETURNED'", item.package_id).n; const finalStatus = pending ? 'PARTIALLY_APPROVED' : returned ? 'RETURNED' : 'APPROVED'; run('UPDATE class_packages SET status=? WHERE id=?', finalStatus, item.package_id); const faculty = q('SELECT user_id FROM staff_profiles WHERE id=?', item.created_by_staff_id); notify(faculty.user_id, decision === 'APPROVE' ? 'RECORD_FINAL' : 'RECORD_RETURNED', decision === 'APPROVE' ? 'HOD approved record' : 'HOD returned record', reason || 'HOD approved the record as final.', item.batch_id); audit(req.user.id, `HOD_${decision}`, 'class_package_item', itemId, reason); }); res.json({ ok: true, status: hs });
});
app.post('/api/tutor/progression', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const t = reqRole(req.user.id, 'CLASS_TUTOR'), enrollment = safeInt(req.body?.enrollmentId), target = safeInt(req.body?.targetSemesterId), reason = String(req.body?.reason || '').trim(); if (!t?.class_group_id || !enrollment || !target || reason.length < 4) return err(res, 'Provide a student, target semester, and reason.');
  const cg = q('SELECT tutor_progression_allowed FROM class_groups WHERE id=?', t.class_group_id);
  if (cg && cg.tutor_progression_allowed === 0) return err(res, 'Progression submissions for this class are currently locked by the Department Head.', 403);
  const e = q('SELECT se.id,se.program_enrollment_id,se.semester_id FROM semester_enrollments se WHERE se.id=? AND se.class_group_id=?', enrollment, t.class_group_id); const s = q('SELECT id FROM semesters WHERE id=? AND institution_id=1', target); if (!e || !s) return err(res, 'Student or target semester is invalid.', 403);
  const r = run('INSERT INTO progression_requests(institution_id,program_enrollment_id,from_semester_enrollment_id,target_semester_id,requested_by_staff_id,reason) VALUES(1,?,?,?,?,?)', e.program_enrollment_id, e.id, target, staffId(req.user.id), reason); audit(req.user.id, 'PROGRESSION_REQUESTED', 'progression_request', Number(r.lastInsertRowid), reason); const hod = reqRoleFromStaffDepartment(t.class_group_id); if (hod) notify(hod.user_id, 'PROGRESSION_REQUESTED', 'Progression request', 'Tutor submitted a student progression request.', Number(r.lastInsertRowid)); res.status(201).json({ id: Number(r.lastInsertRowid) });
});
app.post(['/api/hod/progression/:id/decision', '/api/hod/progression/:id/approve', '/api/hod/progression/:id/deny'], auth, csrf, requireRole('DEPARTMENT_HEAD'), (req, res) => {
  const id = safeInt(req.params.id);
  let decision = String(req.body?.decision || '').toUpperCase();
  if (!decision && req.path.endsWith('/approve')) decision = 'APPROVE';
  if (!decision && req.path.endsWith('/deny')) decision = 'DENY';
  const reason = String(req.body?.reason || '').trim(), targetClass = safeInt(req.body?.targetClassGroupId);
  const p = id && q(`SELECT pr.*,se.class_group_id,se.semester_id source_semester_id,spe.program_id,sem.semester_no source_no
   FROM progression_requests pr JOIN semester_enrollments se ON se.id=pr.from_semester_enrollment_id JOIN semesters sem ON sem.id=se.semester_id
   JOIN student_program_enrollments spe ON spe.id=pr.program_enrollment_id WHERE pr.id=?`, id);
  if (!p || !['APPROVE', 'RETURN', 'DENY'].includes(decision) || (decision !== 'APPROVE' && reason.length < 4)) return err(res, 'Progression decision or reason is invalid.');
  const dep = roleDept(req.user.id), own = reqRoleFromStaffDepartment(p.class_group_id); if (!own || own.user_id !== req.user.id || !dep) return err(res, 'Request is outside your department.', 403);
  try {
    require('./lib/cohort-lifecycle').assertClassGroupMutable(db, p.class_group_id);
  } catch (archErr) {
    return err(res, archErr.message, archErr.status || 403);
  }
  if (p.status !== 'PENDING') return err(res, 'Request is no longer pending.');
  let target = null; if (decision === 'APPROVE') {
    target = targetClass && q(`SELECT cg.id,cg.semester_id,cg.academic_year_id,sc.program_id,ts.semester_no FROM class_groups cg JOIN semesters ts ON ts.id=cg.semester_id JOIN scheme_versions sv ON sv.id=ts.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id WHERE cg.id=? AND cg.institution_id=1 AND cg.status='ACTIVE'`, targetClass);
    if (!target || target.semester_id !== p.target_semester_id || target.program_id !== p.program_id || target.semester_no !== p.source_no + 1) return err(res, 'Choose the next-semester class group for this student.', 409);
    const fromCgAy = q('SELECT academic_year_id FROM class_groups WHERE id=?', p.class_group_id)?.academic_year_id;
    if (p.source_no % 2 === 0 && fromCgAy && target.academic_year_id === fromCgAy) {
      return err(res, `Even-to-Odd progression (S${p.source_no} -> S${target.semester_no}) requires selecting a class group in the next Academic Year (1 Odd + 1 Even cap).`, 400);
    }
  }
  const status = { APPROVE: 'APPROVED', RETURN: 'RETURNED', DENY: 'DENIED' }[decision]; try { tx(() => { if (decision === 'APPROVE') { run("UPDATE semester_enrollments SET status='COMPLETED',completed_on=date('now') WHERE id=? AND status='ACTIVE'", p.from_semester_enrollment_id); run("INSERT INTO semester_enrollments(institution_id,program_enrollment_id,semester_id,academic_year_id,class_group_id,started_on) VALUES(1,?,?,?,?,date('now'))", p.program_enrollment_id, target.semester_id, target.academic_year_id, target.id); const cgBatch = targetClass && q('SELECT academic_batch_id FROM class_groups WHERE id=?', targetClass); if (cgBatch?.academic_batch_id) run('UPDATE academic_batches SET current_semester=MAX(current_semester, ?), current_class_group_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', target.semester_no, targetClass, cgBatch.academic_batch_id); } run('UPDATE progression_requests SET status=?,decided_at=?,decided_by=? WHERE id=?', status, now(), req.user.id, id); const student = q('SELECT sp.user_id FROM student_program_enrollments spe JOIN student_profiles sp ON sp.id=spe.student_id WHERE spe.id=?', p.program_enrollment_id); notify(student.user_id, 'PROGRESSION_DECIDED', 'Progression request ' + status.toLowerCase(), reason || 'Your semester progression was approved.', id); audit(req.user.id, `PROGRESSION_${decision}`, 'progression_request', id, reason); }); res.json({ ok: true, status }); } catch { return err(res, 'Unable to apply progression. The student may already have an active target-semester enrollment.', 409); }
});
app.post('/api/activity', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const t = reqRole(req.user.id, 'CLASS_TUTOR'), date = String(req.body?.date || ''), name = String(req.body?.name || '').trim(), minutes = Number(req.body?.minutes), ids = Array.isArray(req.body?.enrollmentIds) ? req.body.enrollmentIds.map(safeInt) : [];
  if (!t?.class_group_id || !/^20\d\d-\d\d-\d\d$/.test(date) || name.length < 3 || !Number.isInteger(minutes) || minutes < 1 || minutes > 720 || !ids.length) return err(res, 'Activity session fields are invalid.');
  try {
    require('./lib/cohort-lifecycle').assertClassGroupMutable(db, t.class_group_id);
  } catch (archErr) {
    return err(res, archErr.message, archErr.status || 403);
  }
  const sid = tx(() => { const r = run('INSERT INTO additional_activity_sessions(institution_id,class_group_id,activity_name,session_date,duration_minutes,status,created_by_staff_id) VALUES(1,?,?,?,? ,\'SUBMITTED\',?)', t.class_group_id, name, date, minutes, staffId(req.user.id)); const id = Number(r.lastInsertRowid); for (const en of ids) { if (!en || !q('SELECT id FROM semester_enrollments WHERE id=? AND class_group_id=?', en, t.class_group_id)) throw new Error('Student is not in your assigned class.'); run('INSERT INTO additional_activity_attendance(institution_id,activity_session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,?,?,?,\'PRESENT\',?)', id, t.class_group_id, en, req.user.id); } audit(req.user.id, 'ACTIVITY_ATTENDANCE_CREATED', 'activity_session', id); return id; }); res.status(201).json({ id: sid });
});
app.post('/api/admin/users', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
  const name = String(req.body?.name || '').trim(), login = String(req.body?.username || '').trim().toLowerCase(), employeeNo = String(req.body?.employeeNo || '').trim().toUpperCase(), departmentId = safeInt(req.body?.departmentId), role = String(req.body?.role || '');
  if (name.length < 3 || name.length > 160 || !/^[a-z0-9._-]{3,48}$/.test(login) || !/^[A-Z0-9-]{3,30}$/.test(employeeNo) || !departmentId || !['PRINCIPAL', 'FACULTY', 'CLASS_TUTOR', 'DEPARTMENT_HEAD'].includes(role)) return err(res, 'Enter valid staff identity, department, and permitted role.');
  if (!q('SELECT id FROM departments WHERE id=? AND institution_id=1', departmentId)) return err(res, 'Department not found.');
  if (role === 'PRINCIPAL' && q("SELECT id FROM user_roles WHERE role_code='PRINCIPAL' AND revoked_at IS NULL LIMIT 1")) return err(res, 'A Principal account is already assigned.');
  const tempPassword = DEFAULT_ACCOUNT_PASSWORD;
  const hash = passwordHash(tempPassword);
  try {
    const resObj = tx(() => {
      const u = run('INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)', name, hash).lastInsertRowid; run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'USERNAME',?)", u, login); run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'EMPLOYEE_NO',?)", u, employeeNo.toLowerCase());
      const rawEmail = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
      if (rawEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) throw new Error('Enter a valid email address.');
        if (q("SELECT id FROM user_identifiers WHERE institution_id=1 AND kind='EMAIL' AND (blind_hash=? OR value_normalized=?)", hashLookup(rawEmail), rawEmail)) {
          throw new Error('Email is already in use.');
        }
        const encEmail = encryptField(rawEmail);
        const blindEmail = hashLookup(rawEmail);
        run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,'EMAIL',?,?)", u, encEmail, blindEmail);
        run("UPDATE users SET email_encrypted=?,email_hash=? WHERE id=?", encEmail, blindEmail, u);
      }
      const st = run('INSERT INTO staff_profiles(institution_id,user_id,employee_no,legal_name) VALUES(1,?,?,?)', u, employeeNo, name).lastInsertRowid; run("INSERT INTO staff_department_memberships(institution_id,staff_id,department_id,starts_on) VALUES(1,?,?,date('now'))", st, departmentId); run('INSERT INTO user_roles(institution_id,user_id,role_code,department_id) VALUES(1,?,?,?)', u, role, role === 'PRINCIPAL' ? null : departmentId);
      if (role === 'DEPARTMENT_HEAD') { run("INSERT INTO department_head_appointments(institution_id,department_id,staff_id,starts_on,appointed_by,notes) VALUES(1,?,?,date('now'),?,'Appointed by Admin')", departmentId, st, req.user.id); }
      audit(req.user.id, 'STAFF_ACCOUNT_CREATED', 'user', Number(u), `Provisioned ${role}`); return { userId: Number(u), staffId: Number(st) };
    }); res.status(201).json({ id: resObj.userId, staffId: resObj.staffId, username: login, temporaryPassword: tempPassword, oneTime: true });
  } catch { return err(res, 'Username or employee number is already in use.'); }
});
app.post('/api/tutor/students', auth, csrf, requireRole('CLASS_TUTOR'), (req, res) => {
  const tutor = reqRole(req.user.id, 'CLASS_TUTOR'), name = String(req.body?.legalName || '').trim(), reg = String(req.body?.registerNumber || '').trim().toUpperCase(); if (!tutor?.class_group_id || name.length < 3 || name.length > 160 || ! /^[A-Z0-9-]{4,40}$/.test(reg)) return err(res, 'Enter a valid student name and register number.');
  const group = q(`SELECT cg.id,cg.semester_id,cg.academic_year_id,sv.id scheme_version_id,sc.program_id FROM class_groups cg JOIN semesters sem ON sem.id=cg.semester_id JOIN scheme_versions sv ON sv.id=sem.scheme_version_id JOIN schemes sc ON sc.id=sv.scheme_id WHERE cg.id=? AND cg.institution_id=1`, tutor.class_group_id); if (!group) return err(res, 'Assigned class not found.');
  const cohortLifecycle = require('./lib/cohort-lifecycle');
  let gateCheck;
  try {
    gateCheck = cohortLifecycle.checkStudentAdmissionGate(db, {
      classGroupId: tutor.class_group_id,
      requestedEntryType: String(req.body?.entryType || req.body?.admissionCategory || '').toLowerCase() === 'lateral' ? 'lateral' : 'regular'
    });
  } catch (gateErr) {
    return err(res, gateErr.message, gateErr.status || 403);
  }
  const intakeId = cohortLifecycle.ensureIntakeForClassGroup(db, group.id, gateCheck.entryType);
  if (!intakeId) return err(res, 'No open active intake is configured for this programme and scheme.', 409);
  const tempPassword = DEFAULT_ACCOUNT_PASSWORD;
  const hash = passwordHash(tempPassword);
  try { const student = tx(() => { const user = run('INSERT INTO users(institution_id,display_name,password_hash,must_change_password) VALUES(1,?,?,1)', name, hash).lastInsertRowid; run("INSERT INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,'REGISTER_NO',?)", user, reg.toLowerCase()); const sp = run('INSERT INTO student_profiles(institution_id,user_id,register_number,legal_name,cohort_id,entry_type,academic_status,admission_cohort_year) VALUES(1,?,?,?,?,?,?,?)', user, reg, name, gateCheck.cohort?.id || null, gateCheck.entryType || 'regular', 'active', gateCheck.cohort?.cohort_code || null).lastInsertRowid; run("INSERT INTO user_roles(institution_id,user_id,role_code) VALUES(1,?,'STUDENT')", user); const pe = run("INSERT INTO student_program_enrollments(institution_id,student_id,intake_id,program_id,scheme_version_id,admitted_on) VALUES(1,?,?,?,?,date('now'))", sp, intakeId, group.program_id, group.scheme_version_id).lastInsertRowid; const se = run("INSERT INTO semester_enrollments(institution_id,program_enrollment_id,semester_id,academic_year_id,class_group_id,started_on) VALUES(1,?,?,?,?,date('now'))", pe, group.semester_id, group.academic_year_id, group.id).lastInsertRowid; audit(req.user.id, 'STUDENT_ADMITTED', 'student', Number(sp)); return { studentId: Number(sp), enrollmentId: Number(se) }; }); res.status(201).json({ ...student, username: reg, temporaryPassword: tempPassword, oneTime: true }); } catch { return err(res, 'Register number is already in use or admission could not be completed.'); }
});
const portalCtx = { db, q, all, run, tx, audit, notify, err, safeInt, auth, csrf, requireRole, roleDept, staffId, passwordHash, now, crypto, isProd, encryptField, decryptField, hashLookup, DEFAULT_ACCOUNT_PASSWORD };
attachAdminPortal(app, portalCtx);
attachPrincipalPortal(app, portalCtx);
attachHodPortal(app, portalCtx);
attachFacultyPortal(app, portalCtx);
attachStudentPortal(app, portalCtx);
attachMinorPortal(app, portalCtx);
attachAttendanceUnlockPortal(app, portalCtx);
attachPrintPortal(app, portalCtx);
app.use('/api', auth);
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use((err, req, res, next) => { if (res.headersSent) return next(err); const status = err.status || (err.code === 'ERR_DECRYPTION_FAILED' ? 400 : 500); res.status(status).json({ error: status < 500 ? (err.message || 'Request failed.') : 'An unexpected server error occurred.' }); });
const server = app.listen(port, '0.0.0.0', () => console.log(`IET One listening on http://localhost:${port}`));
module.exports = { app, server, db };
