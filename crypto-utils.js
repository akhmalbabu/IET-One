const crypto = require('node:crypto');

const DEFAULT_DEV_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const DEFAULT_DEV_SECRET = 'iet-one-dev-session-secret-at-least-32-chars';
const DEFAULT_ACCOUNT_PASSWORD = 'password';

function validateEnvironment() {
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const encKey = process.env.DATA_ENCRYPTION_KEY;
    if (!encKey) {
      throw new Error('FATAL: DATA_ENCRYPTION_KEY is required in production.');
    }
    if (encKey.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(encKey)) {
      throw new Error('FATAL: DATA_ENCRYPTION_KEY must be a 64-character hexadecimal string (32 bytes) in production.');
    }
    if (/^(.)\1*$/.test(encKey) || encKey === DEFAULT_DEV_KEY) {
      throw new Error('FATAL: DATA_ENCRYPTION_KEY cannot use an insecure or placeholder key in production.');
    }

    const sessSecret = process.env.SESSION_SECRET;
    if (!sessSecret) {
      throw new Error('FATAL: SESSION_SECRET is required in production.');
    }
    if (sessSecret.length < 32) {
      throw new Error('FATAL: SESSION_SECRET must be at least 32 characters in production.');
    }
    const weakSecrets = [
      'change-this-to-a-random-value-at-least-32-characters',
      'change-me',
      'default-secret',
      DEFAULT_DEV_SECRET
    ];
    if (weakSecrets.some(w => sessSecret.toLowerCase().includes(w))) {
      throw new Error('FATAL: SESSION_SECRET cannot use default placeholder text in production.');
    }
  }
}

// Perform validation on module load
validateEnvironment();

function getMasterKey() {
  const hex = process.env.DATA_ENCRYPTION_KEY || DEFAULT_DEV_KEY;
  try {
    return Buffer.from(hex, 'hex');
  } catch {
    return Buffer.from(DEFAULT_DEV_KEY, 'hex');
  }
}

const masterKey = getMasterKey();
const encryptionKey = Buffer.from(crypto.hkdfSync('sha256', masterKey, '', 'iet-one-field-encryption', 32));
const blindKey = process.env.BLIND_INDEX_KEY && /^[0-9a-fA-F]{64}$/.test(process.env.BLIND_INDEX_KEY)
  ? Buffer.from(process.env.BLIND_INDEX_KEY, 'hex')
  : Buffer.from(crypto.hkdfSync('sha256', masterKey, '', 'iet-one-blind-index', 32));

/**
 * Encrypt a plaintext string using AES-256-GCM.
 * Output format: enc:v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>
 */
function encryptField(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') return plaintext;
  const str = String(plaintext);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  let ciphertext = cipher.update(str, 'utf8', 'base64');
  ciphertext += cipher.final('base64');
  const authTag = cipher.getAuthTag().toString('base64');
  return `enc:v1:${iv.toString('base64')}:${authTag}:${ciphertext}`;
}

/**
 * Decrypt an AES-256-GCM encrypted string.
 * Gracefully returns unencrypted values if not prefixed with enc:v1:.
 * Throws if auth tag verification fails (ciphertext tampered).
 */
function decryptField(value) {
  if (typeof value !== 'string') return value;
  if (!value.startsWith('enc:v1:')) return value;

  const parts = value.split(':');
  if (parts.length !== 5) return value;
  const [, , ivB64, tagB64, cipherB64] = parts;

  try {
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(cipherB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(ciphertext, undefined, 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    const error = new Error('Field decryption failed: Authentication tag verification failed or data corrupted.');
    error.code = 'ERR_DECRYPTION_FAILED';
    throw error;
  }
}

/**
 * Computes deterministic HMAC-SHA256 digest of normalized lowercase value
 * for blind indexing and fast indexed lookups in SQLite.
 */
function hashLookup(value) {
  if (!value) return null;
  const normalized = String(value).trim().toLowerCase();
  return crypto.createHmac('sha256', blindKey).update(normalized).digest('hex');
}

/**
 * Salted scrypt password hashing
 */
function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

/**
 * Constant-time scrypt password verification
 */
function passwordOk(password, stored) {
  try {
    if (!stored || typeof stored !== 'string') return false;
    const [kind, salt, hash] = stored.split('$');
    if (kind !== 'scrypt' || !salt || !hash) return false;
    const actual = crypto.scryptSync(password, salt, 64);
    return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Computes SHA-256 hex digest of random tokens (session tokens, one-time tokens)
 */
function hashToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const secret = process.env.SESSION_SECRET || DEFAULT_DEV_SECRET;
  return crypto.createHash('sha256').update(rawToken + secret).digest('hex');
}

const BACKUP_MAGIC = Buffer.from('IET1ENC\x01'); // 8 bytes magic + version

/**
 * Encrypt a binary Buffer using AES-256-GCM for encrypted database backups.
 */
function encryptBuffer(buffer, keyHex) {
  const rawKey = keyHex ? Buffer.from(keyHex, 'hex') : encryptionKey;
  const key = rawKey.length === 32 ? rawKey : Buffer.from(crypto.hkdfSync('sha256', rawKey, '', 'iet-one-backup-encryption', 32));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([BACKUP_MAGIC, iv, authTag, ciphertext]);
}

/**
 * Decrypt a binary Buffer using AES-256-GCM for encrypted database backups.
 */
function decryptBuffer(encryptedBuffer, keyHex) {
  if (!encryptedBuffer || encryptedBuffer.length < 8 + 12 + 16) {
    throw new Error('Invalid encrypted backup: file is too small or truncated.');
  }
  const magic = encryptedBuffer.subarray(0, 8);
  if (!magic.equals(BACKUP_MAGIC)) {
    throw new Error('Invalid encrypted backup format: magic header mismatch.');
  }
  const iv = encryptedBuffer.subarray(8, 20);
  const authTag = encryptedBuffer.subarray(20, 36);
  const ciphertext = encryptedBuffer.subarray(36);

  const rawKey = keyHex ? Buffer.from(keyHex, 'hex') : encryptionKey;
  const key = rawKey.length === 32 ? rawKey : Buffer.from(crypto.hkdfSync('sha256', rawKey, '', 'iet-one-backup-encryption', 32));

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    const error = new Error('Backup decryption failed: Invalid encryption key or corrupted backup data.');
    error.code = 'ERR_BACKUP_DECRYPTION_FAILED';
    throw error;
  }
}

module.exports = {
  validateEnvironment,
  encryptField,
  decryptField,
  hashLookup,
  passwordHash,
  passwordOk,
  hashToken,
  encryptBuffer,
  decryptBuffer,
  DEFAULT_DEV_KEY,
  DEFAULT_DEV_SECRET,
  DEFAULT_ACCOUNT_PASSWORD
};
