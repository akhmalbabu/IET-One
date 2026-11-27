# IET One — Campus Academic Operations Platform

## 1. What is IET One?

IET One is a unified, browser-based academic management platform built specifically for the **Institute of Engineering and Technology (IET), University of Calicut**.

It completely replaces paper attendance registers, manual spreadsheet formulas, and physical sign-off sheets with a single, real-time digital system.

With IET One, college administrators configure academic schemes, department heads oversee curriculum and staff, teachers take attendance and calculate internal marks with zero math errors, class tutors track student cohorts, and students view their authenticated attendance and internal marks directly from any phone or computer.

---

## 2. How the Whole System Works

### Setup and Governance Chain
```mermaid
flowchart TD
    Admin["1. Institution Admin<br/>Configures Schemes, Depts & S1 Batches"] --> Principal["2. Principal<br/>Oversees Institution & Appoints HoDs"]
    Principal --> HoDBranch["3a. Academic Branch HoDs<br/>CS, EC, ME, IT, EE, etc."]
    Principal --> HoDGeneral["3b. General Dept (EN) HoD<br/>Foundational Subjects Faculty"]
    HoDBranch --> Tutor["4. Class Tutor<br/>Admissions, Cohort Packages & Progression"]
    HoDBranch --> Faculty["4. Teaching Faculty<br/>Daily 6-Hour Timetable & Subject Scores"]
    HoDGeneral --> Faculty
    Faculty --> Student["5. Student (100% View-Only)<br/>Real-Time Attendance & Verified Marks"]
    Tutor --> Student
```

### Marks and Attendance Approval Chain
```mermaid
flowchart LR
    Teacher["1. Subject Teacher<br/>(Branch or EN Faculty)"] -->|"Submit Subject Record"| Tutor["2. Class Tutor<br/>(Verifies Whole Class Package)"]
    Tutor -->|"Submit Class Package"| HoD["3. Branch HoD<br/>(Approves & Locks Record)"]
    HoD -->|"Final & Locked"| System["4. Immutable Archive<br/>(Zero Further Edits Allowed)"]
    System -->|"Live Reflection"| StudentView["5. Student Portal<br/>(Instant Transparent View)"]
```

---

## 3. Who Uses What?

IET One provides 5 distinct, role-scoped portals so that everyone sees only what belongs to their responsibilities:

| Portal & Access URL | Tab Count & Key Screens | What They Do Daily |
| :--- | :--- | :--- |
| **Institution Admin**<br>`/portal/admin/*` | **9 Sections:**<br>Overview, Principal Recruiter, Scheme Creation, Department Creation, Academic Year, Academic Setup, Accounts Directory, Audit Trail, Security & Governance | Configures master regulations, creates departments, generates S1 admission batches, manages staff accounts and system security. Admin has an absolute read-only boundary over student marks and attendance. |
| **Principal**<br>`/portal/principal/*` | **5 Sections:**<br>Executive Overview, Department Directory, HoD Recruitment & Appointment, Institution Reports, Security & Governance | Holds institution-wide oversight across all departments, appoints and relieves Department Heads (HoDs), monitors college readiness, and reviews institutional academic reports. |
| **Academic Branch HoD**<br>`/portal/department-head/*` | **9 Sections:**<br>Overview & KPIs, Staff Recruitment, Subjects & Syllabus, Class Tutor Assignment, Approvals Inbox, Progression Control, My Teaching, Reports, Security | Manages branch faculty, assigns Class Tutors, approves completed semester class packages, unlocks progression permissions, and reviews branch academic records. Cannot serve as Class Tutor. |
| **General Department (`EN`) HoD**<br>`/portal/department-head/*` | **5 Designated Sections:**<br>Overview & KPIs, Staff Recruitment, My Teaching, Reports, Security Profile | Recruits and manages foundational faculty (Mathematics, Physics, Chemistry, Humanities) whose subjects are shared across all engineering branches. Cannot manage batches or assign tutors. |
| **Unified Faculty & Class Tutor**<br>`/portal/faculty/*` | **Unified Single-Login Workspace:**<br>• **My Teaching (5 Sub-Tabs):** Overview, Attendance Register, Assignment Marks, Series Exam Marks, Internal Calculation Sheet<br>• **My Class (6 Sub-Tabs, Active Tutors Only):** Overview, Admissions, Package Tracker, Progression, Activity Attendance, Security | **Teaching Faculty:** Takes 6-period daily attendance, logs continuous evaluation and series exam marks, and computes internal marks out of 50.<br>**Class Tutor:** Admits students, reviews subject submissions, bundles class packages for HoD approval, and manages semester advancement. |
| **Student Portal**<br>`/portal/student/*` | **5 Sections (100% View-Only):**<br>Bento Dashboard, My Records, Attendance (Day, Month Bubble, Semester), Academic Profile, Account Security | Clean pastel dashboard where students check attendance percentages, subject marks breakdown, and academic progression history. Students cannot edit any academic records. |

