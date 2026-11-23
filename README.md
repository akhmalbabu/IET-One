# IET One — academic records website

IET One is a browser-based, responsive academic portal for one institution. The website has direct role-scoped URLs, a REST API, persistent SQLite data, SQL migrations, seeded demo users, and automated integration tests. It uses the supplied University of Calicut seal.

## Run locally

Requires Node.js 24.22 or later. In the project folder:

```sh
npm install
npm run dev
```

Open `http://localhost:3000/login`. Keep the terminal open while using the site. `localhost` is private to the computer running the server.

Other commands:

```sh
npm run typecheck  # strict TypeScript check for the shared route contract
npm run build      # compile route contract and stage a runnable production package in dist/
npm test           # HTTP/API integration suite using a fresh temporary database
npm run seed        # initialize demo data in a non-production environment
```

Development mode applies `migrations/001_initial.sql` and seeds the demo database on first launch. The SQLite file is `data/iet-one.sqlite`. To reset a local demo, stop the server and delete the database plus any `-wal`/`-shm` sidecar files.

## Website routes

- `/login`
- Institution Admin: `/portal/admin/overview`, `/portal/admin/departments`, `/portal/admin/subjects`, `/portal/admin/academic-setup`, `/portal/admin/students`, `/portal/admin/accounts`, `/portal/admin/audit`, `/portal/admin/security`
- Principal: `/portal/principal/overview`, `/portal/principal/departments`, `/portal/principal/staff`, `/portal/principal/reports`, `/portal/principal/security`
- Department Head: `/portal/hod/overview`, `/portal/hod/subject-setup`, `/portal/hod/tutor-assignment`, `/portal/hod/approvals`, `/portal/hod/progression`, `/portal/hod/my-teaching`, `/portal/hod/reports`, `/portal/hod/security`
- Faculty: `/portal/faculty/overview`, `/portal/faculty/teaching`, `/portal/faculty/submissions`, `/portal/faculty/security`
- Class Tutor: `/portal/tutor/overview`, `/portal/tutor/class`, `/portal/tutor/admissions`, `/portal/tutor/submissions`, `/portal/tutor/progression`, `/portal/tutor/activity-attendance`, `/portal/tutor/security`
- Student: `/portal/student/overview`, `/portal/student/profile`, `/portal/student/records`, `/portal/student/attendance`, `/portal/student/security`

Navigation uses real links, browser history, direct-load routing, and role-aware redirects. On phones, the sidebar becomes a slide-over drawer and the most-used pages move into a safe-area-aware bottom bar. The API remains the authority for access checks; changing a URL does not grant a role.

## Demo credentials

These are synthetic local-demo identities only. Change or disable them before any non-demo use.

| Role | Username | Password |
|---|---|---|
| Institution Admin | `admin` | `IEToneAdmin!26` |
| Principal | `principal` | `IETonePrincipal!26` |
| Department Head | `hod` | `IEToneHod!26` |
| Faculty | `faculty` | `IEToneFaculty!26` |
| Class Tutor | `tutor` | `IEToneTutor!26` |
| Student 1 | `IET26CSE001` | `IEToneStudent!26` |
| Student 2 | `IET26CSE002` | `IEToneStudent2!26` |

## Included workflows

