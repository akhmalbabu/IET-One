const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {
  encryptField,
  decryptField,
  hashLookup,
  passwordHash,
  passwordOk,
  hashToken,
  encryptBuffer,
  decryptBuffer,
  DEFAULT_DEV_KEY,
  DEFAULT_DEV_SECRET
} = require('../crypto-utils');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iet-one-encryption-test-'));
const dbPath = path.join(tmp, 'test.sqlite');
const port = 34500 + Math.floor(Math.random() * 2000);
const TEST_SESSION_SECRET = 'test-session-secret-at-least-32-chars-long-security';
process.env.SESSION_SECRET = TEST_SESSION_SECRET;
process.env.DATA_ENCRYPTION_KEY = DEFAULT_DEV_KEY;
let child, base;
let adminCookie, adminCsrf;

before(async () => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      NODE_ENV: 'test',
      SEED_DEMO: 'true',
      SESSION_SECRET: TEST_SESSION_SECRET,
      DATA_ENCRYPTION_KEY: DEFAULT_DEV_KEY
    },
    stdio: 'ignore'
  });

  base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.equal(ready, true, 'Server did not become ready');

  // Sign in as admin
  const loginRes = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'IEToneAdmin!26' })
  });
  assert.equal(loginRes.status, 200);
  const cookieHeader = loginRes.headers.get('set-cookie');
  assert.ok(cookieHeader);
  adminCookie = cookieHeader.split(';')[0];

  const meRes = await fetch(base + '/api/me', { headers: { Cookie: adminCookie } });
  const me = await meRes.json();
  adminCsrf = me.csrfToken;
});

after(() => {
  if (child) child.kill();
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
});

test('1. AES-256-GCM Field Encryption & Authentication Tag Verification', () => {
  const original = 'secure-confidential-pii-field@ietcalicut.edu';
  const encrypted = encryptField(original);

  assert.ok(encrypted.startsWith('enc:v1:'), 'Encrypted string must have enc:v1: version prefix');
  const parts = encrypted.split(':');
  assert.equal(parts.length, 5, 'Format must be enc:v1:<iv>:<tag>:<ciphertext>');

  // Decryption produces exact plaintext
  const decrypted = decryptField(encrypted);
  assert.equal(decrypted, original, 'Decrypted field must exactly match plaintext');

  // Non-deterministic: re-encrypting the same plaintext uses a fresh IV
  const encrypted2 = encryptField(original);
  assert.notEqual(encrypted, encrypted2, 'Two encryptions of the same plaintext must use different IVs');
  assert.equal(decryptField(encrypted2), original);

  // Legacy plaintext fallback
  const legacy = 'unencrypted-legacy-email@ietcalicut.edu';
  assert.equal(decryptField(legacy), legacy, 'Legacy plaintext values must pass through without error');

  // Tamper detection: altering ciphertext must throw ERR_DECRYPTION_FAILED
  const tamperedParts = [...parts];
  const cipherBuf = Buffer.from(tamperedParts[4], 'base64');
  cipherBuf[0] ^= 0x55; // Flip bits in ciphertext
  tamperedParts[4] = cipherBuf.toString('base64');
  const tampered = tamperedParts.join(':');

  assert.throws(
    () => decryptField(tampered),
    err => err.code === 'ERR_DECRYPTION_FAILED',
    'Tampered ciphertext must fail authentication and throw ERR_DECRYPTION_FAILED'
  );

  // Tamper detection: altering auth tag must throw ERR_DECRYPTION_FAILED
  const tamperedTagParts = [...parts];
  const tagBuf = Buffer.from(tamperedTagParts[3], 'base64');
  tagBuf[0] ^= 0xff;
  tamperedTagParts[3] = tagBuf.toString('base64');
  const tamperedTag = tamperedTagParts.join(':');

  assert.throws(
    () => decryptField(tamperedTag),
    err => err.code === 'ERR_DECRYPTION_FAILED',
    'Altered auth tag must fail authentication and throw ERR_DECRYPTION_FAILED'
  );
});

