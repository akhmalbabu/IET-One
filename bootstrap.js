const { passwordHash, encryptField, hashLookup } = require('./crypto-utils');
const { DEFAULT_TEMPLATES, DEFAULT_LETTERHEAD } = require('./print-registry');

function bootstrapProductionDb(db) {
  const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim();
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@ietone.local').trim();
  const adminPassword = process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD;
  if (!adminPassword?.trim()) {
    throw new Error('Set ADMIN_PASSWORD or ADMIN_INITIAL_PASSWORD before bootstrapping the administrator account.');
  }

  const exec = (sql, ...p) => db.prepare(sql).run(...p);
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Institution Foundation (Required for institution_id FK)
    exec("INSERT OR IGNORE INTO institutions(id,code,name) VALUES(1,'IET-CALICUT','IET One - University of Calicut')");

    // 2. System Roles (RBAC Foundation)
    for (const [code, name, scope] of [
      ['INSTITUTION_ADMIN', 'Institution Admin', 'INSTITUTION'],
      ['PRINCIPAL', 'Principal', 'INSTITUTION'],
      ['DEPARTMENT_HEAD', 'Department Head', 'DEPARTMENT'],
      ['FACULTY', 'Faculty', 'INSTITUTION'],
      ['CLASS_TUTOR', 'Class Tutor', 'CLASS'],
      ['STUDENT', 'Student', 'SELF']
    ]) {
      exec('INSERT OR IGNORE INTO roles(code,name,scope_kind) VALUES(?,?,?)', code, name, scope);
    }

    // 3. Permissions
    const perms = [
      ['academic.configure', 'Configure academic structure'],
      ['accounts.manage', 'Manage accounts and role grants'],
      ['reports.institution.read', 'Read institution reports'],
      ['department.approve', 'Review department records'],
      ['faculty.records.edit', 'Edit assigned subject records'],
      ['class.package.submit', 'Submit assigned class package'],
      ['student.records.read.self', 'Read own academic records']
    ];
    for (const [c, d] of perms) {
      exec('INSERT OR IGNORE INTO permissions(code,description) VALUES(?,?)', c, d);
    }

    // 4. Role Permissions
    const rp = {
      INSTITUTION_ADMIN: ['academic.configure', 'accounts.manage'],
      PRINCIPAL: ['reports.institution.read'],
      DEPARTMENT_HEAD: ['department.approve'],
      FACULTY: ['faculty.records.edit'],
      CLASS_TUTOR: ['class.package.submit'],
      STUDENT: ['student.records.read.self']
    };
    for (const [role, codes] of Object.entries(rp)) {
      for (const code of codes) {
        exec('INSERT OR IGNORE INTO role_permissions(role_code,permission_code) VALUES(?,?)', role, code);
      }
    }

    // 5. Essential Admission Categories
    exec("INSERT OR IGNORE INTO admission_categories(id,institution_id,code,name) VALUES(1,1,'REGULAR','Regular Admission'),(2,1,'LATERAL','Lateral Entry')");

    // 6. App settings row (idempotent — migration may not have inserted it yet on fresh DB)
    exec('INSERT OR IGNORE INTO app_settings(id, institution_id, initial_onboarding_completed) VALUES(1, 1, 0)');

    // 7. Global Print Letterhead Settings (Singleton id = 1)
    const lh = DEFAULT_LETTERHEAD;
    exec(`
      INSERT OR IGNORE INTO print_letterhead_settings (
        id, institution_name, subtitle, address_line, logo_data_url, show_logo,
        watermark_text, show_watermark, font_size_pt, page_margin_mm,
        margin_top_mm, margin_right_mm, margin_bottom_mm, margin_left_mm,
        show_outline_border, outline_border_style, outline_border_width_px, outline_inner_padding_mm,
        footer_note, show_page_numbers
      ) VALUES (
        1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `, lh.institution_name, lh.subtitle, lh.address_line, lh.logo_data_url, lh.show_logo ? 1 : 0,
       lh.watermark_text, lh.show_watermark ? 1 : 0, lh.font_size_pt, lh.page_margin_mm,
       lh.margin_top_mm, lh.margin_right_mm, lh.margin_bottom_mm, lh.margin_left_mm,
       lh.show_outline_border, lh.outline_border_style, lh.outline_border_width_px, lh.outline_inner_padding_mm,
       lh.footer_note, lh.show_page_numbers ? 1 : 0);

    // 8. Core Default Report Templates
    for (const [reportType, tpl] of Object.entries(DEFAULT_TEMPLATES)) {
      exec(`
        INSERT OR IGNORE INTO print_report_templates (
          report_type, report_heading, page_orientation, metadata_fields_json,
          columns_json, signatures_json, display_options_json, show_provisional_banner
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, reportType, tpl.report_heading, tpl.page_orientation,
         JSON.stringify(tpl.metadata_fields),
         JSON.stringify(tpl.columns),
         JSON.stringify(tpl.signatures),
         JSON.stringify(tpl.display_options || {}),
         tpl.show_provisional_banner ? 1 : 0);
    }

    // 9. Primary Administrator Account
    // Role: INSTITUTION_ADMIN, must_change_password: 1
    const hash = passwordHash(adminPassword);
    const encEmail = encryptField(adminEmail.toLowerCase());
    const blindEmail = hashLookup(adminEmail.toLowerCase());

    exec("INSERT OR REPLACE INTO users(id,institution_id,display_name,password_hash,status,must_change_password,email_encrypted,email_hash) VALUES(1,1,'IET One Administrator',?,'ACTIVE',1,?,?)", hash, encEmail, blindEmail);
    exec("INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,1,'USERNAME',?)", adminUsername.toLowerCase());
    exec("INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,1,'EMAIL',?,?)", encEmail, blindEmail);
    exec("INSERT OR REPLACE INTO user_roles(institution_id,user_id,role_code,department_id,class_group_id) VALUES(1,1,'INSTITUTION_ADMIN',NULL,NULL)");

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

module.exports = { bootstrapProductionDb, passwordHash };
