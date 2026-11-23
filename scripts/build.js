const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const tscBin = path.join(root, 'node_modules/.bin/tsc');
execFileSync(fs.existsSync(tscBin) ? tscBin : 'tsc', ['-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
const required = [
  'server.js', 'db.js', 'seed.js', 'bootstrap.js', 'crypto-utils.js', 'admin-portal.js', 'principal-portal.js', 'hod-portal.js', 'faculty-portal.js', 'student-portal.js', 'package.json', '.env.example', 'README.md',
  'migrations/001_initial.sql', 'migrations/002_admin_portal.sql', 'migrations/003_principal_portal.sql', 'migrations/004_hod_portal.sql', 'migrations/005_faculty_portal.sql', 'migrations/006_academic_batches.sql', 'migrations/007_encryption_hardening.sql', 'public/index.html', 'public/app.js', 'public/admin-portal-ui.js', 'public/principal-portal-ui.js', 'public/hod-portal-ui.js', 'public/faculty-portal-ui.js', 'public/student-portal-ui.js', 'public/routes.js',
  'public/styles.css', 'public/logo.png', 'public/manifest.json', 'public/sw.js',
  'public/icons/iet-one-180.png', 'public/icons/iet-one-192.png', 'public/icons/iet-one-512.png',
];
for (const relative of required) {
  if (!fs.existsSync(path.join(root, relative))) throw new Error(`Missing build input: ${relative}`);
}
for (const file of ['server.js', 'db.js', 'seed.js', 'bootstrap.js', 'crypto-utils.js', 'admin-portal.js', 'principal-portal.js', 'hod-portal.js', 'faculty-portal.js', 'student-portal.js', 'public/app.js', 'public/admin-portal-ui.js', 'public/principal-portal-ui.js', 'public/hod-portal-ui.js', 'public/faculty-portal-ui.js', 'public/student-portal-ui.js', 'public/routes.js']) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
}
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
if (!html.includes('type="module" src="/app.js"') || !html.includes('/styles.css')) {
  throw new Error('Website entry point is missing its module or stylesheet.');
}
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const relative of ['server.js', 'db.js', 'seed.js', 'bootstrap.js', 'crypto-utils.js', 'admin-portal.js', 'principal-portal.js', 'hod-portal.js', 'faculty-portal.js', 'student-portal.js', 'package.json', '.env.example', 'README.md', 'tsconfig.json', 'tsconfig.build.json']) {
  fs.copyFileSync(path.join(root, relative), path.join(dist, relative));
}
for (const directory of ['migrations', 'public', 'scripts', 'src', 'test']) {
  fs.cpSync(path.join(root, directory), path.join(dist, directory), { recursive: true });
}
fs.writeFileSync(path.join(dist, 'BUILD_INFO.json'), JSON.stringify({
  nodeRuntime: process.version,
  builtAt: new Date().toISOString(),
  website: 'IET One',
}, null, 2) + '\n');
console.log(`Production package staged at ${dist}`);
