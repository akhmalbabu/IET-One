const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const files = ['server.js', 'db.js', 'seed.js', 'bootstrap.js', 'crypto-utils.js', 'admin-portal.js', 'principal-portal.js', 'hod-portal.js', 'faculty-portal.js', 'student-portal.js', 'public/app.js', 'public/admin-portal-ui.js', 'public/principal-portal-ui.js', 'public/hod-portal-ui.js', 'public/faculty-portal-ui.js', 'public/student-portal-ui.js', 'public/routes.js', 'scripts/build.js', 'scripts/seed-demo.js', 'scripts/generate-keys.js', 'scripts/backup-encrypted.js', 'scripts/restore-encrypted.js'];
for (const relative of files) execFileSync(process.execPath, ['--check', path.join(root, relative)], { stdio: 'inherit' });
const sources = [...files, 'src/routes.ts', 'public/index.html', 'public/styles.css'];
for (const relative of sources) {
  const text = fs.readFileSync(path.join(root, relative), 'utf8');
  if (/\b(TODO|FIXME)\b/i.test(text)) throw new Error(`Unresolved work marker in ${relative}`);
  if (/https?:\/\//i.test(text) && /<script[^>]+src=["']https?:\/\//i.test(text)) throw new Error(`External script dependency in ${relative}`);
}
console.log('Static lint checks passed: JavaScript syntax, unresolved markers, and external script references.');
