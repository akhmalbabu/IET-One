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

const { DatabaseSync } = require('node:sqlite');
const { seed } = require('./seed');
const { bootstrapProductionDb } = require('./bootstrap');
const { decryptField, hashLookup, encryptField } = require('./crypto-utils');

const dbPath = path.resolve(process.env.DB_PATH || './data/iet-one.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');

// Register native custom SQLite functions for seamless field decryption and blind indexing
db.function('decrypt', (val) => decryptField(val));
db.function('blind_hash', (val) => hashLookup(val));

db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);');
const migrationDir = path.join(__dirname, 'migrations');
for (const name of fs.readdirSync(migrationDir).filter(x => x.endsWith('.sql')).sort()) {
  if (db.prepare('SELECT version FROM schema_migrations WHERE version=?').get(name)) continue;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(fs.readFileSync(path.join(migrationDir, name), 'utf8'));
    db.prepare('INSERT INTO schema_migrations(version) VALUES (?)').run(name);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// Transparently and idempotently upgrade any legacy unencrypted plaintext data to enc:v1:
function upgradePlaintextData(database) {
  try {
    const unencrypted = database.prepare("SELECT id, user_id, value_normalized FROM user_identifiers WHERE kind='EMAIL' AND value_normalized NOT LIKE 'enc:v1:%'").all();
    if (unencrypted.length > 0) {
      const updateIdent = database.prepare("UPDATE user_identifiers SET value_normalized=?, blind_hash=? WHERE id=?");
      const updateUser = database.prepare("UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?");
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const row of unencrypted) {
          const plain = row.value_normalized.toLowerCase();
          const encrypted = encryptField(plain);
          const blind = hashLookup(plain);
          updateIdent.run(encrypted, blind, row.id);
          updateUser.run(encrypted, blind, row.user_id);
        }
        database.exec('COMMIT');
      } catch (err) {
        database.exec('ROLLBACK');
        console.error('Data encryption upgrade error:', err);
      }
    }

    const unencryptedNotes = database.prepare("SELECT id, notes FROM principal_appointments WHERE notes IS NOT NULL AND notes NOT LIKE 'enc:v1:%'").all();
    if (unencryptedNotes.length > 0) {
      const updateNotes = database.prepare("UPDATE principal_appointments SET notes=? WHERE id=?");
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const row of unencryptedNotes) {
          updateNotes.run(encryptField(row.notes), row.id);
        }
        database.exec('COMMIT');
      } catch (err) {
        database.exec('ROLLBACK');
        console.error('Notes encryption upgrade error:', err);
      }
    }
  } catch {
    // Schema may not yet have blind_hash if running intermediate steps
  }
}

upgradePlaintextData(db);

const hasUsers = !!db.prepare('SELECT id FROM users LIMIT 1').get();
if (!hasUsers) {
  if (process.env.NODE_ENV === 'test' && process.env.SEED_DEMO === 'true') {
    seed(db);
  } else {
    bootstrapProductionDb(db);
  }
}

// Automatically and idempotently link all academic batches to active class groups and sync shared EN curriculum
const { backfillAllAcademicBatches, ensureClassGroupForBatch, ensureDepartmentCurriculum, syncSharedEnCurriculum } = require('./batch-sync-utils');
backfillAllAcademicBatches(db);
syncSharedEnCurriculum(db);

module.exports = { db, upgradePlaintextData, backfillAllAcademicBatches, ensureClassGroupForBatch, ensureDepartmentCurriculum, syncSharedEnCurriculum };
