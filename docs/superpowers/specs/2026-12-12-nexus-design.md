# Nexus — Design Doc (approved scope: product spec provided by user)

## Intent
Premium multi-tenant project-management SaaS (Linear/Jira/Trello-class) that is
genuinely usable: real auth, tenant isolation, RBAC enforced server-side,
projects/tasks in board/list/calendar/timeline/my-tasks views, realtime updates,
notifications, dashboard analytics from real data, global search, files, and
freemium billing entitlements (Stripe test mode).

## Goals / Non-goals
Goals: complete vertical slices (auth→workspace→project→task→comment→notify),
security (bcrypt, JWT+refresh rotation, RBAC, validation, rate limiting),
responsive light/dark UI, tests + CI.
Non-goals (v1): native mobile apps, Gantt resource leveling, integrations
marketplace, SCIM/SSO, real email deliverability guarantees (SMTP pluggable).

## Constraints
- Runs zero-setup locally (SQLite via Prisma); Postgres in production
  (one-line provider switch, see ADR-003). Docker Compose provided.
- No paid services required to run; Stripe/S3/Redis/SMTP activate via env vars.

## Approaches considered
1. **Monorepo: NestJS API + Next.js web + Prisma** (chosen — matches spec,
   clean separation, independently deployable).
2. Single Next.js full-stack app — faster, but spec mandates NestJS/Socket.IO
   backend and independent API is commercially cleaner.
3. Microservices — unjustified at this scale/risk.

## Key decisions (builder's calls, documented in ADRs)
- ADR-001 monorepo; ADR-002 JWT access + rotating refresh tokens;
  ADR-003 Prisma SQLite dev / Postgres prod; ADR-004 RBAC permission matrix
  enforced in backend services; ADR-005 Socket.IO rooms per workspace;
  ADR-006 local-disk file storage with S3-compatible interface.

## MVP scope
Auth (register/verify/reset/login/refresh/logout, profile, avatar),
workspaces (CRUD, invite accept flow, members, roles, switcher),
projects (CRUD, archive, members, status/priority/deadline, progress),
tasks (CRUD/duplicate/archive, assignees, priority/status, due dates,
labels, subtasks, dependencies, comments, attachments, activity),
views (board drag-drop, list, calendar, timeline, my-tasks),
realtime (task/comment/notification events + presence),
notifications (in-app + preferences; email via SMTP/console transport),
dashboard analytics, global search (⌘K), files (validated uploads),
billing (plans + entitlements + Stripe test checkout/webhook idempotency).

## Out of scope v1
Docs/wiki pages, time tracking, automations builder, public API keys,
audit-log UI (data recorded, API exposed),indy mobile apps.
