const fs = require('node:fs');
const path = require('node:path');

// Safely load .env if present
try {
  if (typeof process.loadEnvFile === 'function') {
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
} catch {
  // Ignore
}

const { DatabaseSync } = require('node:sqlite');
const { bootstrapProductionDb } = require('../bootstrap');
const { decryptField, hashLookup } = require('../crypto-utils');

const dbPath = path.resolve(process.env.DB_PATH || path.join(__dirname, '../data/iet-one.sqlite'));

console.log(`[reset-clean-db] Resetting database at: ${dbPath}`);

// 1. Remove existing db files if present
for (const ext of ['', '-wal', '-shm']) {
  const f = dbPath + ext;
  if (fs.existsSync(f)) {
    fs.unlinkSync(f);
    console.log(`[reset-clean-db] Removed existing file: ${f}`);
  }
}

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

// 2. Open new database & run migrations
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
db.function('decrypt', (val) => decryptField(val));
db.function('blind_hash', (val) => hashLookup(val));
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);');

const migrationDir = path.join(__dirname, '../migrations');
const migrations = fs.readdirSync(migrationDir).filter(x => x.endsWith('.sql')).sort();
console.log(`[reset-clean-db] Applying ${migrations.length} migrations...`);

for (const name of migrations) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(fs.readFileSync(path.join(migrationDir, name), 'utf8'));
    db.prepare('INSERT INTO schema_migrations(version) VALUES (?)').run(name);
    db.exec('COMMIT');
    console.log(`  ✓ Applied migration: ${name}`);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// 3. Bootstrap minimal production data
console.log('[reset-clean-db] Bootstrapping clean production foundation...');
bootstrapProductionDb(db);

// 4. Checkpoint WAL and VACUUM
db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');

// 5. Query and verify all table counts
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
console.log(`\n==================================================`);
console.log(`PRODUCTION DATABASE RESET COMPLETE: 0 DEMO ROWS`);
console.log(`Total Tables: ${tables.length}`);
console.log(`==================================================`);

const counts = {};
let totalRows = 0;
for (const table of tables) {
  const count = db.prepare(`SELECT COUNT(*) as count FROM ${table}`).get().count;
  counts[table] = count;
  totalRows += count;
  console.log(`  ${table.padEnd(35)} : ${count}`);
}

const adminUser = db.prepare("SELECT u.id, u.display_name, u.must_change_password, i.value_normalized as username, (SELECT decrypt(value_normalized) FROM user_identifiers WHERE user_id=u.id AND kind='EMAIL') as email FROM users u JOIN user_identifiers i ON i.user_id=u.id AND i.kind='USERNAME'").get();

console.log(`\n==================================================`);
console.log(`INITIAL ADMIN CREDENTIALS:`);
console.log(`  Display Name: ${adminUser.display_name}`);
console.log(`  Username:     ${adminUser.username}`);
console.log(`  Email:        ${adminUser.email}`);
console.log(`  Password:     ${process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD || '(set in environment)'}`);
console.log(`  Must Change:  ${adminUser.must_change_password === 1 ? 'YES (must_change_password = 1)' : 'NO'}`);
console.log(`==================================================\n`);

db.close();
