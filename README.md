<div align="center">

# IET One — Campus Academic Operations Platform

**Academic setup, attendance, internal marks, approvals, and student records for the Institute of Engineering and Technology, University of Calicut.**

[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.22.2-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![PWA](https://img.shields.io/badge/PWA-Installable-16A34A?style=for-the-badge&logo=pwa&logoColor=white)](https://web.dev/explore/progressive-web-apps)

[Quick start](#quick-start) • [Architecture](#architecture) • [Portals](#portals-and-routes) • [API](#api-overview) • [Docker](#docker)

</div>

> **Live URL:** No public deployment URL was included in the supplied ZIP or project notes. The local application URL is [http://localhost:3000](http://localhost:3000/) after setup.

> **Security notice:** The ZIP includes a `.env` file and SQLite database/WAL files, although `.gitignore` excludes them. Do not publish or reuse those files as deployment credentials or student data. Treat their contents as exposed: rotate credentials and cryptographic keys, review the database for personal or academic data, and build a clean release without those files. This README intentionally does not reproduce secret values or default passwords.

## Overview

IET One is a browser-based academic operations platform with role-scoped portals for institution administrators, principals, department heads, faculty, class tutors, and students. The included implementation is a Node.js/Express application backed by SQLite. It is not a Java, Firebase, or cloud-database application.

The source includes academic scheme and department setup, admissions and cohort progression, six-period attendance, internal assessment, tutor and HoD review workflows, attendance unlock requests, student record views, print templates, and an installable PWA shell.

## Key capabilities

- **Institution setup:** Configure schemes, departments, programs, semesters, academic years, intakes, class groups, accounts, and print templates.
- **Institution and department oversight:** Principal appointment/reporting workflows and HoD staff, subject, tutor assignment, approvals, and progression tools.
- **Teaching and class management:** Faculty attendance and assessment entry; class tutor admissions, class packages, student progression, and activity attendance.
- **Student portal:** Read-only access to the signed-in student’s profile, approved academic records, attendance, and notifications.
- **Attendance and timetable:** Six one-hour teaching periods from 09:30 to 12:30 and 13:30 to 16:30, with multi-period lab attendance support and schedule conflict checks in the application logic.
- **Internal assessment:** Theory and laboratory calculations out of 50, including attendance regularity marks.
- **Governed records:** Subject submissions, tutor review, HoD approval, audit records, revision-aware data, and attendance unlock requests.
- **Cross-department teaching:** Service-subject and staff-allotment request workflows; shared General Department (`EN`) subjects are routed to the student cohort’s tutor and HoD.
- **Optional B.Tech Minor module:** Configurable minor tracks, extra-hours attendance, separate assessment and progression, and reporting surfaces.
- **Installable PWA shell:** Web app manifest, platform icons, and service-worker caching for the static app shell. The service worker does not cache `/api/` requests, so the portal is not an offline-capable write system.
- **Security controls:** Server-side role checks, session cookies, CSRF checks on writes, password hashing, selected-field encryption, and audit logging.

## Architecture

This diagram reflects the files in the ZIP. The browser loads static assets from Express and sends same-origin API requests to the Node.js service. The service uses SQLite and Node’s built-in crypto APIs; there is no Firebase or remote database integration in this source snapshot.

```mermaid
flowchart LR
  User["Student, faculty, tutor, HoD, principal, or admin"]
  PWA["Browser app / installable PWA<br/>public/"]
  Express["Express server<br/>Node.js 22.5+<br/>port 3000 by default"]
  Auth["Session auth, CSRF, and RBAC<br/>HttpOnly iet_sid cookie"]
  Portals["Portal route modules<br/>admin, principal, HoD, faculty,<br/>student, minor, print, attendance unlock"]
  Crypto["Node crypto utilities<br/>scrypt, AES-256-GCM,<br/>HMAC-SHA256 blind indexes"]
  DB["SQLite database<br/>node:sqlite, WAL mode"]
  Migrations["SQL migrations<br/>001–016, applied at startup"]
  Docker["Optional Docker container<br/>single app process"]
  Local["http://localhost:3000"]

  User <-->|HTTPS or local HTTP| PWA
  PWA -->|same-origin /api requests| Express
  Express --> Auth
  Auth --> DB
  Express --> Portals
  Portals --> DB
  Portals --> Crypto
  Crypto -->|configured through environment keys| DB
  Migrations --> DB
  Express -->|serves public/ assets| PWA

  subgraph Containerized["Optional self-hosted deployment"]
    Docker --> Local
  end
```

### Academic record workflow

```mermaid
flowchart LR
  Faculty["Faculty<br/>enter attendance and marks"] -->|submit subject record| Tutor["Class Tutor<br/>review submissions and class package"]
  Tutor -->|submit package| HoD["Department Head<br/>review and decide"]
  HoD -->|approved record / revision| Archive["SQLite academic record"]
  Archive -->|authorized read| Student["Student portal<br/>view-only records"]
  Tutor -.->|return for changes| Faculty
  HoD -.->|return or request correction| Tutor
```

### Sign-in and record request sequence

```mermaid
sequenceDiagram
  actor User as Portal user
  participant Browser as Browser or installed PWA
  participant Server as Express API
  participant Auth as Session and role middleware
  participant Module as Role portal module
  participant DB as SQLite database

  User->>Browser: Open /login
  Browser->>Server: GET /login
  Server-->>Browser: Serve public/index.html and app assets
  User->>Browser: Submit sign-in form
  Browser->>Server: POST /api/auth/login
  Server->>DB: Verify account and password hash
  DB-->>Server: Account and role records
  Server-->>Browser: Set HttpOnly iet_sid cookie
  Browser->>Server: GET /api/me
  Server-->>Browser: User roles and CSRF token
  Browser->>Server: GET /api/workspace
  Server->>Auth: Validate session and active role assignments
  Auth->>Module: Continue authorized workspace request
  Module->>DB: Read role-scoped academic data
  DB-->>Module: Workspace records
  Module-->>Browser: JSON workspace response
  User->>Browser: Submit a permitted record change
  Browser->>Server: POST/PUT with x-csrf-token
  Server->>Auth: Validate session, CSRF, and role permission
  Auth->>Module: Continue authorized write
  Module->>DB: Apply transaction and audit event
  DB-->>Browser: Return saved state or validation error
```

## Technology stack

| Area | Details found in the project |
| --- | --- |
| Backend runtime | Node.js `>=22.5.0` (required by `package.json`) |
| HTTP server | Express `4.22.2` |
| Database | SQLite through the built-in `node:sqlite` `DatabaseSync` API; WAL mode, foreign keys, busy timeout, and SQL migrations |
| Frontend | Native HTML, CSS, and browser JavaScript modules; no React/Vue/Angular dependency |
| TypeScript | `typescript` `6.0.3`, used for the canonical `src/routes.ts` definitions and emitted browser route helper |
| Cryptography | Node.js `node:crypto`; AES-256-GCM field encryption, HMAC-SHA256 blind indexes, HKDF-derived keys, and salted scrypt password hashes |
| PWA | `public/manifest.json`, `public/sw.js`, and 180/192/512 px icons |
| Package manager | npm with a lockfile; run `npm ci` for a lockfile-based install |
| Java | No Java source, JDK version, Maven/Gradle configuration, or Java framework is present |

## Portals and routes

The UI is served by `public/index.html`; Express returns that shell for `/login` and `/portal/...`. Portal page paths are client-side routes defined in `public/routes.js` and `src/routes.ts`.

| Role | Route prefix | Main responsibilities |
| --- | --- | --- |
| Institution Admin | `/portal/admin/*` | Institution setup, schemes, departments, academic years, accounts, audit, print templates, and security |
| Principal | `/portal/principal/*` | Department overview, HoD appointment/relief, institution reports, and security |
| Department Head (HoD) | `/portal/hod/*` | Department staff and subjects, tutor assignments, approvals, progression, teaching, reports, and security |
| Faculty | `/portal/faculty/*` | Teaching workspace, attendance, assessment, submissions, and security |
| Class Tutor | `/portal/tutor/*` | Class workspace, admissions, package review, progression, activity attendance, and security |
| Student | `/portal/student/*` | Own profile, approved records, attendance, and account security |

The code uses the `hod` slug for Department Head routes. Older descriptions using `/portal/department-head/*` do not match the route map in this ZIP.

## Academic rules represented in the source

### Timetable

| Period | Time |
| --- | --- |
| 1 | 09:30–10:30 |
| 2 | 10:30–11:30 |
| 3 | 11:30–12:30 |
| Lunch | 12:30–13:30 |
| 4 | 13:30–14:30 |
| 5 | 14:30–15:30 |
| 6 | 15:30–16:30 |

The schedule constants are in `timetable-constants.js`. The application includes multi-period attendance handling for labs and timetable conflict checks.

### Internal marks

The calculation helpers in `faculty-portal.js` implement these 50-mark totals:

| Subject type | Calculation |
| --- | --- |
| Theory | Average of Assignment 1 and 2 (15) + average of the best 2 of 3 series scores (30) + attendance regularity (5) |
| Practical/lab | Practical work/record/viva (30) + internal practical exam (15) + attendance regularity (5) |

Regularity marks are assigned from attendance: 90% or more = 5; 85–89% = 4; 80–84% = 3; 75–79% = 2; below 75% = 0. The code caps calculated totals at 50. Confirm academic regulations with the institution before relying on these values for official decisions.

## Quick start

### Requirements

- Node.js `22.5.0` or newer and npm.
- No separate SQLite server is needed; the app uses Node’s built-in `node:sqlite` module.

### 1. Install dependencies

From the project root:

```bash
npm ci
```

### 2. Create a fresh local environment

The uploaded archive contains a `.env`; do not use or redistribute its values. Replace it with a fresh local configuration based on the checked-in template. This command overwrites an existing `.env` file:

```bash
cp .env.example .env
```

Generate new encryption/session keys in a private terminal:

```bash
npm run generate-keys
```

The script prints key material to standard output. Copy the generated values into your private `.env` or secret manager, and never commit or paste them into a public issue or chat. Set a unique `ADMIN_INITIAL_PASSWORD` before the database is first created. For an isolated local database, set `DB_PATH=./data/iet-one-local.sqlite` in `.env`; this avoids opening the SQLite snapshot included in the ZIP.

### 3. Run the development server

```bash
npm run dev
```

`dev` runs `node --watch server.js`. The server listens on `0.0.0.0`, uses port `3000` by default, and loads `.env` using Node’s built-in environment-file loader. Open [http://localhost:3000](http://localhost:3000/).

For a normal non-watch start:

```bash
npm start
```

On a new database, startup applies the SQL migrations and bootstraps the initial institution administrator. Supply the username, email, and a unique initial password through environment settings before the first start. Changing those settings later does not replace an account in an existing database.

## Build, checks, and maintenance

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-checks/emits the route helper, checks source syntax and required files, then stages a runnable package under `dist/` |
| `npm run typecheck` | Runs TypeScript validation for `src/routes.ts` |
| `npm run lint` | Runs the project’s custom source hygiene/syntax checks |
| `npm test` | Runs the Node.js test runner over `test/*.test.js` |
| `npm run check` | Runs lint, typecheck, build, and tests in sequence |
| `npm run generate-keys` | Prints fresh encryption and session keys; store them securely |
| `npm run backup` | Runs the encrypted database backup utility |
| `npm run restore` | Runs the encrypted database restore utility |
| `npm run db:reset` | **Destructive:** deletes the configured SQLite database and WAL/SHM files, recreates a clean database, and prints bootstrap account details to stdout |

The ZIP contains 14 `*.test.js` files. The pasted project notes list two different test totals; this README avoids repeating an unverified test-case count. Tests were not run as part of preparing this README.

## API overview

The application exposes same-origin JSON routes under `/api`. The following are route examples and families from the supplied source; role-specific resources have additional endpoints in the modules listed in the last column.

| Area | Representative routes | Implementation |
| --- | --- | --- |
| Health and shell | `GET /api/health`, `GET /`, `GET /login`, `GET /portal/*` | `server.js` |
| Authentication | `GET /api/auth/login`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`, `GET /api/auth/me`, `POST /api/auth/password` | `server.js` |
| Shared workspace | `GET /api/workspace`, `GET /api/classes/:id/roster`, `GET /api/offerings/:id/components`, `GET /api/offerings/:id/mark-preview` | `server.js` |
| Notifications | `GET /api/notifications`, `POST /api/notifications/:id/read` | `server.js` |
| Institution Admin | `/api/admin/*`, including departments, subjects, programs, schemes, batches, accounts, audit, security, and print templates | `admin-portal.js`, `print-portal.js`, `server.js` |
| Principal | `/api/principal/*`, including overview, departments, HoD history/appointments, and reports | `principal-portal.js` |
| Department Head | `/api/hod/*`, including staff, subject offerings, approvals, service-subject requests, and progression decisions | `hod-portal.js`, `attendance-unlock-portal.js`, `server.js` |
| Faculty | `/api/faculty/*`, including teaching, attendance, assignments, series, lab marks, internal calculation, and submissions | `faculty-portal.js` |
| Class Tutor | `/api/faculty/class/*` and `/api/tutor/*`, including students, submissions, packages, progression, and activity attendance | `faculty-portal.js`, `server.js` |
| Student | `/api/student/*`, including workspace, overview, records, attendance, profile, and notifications | `student-portal.js` |
| Minor program | `/api/minor/*` | `minor-portal.js` |
| Attendance unlock | `/api/attendance-unlock-requests/*` | `attendance-unlock-portal.js` |
| Print templates | `/api/print-templates/*` and `/api/admin/print-templates/*` | `print-portal.js` |

Most API routes require an authenticated session; mutations also check the CSRF token. The exact route definitions and role guards are in the listed JavaScript modules. Unknown `/api` paths return JSON 404 responses.

## Configuration

The server reads a root `.env` file on supported Node versions and also accepts standard process environment variables. `.env.example` documents these names; do not copy secret values from an archived `.env`.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Runtime mode; production enables secure-cookie behavior and requires valid encryption/session secrets |
| `PORT` | HTTP port; defaults to `3000` |
| `DB_PATH` | SQLite database file; defaults to `./data/iet-one.sqlite` |
| `DATA_ENCRYPTION_KEY` | Required in production; 32-byte key encoded as 64 hexadecimal characters |
| `SESSION_SECRET` | Required in production; random secret of at least 32 characters |
| `BLIND_INDEX_KEY` | Optional dedicated blind-index key; otherwise derived from the encryption key |
| `BACKUP_ENCRYPTION_KEY` | Optional separate encrypted-backup key |
| `BACKUP_DIR` | Optional backup directory |
| `RESTORE_TARGET_DB` | Optional restore target database path |
| `COOKIE_SAMESITE` | Session-cookie policy (`lax`, `strict`, or `none`; default is `lax`) |
| `ADMIN_USERNAME` | Initial administrator username for an empty database |
| `ADMIN_EMAIL` | Initial administrator email for an empty database |
| `ADMIN_INITIAL_PASSWORD` | Initial administrator password; set a unique value before first bootstrap |
| `ADMIN_PASSWORD` | Password alias accepted by bootstrap code; prefer `ADMIN_INITIAL_PASSWORD` for setup |
| `SEED_DEMO` | Demo seed switch used only when `NODE_ENV=test` |

`DATA_ENCRYPTION_KEY` and `SESSION_SECRET` must be unique, durable secrets in production. Losing the encryption key can make encrypted fields or encrypted backups unrecoverable. Keep keys backed up separately from the database.

## Project structure

This is the source layout in the ZIP, with numbered migration and test files expanded. The sensitive `.env` and SQLite database snapshots are intentionally not listed as files to copy into a public repository.

```text
.
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
├── README.md
├── server.js
├── db.js
├── bootstrap.js
├── crypto-utils.js
├── batch-sync-utils.js
├── timetable-constants.js
├── seed.js
├── admin-portal.js
├── principal-portal.js
├── hod-portal.js
├── faculty-portal.js
├── student-portal.js
├── minor-portal.js
├── attendance-unlock-portal.js
├── print-portal.js
├── print-registry.js
├── tsconfig.json
├── tsconfig.build.json
├── src/
│   └── routes.ts
├── lib/
│   ├── admin-cohort-routes.js
│   ├── attendance-lock.js
│   └── cohort-lifecycle.js
├── migrations/
│   ├── 001_initial.sql
│   ├── 002_admin_portal.sql
│   ├── 003_principal_portal.sql
│   ├── 004_hod_portal.sql
│   ├── 005_faculty_portal.sql
│   ├── 006_academic_batches.sql
│   ├── 007_encryption_hardening.sql
│   ├── 008_attendance_period_slots.sql
│   ├── 009_internal_mark_calculations.sql
│   ├── 010_supporting_departments_and_hod_charge.sql
│   ├── 011_service_subjects_and_staff_requests.sql
│   ├── 012_minor_programme.sql
│   ├── 013_attendance_unlock_requests.sql
│   ├── 014_print_templates.sql
│   ├── 015_cohort_lifecycle.sql
│   └── 016_unify_dynamic_minor.sql
├── public/
│   ├── index.html
│   ├── app.js
│   ├── routes.js
│   ├── icons.js
│   ├── styles.css
│   ├── logo.png
│   ├── manifest.json
│   ├── sw.js
│   ├── admin-portal-ui.js
│   ├── principal-portal-ui.js
│   ├── hod-portal-ui.js
│   ├── faculty-portal-ui.js
│   ├── student-portal-ui.js
│   ├── cohort-control-ui.js
│   ├── print-engine.js
│   └── icons/
│       ├── iet-one-180.png
│       ├── iet-one-192.png
│       └── iet-one-512.png
├── scripts/
│   ├── backup-encrypted.js
│   ├── restore-encrypted.js
│   ├── generate-keys.js
│   ├── reset-clean-db.js
│   ├── build.js
│   └── lint.js
├── test/
│   ├── academic-batches-lifecycle.test.js
│   ├── admin.test.js
│   ├── attendance-monthly-lock.test.js
│   ├── cohort-lifecycle.test.js
│   ├── encryption.test.js
│   ├── faculty.test.js
│   ├── hod.test.js
│   ├── integration.test.js
│   ├── minor-programme.test.js
│   ├── principal.test.js
│   ├── print-templates.test.js
│   ├── service-subjects.test.js
│   ├── student.test.js
│   └── supporting-departments.test.js
├── data/
│   └── iet-one.sqlite*  # ZIP also contains SQLite WAL/SHM sidecar files; treat all as sensitive
└── dist/                 # Generated staging package; npm run build recreates it
```

## Docker

The ZIP does not include a Dockerfile or `docker-compose.yml`. The following optional multi-stage example builds the staged package and runs it with Node. Add a `Dockerfile` at the project root:

```dockerfile
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/iet-one.sqlite
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build --chown=node:node /app/dist/ ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
```

Add a `.dockerignore` next to it. The database, `.env`, and dependency/build folders must not enter the image build context:

```text
node_modules
dist
.git
.env
.env.*
!.env.example
data/*.sqlite*
data/*.db*
data/*.bak*
backups
logs
.DS_Store
__MACOSX
```

Create a fresh production `.env` outside version control, set `NODE_ENV=production`, unique admin credentials and valid cryptographic keys, then build and run:

```bash
docker build -t iet-one:local .
docker run --rm --name iet-one \
  --env-file .env \
  -e DB_PATH=/app/data/iet-one.sqlite \
  -p 3000:3000 \
  -v iet-one-data:/app/data \
  iet-one:local
```

The mapping is **host port `3000` → container port `3000`**. The named volume persists SQLite data when the container is replaced. Keep this SQLite deployment to a single application instance with a durable volume and tested backups; do not scale multiple independent containers with separate local database files. There is no Compose file in the archive.

## Security and operations

- The application uses `iet_sid` session cookies, server-side role checks, CSRF tokens for write routes, login attempt limiting, and security response headers.
- Session tokens are stored hashed in SQLite; the code uses salted scrypt password hashes. Selected fields are encrypted with AES-256-GCM and use HMAC-SHA256 blind indexes for lookups. Do not assume every database column is encrypted.
- Production mode validates the encryption key and session secret. Provide fresh values and set the initial administrator credentials before creating a new database; do not rely on development fallbacks.
- The ZIP contains `.env` and SQLite/WAL/SHM files despite ignore rules. Assume those values and any included records may have been disclosed. Rotate keys and passwords, review the database contents securely, and exclude these files from commits, Docker contexts, and public releases.
- `npm run db:reset` deletes the configured database and its WAL/SHM sidecars before recreating a clean schema. It is destructive and prints bootstrap account details; back up first, keep its output private, and do not run it against a database you need.
- Back up the SQLite database using the project backup utility and keep the backup encryption key separately. Test restore procedures before relying on backups.

## Deployment notes

No cloud provider configuration, domain, CI workflow, reverse-proxy configuration, Dockerfile, or Compose file is included in the archive. The source describes a self-hosted Node/Express service with a local SQLite file. Put it behind HTTPS in a production environment, provide secrets through a managed secret store, and persist the database directory. Add a verified public URL and deployment-specific instructions when that deployment information is available.
