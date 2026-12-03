const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-print-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = Number(36000 + Math.floor(Math.random() * 400));
let child, base;
const sessions = {};

async function request(url, session, method = 'GET', body) {
  const h = {};
  if (session?.cookie) h.cookie = session.cookie;
  if (body !== undefined) {
    h['content-type'] = 'application/json';
    h['x-csrf-token'] = session.csrf || '';
  }
  const r = await fetch(base + url, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (url === '/api/auth/login' && r.headers.get('set-cookie')) {
    session.cookie = r.headers.get('set-cookie').split(';')[0];
  }
  return { status: r.status, data, headers: r.headers };
}

async function login(username, password) {
  const s = {};
  const r = await request('/api/auth/login', s, 'POST', { username, password });
  assert.equal(r.status, 200, `Login failed for ${username}: ${JSON.stringify(r.data)}`);
  const me = await request('/api/me', s);
  assert.equal(me.status, 200);
  s.csrf = me.data.csrfToken;
  s.user = me.data.user;
  return s;
}

before(async () => {
  base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    PORT: String(port),
    DB_PATH: dbPath,
    NODE_ENV: 'test',
    SEED_DEMO: 'true',
    SESSION_SECRET: 'test-print-secret-at-least-32-chars-long-xxx'
  };

  child = spawn(process.execPath, [path.resolve(__dirname, '../server.js')], {
    cwd: path.resolve(__dirname, '..'),
    env,
    stdio: 'ignore'
  });

  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ready, 'Server failed to start');

  sessions.admin = await login('admin', 'IEToneAdmin!26');
  sessions.principal = await login('principal', 'IETonePrincipal!26');
  sessions.hod = await login('hod', 'IEToneHod!26');
  sessions.faculty = await login('faculty', 'IEToneFaculty!26');
  sessions.student = await login('IET26CSE001', 'IEToneStudent!26');
});

