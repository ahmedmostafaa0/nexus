# Nexus — Modern All-in-One Project Management SaaS

Nexus is a premium, multi-tenant project management and collaboration platform:
workspaces with server-enforced RBAC, projects, rich tasks (subtasks, labels,
dependencies, comments, attachments), board/list/calendar/timeline views,
real-time updates, notifications, dashboard analytics from real data, global
search (⌘K), and freemium billing with plan entitlements.

## Quick start (Neon PostgreSQL — no Docker)

Requirements: Node.js 22+ and a [Neon](https://neon.tech) PostgreSQL database
(free tier works; no local database or Docker needed).

```powershell
npm install
# Copy .env.example to .env in the REPO ROOT — that single file is loaded by
# the API, Prisma (via the root db:* scripts), and the web app. Set
# DATABASE_URL (Neon pooled) + DIRECT_URL (Neon direct) + JWT secrets there.
npm run db:setup              # generate client, apply migrations, seed demo data
npm run dev                   # API on :4000, web on :3000
```

Then open http://localhost:3000 and sign in with the seeded demo account:

- `demo@nexus.app` / `password123` (owner of the “Acme Studio” demo workspace)
- `alex@nexus.app` / `password123` (teammate)

The seed refuses to run with `NODE_ENV=production` (demo credentials can never
exist in production unless you explicitly opt in with `ALLOW_DEMO_SEED=true`
and a custom `SEED_PASSWORD`).

API docs (Swagger, development only by default): http://localhost:4000/api/docs ·
Health: `GET /api/health` (returns 503 when the database is unreachable)

Deployment: see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Repository layout

```
apps/api    NestJS 11 + Prisma 6 + Socket.IO (REST under /api)
apps/web    Next.js 15 + React 19 + Tailwind 3 + TanStack Query + dnd-kit
docs/       Product brief, design doc, ADRs, deployment guide
.github/workflows/ci.yml
railpack.json  Railway build/start config for the API service
```

## Database (Neon PostgreSQL)

Prisma uses Neon Postgres with two connection strings (ADR-007):
`DATABASE_URL` = pooled (API runtime), `DIRECT_URL` = direct (migrations).
Schema changes go through Prisma migrations — `npm run db:migrate` locally,
`npm run db:deploy` (`prisma migrate deploy`) for CI/production. Uploaded
files use the `StorageService` local-disk driver by default; set
`STORAGE_DRIVER=cloudinary` + `CLOUDINARY_*` vars for Cloudinary cloud storage (ADR-008).

## Features

- **Auth**: register, email verification, password reset, login, rotating
  refresh tokens, profile + notification preferences. Tokens are hashed at
  rest; auth endpoints are rate-limited.
- **Workspaces & RBAC**: Owner/Admin/Manager/Member/Viewer, enforced in API
  services (ADR-004). Email invitations with secure acceptance by matching email.
- **Projects**: create/edit/archive/restore/delete, status, priority, color,
  deadlines, progress from real task counts.
- **Tasks**: status/priority, assignees (validated workspace members), due &
  start dates, labels, subtasks, dependencies, comments with @mention
  notifications, file attachments (validated, membership-gated downloads),
  duplicate/archive/restore, activity history.
- **Views**: Kanban (drag-and-drop), List (sortable table), Calendar
  (current month), Timeline (start→due spans), My Tasks (assigned/overdue/done).
- **Real-time**: Socket.IO rooms per workspace (membership-verified joins) +
  presence; task/comment/project/notification events invalidate the UI.
- **Dashboard**: totals, overdue, my open tasks, completion trend (14 days),
  status breakdown, workload, upcoming deadlines, recent activity — all computed
  from live data.
- **Search**: ⌘K across projects, tasks, members and comments, tenant-scoped.
- **Billing**: Free/Pro/Business plans with server-side entitlements; Stripe
  Checkout (test mode) + signed, idempotent webhooks when keys are configured;
  a clearly-labeled test stub otherwise.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (:4000) + web (:3000) in parallel |
| `npm run build` | Build API then web |
| `npm test` | API Jest (unit + integration) and web node tests |
| `npm run lint` | ESLint (API + web) |
| `npm run db:setup` | Prisma generate + migrate deploy + seed (local) |
| `npm run db:migrate` | Create/apply Prisma migrations (dev) |
| `npm run db:deploy` | Apply migrations without prompting (CI/production) |
| `npm run db:generate` | Regenerate the Prisma client |

## Environment

See `.env.example`. Required in production (the API refuses to boot without
them): `DATABASE_URL` / `DIRECT_URL` (Neon), `JWT_SECRET` /
`JWT_REFRESH_SECRET` (≥32-char random values), `WEB_URL` / `CORS_ORIGIN`
(deployed origins, no localhost). Optional: `BREVO_API_KEY`/`BREVO_FROM`
(HTTPS email, preferred on hosts that block SMTP), `SMTP_*` fallback (unset =
dev console transport), `STRIPE_*`, `STORAGE_DRIVER` + `CLOUDINARY_*`,
`ENABLE_SWAGGER`, `DUE_REMINDERS_ENABLED`. Redis is not required
(single-instance deployment; see `docs/DEPLOYMENT.md`).

## Security notes

Passwords hashed with bcrypt(12); refresh/email tokens stored as SHA-256
hashes; every tenant query is membership-checked server-side (client-supplied
workspace IDs are never trusted alone); DTO validation + helmet CSP + CORS
allowlist + auth rate limiting; production env validation fails fast on
missing/placeholder secrets; invitation raw tokens are only returned outside
production (email-only in prod); Swagger UI disabled in production by
default; uploads validated by size and MIME with generated storage keys and
membership-gated downloads; webhook signatures verified and events
de-duplicated; demo seeding refuses to run in production.

## Documentation

- Product brief: `docs/PRODUCT-BRIEF.md`
- Design doc: `docs/superpowers/specs/2026-12-12-nexus-design.md`
- ADRs: `docs/architecture/`
- Deployment & operations: `docs/DEPLOYMENT.md`