test('2. Blind Indexing (hashLookup) for Fast Indexed Queries without Plaintext Storage', () => {
  const email1 = 'Principal@IETCalicut.Edu';
  const email2 = 'principal@ietcalicut.edu';
  const hash1 = hashLookup(email1);
  const hash2 = hashLookup(email2);

  assert.equal(typeof hash1, 'string');
  assert.equal(hash1.length, 64, 'HMAC-SHA256 must produce 64 hex characters');
  assert.equal(hash1, hash2, 'hashLookup must normalize and lowercase so case-insensitive searches match');

  const diffEmail = 'other.faculty@ietcalicut.edu';
  const hashDiff = hashLookup(diffEmail);
  assert.notEqual(hash1, hashDiff, 'Different emails must produce distinct blind index hashes');
});

test('3. Raw Database Inspection: Sensitive PII Stored Encrypted At Rest', () => {
  const db = new DatabaseSync(dbPath);
  db.function('decrypt', (val) => decryptField(val));

  // Check user_identifiers table directly
  const rows = db.prepare("SELECT id, user_id, value_normalized, blind_hash FROM user_identifiers WHERE kind='EMAIL'").all();
  assert.ok(rows.length > 0, 'Should have email identifier rows in seeded database');

  for (const row of rows) {
    // 1. Raw value MUST be encrypted
    assert.ok(
      row.value_normalized.startsWith('enc:v1:'),
      `Raw database value must be encrypted with enc:v1:, found: ${row.value_normalized}`
    );
    assert.ok(
      !row.value_normalized.includes('@'),
      `Raw database value must never contain plaintext @ symbol, found: ${row.value_normalized}`
    );

    // 2. Blind hash MUST be populated
    assert.ok(row.blind_hash, 'blind_hash column must be populated');
    assert.equal(row.blind_hash.length, 64, 'blind_hash must be a 64-char hex digest');

    // 3. Decrypt function on SQLite connection works
    const dec = db.prepare('SELECT decrypt(?) as val').get(row.value_normalized);
    assert.ok(dec.val.includes('@'), `Native SQLite decrypt function must return plaintext email: ${dec.val}`);
  }

  // Check users table email_encrypted
  const userRows = db.prepare('SELECT id, display_name, email_encrypted, email_hash FROM users WHERE email_encrypted IS NOT NULL').all();
  assert.ok(userRows.length > 0, 'Users table should contain email_encrypted values');
  for (const u of userRows) {
    assert.ok(u.email_encrypted.startsWith('enc:v1:'), 'users.email_encrypted must be encrypted');
    assert.ok(u.email_hash, 'users.email_hash must be populated');
  }

  // Check principal_appointments notes encryption
  const appt = db.prepare('SELECT notes FROM principal_appointments WHERE id=1').get();
  assert.ok(appt.notes.startsWith('enc:v1:'), `principal_appointments.notes must be encrypted at rest, found: ${appt.notes}`);

  db.close();
});

test('4. Session Token Hardening: Only SHA-256 Hashes in SQLite, Raw Token in Cookie', async () => {
  const db = new DatabaseSync(dbPath);

  const rawCookieToken = adminCookie.replace(/^iet_sid=/, '');
  assert.ok(rawCookieToken.length >= 32, 'Cookie should contain high-entropy raw token');

  // Verify that the RAW cookie token is NEVER stored directly in the database
  const directMatch = db.prepare('SELECT * FROM web_sessions WHERE token_hash=?').get(rawCookieToken);
  assert.equal(directMatch, undefined, 'Raw cookie token must NEVER appear in SQLite web_sessions table');

  // Verify that web_sessions stores the SHA-256 hash
  const expectedHash = hashToken(rawCookieToken);
  const hashedSession = db.prepare('SELECT id, user_id, token_hash, csrf_token FROM web_sessions WHERE token_hash=?').get(expectedHash);
  assert.ok(hashedSession, 'Session must be indexed and found by hashToken(rawToken)');
  assert.equal(hashedSession.token_hash, expectedHash);

  db.close();
});