after(() => {
  if (child) child.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('Print Templates: Database Migration 014 seeds singleton letterhead and unified report templates', async () => {
  const res = await request('/api/admin/print-templates', sessions.admin);
  assert.equal(res.status, 200);
  assert.ok(res.data.letterhead);
  assert.equal(res.data.letterhead.institution_name, 'Institute of Engineering and Technology, University of Calicut');
  assert.equal(res.data.letterhead.font_size_pt, 10);
  assert.equal(res.data.letterhead.margin_top_mm, 12);
  assert.equal(res.data.letterhead.margin_right_mm, 12);
  assert.equal(res.data.letterhead.margin_bottom_mm, 12);
  assert.equal(res.data.letterhead.margin_left_mm, 12);
  assert.equal(res.data.letterhead.show_outline_border, 1);
  assert.equal(res.data.letterhead.outline_border_style, 'solid');

  // Verify all 6 unified templates + student_record_card are present in registry
  const reg = res.data.registries;
  assert.ok(reg.monthly_attendance_report);
  assert.ok(reg.semester_attendance_report);
  assert.ok(reg.subject_attendance_report);
  assert.ok(reg.assignment_marks_report);
  assert.ok(reg.series_exam_marks_report);
  assert.ok(reg.internal_marks_report);
  assert.ok(reg.student_record_card);

  // Verify the exact required column headers in registry
  const assignmentCols = reg.assignment_marks_report.available_columns.map(c => c.label);
  assert.ok(assignmentCols.includes('Final Assignment Mark'), 'Must have Final Assignment Mark');

  const seriesCols = reg.series_exam_marks_report.available_columns.map(c => c.label);
  assert.ok(seriesCols.includes('Final Series Exam Mark'), 'Must have Final Series Exam Mark');

  const internalCols = reg.internal_marks_report.available_columns.map(c => c.label);
  assert.ok(internalCols.includes('Final Internal Mark'), 'Must have Final Internal Mark');
});

test('Print Templates: Admin endpoints enforce strict RBAC (reject non-admin with 403)', async () => {
  // Faculty attempts Admin GET
  const g1 = await request('/api/admin/print-templates', sessions.faculty);
  assert.equal(g1.status, 403);

  // HoD attempts letterhead update
  const p1 = await request('/api/admin/print-templates/letterhead', sessions.hod, 'PUT', {
    institution_name: 'Hacked Name'
  });
  assert.equal(p1.status, 403);

  // Faculty attempts template update
  const p2 = await request('/api/admin/print-templates/monthly_attendance_report', sessions.faculty, 'PUT', {
    report_heading: 'Hacked Heading'
  });
  assert.equal(p2.status, 403);

  // HoD attempts reset
  const r1 = await request('/api/admin/print-templates/monthly_attendance_report/reset', sessions.hod, 'POST', {});
  assert.equal(r1.status, 403);
});

test('Print Templates: Public/Authenticated endpoint accessible by all authenticated roles', async () => {
  // Admin
  const a = await request('/api/print-templates/monthly_attendance_report', sessions.admin);
  assert.equal(a.status, 200);
  assert.equal(a.data.template.report_type, 'monthly_attendance_report');

  // Faculty
  const f = await request('/api/print-templates/internal_marks_report', sessions.faculty);
  assert.equal(f.status, 200);
  assert.equal(f.data.template.report_type, 'internal_marks_report');

  // HoD
  const h = await request('/api/print-templates/semester_attendance_report', sessions.hod);
  assert.equal(h.status, 200);
  assert.equal(h.data.template.report_type, 'semester_attendance_report');

  // Invalid report type
  const bad = await request('/api/print-templates/invalid_random_report', sessions.faculty);
  assert.equal(bad.status, 400);
});

test('Print Templates: Admin updates Letterhead settings with 4 margins and outline border', async () => {
  // Invalid font size (< 8 or > 13)
  const badFont = await request('/api/admin/print-templates/letterhead', sessions.admin, 'PUT', {
    institution_name: 'Valid Name',
    font_size_pt: 7,
    margin_top_mm: 12
  });
  assert.equal(badFont.status, 400);

  // Invalid margin (< 5 or > 30)
  const badMarginLow = await request('/api/admin/print-templates/letterhead', sessions.admin, 'PUT', {
    institution_name: 'Valid Name',
    font_size_pt: 11,
    margin_top_mm: 3
  });
  assert.equal(badMarginLow.status, 400);

  const badMarginHigh = await request('/api/admin/print-templates/letterhead', sessions.admin, 'PUT', {
    institution_name: 'Valid Name',
    font_size_pt: 11,
    margin_top_mm: 35
  });
  assert.equal(badMarginHigh.status, 400);

  // Invalid logo data url
  const badLogo = await request('/api/admin/print-templates/letterhead', sessions.admin, 'PUT', {
    institution_name: 'Valid Name',
    font_size_pt: 11,
    margin_top_mm: 14,
    logo_data_url: 'not-a-data-url'
  });
  assert.equal(badLogo.status, 400);

  // Valid 1x1 transparent PNG data URL
  const validLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  const update = await request('/api/admin/print-templates/letterhead', sessions.admin, 'PUT', {
    institution_name: 'IET Calicut — Official Autonomous Center',
    subtitle: 'Affiliated to University of Calicut',
    address_line: 'Kohinoor, Thenhipalam, Malappuram 673636',
    logo_data_url: validLogo,
    show_logo: true,
    watermark_text: 'IET CONFIDENTIAL TEST',
    show_watermark: true,
    font_size_pt: 11,
    margin_top_mm: 14,
    margin_right_mm: 14,
    margin_bottom_mm: 14,
    margin_left_mm: 14,
    show_outline_border: 1,
    outline_border_style: 'double',
    outline_border_width_px: 1.5,
    outline_inner_padding_mm: 8,
    footer_note: 'Official Examination Controller Document',
    show_page_numbers: true
  });
  assert.equal(update.status, 200);
  assert.equal(update.data.letterhead.institution_name, 'IET Calicut — Official Autonomous Center');
  assert.equal(update.data.letterhead.font_size_pt, 11);
  assert.equal(update.data.letterhead.margin_top_mm, 14);
  assert.equal(update.data.letterhead.margin_right_mm, 14);
  assert.equal(update.data.letterhead.show_outline_border, 1);
  assert.equal(update.data.letterhead.outline_border_style, 'double');
  assert.equal(update.data.letterhead.outline_inner_padding_mm, 8);
  assert.equal(update.data.letterhead.show_watermark, true);
  assert.equal(update.data.letterhead.logo_data_url, validLogo);

  // Verify persistence via public endpoint
  const check = await request('/api/print-templates/monthly_attendance_report', sessions.faculty);
  assert.equal(check.status, 200);
  assert.equal(check.data.letterhead.institution_name, 'IET Calicut — Official Autonomous Center');
  assert.equal(check.data.letterhead.font_size_pt, 11);
  assert.equal(check.data.letterhead.margin_top_mm, 14);
  assert.equal(check.data.letterhead.outline_border_style, 'double');
});

test('Print Templates: Admin customizes Report Template with display_options', async () => {
  const getOrig = await request('/api/print-templates/monthly_attendance_report', sessions.admin);
  const origCols = getOrig.data.template.columns;

  // Custom re-ordering: update label and toggle
  const customCols = origCols.map(c => {
    if (c.key === 'reg_no') return { ...c, label: 'University Roll / Reg No' };
    if (c.key === 'monthly_pct') return { ...c, enabled: false };
    return c;
  });

  const update = await request('/api/admin/print-templates/monthly_attendance_report', sessions.admin, 'PUT', {
    report_heading: 'OFFICIAL MONTHLY RECORD OF ATTENDANCE',
    page_orientation: 'landscape',
    metadata_fields: ['academic_year', 'department', 'batch', 'subject', 'faculty', 'print_date'],
    columns: customCols,
    signatures: [
      { key: 'faculty', label: 'Course Instructor', enabled: true },
      { key: 'tutor', label: 'Batch Counselor', enabled: true },
      { key: 'hod', label: 'Department Chair', enabled: true }
    ],
    show_provisional_banner: false,
    display_options: {
      daily_cell_format: 'attended_of_total',
      dense_table: true
    }
  });

  assert.equal(update.status, 200);
  assert.equal(update.data.template.report_heading, 'OFFICIAL MONTHLY RECORD OF ATTENDANCE');
  assert.equal(update.data.template.page_orientation, 'landscape');
  assert.equal(update.data.template.show_provisional_banner, false);
  assert.equal(update.data.template.display_options.daily_cell_format, 'attended_of_total');

  const regNoCol = update.data.template.columns.find(c => c.key === 'reg_no');
  assert.equal(regNoCol.label, 'University Roll / Reg No');

  const monthlyPctCol = update.data.template.columns.find(c => c.key === 'monthly_pct');
  assert.equal(monthlyPctCol.enabled, false);

  const facultySig = update.data.template.signatures.find(s => s.key === 'faculty');
  assert.equal(facultySig.label, 'Course Instructor');
});

test('Print Templates: Validation rejects invalid columns or zero enabled columns', async () => {
  // Reject non-existent column key
  const badKey = await request('/api/admin/print-templates/monthly_attendance_report', sessions.admin, 'PUT', {
    report_heading: 'TEST',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year'],
    columns: [{ key: 'non_existent_key_xyz', label: 'Invalid', enabled: true }],
    signatures: [{ key: 'faculty', label: 'Faculty', enabled: true }],
    show_provisional_banner: true
  });
  assert.equal(badKey.status, 400);

  // Reject zero enabled columns
  const zeroEnabled = await request('/api/admin/print-templates/monthly_attendance_report', sessions.admin, 'PUT', {
    report_heading: 'TEST',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: false },
      { key: 'student_name', label: 'Name', enabled: false }
    ],
    signatures: [{ key: 'faculty', label: 'Faculty', enabled: true }],
    show_provisional_banner: true
  });
  assert.equal(zeroEnabled.status, 400);
});

