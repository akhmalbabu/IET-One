const crypto = require('node:crypto');

const dataEncryptionKey = crypto.randomBytes(32).toString('hex');
const sessionSecret = crypto.randomBytes(32).toString('hex');
const blindIndexKey = crypto.randomBytes(32).toString('hex');

console.log('================================================================');
console.log('  IET ONE — CRYPTOGRAPHIC KEY GENERATOR');
console.log('================================================================');
console.log(`DATA_ENCRYPTION_KEY=${dataEncryptionKey}`);
console.log(`SESSION_SECRET=${sessionSecret}`);
console.log(`BLIND_INDEX_KEY=${blindIndexKey}`);
console.log('================================================================');
console.log('Add these values to your production environment variables or .env file.');
console.log('Keep these keys private and NEVER commit them to version control.');
console.log('================================================================');
