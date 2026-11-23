const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { decryptBuffer } = require('../crypto-utils');

const backupDir = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '../backups'));
let backupFile = process.argv[2];

if (!backupFile) {
  if (!fs.existsSync(backupDir)) {
    console.error(`[restore-encrypted] No backups directory found at: ${backupDir}`);
    process.exit(1);
  }
  const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.sqlite.enc')).sort();
  if (files.length === 0) {
    console.error(`[restore-encrypted] No .sqlite.enc backups found in: ${backupDir}`);
    process.exit(1);
  }
  backupFile = path.join(backupDir, files[files.length - 1]);
}

backupFile = path.resolve(backupFile);
if (!fs.existsSync(backupFile)) {
  console.error(`[restore-encrypted] Backup file not found: ${backupFile}`);
  process.exit(1);
}

const targetDb = path.resolve(process.argv[3] || process.env.RESTORE_TARGET_DB || process.env.DB_PATH || path.join(__dirname, '../data/iet-one.sqlite'));
console.log(`[restore-encrypted] Restoring backup from: ${backupFile}`);
console.log(`[restore-encrypted] Target database path: ${targetDb}`);

const backupKey = process.env.BACKUP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY;
const encryptedData = fs.readFileSync(backupFile);

const decryptedBuffer = decryptBuffer(encryptedData, backupKey);
fs.mkdirSync(path.dirname(targetDb), { recursive: true });

// Safely write to temp file first to verify SQLite integrity
const tempRestore = path.join(os.tmpdir(), `iet-one-restore-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
fs.writeFileSync(tempRestore, decryptedBuffer);

try {
  const testDb = new DatabaseSync(tempRestore);
  const integrity = testDb.prepare('PRAGMA integrity_check').get();
  testDb.close();
  if (integrity.integrity_check !== 'ok') {
    throw new Error(`Restored database integrity check failed: ${JSON.stringify(integrity)}`);
  }
  console.log(`[restore-encrypted] Integrity check passed: ok`);

  fs.copyFileSync(tempRestore, targetDb);
  console.log(`[restore-encrypted] Successfully restored database to: ${targetDb}`);
} finally {
  if (fs.existsSync(tempRestore)) {
    fs.unlinkSync(tempRestore);
  }
}