---

## 4. Academic Rules at a Glance

### Daily 6-Period Timetable Attendance
Instruction runs on a standard 6-period daily college schedule with an absolute ceiling of 6 hours per day:

| Period Slot | Scheduled Time | Instruction Duration | Teaching Type |
| :---: | :---: | :---: | :--- |
| **Period 1** | 09:30 AM – 10:30 AM | 1 Hour (60 min) | Theory or Lab Slot 1 |
| **Period 2** | 10:30 AM – 11:30 AM | 1 Hour (60 min) | Theory or Lab Slot 2 |
| **Period 3** | 11:30 AM – 12:30 PM | 1 Hour (60 min) | Theory or Lab Slot 3 |
| *Lunch Break* | 12:30 PM – 01:30 PM | 1 Hour (60 min) | Campus Lunch Break (No Teaching) |
| **Period 4** | 01:30 PM – 02:30 PM | 1 Hour (60 min) | Theory or Lab Slot 4 |
| **Period 5** | 02:30 PM – 03:30 PM | 1 Hour (60 min) | Theory or Lab Slot 5 |
| **Period 6** | 03:30 PM – 04:30 PM | 1 Hour (60 min) | Theory or Lab Slot 6 |

- **Tick-Mark Attendance Register:** Teachers check the box for present students; unchecking marks the student absent.
- **Lab Multi-Hour Attendance:** Practical laboratory sessions occupying multiple consecutive periods (e.g., Periods 4 to 6) are logged together in one click without duplicate data entry.
- **Conflict Prevention:** The system automatically prevents two teachers from booking the same class group or faculty slot at the same hour.

---

### Internal Mark Calculation (Strict 50-Mark System)
Every subject offering automatically identifies whether it is **Theory** or **Practical/Lab** and applies the exact University formula out of 50:

| Evaluation Component | Theory Subject Formula (Max 50) | Practical / Lab Subject Formula (Max 50) |
| :--- | :--- | :--- |
| **Coursework Evaluation** | **Continuous Assessment (15 Marks):**<br>Average of Assignment 1 and Assignment 2. | **Continuous Practical Work (30 Marks):**<br>Day-to-day lab performance, lab record, and viva voce. |
| **Formal Examination** | **Series Examination (30 Marks):**<br>Best 2 scores chosen out of Series 1, 2, and 3 tests, averaged to 30 marks. | **Internal Examination (15 Marks):**<br>End-of-semester practical internal test score. |
| **Attendance Regularity** | **Regularity Score (5 Marks):**<br>• >= 90% Attendance: **5 Marks**<br>• 85% to 89%: **4 Marks**<br>• 80% to 84%: **3 Marks**<br>• 75% to 79%: **2 Marks**<br>• < 75%: **0 Marks** (Attendance Shortage) | **Regularity Score (5 Marks):**<br>• >= 90% Attendance: **5 Marks**<br>• 85% to 89%: **4 Marks**<br>• 80% to 84%: **3 Marks**<br>• 75% to 79%: **2 Marks**<br>• < 75%: **0 Marks** (Attendance Shortage) |
| **Total Internal Mark** | **Assignments (15) + Series (30) + Regularity (5) = 50 Marks** | **Practical/Record (30) + Exam (15) + Regularity (5) = 50 Marks** |