test('Print Templates: Admin resets Report Template to system default', async () => {
  const reset = await request('/api/admin/print-templates/monthly_attendance_report/reset', sessions.admin, 'POST', {});
  assert.equal(reset.status, 200);
  assert.equal(reset.data.template.report_heading, 'MONTHLY ATTENDANCE REPORT');
  assert.equal(reset.data.template.page_orientation, 'landscape');
  assert.equal(reset.data.template.show_provisional_banner, true);

  const monthlyPctCol = reset.data.template.columns.find(c => c.key === 'monthly_pct');
  assert.equal(monthlyPctCol.enabled, true);

  const facultySig = reset.data.template.signatures.find(s => s.key === 'faculty');
  assert.equal(facultySig.label, 'Subject Faculty');
});

test('Print Templates: Report data endpoints return structured printable payload', async () => {
  // Call internal_marks_report data endpoint
  const res = await request('/api/reports/internal_marks_report/data?batch_id=1&subject_id=1', sessions.faculty);
  assert.equal(res.status, 200);
  assert.ok(res.data.letterhead, 'Must include letterhead');
  assert.ok(res.data.template, 'Must include template');
  assert.ok(res.data.report_meta, 'Must include report_meta');
  assert.ok(Array.isArray(res.data.columns), 'Must include columns array');
  assert.ok(Array.isArray(res.data.rows), 'Must include rows array');
  assert.ok(Array.isArray(res.data.signatures), 'Must include signatures array');

  // Verify Minor scope works cleanly
  const minorRes = await request('/api/reports/internal_marks_report/data?scope=minor&minor_track_id=1', sessions.faculty);
  assert.equal(minorRes.status, 200);
  assert.equal(minorRes.data.report_meta.programme_badge, 'B.Tech Minor Programme');

  // Bug 2: Test live reports with offeringId
  const monthlyRes = await request('/api/reports/monthly_attendance_report/data?offeringId=1&month=2026-11', sessions.faculty);
  assert.equal(monthlyRes.status, 200);
  assert.ok(monthlyRes.data.report_meta);
  assert.ok(Array.isArray(monthlyRes.data.rows));

  const semesterRes = await request('/api/reports/semester_attendance_report/data?offeringId=1', sessions.faculty);
  assert.equal(semesterRes.status, 200);
  assert.ok(semesterRes.data.report_meta);
  assert.ok(Array.isArray(semesterRes.data.rows));

  const subjectRes = await request('/api/reports/subject_attendance_report/data?offeringId=1', sessions.faculty);
  assert.equal(subjectRes.status, 200);
  assert.ok(subjectRes.data.report_meta);
  assert.ok(Array.isArray(subjectRes.data.rows));

  const assignRes = await request('/api/reports/assignment_marks_report/data?offeringId=1', sessions.faculty);
  assert.equal(assignRes.status, 200);
  assert.ok(assignRes.data.report_meta);
  assert.ok(Array.isArray(assignRes.data.rows));

  const seriesRes = await request('/api/reports/series_exam_marks_report/data?offeringId=1', sessions.faculty);
  assert.equal(seriesRes.status, 200);
  assert.ok(seriesRes.data.report_meta);
  assert.ok(Array.isArray(seriesRes.data.rows));

  // Bug 2: Test classGroupId queries for Class Tutor print
  const tutorMonthlyRes = await request('/api/reports/monthly_attendance_report/data?classGroupId=1&month=2026-11', sessions.faculty);
  assert.equal(tutorMonthlyRes.status, 200);
  assert.ok(tutorMonthlyRes.data.report_meta);
  assert.ok(Array.isArray(tutorMonthlyRes.data.rows));

  const tutorSemesterRes = await request('/api/reports/semester_attendance_report/data?classGroupId=1', sessions.faculty);
  assert.equal(tutorSemesterRes.status, 200);
  assert.ok(tutorSemesterRes.data.report_meta);
  assert.ok(Array.isArray(tutorSemesterRes.data.rows));
});
