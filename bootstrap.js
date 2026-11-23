const { passwordHash, encryptField, hashLookup } = require('./crypto-utils');

function bootstrapProductionDb(db) {
  const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim();
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@ietone.local').trim();
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD || 'Admin#IETone2026!';

  const exec = (sql, ...p) => db.prepare(sql).run(...p);
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Institution Foundation
    exec("INSERT OR IGNORE INTO institutions(id,code,name) VALUES(1,'IET-CALICUT','IET One - University of Calicut')");

    // 2. System-Protected General Department (EN)
    // Code: EN, Name: General Department, department_type: GENERAL, is_general: 1, status: ACTIVE
    exec("INSERT OR REPLACE INTO departments(id,institution_id,code,name,is_general,department_type,status) VALUES(1,1,'EN','General Department',1,'GENERAL','ACTIVE')");

    // 3. System Roles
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

    // 4. Permissions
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

    // 5. Role Permissions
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

    // 6. Primary Administrator Account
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