Once approved by the Department Head, marks and attendance become **Final & Locked**—permanently immutable to prevent retroactive tampering.

---

### Shared General Department (`EN`) Subjects Rule
Foundational subjects in Semesters 1 through 5 (such as Engineering Mathematics, Physics, Chemistry, and Professional Ethics) belong to the General Department (`EN`). Faculty from the `EN` department teach across all engineering branches, and their attendance and mark submissions automatically route to each branch's respective Class Tutor and HoD for review, ensuring zero duplication of syllabus records.

---

### Cross-Department Service Subjects & HoD Staff Requests
When an engineering branch requires a subject taught by faculty from another specialized academic department (e.g., Mechanical Engineering needing a Computer Science faculty member to teach C Programming or Data Structures):
- **No Direct Assignment Across Branches:** HoDs cannot directly assign faculty from other academic branches to their classes.
- **Formal HoD-to-HoD Staff Allotment Requests:** The requesting HoD selects the external servicing department in Subjects Setup and sends an allotment request with optional notes.
- **Workload-Aware Servicing HoD Allocation:** The servicing HoD reviews incoming requests alongside real-time faculty workload (current class counts, weekly lecture/tutorial/practical hours) and allocates an eligible teacher (or declines with a documented reason).
- **Batch-Centric Governance:** All attendance and mark submissions by the servicing faculty route strictly to the cohort's own Class Tutor and HoD—servicing HoDs never receive approvals for external students.
- **Mid-Semester Reassignment with Zero Data Loss:** If a faculty member becomes unavailable mid-term, the servicing HoD reassigns the subject with 100% of past attendance sessions and mark records fully preserved.
- **Class Tutor Scope Boundary:** Servicing faculty teach their allocated subject only and cannot be appointed as Class Tutor for external batches.

---

### Dynamic Optional B.Tech Minor Programme
The platform includes a dedicated, parallel module for optional B.Tech Minor tracks offered by academic engineering branches:
- **Configurable Dynamic Semester Ranges:** Each track defines its own starting semester (e.g., S3, S4) and ending semester (e.g., S5, S7, S8) without hardcoded semester restrictions.
- **Zero Timetable & Regular Progression Interference:** Minor instruction runs as extra-hours sessions outside the regular 6-period daily timetable (`09:30 AM – 04:30 PM`) with an enforced weekly cap of 3 extra hours. Regular timetable attendance, regular internal marks, and regular B.Tech semester advancement remain completely isolated and unaffected.
- **Strict Own-Domain Lock:** Students are automatically prevented from enrolling in Minor tracks offered by their own Home Department or linked parent/supporting departments.
- **Dedicated Minor Internal Marks (/50) & HoD Approval:** Regularity marks (0–5) derive strictly from Minor extra-hours attendance percentage. Evaluated coursework submits directly to the Offering HoD for approval and final locking.
- **University Exam Gate & Parallel Progression:** The Offering HoD records semester University Exam results. Passing advances the student to the next Minor semester (or completes the track at `end_semester`); failing marks the student `stopped_failed` (discontinued from Minor) with zero negative impact on their regular B.Tech degree progression.
- **Cross-Portal Visibility:** Home Department HoDs track outgoing Minor students in Reports; Class Tutors see Minor status badges in their class directory; enrolled students track extra-hours attendance and internal mark breakdowns inside a dedicated Bento dashboard card.

---

## 5. Quick Start Guide (Run in 60 Seconds)

### Step 1: Install Dependencies
Ensure you have **Node.js (>= 22.5.0)** installed on your machine.
```bash
npm install
```

### Step 2: Set Up Environment File
Copy the example environment configuration and generate fresh cryptographic encryption keys:
```bash
cp .env.example .env
npm run generate-keys
```
Add the generated keys to `.env` and set `ADMIN_INITIAL_PASSWORD` to a unique password before starting the application. The server will refuse to bootstrap an administrator until an initial password is configured.

### Step 3: Start the Application
Run the application server in development mode (with automatic file reload) or production mode:
```bash
# Development mode (live reload):
npm run dev

# Or standard production start:
npm start
```

