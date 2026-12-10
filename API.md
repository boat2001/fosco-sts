# API Reference

The Express API is served from the same origin as the web application. All endpoints use JSON unless noted. The implementation and per-route authorization checks are maintained in `src/server/app.ts`.

## Authentication

Protected requests use `Authorization: Bearer <access-token>`. The server validates the token and checks the associated account's active state. Route access is role- and record-scoped; a valid token alone does not grant access to another user's data.

`POST /api/auth/login` accepts `{ "identifier", "password" }` and returns `{ "user", "token" }`. `POST /api/auth/register` creates a pending student registration. `POST /api/auth/password-recovery` accepts an identifier and returns a generic response to avoid confirming whether an account exists. `POST /api/auth/password-reset` accepts the recovery `accessToken`, `refreshToken`, and `newPassword`. Authenticated users change a password with `POST /api/auth/change-password` and `{ "currentPassword", "newPassword" }`.

## Public Routes

- `GET /api/health` reports process and selected storage mode; it is not a database connectivity check.
- `GET /api/departments-programmes`, `GET /api/registration/semesters`
- `GET /api/schools`
- `GET /api/checkin-settings`, `GET /api/checkin-status`
- `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/password-recovery`, `POST /api/auth/password-reset`
- `GET /api/cron/attendance-finalizer` requires the configured `CRON_SECRET` bearer token. Cron headers alone are insufficient.

## Protected Route Groups

- Student and account workflows: `GET /api/auth/me/:userId`, student introduction letters, student concerns and replies, notifications, and programme history. A student can access only their own profile and records, except for explicitly assigned-school/level data.
- Administration: user and student management, staff and assessment-officer accounts, school management, semester controls, schedules, attendance overrides, concerns, reports, audit logs, and dashboards. Administrative mutations require an administrator.
- Staff and assessment workflows: assigned student listings, presentation assessments/results, and officer feedback are scoped to the signed-in role and assignments.
- Attendance: `POST /api/attendance/check-in`, `POST /api/attendance/check-out`, history, stats, and attendance sheets enforce student ownership; administrative corrections require an administrator.
- `GET /api/schools/:schoolId/class-members` is administrator-only because its response includes student profile records.

The full route list, validation, and response contracts are in `src/server/app.ts`. Keep API and authorization tests in `tests/server-deployment.test.ts` when changing these routes.
