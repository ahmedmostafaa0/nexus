# Nexus — Product Brief

## Overview & problem
Teams juggle projects in disconnected tools. Nexus unifies projects, tasks,
collaboration, notifications and analytics in one fast workspace.

## Target users
Individuals, freelancers, startups, agencies, growing teams, enterprises —
served by progressive disclosure (simple defaults, power when needed).

## Value proposition
Professionalism + simplicity + power: Linear-grade speed and polish with
Asana-grade approachability.

## Core journeys
1. Register → verify email → create workspace → invite teammate.
2. Create project → add tasks → drag board → discuss in comments.
3. Get notified (in-app/realtime) on assignment/mention/deadline.
4. Dashboard shows what needs attention today.
5. Upgrade plan when limits hit.

## Roles
OWNER, ADMIN, MANAGER, MEMBER, VIEWER (see ADR-004).

## MVP features
Auth+profiles; workspaces+invites+RBAC; projects; tasks (subtasks, labels,
dependencies, comments, attachments, activity); board/list/calendar/timeline/
my-tasks views; realtime; notifications+preferences; dashboard analytics;
global search; files; billing entitlements (Stripe test mode).

## Out of scope (v1)
Native mobile, time tracking, automations, marketplace integrations, SSO/SCIM.

## Routes (web)
`/` landing+pricing · `/login` `/register` `/forgot-password` `/reset-password`
`/verify-email` · `/onboarding` · `/dashboard` · `/projects` ·
`/projects/[id]` (board|list|calendar|timeline tabs) · `/my-tasks` ·
`/inbox` · `/settings` (profile|workspace|members|billing|preferences)

## Acceptance criteria (testable)
- Cross-tenant: user without membership gets 403 on workspace/project/task APIs.
- VIEWER cannot create a task (403); MEMBER can; only ADMIN+ can change roles.
- Dragging a board card persists new status (verified via API reload).
- Refresh token rotation: reuse of old token after rotation is rejected.
- Entitlement: FREE workspace beyond member limit → 402/403 with plan message.
- All list endpoints paginate; search returns only tenant-visible results.

## Non-functional
bcrypt(12), hashed tokens, rate-limited auth, validated DTOs, Prisma
parameterized queries, security headers (helmet), CORS allowlist, upload
validation, audit/activity records, health endpoint, structured errors.

## Risks
Email deliverability without real SMTP (dev transport logs links);
single-instance Socket.IO (documented Redis adapter step); SQLite→Postgres
provider switch must be run before prod (documented, docker-compose ready).