test('5. API Responses Return Decrypted Data to Authorized Users', async () => {
  // 1. Admin overview returns decrypted principal email
  const overviewRes = await fetch(base + '/api/admin/overview', {
    headers: { Cookie: adminCookie, 'x-csrf-token': adminCsrf }
  });
  assert.equal(overviewRes.status, 200);
  const overview = await overviewRes.json();
  assert.ok(overview.kpis.activePrincipal);
  assert.ok(!overview.kpis.activePrincipal.email?.startsWith('enc:v1:'));

  // 2. Admin accounts list returns decrypted email
  const accountsRes = await fetch(base + '/api/admin/accounts', {
    headers: { Cookie: adminCookie, 'x-csrf-token': adminCsrf }
  });
  assert.equal(accountsRes.status, 200);
  const accountsData = await accountsRes.json();
  assert.ok(accountsData.accounts.length > 0);
  for (const acc of accountsData.accounts) {
    if (acc.email) {
      assert.ok(!acc.email.startsWith('enc:v1:'), `API must decrypt email before returning: ${acc.email}`);
      assert.ok(acc.email.includes('@'));
    }
  }
});

test('6. Fail-Fast in Production on Missing or Weak Cryptographic Keys', () => {
  // A. Missing DATA_ENCRYPTION_KEY in production
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "process.env.NODE_ENV = 'production'; delete process.env.DATA_ENCRYPTION_KEY; require('./crypto-utils');"], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'pipe'
    });
  }, 'Must fail fast when DATA_ENCRYPTION_KEY is missing in production');

  // B. Weak DATA_ENCRYPTION_KEY (too short)
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "process.env.NODE_ENV = 'production'; process.env.DATA_ENCRYPTION_KEY = 'short-key'; require('./crypto-utils');"], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'pipe'
    });
  }, 'Must fail fast when DATA_ENCRYPTION_KEY is not a 64-char hex string');

  // C. Missing SESSION_SECRET in production
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "process.env.NODE_ENV = 'production'; process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64); delete process.env.SESSION_SECRET; require('./crypto-utils');"], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'pipe'
    });
  }, 'Must fail fast when SESSION_SECRET is missing in production');

  // D. Placeholder SESSION_SECRET in production
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "process.env.NODE_ENV = 'production'; process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64); process.env.SESSION_SECRET = 'change-this-to-a-random-value-at-least-32-characters'; require('./crypto-utils');"], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'pipe'
    });
  }, 'Must fail fast when SESSION_SECRET uses placeholder in production');
});

test('7. Encrypted Database Backup & Restore Round-Trip', () => {
  const backupDir = path.join(tmp, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const backupFile = path.join(backupDir, 'test-backup.sqlite.enc');
  const restoredDbPath = path.join(tmp, 'restored.sqlite');

  // 1. Run backup
  execFileSync(process.execPath, ['scripts/backup-encrypted.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DB_PATH: dbPath,
      BACKUP_TARGET_FILE: backupFile,
      DATA_ENCRYPTION_KEY: DEFAULT_DEV_KEY
    },
    stdio: 'pipe'
  });

  assert.ok(fs.existsSync(backupFile), 'Backup file must exist');
  const backupData = fs.readFileSync(backupFile);
  assert.ok(backupData.length > 100, 'Backup file must not be empty');

  // Verify magic header
  const magic = backupData.subarray(0, 8);
  assert.equal(magic.toString('latin1'), 'IET1ENC\x01', 'Backup file must begin with IET1ENC\\x01 magic header');

  // 2. Run restore
  execFileSync(process.execPath, ['scripts/restore-encrypted.js', backupFile, restoredDbPath], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATA_ENCRYPTION_KEY: DEFAULT_DEV_KEY
    },
    stdio: 'pipe'
  });

  assert.ok(fs.existsSync(restoredDbPath), 'Restored database file must exist');

  // 3. Verify integrity of restored database
  const restoredDb = new DatabaseSync(restoredDbPath);
  const check = restoredDb.prepare('PRAGMA integrity_check').get();
  assert.equal(check.integrity_check, 'ok', 'Restored database must pass integrity check');

  const usersCount = restoredDb.prepare('SELECT count(*) as count FROM users').get().count;
  assert.ok(usersCount > 0, 'Restored database must contain user records');

  restoredDb.close();
});

test('8. Strict Transport & Security Headers Verification', async () => {
  const res = await fetch(base + '/api/health');
  assert.equal(res.status, 200);

  // MIME type sniffing
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  // Clickjacking
  assert.equal(res.headers.get('x-frame-options'), 'DENY');

  // Referrer Policy
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  // Permissions Policy
  assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');

  // Content Security Policy
  const csp = res.headers.get('content-security-policy');
  assert.ok(csp, 'CSP header must be present');
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
});