### Step 4: Open in Browser & Sign In
Open your web browser and navigate to:
```text
http://localhost:3000
```

Sign in with the default Institution Admin account:
- **Username:** `admin`
- **Password:** The value you set for `ADMIN_INITIAL_PASSWORD` in `.env`

---

## 6. Project Folder Map

Here is the exact structure of the IET One codebase with plain explanations:

```text
├── server.js                      # Main Express server: auth routes, session cookies, rate limiting, and security headers
├── db.js                          # SQLite database engine (node:sqlite DatabaseSync) and schema migration runner
├── bootstrap.js                   # Minimal startup bootstrap: creates root Admin and standard system roles
├── crypto-utils.js                # Cryptographic engine: AES-256-GCM encryption, HMAC blind indexing, and scrypt hashing
├── batch-sync-utils.js            # Batch synchronization helper for student enrollments and progression state
├── timetable-constants.js         # Single source of truth for the 6-period daily college schedule (09:30 AM – 04:30 PM)
├── admin-portal.js                # Backend API routes for Institution Admin (schemes, depts, batches, accounts, audit)
├── principal-portal.js            # Backend API routes for Principal (overview, HoD appointments, institutional reports)
├── hod-portal.js                  # Backend API routes for Department Heads (staff, subjects, tutor assignments, approvals)
├── faculty-portal.js              # Backend API routes for Faculty teaching and Class Tutor class package workflows
├── student-portal.js              # Backend API routes for Students (strictly view-only marks, attendance, and profile)
├── seed.js                        # Demo data seeder launcher
├── package.json                   # Project manifest, package dependencies, and npm scripts
├── package-lock.json              # Exact dependency version lockfile
├── tsconfig.json                  # TypeScript base configuration
├── tsconfig.build.json            # TypeScript build configuration
├── .env.example                   # Template environment configuration file
├── .gitignore                     # Git ignore rules for node_modules, keys, and temporary files
│
├── data/
│   └── iet-one.sqlite             # Primary SQLite database file running in high-performance WAL mode
│
├── migrations/                    # Database version migrations applied automatically on startup
│   ├── 001_initial.sql            # Core tables: institutions, users, roles, permissions, and basic relationships
│   ├── 002_admin_portal.sql       # Academic schemes, departments, audit logging, and admin configuration
│   ├── 003_principal_portal.sql   # Principal appointment tracking and department governance
│   ├── 004_hod_portal.sql         # Department head governance, staff department memberships, and subject offerings
│   ├── 005_faculty_portal.sql     # Class admissions, attendance sessions, mark entries, and package approvals
│   ├── 006_academic_batches.sql   # Academic year batches, class groups, and student cohort linking
│   ├── 007_encryption_hardening.sql # AES-256-GCM encrypted PII fields and HMAC blind lookup columns
│   ├── 008_attendance_period_slots.sql # Table columns for the 6-period daily college timetable and lab slots
│   └── 009_internal_mark_calculations.sql # Structured theory and laboratory internal mark calculation tables
│
├── public/                        # Frontend browser client files (zero external runtime frameworks)
│   ├── index.html                 # Single-page web application entry shell
│   ├── styles.css                 # Clean Apple-style glass UI and Pastel Bento CSS design system
│   ├── app.js                     # Core frontend router, state manager, authentication, and view dispatcher
│   ├── routes.js                  # Client URL path definitions and clean routing helpers
│   ├── icons.js                   # Unified inline SVG icon registry (no third-party icon fonts)
│   ├── admin-portal-ui.js         # Frontend controller and UI screens for Institution Admin
│   ├── principal-portal-ui.js     # Frontend controller and UI screens for Principal
│   ├── hod-portal-ui.js           # Frontend controller and UI screens for Department Heads
│   ├── faculty-portal-ui.js       # Frontend controller and UI screens for Faculty and Class Tutors
│   ├── student-portal-ui.js       # Frontend controller and Bento dashboard for Students
│   ├── logo.png                   # Official university emblem
│   ├── manifest.json              # Web app manifest for mobile and desktop PWA installation
│   ├── sw.js                      # Service Worker for local caching and offline asset loading
│   └── icons/                     # Touch and home screen icons for iOS and Android
│       ├── iet-one-180.png        # 180x180 iOS touch icon
│       ├── iet-one-192.png        # 192x192 Android home screen icon
│       └── iet-one-512.png        # 512x512 splash screen icon
│
├── scripts/                       # Maintenance and operational command-line scripts
│   ├── backup-encrypted.js        # Creates an online, WAL-safe, AES-256-GCM encrypted backup of the database
│   ├── restore-encrypted.js       # Verifies, decrypts, and restores an encrypted database backup
│   ├── generate-keys.js           # Generates strong 64-character hex keys for data encryption and sessions
│   ├── reset-clean-db.js          # Factory resets SQLite database to 0 operational records (Admin only)
│   ├── build.js                   # Checks JavaScript syntax, runs TypeScript check, and stages production build
│   └── lint.js                    # Checks code hygiene, unresolved markers, and syntax errors
│
├── src/
│   └── routes.ts                  # Canonical TypeScript route definitions for frontend and backend validation
│
└── test/                          # 108 automated unit and integration tests across 8 suites
    ├── academic-batches-lifecycle.test.js # Verification of cohort creation, tutor assignment, and progression
    ├── admin.test.js              # Verification of Admin portal controls, schemes, and audit trails
    ├── encryption.test.js         # Verification of AES-256-GCM encryption, blind indexing, and backup security
    ├── faculty.test.js            # Verification of 6-period timetable, 6h ceiling, and internal mark math
    ├── hod.test.js                # Verification of HoD approvals, staff recruitment, and General Dept rules
    ├── integration.test.js        # Multi-role authentication, RBAC boundaries, and CSRF protection
    ├── principal.test.js          # Principal HoD appointment, relief flows, and institutional reports
    └── student.test.js            # Student portal view-only verification and profile privacy
```

