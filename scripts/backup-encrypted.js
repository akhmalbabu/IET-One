const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { encryptBuffer } = require('../crypto-utils');

const dbPath = path.resolve(process.env.DB_PATH || path.join(__dirname, '../data/iet-one.sqlite'));
if (!fs.existsSync(dbPath)) {
  console.error(`[backup-encrypted] Source database file not found: ${dbPath}`);
  process.exit(1);
}

const backupDir = path.resolve(process.env.BACKUP_DIR || (process.env.BACKUP_TARGET_FILE ? path.dirname(process.env.BACKUP_TARGET_FILE) : path.join(__dirname, '../backups')));
fs.mkdirSync(backupDir, { recursive: true });

const now = new Date();
const dateStr = now.toISOString().slice(0, 10);
const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
const targetBackupFile = process.env.BACKUP_TARGET_FILE || path.join(backupDir, `iet-one-${dateStr}-${timeStr}.sqlite.enc`);
const tempSnapshotFile = path.join(os.tmpdir(), `iet-one-snapshot-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);

try {
  console.log(`[backup-encrypted] Creating WAL-safe online snapshot of: ${dbPath}`);
  const db = new DatabaseSync(dbPath);
  db.exec(`VACUUM INTO '${tempSnapshotFile}'`);
  db.close();

  console.log(`[backup-encrypted] Encrypting snapshot with AES-256-GCM...`);
  const snapshotData = fs.readFileSync(tempSnapshotFile);
  const backupKey = process.env.BACKUP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY;
  const encryptedPayload = encryptBuffer(snapshotData, backupKey);

  fs.writeFileSync(targetBackupFile, encryptedPayload);
  console.log(`[backup-encrypted] Encrypted backup created successfully: ${targetBackupFile}`);
  console.log(`[backup-encrypted] Backup size: ${encryptedPayload.length} bytes`);
} finally {
  if (fs.existsSync(tempSnapshotFile)) {
    fs.unlinkSync(tempSnapshotFile);
  }
}
