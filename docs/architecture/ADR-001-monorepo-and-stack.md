# ADR-001 Monorepo & stack
Context: spec mandates Next.js/React/TS/Tailwind frontend, NestJS/Node/Socket.IO backend, PostgreSQL+Prisma, Redis, S3-compatible storage, Docker, GH Actions.
Decision: npm-workspaces monorepo. `apps/api` NestJS 11 + Prisma 6; `apps/web` Next.js 15 + React 19 + Tailwind 3 + TanStack Query + dnd-kit + socket.io-client. Modular monolith API (one module per domain, shared PrismaService/RbacService/NotificationsService/RealtimeGateway).
Tradeoffs: two deployables to operate; in exchange clean API contract (OpenAPI at /api/docs), independent scaling of realtime, and recruiter/employer-legible architecture.