---

## 7. Security, Tech Stack & Production Hosting Summary

### Technology Stack
- **Runtime:** Node.js (>= 22.5.0) using built-in modules (`node:sqlite`, `node:crypto`).
- **Server:** Express 4 with security middleware (CORS, origin verification, in-memory rate limiting).
- **Database:** SQLite with Write-Ahead Logging (`WAL`), strict foreign keys, and atomic transactions.
- **Frontend:** Pure HTML5, CSS custom properties, and native ES modules (no heavy frontend compilation).

### Built-in Security Architecture
- **Data Encryption at Rest:** Sensitive student and staff personal identifiers (such as emails) are stored encrypted via authenticated **AES-256-GCM**.
- **Blind Index Lookups:** Exact queries on encrypted fields use **HMAC-SHA256 blind indexing**, allowing fast lookups without revealing plaintext data to database inspectors.
- **Password Protection:** User passwords are encrypted using salted **`scrypt`** key derivation (128-bit salt, 64-byte derived key). Plaintext passwords are never saved.
- **Session Hardening:** Browser sessions use random 256-bit tokens (`iet_sid`). Only the **SHA-256 hash** of the token is saved in the database, preventing session hijacking from database dumps.
- **Role-Based Access Control:** Every API route enforces strict server-side permission checks. Unauthorized attempts return `403 Forbidden`.

### Quality & Automated Tests
The repository includes a comprehensive native test suite with **133 automated tests** covering all portal workflows, security constraints, and calculation formulas:
```bash
# Run all automated tests:
npm test

# Run full project verification (lint + typecheck + build + tests):
npm run check
```

### Production Hosting in 4 Steps
1. **Server Setup:** Deploy to any Linux server (e.g., Ubuntu 22.04 LTS or 24.04 LTS) with Node.js `>= 22.5.0` installed.
2. **Environment Variables:** Set `NODE_ENV=production`, configure a generated `DATA_ENCRYPTION_KEY`, and set `SEED_DEMO=false`.
3. **Process Supervision:** Run the application daemon via `pm2` or a systemd service:
   ```bash
   pm2 start server.js --name "iet-one"
   ```
4. **Reverse Proxy & SSL:** Configure Nginx or Caddy to proxy traffic to `http://127.0.0.1:3000` with automated SSL/TLS certificates (Let's Encrypt).