- Apple-inspired glass surfaces, system typography, adaptive desktop/mobile navigation, safe-area insets, 44px controls, keyboard focus states, reduced-motion support, scrollable data tables, and native sheet dialogs. Blur is limited to primary surfaces to avoid stacking filters over every card.
- PWA foundations: web manifest, 180/192/512 seal icons, install metadata, and a service worker that can cache the static shell only. API responses and authenticated student data are never cached by the service worker. Install through HTTPS or localhost.
- One frontend `API_BASE_URL` constant defaults to relative same-origin paths; changing it is the frontend configuration point for a wrapped deployment. A cross-origin live API will additionally need deployment-side CORS and secure cookie settings.
- Individual sign-in, scrypt password hashes, rate limiting, hashed server-side sessions, HttpOnly/SameSite cookies, CSRF checks, logout, and a visible password-change form that revokes other sessions.
- Institution-admin department/subject/account setup, versioned programme schemes, semesters, weighted assessment components, academic years, admission categories, open/closed intakes, and class groups. Draft schemes are validated before publication; published semesters are required for new intakes and class groups.
- Audited student legal-name corrections with a required explanation; Principal HOD appointments, institution class monitoring and reports; department-scoped HOD offering/tutor assignments, current tutor listing, own-teaching view, reports, approval, and progression decisions.
- Faculty attendance/marks entry with a scheme-weighted internal preview; Tutor review, complete packages, student admissions, activity attendance, and progression requests; student profile, S1–S8 history, finalized attendance trends, marks, and approved weighted internal totals.
- Faculty -> Tutor -> HOD approval with reason-required returns, corrected revisions, prior approvals preserved during resubmission, audit events, notifications, and final approval lock.
- Normalized SQLite schema with constraints, indexes, composite scope checks, migrations, foreign keys, mark maxima, and daily attendance-hour validation.
- Additional activity attendance remains separate from official attendance until an explicit calculation policy is published. Reported attendance trends are descriptive: PRESENT and LATE count as attended, EXCUSED is excluded from the denominator, and the figures are not represented as policy-certified totals.

## Verification performed in this environment

- `npm run lint` passed the project's custom static checks for JavaScript syntax, unresolved markers, and external script references; this is not ESLint.
- Strict TypeScript typecheck passed for the shared route contract in `src/routes.ts`; the UI and API themselves are JavaScript.
- Production package staging (`npm run build`) passed; it compiles the route contract and stages a runnable package in `dist/`.
- 11 of 11 HTTP integration tests passed, including role-scoped workspaces and routes, CSRF/RBAC, versioned academic setup and intake validation, weighted-mark preview, approval/resubmission, student admission/progression/isolation, audited correction, password change, PWA manifest/assets, responsive CSS contracts, and SQLite foreign-key integrity.
- A built-package HTTP smoke check verifies deep-link responses, website assets, admin authentication, and a role-scoped workspace response. Responsive CSS and safe-area contracts are checked automatically, but no Playwright/browser automation package or browser binary is available in this offline environment; four-viewport visual review and live browser-console testing were not possible here.

## Exact tested stack and environment limitation

- Node.js `24.22.0` (runtime used for tests)
- Express `4.22.2` (installed runtime used for tests)
- TypeScript `6.0.3` for the shared route contract
- Browser-native HTML, CSS, and JavaScript ES modules
- Node built-in `node:sqlite`

This sandbox has no package-network access, so it could not install or execute newer upstream releases. Official release information checked on 22 November 2026 lists Node.js `26.13.1` ([Node.js downloads](https://nodejs.org/en/download/archive/current)), Express `5.3.0` ([npm](https://www.npmjs.com/package/express)), React `19.3` ([React release](https://react.dev/blog/2026/09/09/react-19-3)), TypeScript `7.0` ([TypeScript downloads](https://www.typescriptlang.org/download/)), and Next.js `16.4` ([Next.js release](https://nextjs.org/blog/next-16-4)) as newer releases. This package deliberately records the versions actually available and tested here; it does not claim compliance with a latest-upstream-only stack. The main UI/API is JavaScript rather than React/Next.js, and TypeScript checking is limited to the route contract.

## Production boundary

This is a tested local website baseline, not a production deployment or security certification. The delivered database is SQLite and the project has not been deployed publicly. Before real student data, move to a managed India-resident PostgreSQL service, deploy with TLS, configure a strong unique `SESSION_SECRET`, disable/replace demo identities, add staff MFA, establish backups and restore drills, monitoring, retention rules, and complete an independent security review. Do not expose demo credentials or the local SQLite database publicly.
