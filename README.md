# STS Attendance Portal

Web application for student registration, school assignment, attendance, assessment, and administration. The browser client is built with React, TypeScript, and Vite. An Express API serves the application and uses Supabase for production authentication, database, and storage.

## Requirements

- Node.js 22 or later
- npm
- A Supabase project for production; local development can use the JSON store

## Install and Run

```bash
npm ci
npm run dev
```

The development server listens on port `3000` by default. Local mode uses `sts_db.json`; do not use that file as a production database. To use Supabase locally, copy `.env.example` to `.env` and set the required project URL and keys.

## Configuration

See [.env.example](.env.example) for the supported environment variables. `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never use a `VITE_` prefix or be placed in browser code. Set `NODE_ENV=production` for a production deployment; production startup requires Supabase configuration.

## Checks and Build

```bash
npm run lint
npm test
npm run test:load
npm run build
npm start
```

`npm start` serves the production build on `PORT` (default `3000`). Run the build before starting it.

`npm run test:load` starts its own loopback API with a disposable database, runs 8,000 mixed read requests at 10/50/100/200 concurrent connections, checks persisted data integrity, forged-token rejection, malformed JSON, and login throttling, then writes `load-test-results.json`. It cannot target a remote service. Results measure a small local fixture, not production Supabase capacity or browser performance.

Local sessions are signed, expire after eight hours, and require signing in again after a server restart. Authentication endpoints share a limit of 30 requests per minute per socket IP. This limit is per process; deployments with multiple instances need a shared or edge limiter. Behind a proxy, the default socket-IP limit applies to the proxy's aggregate traffic; configure a trusted proxy boundary and edge limiting before relying on it for production login traffic. Forwarded headers are not trusted by default.

Configure `CRON_SECRET` for scheduled attendance finalization, including Vercel deployments. The finalizer requires `Authorization: Bearer <CRON_SECRET>`; user-agent and schedule headers do not authenticate a caller.

### Remaining staging validation

The local benchmark is not a production capacity certification. In a disposable Supabase staging project, seed realistic student/attendance volumes and exercise concurrent check-in, check-out, imports, and finalization while tracking database connection limits, errors, latency, duplicates, and awarded marks. Verify database uniqueness and transaction behavior for attendance across school, semester, and week boundaries before changing constraints. Obtain authorization for the exact remote target and traffic ceiling before sending load.

Attendance currently accepts GPS coordinates and face/liveness flags supplied by the client. These values do not establish tamper-resistant presence or biometric identity; a stronger attendance threat model requires server-verifiable evidence and a reviewed verification flow. The local JSON store also uses synchronous password hashing and file writes and remains unsuitable for production or distributed writers.

## Project Layout

- `src/components/`: role- and feature-specific React UI
- `src/context/`: shared authentication and session state
- `src/server/`: Express API and local/Supabase data stores
- `src/utils/`: attendance, identity, schedule, geofence, and document helpers
- `supabase/`: initial schema and additive or recovery SQL scripts
- `scripts/`: maintenance, migration, seed, and verification utilities
- `tests/`: attendance, PDF, and API integration tests
- `deployment/`: self-hosted systemd and Nginx examples

## Database and Deployment

Use [SCHOOL-PORTAL-DEPLOYMENT.md](SCHOOL-PORTAL-DEPLOYMENT.md) for environment setup, staging requirements, migration order, Supabase Auth/Storage configuration, Vercel and self-hosted deployment, backups, and operational checks. The initial `supabase/schema.sql` drops and recreates STS tables; run it only against a confirmed empty database. Test all schema changes in an isolated staging project before production.

The API is implemented in `src/server/app.ts` and serves JSON under `/api`. Authentication uses bearer tokens; sensitive routes enforce role and record ownership checks. See [API.md](API.md) for the route groups and authentication conventions. `/api/health` reports process and storage mode but does not verify Supabase connectivity.

## Security Notes

- SheetJS `xlsx` is installed from the versioned official vendor tarball because the npm registry release is outdated. Keep the tarball URL and integrity entry in `package-lock.json` when updating it.
- The scoped `workbox-build` override pins patched `glob` 14.0.6 while retaining the PWA plugin. Recheck the override on Workbox upgrades; `tests/dependency-compatibility.test.ts` verifies precache exclusions and spreadsheet import/export compatibility.
- Keep `.env` and production environment files out of source control.
- Never expose the Supabase service-role key to the browser.
- Do not deploy database exports, test login fixtures, diagnostic outputs, or generated bundles as application source.
- Complete the deployment guide's staging acceptance checklist before a production release.
