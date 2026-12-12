# ADR-007: Neon PostgreSQL as the production (and local) database

- **Status:** Accepted (supersedes the SQLite default in ADR-003)
- **Date:** 2026-12-12

## Context

The original build used SQLite for zero-setup local development, with a
documented one-line switch to Postgres for production (ADR-003). Production
readiness requires a real, managed PostgreSQL: SQLite cannot serve the API
concurrently in production, and the project must deploy without requiring
Docker for local database provisioning.

## Decision

- **Neon PostgreSQL** is the database for local development and production.
- `DATABASE_URL` uses the Neon **pooled** connection string (runtime queries
  through PgBouncer). `DIRECT_URL` uses the Neon **direct** connection string
  for Prisma migrations (Prisma 6.19 `directUrl` in the datasource block).
  Both point at the same Neon database/branch.
- Schema changes are managed with **Prisma migrations**: `prisma migrate dev`
  locally, `prisma migrate deploy` for CI/production. `db push` is not used
  as a deployment strategy.
- `docker-compose.yml` (former local Postgres/Redis/MinIO stack) is removed;
  no Docker is required anywhere. CI uses a GitHub Actions Postgres service
  container purely as ephemeral test infrastructure.
- The API runs as a **single instance**: Socket.IO rooms, presence, and
  throttling are in-memory. Redis is not currently required (there is no
  Redis dependency in code); horizontal scaling would need a Redis adapter
  and is out of scope (documented limitation, not silently faked).

## Consequences

- Local dev requires network access to Neon (free tier sufficient). A
  separate Neon branch can be used for throwaway development data.
- The Prisma schema is Postgres-native (enums, `directUrl`); the data model
  itself is unchanged from the SQLite era.
- Fresh setups work from migrations alone: `npm run db:setup`
  (generate → migrate deploy → guarded seed).

## Alternatives considered

- Local Postgres via Docker Compose: rejected — the project must not require
  Docker for local development or deployment.
- Self-managed Postgres on a VM: possible (any `postgresql://` URL works with
  the same schema/scripts) but Neon removes backup/HA operations burden.
