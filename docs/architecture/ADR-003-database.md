# ADR-003 Database: SQLite locally, PostgreSQL in production
Context: target machines may lack Docker/Postgres; production spec is PostgreSQL.
Decision: Prisma schema targets SQLite by default (zero-setup `npm run db:setup`); production switches one line (`provider = "postgresql"`) + `DATABASE_URL`. Schema avoids SQLite-incompatible features (no arrays/enums-as-DB-enums in a blocking way — enums used in Prisma which maps fine; JSON stored as string where needed). Docker Compose provides Postgres 16 + Redis 7 + MinIO for the production-shaped local stack.
Rules: every tenant-owned row carries `workspaceId`; all services filter by verified membership — never trust client workspaceId alone (membership check first).
